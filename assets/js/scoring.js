/**
 * SSD Observatory — Pure ES Module Scoring & Objective Winner Engine
 * Usable identically in Node.js (build/tests) and Browser (interactive UI).
 * Implements Section 8 of PROMPT.md:
 * - Layer 1: 3-state Hard Gate (pass | fail | pending_gate)
 * - Layer 2: Dual Scores (hardwareFitScore vs purchaseValueScore) + Anti-Overpay Interface Cap
 * - Layer 3: Unknown Handling (renormalized score, weighted coverage %, Conservative 25 / Optimistic 85 interval)
 * - Sensitivity Analysis: ±20% weight perturbations & Win-Rate / Top-2 verification
 * - Objective Winner Award Thresholds (4 strict conditions)
 * - Concrete Flip Conditions & Same-Platform T500 Anchor Comparison
 */

export const SCENARIO_A_WEIGHTS = Object.freeze({
  power: 25,
  price: 20,
  thermal: 15,
  compatibility: 15,
  tlc: 8,
  gen3_perf: 7,
  dram: 5,
  warranty: 5
});

export const SCENARIO_B_WEIGHTS = Object.freeze({
  price_capacity: 30,
  compatibility: 25,
  power_thermal: 15,
  read_perf: 10,
  tlc: 7,
  dram: 5,
  warranty: 5,
  sustained_write: 3
});

export const SCENARIO_C_WEIGHTS = Object.freeze({
  compatibility: 40,
  price_capacity: 30,
  warranty: 9,
  power_thermal: 8,
  tlc: 6,
  read_perf: 3,
  dram: 3,
  sustained_write: 1
});

export const INTERFACE_CAPS_MBPS = Object.freeze({
  gen3_x2: 1700,
  gen3_x4: 3500,
  gen4_x4: 7100,
  usb_5gbps: 450,
  usb_10gbps: 1000,
  usb_20gbps: 2000,
  usb4_40gbps: 3800,
  tb3_40gbps: 2800,
  tb4_40gbps: 3000,
  tb5_80gbps: 6500
});

export const UNCERTAINTY_BOUNDS = Object.freeze({
  conservative: 25,
  optimistic: 85
});

export const AWARD_THRESHOLD_TIER1_COVERAGE = 80;

/**
 * Deterministic field weights for Tier 1 Data Coverage %.
 * Sum = 100.
 */
export const TIER1_COVERAGE_WEIGHTS = Object.freeze({
  pcie_gen: 4,
  pcie_lanes: 3,
  nvme_version: 2,
  form_factor: 4,
  thickness_mm: 2,
  single_sided: 8,
  heatsink_included: 6,
  controller: 5,
  nand_type: 7,
  nand_detail: 3,
  dram_mb: 5,
  hmb_supported: 2,
  bom_swap_risk: 5,
  official_seq_read_mbps: 2,
  official_seq_write_mbps: 2,
  measured_seq_read_mbps: 5,
  measured_seq_write_mbps: 4,
  measured_4k_qd1_read_mbps: 3,
  measured_4k_qd1_write_mbps: 2,
  idle_power_w: 4,
  active_read_power_w: 4,
  active_write_power_w: 3,
  max_power_w: 3,
  max_temp_c: 4,
  thermal_throttling: 4,
  warranty_years: 2,
  tbw: 2,
  tbw_per_tb: 2,
  tw_distributor: 1,
  known_firmware_issues: 3
});

function clamp(val, min = 0, max = 100) {
  return Math.max(min, Math.min(max, val));
}

function round1(val) {
  return val === null || Number.isNaN(val) ? null : Math.round(val * 10) / 10;
}

function round2(val) {
  return val === null || Number.isNaN(val) ? null : Math.round(val * 100) / 100;
}

/**
 * Safely extract a known metric value from a MetricObject.
 */
export function getMetric(product, tier, key) {
  const obj = product?.[tier]?.[key];
  if (!obj || typeof obj !== "object") return { known: false, value: null, status: "unknown" };
  if (obj.status === "unknown" || obj.value === null || obj.value === undefined) {
    return { known: false, value: null, status: obj.status || "unknown", obj };
  }
  return { known: true, value: obj.value, status: obj.status || "verified", obj };
}

/**
 * Compute Tier 1 weighted data coverage percentage (0-100).
 * - status === "verified" and value != null -> 1.0 credit
 * - status === "conflicting" and (value != null || range != null) -> 0.5 credit
 * - status === "unknown" or missing -> 0 credit
 */
export function computeTier1Coverage(product) {
  let totalWeight = 0;
  let coveredWeight = 0;
  const missingFields = [];
  const conflictingFields = [];

  for (const [field, weight] of Object.entries(TIER1_COVERAGE_WEIGHTS)) {
    totalWeight += weight;
    const obj = product?.tier1?.[field];
    if (!obj || obj.status === "unknown") {
      missingFields.push(field);
      continue;
    }
    if (obj.status === "conflicting") {
      conflictingFields.push(field);
      if (obj.value !== null && obj.value !== undefined) {
        coveredWeight += weight * 0.5;
      } else if (Array.isArray(obj.range) && obj.range.length === 2) {
        coveredWeight += weight * 0.5;
      }
      continue;
    }
    if (obj.value !== null && obj.value !== undefined) {
      coveredWeight += weight;
    } else {
      missingFields.push(field);
    }
  }

  const pct = totalWeight > 0 ? round1((coveredWeight / totalWeight) * 100) : 0;
  return {
    coverage_pct: pct,
    meets_award_threshold: pct >= AWARD_THRESHOLD_TIER1_COVERAGE,
    missing_fields: missingFields,
    conflicting_fields: conflictingFields
  };
}

/**
 * Normalize weights so they sum to 100.
 */
export function normalizeWeights(weights, excludeKeys = []) {
  const filtered = {};
  let sum = 0;
  for (const [k, v] of Object.entries(weights)) {
    if (excludeKeys.includes(k)) continue;
    const num = Number(v);
    if (Number.isFinite(num) && num >= 0) {
      filtered[k] = num;
      sum += num;
    }
  }
  if (sum <= 0) return {};
  const result = {};
  for (const [k, v] of Object.entries(filtered)) {
    result[k] = (v / sum) * 100;
  }
  return result;
}

/**
 * Resolve the effective lowest valid Taiwan spot price for a SKU.
 */
export function resolveSpotPrice(skuId, capacityTb, prices = [], manualPriceOverrides = {}) {
  if (manualPriceOverrides && Object.prototype.hasOwnProperty.call(manualPriceOverrides, skuId)) {
    const manualVal = Number(manualPriceOverrides[skuId]);
    if (Number.isFinite(manualVal) && manualVal > 0) {
      return {
        has_valid_spot_price: true,
        total_ntd: manualVal,
        price_per_tb: capacityTb > 0 ? round2(manualVal / capacityTb) : null,
        store_name: "手動覆寫報價",
        offer_id: "manual-override",
        is_manual_override: true
      };
    }
  }

  const validOffers = prices.filter(
    (o) =>
      o.sku_id === skuId &&
      o.is_valid_spot_price === true &&
      (o.stock_status === "in_stock" || o.stock_status === "low_stock") &&
      o.condition === "new_retail" &&
      typeof o.total_ntd === "number" &&
      o.total_ntd > 0
  );

  if (validOffers.length === 0) {
    return {
      has_valid_spot_price: false,
      total_ntd: null,
      price_per_tb: null,
      store_name: null,
      offer_id: null,
      is_manual_override: false
    };
  }

  validOffers.sort((a, b) => a.total_ntd - b.total_ntd);
  const best = validOffers[0];
  return {
    has_valid_spot_price: true,
    total_ntd: best.total_ntd,
    price_per_tb: best.price_per_tb ?? (capacityTb > 0 ? round2(best.total_ntd / capacityTb) : null),
    store_name: best.store_name || best.store_id || "Taiwan Retail",
    offer_id: best.offer_id,
    stock_status: best.stock_status,
    checked_at: best.checked_at,
    is_manual_override: false
  };
}

/**
 * Layer 1: Hard Gate Filter (3-state: pass | fail | pending_gate).
 * Never defaults unknown critical requirements to pass.
 */
export function evaluateHardGate(product, scenario, options = {}) {
  const { compatibility = [], enclosureId = null } = options;
  const checks = [];
  const addCheck = (id, label, state, detail) => {
    checks.push({ id, label, state, detail });
  };

  // Form factor check (common to both)
  const ff = getMetric(product, "tier1", "form_factor");
  if (!ff.known) {
    addCheck("form_factor", "M.2 2280 尺寸", "pending_gate", "尺寸規格未知");
  } else if (String(ff.value).includes("2280")) {
    addCheck("form_factor", "M.2 2280 尺寸", "pass", String(ff.value));
  } else {
    addCheck("form_factor", "M.2 2280 尺寸", "fail", `不相容尺寸：${ff.value}`);
  }

  // Heatsink check (common to both: no thick heatsink)
  const hs = getMetric(product, "tier1", "heatsink_included");
  if (!hs.known) {
    addCheck("no_heatsink", "無大型厚散熱片", "pending_gate", "是否附厚散熱片未知");
  } else if (hs.value === false) {
    addCheck("no_heatsink", "無大型厚散熱片", "pass", "無內建厚散熱片");
  } else {
    addCheck("no_heatsink", "無大型厚散熱片", "fail", "附厚散熱片，受限安裝空間");
  }

  if (scenario === "scenario_a") {
    // Capacity === 2TB
    if (product.capacity_tb === 2) {
      addCheck("capacity_2tb", "2TB 容量", "pass", "2TB");
    } else {
      addCheck("capacity_2tb", "2TB 容量", "fail", `容量為 ${product.capacity_tb}TB（情境 A 限定 2TB）`);
    }

    // Single-sided requirement
    const ss = getMetric(product, "tier1", "single_sided");
    if (!ss.known) {
      addCheck("single_sided", "單面顆粒", "pending_gate", "單雙面設計未查實，不得默認通過");
    } else if (ss.value === true) {
      addCheck("single_sided", "單面顆粒", "pass", "單面顆粒");
    } else {
      addCheck("single_sided", "單面顆粒", "fail", "雙面顆粒（筆電背面空間風險）");
    }

    // PCIe Gen3 compatibility (PCIe Gen >= 3 NVMe)
    const gen = getMetric(product, "tier1", "pcie_gen");
    if (!gen.known) {
      addCheck("pcie_gen3_compat", "PCIe Gen3 NVMe 相容", "pending_gate", "PCIe 世代未知");
    } else if (Number(gen.value) >= 3) {
      addCheck("pcie_gen3_compat", "PCIe Gen3 NVMe 相容", "pass", `PCIe Gen${gen.value} 向下相容 Gen3`);
    } else {
      addCheck("pcie_gen3_compat", "PCIe Gen3 NVMe 相容", "fail", `Gen${gen.value} 不符合`);
    }

    // Check laptop_gen3 confirmed incompatibility
    const incompat = compatibility.filter(
      (c) => c.sku_id === product.sku_id && c.target_context === "laptop_gen3" && c.overall_status === "confirmed_incompatible"
    );
    if (incompat.length > 0) {
      addCheck("no_incompat", "無筆電不相容紀錄", "fail", incompat.map((c) => c.notes || c.host_device).join("; "));
    } else {
      addCheck("no_incompat", "無筆電不相容紀錄", "pass", "無已確認不相容紀錄");
    }
  } else {
    // Scenario B / Scenario C: Apple Silicon Mac + UGREEN NVMe Enclosure (2TB / 4TB)
    if (product.capacity_tb === 2 || product.capacity_tb === 4) {
      addCheck("capacity_2tb_4tb", "2TB / 4TB 容量", "pass", `${product.capacity_tb}TB`);
    } else {
      addCheck("capacity_2tb_4tb", "2TB / 4TB 容量", "fail", `容量為 ${product.capacity_tb}TB`);
    }

    const macCompat = compatibility.filter(
      (c) => c.sku_id === product.sku_id && c.target_context === "mac_enclosure"
    );
    if (enclosureId) {
      const targetRecords = macCompat.filter((c) => c.enclosure_id === enclosureId);
      const hasConfirmedFail = targetRecords.some(
        (c) => c.overall_status === "confirmed_incompatible" || c.evidence_level === "confirmed_incompatible"
      );
      if (hasConfirmedFail) {
        addCheck("enclosure_compat", `外接盒相容 (${enclosureId})`, "fail", "與指定外接盒存在已確認不相容紀錄");
      } else {
        addCheck("enclosure_compat", `外接盒相容 (${enclosureId})`, "pass", "與指定外接盒無已確認不相容紀錄");
      }
    } else {
      const allIncompat =
        macCompat.length > 0 &&
        macCompat.every((c) => c.overall_status === "confirmed_incompatible" || c.evidence_level === "confirmed_incompatible");
      if (allIncompat) {
        addCheck("enclosure_compat", "外接盒無全面不相容", "fail", "所有已測目標外接盒皆確認不相容");
      } else {
        addCheck("enclosure_compat", "外接盒無全面不相容", "pass", "未發現全面確認不相容（個別橋接晶片差異見評分與警語）");
      }
    }
  }

  let status = "pass";
  if (checks.some((c) => c.state === "fail")) {
    status = "fail";
  } else if (checks.some((c) => c.state === "pending_gate")) {
    status = "pending_gate";
  }

  const reasons = checks.filter((c) => c.state !== "pass").map((c) => `${c.label}: ${c.detail}`);
  return { status, reasons, checks };
}

/**
 * Score individual criteria (0-100 or null if unknown).
 * Uses interfaceCapMbps to strictly cap speed metrics so excess bandwidth yields 0 bonus.
 */
export function evaluateCriteria(product, scenario, context) {
  const { spotPrice, interfaceCapMbps, compatibility = [], enclosureId = null } = context;
  const criteria = {};

  const nandType = getMetric(product, "tier1", "nand_type");
  const dramMb = getMetric(product, "tier1", "dram_mb");
  const hmb = getMetric(product, "tier1", "hmb_supported");
  const bomRisk = getMetric(product, "tier1", "bom_swap_risk");
  const fwIssues = getMetric(product, "tier1", "known_firmware_issues");
  const warranty = getMetric(product, "tier1", "warranty_years");
  const tbwPerTb = getMetric(product, "tier1", "tbw_per_tb");

  const idleW = getMetric(product, "tier1", "idle_power_w");
  const readW = getMetric(product, "tier1", "active_read_power_w");
  const writeW = getMetric(product, "tier1", "active_write_power_w");
  const maxW = getMetric(product, "tier1", "max_power_w");
  const maxTemp = getMetric(product, "tier1", "max_temp_c");
  const throttling = getMetric(product, "tier1", "thermal_throttling");

  const seqRead = getMetric(product, "tier1", "measured_seq_read_mbps").known
    ? getMetric(product, "tier1", "measured_seq_read_mbps")
    : getMetric(product, "tier1", "official_seq_read_mbps");
  const seqWrite = getMetric(product, "tier1", "measured_seq_write_mbps").known
    ? getMetric(product, "tier1", "measured_seq_write_mbps")
    : getMetric(product, "tier1", "official_seq_write_mbps");
  const rand4kRead = getMetric(product, "tier1", "measured_4k_qd1_read_mbps");
  const sustainedWrite = getMetric(product, "tier2", "post_slc_avg_write_mbps").known
    ? getMetric(product, "tier2", "post_slc_avg_write_mbps")
    : getMetric(product, "tier2", "full_drive_avg_write_mbps");

  // 1. TLC criterion
  if (!nandType.known) {
    criteria.tlc = { known: false, score: null, detail: "NAND 類型未知" };
  } else if (nandType.value === "TLC") {
    criteria.tlc = { known: true, score: 100, detail: "TLC" };
  } else if (nandType.value === "mixed") {
    criteria.tlc = { known: true, score: 35, detail: "TLC/QLC 混用（依批次）" };
  } else {
    criteria.tlc = { known: true, score: 15, detail: "QLC" };
  }

  // 2. DRAM criterion
  if (!dramMb.known) {
    criteria.dram = { known: false, score: null, detail: "DRAM 配置未知" };
  } else if (Number(dramMb.value) > 0) {
    criteria.dram = { known: true, score: 100, detail: `獨立 DRAM (${dramMb.value} MB)` };
  } else if (hmb.known && hmb.value === true) {
    criteria.dram = { known: true, score: scenario === "scenario_b" ? 55 : 65, detail: "DRAM-less (HMB)" };
  } else {
    criteria.dram = { known: true, score: 45, detail: "DRAM-less" };
  }

  // 3. Warranty criterion (years + TBW/TB)
  if (!warranty.known && !tbwPerTb.known) {
    criteria.warranty = { known: false, score: null, detail: "保固與 TBW 未知" };
  } else {
    const yrScore = warranty.known ? clamp((Number(warranty.value) / 5) * 100, 20, 100) : 70;
    const tbwScore = tbwPerTb.known ? clamp(((Number(tbwPerTb.value) - 150) / 500) * 100, 15, 100) : 70;
    const score = warranty.known && tbwPerTb.known ? yrScore * 0.65 + tbwScore * 0.35 : warranty.known ? yrScore : tbwScore;
    criteria.warranty = {
      known: true,
      score: round1(score),
      detail: `${warranty.known ? warranty.value + "年" : "?"} / ${tbwPerTb.known ? tbwPerTb.value + " TBW/TB" : "?"}`
    };
  }

  // 4. Power score (lower idle/active/max power = higher score)
  const computePowerScore = () => {
    const parts = [];
    if (idleW.known) {
      // 0.05W -> 100, 1.0W -> 20
      parts.push({ w: 0.35, s: clamp(100 - ((Number(idleW.value) - 0.05) / 0.95) * 80, 10, 100) });
    }
    if (readW.known || writeW.known) {
      const avgActive =
        readW.known && writeW.known
          ? (Number(readW.value) + Number(writeW.value)) / 2
          : Number(readW.known ? readW.value : writeW.value);
      // 2.0W -> 100, 6.5W -> 20
      parts.push({ w: 0.45, s: clamp(100 - ((avgActive - 2.0) / 4.5) * 80, 10, 100) });
    }
    if (maxW.known) {
      // 3.5W -> 100, 10.0W -> 15
      parts.push({ w: 0.2, s: clamp(100 - ((Number(maxW.value) - 3.5) / 6.5) * 85, 10, 100) });
    }
    if (parts.length === 0) return { known: false, score: null, detail: "功耗數據未知" };
    const wSum = parts.reduce((acc, p) => acc + p.w, 0);
    const val = parts.reduce((acc, p) => acc + p.s * p.w, 0) / wSum;
    return {
      known: true,
      score: round1(val),
      detail: `待機 ${idleW.known ? idleW.value + "W" : "未知"} / 負載讀 ${readW.known ? readW.value + "W" : "未知"} / 最大 ${maxW.known ? maxW.value + "W" : "未知"}`
    };
  };

  // 5. Thermal score (lower max temp & less throttling = higher score)
  const computeThermalScore = () => {
    const throttlingMap = { none: 100, mild: 72, moderate: 45, severe: 15 };
    if (!maxTemp.known && !throttling.known) {
      return { known: false, score: null, detail: "溫度與降速實測未知" };
    }
    const tempScore = maxTemp.known ? clamp(100 - ((Number(maxTemp.value) - 50) / 35) * 85, 10, 100) : null;
    const thrScore = throttling.known ? throttlingMap[throttling.value] ?? 50 : null;
    const s =
      tempScore !== null && thrScore !== null
        ? tempScore * 0.55 + thrScore * 0.45
        : tempScore !== null
        ? tempScore
        : thrScore;
    return {
      known: true,
      score: round1(s),
      detail: `最高溫 ${maxTemp.known ? maxTemp.value + "°C" : "未知"} / 降速 ${throttling.known ? throttling.value : "未知"}`
    };
  };

  // 6. Stability & Compatibility criterion (BOM swap risk, firmware issues, compatibility matrix)
  const computeCompatibilityScore = () => {
    const targetCtx = scenario === "scenario_a" ? "laptop_gen3" : "mac_enclosure";
    const records = compatibility.filter(
      (c) =>
        c.sku_id === product.sku_id &&
        c.target_context === targetCtx &&
        (!enclosureId || c.enclosure_id === enclosureId)
    );
    const bomPenalty = { none: 0, low: 5, medium: 18, high: 35 };
    const fwPenalty = { none: 0, resolved: 6, active: 28 };

    const hasAnyCompatOrStability = records.length > 0 || bomRisk.known || fwIssues.known;
    if (!hasAnyCompatOrStability) {
      return { known: false, score: null, detail: "相容性與換料/韌體風險未知" };
    }

    let base = 85;
    if (records.length > 0) {
      const statusScores = records.map((r) => {
        if (r.overall_status === "confirmed_incompatible") return 0;
        if (r.overall_status === "caution") return 60;
        if (r.overall_status === "unknown") return 75;
        if (r.evidence_level === "direct_test") return 98;
        if (r.evidence_level === "multi_report") return 90;
        return 82;
      });
      base = statusScores.reduce((a, b) => a + b, 0) / statusScores.length;
    }

    const bPen = bomRisk.known ? bomPenalty[bomRisk.value] ?? 10 : 5;
    const fPen = fwIssues.known ? fwPenalty[fwIssues.value] ?? 10 : 5;
    const finalScore = clamp(base - bPen - fPen, 5, 100);
    return {
      known: true,
      score: round1(finalScore),
      detail: `換料風險 ${bomRisk.known ? bomRisk.value : "未知"} / 韌體 ${fwIssues.known ? fwIssues.value : "未知"} / 相容紀錄 ${records.length} 筆`
    };
  };

  // Price scoring helper (relative to anchor reference or NTD/TB scale)
  // Using a deterministic transparent curve on price_per_tb:
  // NT$2,000/TB -> 100, NT$7,500/TB -> 15 (covers current TW 2TB/4TB market range cleanly)
  const computePriceScore = () => {
    if (!spotPrice?.has_valid_spot_price || !spotPrice.price_per_tb) {
      return { known: false, score: null, detail: "無已驗證現貨報價" };
    }
    const perTb = spotPrice.price_per_tb;
    const raw = 100 - ((perTb - 2000) / 5500) * 85;
    return {
      known: true,
      score: round1(clamp(raw, 5, 100)),
      detail: `NT$${spotPrice.total_ntd.toLocaleString()} (NT$${Math.round(perTb).toLocaleString()}/TB)`
    };
  };

  if (scenario === "scenario_a") {
    criteria.power = computePowerScore();
    criteria.thermal = computeThermalScore();
    criteria.compatibility = computeCompatibilityScore();
    criteria.price = computePriceScore();

    // Gen3 performance with Anti-Overpay Cap: min(measured, interfaceCapMbps)
    const cap = interfaceCapMbps || INTERFACE_CAPS_MBPS.gen3_x4;
    if (!seqRead.known && !seqWrite.known && !rand4kRead.known) {
      criteria.gen3_perf = { known: false, score: null, detail: "效能數據未知" };
    } else {
      const cappedR = seqRead.known ? Math.min(Number(seqRead.value), cap) : null;
      const cappedW = seqWrite.known ? Math.min(Number(seqWrite.value), cap) : null;
      const parts = [];
      if (cappedR !== null) parts.push({ w: 0.4, s: clamp((cappedR / cap) * 100, 10, 100) });
      if (cappedW !== null) parts.push({ w: 0.35, s: clamp((cappedW / cap) * 100, 10, 100) });
      if (rand4kRead.known) {
        // 4K QD1 read: 30 MB/s -> 40, 95 MB/s -> 100
        parts.push({ w: 0.25, s: clamp(40 + ((Number(rand4kRead.value) - 30) / 65) * 60, 15, 100) });
      }
      const wSum = parts.reduce((a, b) => a + b.w, 0);
      const score = parts.reduce((a, b) => a + b.s * b.w, 0) / wSum;
      criteria.gen3_perf = {
        known: true,
        score: round1(score),
        capped_read_mbps: cappedR,
        capped_write_mbps: cappedW,
        detail: `封頂上限 ${cap} MB/s（有效讀 ${cappedR ?? "?"} / 寫 ${cappedW ?? "?"} MB/s）`
      };
    }
  } else if (scenario === "scenario_c") {
    // Scenario C: Long-Term External Miscellaneous Storage Mode
    // Strictly evidence-based stability (40%), never inferring failure rate from DRAM/TLC/TBW/peak temp.
    criteria.price_capacity = computePriceScore();

    // 1. Stability & Compatibility (40%): direct/empirical evidence only
    const macRecords = compatibility.filter(
      (c) =>
        c.sku_id === product.sku_id &&
        c.target_context === "mac_enclosure" &&
        (!enclosureId || c.enclosure_id === enclosureId)
    );
    const directLevels = new Set(["direct_test", "multi_report", "isolated_issue", "confirmed_incompatible"]);
    const empiricalRecords = macRecords.filter(
      (c) => directLevels.has(c.evidence_level) || c.overall_status === "confirmed_incompatible"
    );

    let abnormalMacIdleReported = false;
    if (empiricalRecords.length === 0) {
      criteria.compatibility = {
        known: false,
        score: null,
        evidence_status: "no_direct_evidence",
        empirical_count: 0,
        theoretical_count: macRecords.length,
        detail: "無直接外接相容測試證據（僅理論推估），不得宣稱穩定或不穩定"
      };
    } else {
      const recScores = empiricalRecords.map((r) => {
        let base = 84;
        if (r.overall_status === "confirmed_incompatible" || r.evidence_level === "confirmed_incompatible") {
          return 0;
        }
        if (r.evidence_level === "direct_test" && r.overall_status === "compatible") base = 96;
        else if (r.evidence_level === "multi_report" && r.overall_status === "compatible") base = 88;
        else if (r.overall_status === "caution" || r.evidence_level === "isolated_issue") base = 58;
        else if (r.overall_status === "unknown") base = 74;

        const sw = String(r.details?.sleep_wake || "");
        const dr = String(r.details?.disconnect_reset || "");
        const idleTxt = String(r.details?.idle_behavior || "");
        if (/4[–-]5\.5W|高待機/.test(idleTxt)) {
          abnormalMacIdleReported = true;
        }
        if (/不穩定風險高|斷線案例|易於喚醒.*掉盤|USB reset/i.test(sw + " " + dr) && r.overall_status === "compatible") {
          base -= 6;
        }
        return base;
      });
      const avgBase = recScores.reduce((a, b) => a + b, 0) / recScores.length;
      const bomPenalty = { none: 0, low: 3, medium: 12, high: 25 };
      const fwPenalty = { none: 0, resolved: 6, active: 30 };
      const bPen = bomRisk.known ? bomPenalty[bomRisk.value] ?? 8 : 4;
      const fPen = fwIssues.known ? fwPenalty[fwIssues.value] ?? 8 : 4;
      const finalCompat = clamp(avgBase - bPen - fPen, 5, 100);
      const hasDirectTest = empiricalRecords.some((r) => r.evidence_level === "direct_test");

      criteria.compatibility = {
        known: true,
        score: round1(finalCompat),
        evidence_status: hasDirectTest ? "direct_test" : "multi_report",
        empirical_count: empiricalRecords.length,
        theoretical_count: macRecords.length - empiricalRecords.length,
        detail: `實測/多案例證據 ${empiricalRecords.length} 筆（睡眠喚醒/斷線/韌體 ${fwIssues.known ? fwIssues.value : "未知"} / 換料 ${bomRisk.known ? bomRisk.value : "未知"}）；不以 DRAM/TLC/TBW/峰值溫度推導故障率`
      };
    }

    // 2. Long-term Power & Thermal (8%):
    // Prioritize idle/daily temperature proxy & throttling resilience; peak stress temp is secondary (15% of thermal).
    // Peak power checks USB bus power limit separately without equating to long-term average draw.
    const powerParts = [];
    if (idleW.known) {
      let idleScore = clamp(100 - ((Number(idleW.value) - 0.05) / 0.95) * 80, 10, 100);
      if (abnormalMacIdleReported) idleScore = clamp(idleScore - 8, 10, 100);
      powerParts.push({ w: 0.65, s: idleScore });
    }
    if (readW.known) {
      powerParts.push({ w: 0.2, s: clamp(100 - ((Number(readW.value) - 2.0) / 4.5) * 80, 10, 100) });
    }
    let busLimitNote = "";
    if (maxW.known) {
      const mw = Number(maxW.value);
      const busScore =
        mw <= 5.5
          ? 100
          : mw <= 7.5
          ? clamp(100 - ((mw - 5.5) / 2.0) * 25, 75, 100)
          : clamp(75 - ((mw - 7.5) / 3.0) * 50, 20, 75);
      powerParts.push({ w: 0.15, s: busScore });
      if (mw > 7.5) busLimitNote = `；峰值 ${mw}W 偏高，留意 USB 供電上限`;
    }
    const longPowerScore =
      powerParts.length > 0
        ? powerParts.reduce((a, b) => a + b.s * b.w, 0) / powerParts.reduce((a, b) => a + b.w, 0)
        : null;

    const throttlingMap = { none: 100, mild: 75, moderate: 45, severe: 15 };
    const thermalParts = [];
    if (throttling.known) thermalParts.push({ w: 0.55, s: throttlingMap[throttling.value] ?? 50 });
    if (idleW.known) {
      thermalParts.push({ w: 0.3, s: clamp(100 - ((Number(idleW.value) - 0.05) / 0.95) * 80, 10, 100) });
    }
    if (maxTemp.known) {
      // Peak stress temperature is strictly a minor secondary check (15% of thermal)
      thermalParts.push({ w: 0.15, s: clamp(100 - ((Number(maxTemp.value) - 50) / 45) * 75, 20, 100) });
    }
    const longThermalScore =
      thermalParts.length > 0
        ? thermalParts.reduce((a, b) => a + b.s * b.w, 0) / thermalParts.reduce((a, b) => a + b.w, 0)
        : null;

    if (longPowerScore === null && longThermalScore === null) {
      criteria.power_thermal = { known: false, score: null, detail: "長期待機功耗與溫控數據未知" };
    } else {
      const combinedPT =
        longPowerScore !== null && longThermalScore !== null
          ? longPowerScore * 0.55 + longThermalScore * 0.45
          : longPowerScore !== null
          ? longPowerScore
          : longThermalScore;
      criteria.power_thermal = {
        known: true,
        score: round1(combinedPT),
        detail: `長期待機 ${idleW.known ? idleW.value + "W" : "未知"}（含日用溫控代理；壓測峰值 ${maxTemp.known ? maxTemp.value + "°C" : "未知"} 僅作次要參考，待機/日常實測溫度缺乏統一數據${busLimitNote}${abnormalMacIdleReported ? "；macOS 外接紀錄含高待機提醒" : ""}）`
      };
    }

    // 3. Read Performance (3%) & Sustained Write (1%), capped at target enclosure bandwidth
    const cap = interfaceCapMbps || INTERFACE_CAPS_MBPS.usb4_40gbps;
    if (!seqRead.known && !rand4kRead.known) {
      criteria.read_perf = { known: false, score: null, detail: "讀取實測未知" };
    } else {
      const cappedR = seqRead.known ? Math.min(Number(seqRead.value), cap) : null;
      const parts = [];
      if (cappedR !== null) parts.push({ w: 0.75, s: clamp((cappedR / cap) * 100, 10, 100) });
      if (rand4kRead.known) parts.push({ w: 0.25, s: clamp(40 + ((Number(rand4kRead.value) - 30) / 65) * 60, 15, 100) });
      const wSum = parts.reduce((a, b) => a + b.w, 0);
      criteria.read_perf = {
        known: true,
        score: round1(parts.reduce((a, b) => a + b.s * b.w, 0) / wSum),
        capped_read_mbps: cappedR,
        detail: `外接上限 ${cap} MB/s（有效讀 ${cappedR ?? "?"} MB/s）`
      };
    }

    if (!sustainedWrite.known) {
      criteria.sustained_write = { known: false, score: null, detail: "快取耗盡後持續寫入未知" };
    } else {
      const cappedSustained = Math.min(Number(sustainedWrite.value), cap);
      const refMax = Math.min(1800, cap);
      const s = refMax <= 200 ? 100 : clamp(20 + ((cappedSustained - 200) / (refMax - 200)) * 80, 15, 100);
      criteria.sustained_write = {
        known: true,
        score: round1(s),
        detail: `持續寫入 ${sustainedWrite.value} MB/s（介面封頂 ${cappedSustained} MB/s）`
      };
    }
  } else {
    // Scenario B: Apple Silicon Mac + UGREEN Enclosure
    criteria.price_capacity = computePriceScore();
    criteria.compatibility = computeCompatibilityScore();

    const pwr = computePowerScore();
    const thm = computeThermalScore();
    if (!pwr.known && !thm.known) {
      criteria.power_thermal = { known: false, score: null, detail: "功耗與溫度未知" };
    } else {
      const val = pwr.known && thm.known ? pwr.score * 0.5 + thm.score * 0.5 : pwr.known ? pwr.score : thm.score;
      criteria.power_thermal = { known: true, score: round1(val), detail: `${pwr.detail}; ${thm.detail}` };
    }

    const cap = interfaceCapMbps || INTERFACE_CAPS_MBPS.usb_10gbps;
    if (!seqRead.known && !rand4kRead.known) {
      criteria.read_perf = { known: false, score: null, detail: "讀取實測未知" };
    } else {
      const cappedR = seqRead.known ? Math.min(Number(seqRead.value), cap) : null;
      const parts = [];
      if (cappedR !== null) parts.push({ w: 0.75, s: clamp((cappedR / cap) * 100, 10, 100) });
      if (rand4kRead.known) parts.push({ w: 0.25, s: clamp(40 + ((Number(rand4kRead.value) - 30) / 65) * 60, 15, 100) });
      const wSum = parts.reduce((a, b) => a + b.w, 0);
      const score = parts.reduce((a, b) => a + b.s * b.w, 0) / wSum;
      criteria.read_perf = {
        known: true,
        score: round1(score),
        capped_read_mbps: cappedR,
        detail: `外接上限 ${cap} MB/s（有效讀 ${cappedR ?? "?"} MB/s）`
      };
    }

    if (!sustainedWrite.known) {
      criteria.sustained_write = { known: false, score: null, detail: "快取耗盡後持續寫入未知" };
    } else {
      const cappedSustained = Math.min(Number(sustainedWrite.value), cap);
      // 200 MB/s -> 20, 1500+ (or cap) -> 100
      const refMax = Math.min(1800, cap);
      const s = refMax <= 200 ? 100 : clamp(20 + ((cappedSustained - 200) / (refMax - 200)) * 80, 15, 100);
      criteria.sustained_write = {
        known: true,
        score: round1(s),
        detail: `持續寫入 ${sustainedWrite.value} MB/s（介面封頂 ${cappedSustained} MB/s）`
      };
    }
  }

  return criteria;
}

/**
 * Aggregate weighted criteria using Section 8A.3 unknown-handling rules:
 * - Renormalized Score (only over known weights)
 * - Weighted Coverage %
 * - Conservative (unknown=25) & Optimistic (unknown=85) Interval
 */
export function aggregateWeightedScore(criteria, weights) {
  let totalWeight = 0;
  let knownWeight = 0;
  let knownWeightedSum = 0;
  let unknownWeight = 0;
  const breakdown = {};

  for (const [key, rawW] of Object.entries(weights)) {
    const w = Number(rawW);
    if (!Number.isFinite(w) || w <= 0) continue;
    totalWeight += w;
    const c = criteria[key];
    if (c && c.known && typeof c.score === "number") {
      knownWeight += w;
      knownWeightedSum += w * c.score;
      breakdown[key] = { weight: round2(w), score: c.score, known: true, detail: c.detail };
    } else {
      unknownWeight += w;
      breakdown[key] = { weight: round2(w), score: null, known: false, detail: c?.detail || "未知" };
    }
  }

  if (totalWeight <= 0) {
    return {
      renormalized: null,
      coverage_pct: 0,
      interval: [UNCERTAINTY_BOUNDS.conservative, UNCERTAINTY_BOUNDS.optimistic],
      breakdown
    };
  }

  const renormalized = knownWeight > 0 ? round1(knownWeightedSum / knownWeight) : null;
  const coverage_pct = round1((knownWeight / totalWeight) * 100);
  const conservative = round1((knownWeightedSum + unknownWeight * UNCERTAINTY_BOUNDS.conservative) / totalWeight);
  const optimistic = round1((knownWeightedSum + unknownWeight * UNCERTAINTY_BOUNDS.optimistic) / totalWeight);

  return {
    renormalized,
    coverage_pct,
    interval: [conservative, optimistic],
    breakdown
  };
}

/**
 * Evaluate a single SKU completely for a given scenario.
 */
export function evaluateSku(product, scenario, options = {}) {
  const {
    prices = [],
    compatibility = [],
    manualPriceOverrides = {},
    customWeights = null,
    interfaceCapMbps = null,
    enclosureId = null
  } = options;

  const baseWeights =
    customWeights ||
    (scenario === "scenario_a"
      ? SCENARIO_A_WEIGHTS
      : scenario === "scenario_c"
      ? SCENARIO_C_WEIGHTS
      : SCENARIO_B_WEIGHTS);
  const priceKey = scenario === "scenario_a" ? "price" : "price_capacity";
  const hardwareWeights = normalizeWeights(baseWeights, [priceKey]);
  const fullWeights = normalizeWeights(baseWeights, []);

  const cap =
    interfaceCapMbps ||
    (scenario === "scenario_a"
      ? INTERFACE_CAPS_MBPS.gen3_x4
      : scenario === "scenario_c"
      ? INTERFACE_CAPS_MBPS.usb4_40gbps
      : INTERFACE_CAPS_MBPS.usb_10gbps);

  const spotPrice = resolveSpotPrice(product.sku_id, product.capacity_tb, prices, manualPriceOverrides);
  const hardGate = evaluateHardGate(product, scenario, { compatibility, enclosureId });
  const tier1Coverage = computeTier1Coverage(product);
  const criteria = evaluateCriteria(product, scenario, {
    spotPrice,
    interfaceCapMbps: cap,
    compatibility,
    enclosureId
  });

  const hardwareFit = aggregateWeightedScore(criteria, hardwareWeights);
  const purchaseValue = spotPrice.has_valid_spot_price
    ? aggregateWeightedScore(criteria, fullWeights)
    : {
        renormalized: null,
        coverage_pct: 0,
        interval: null,
        unscored_reason: "無已驗證台灣現貨價，不計算購買價值分",
        breakdown: {}
      };

  return {
    sku_id: product.sku_id,
    brand: product.brand,
    model: product.model,
    capacity_tb: product.capacity_tb,
    is_anchor: Boolean(product.is_anchor),
    hard_gate: hardGate,
    tier1_coverage: tier1Coverage,
    spot_price: spotPrice,
    hardware_fit: hardwareFit,
    purchase_value: purchaseValue,
    criteria
  };
}

/**
 * Generate ±20% One-at-a-Time weight perturbation vectors.
 */
export function generateSensitivityWeightSets(baseWeights) {
  const keys = Object.keys(baseWeights).filter((k) => Number(baseWeights[k]) > 0);
  const sets = [];
  for (const k of keys) {
    for (const factor of [0.8, 1.2]) {
      const perturbed = { ...baseWeights, [k]: baseWeights[k] * factor };
      sets.push({
        perturbed_key: k,
        factor,
        weights: normalizeWeights(perturbed)
      });
    }
  }
  return sets;
}

/**
 * Run sensitivity analysis across eligible evaluated SKUs.
 * @param {Array} evaluations - evaluated SKUs
 * @param {Object} baseWeights - weights used
 * @param {"purchase_value"|"hardware_fit"} scoreMode
 */
export function runSensitivityAnalysis(evaluations, baseWeights, scoreMode = "purchase_value") {
  const eligible = evaluations.filter(
    (e) =>
      e.hard_gate.status === "pass" &&
      (scoreMode === "hardware_fit"
        ? e.hardware_fit.renormalized !== null
        : e.spot_price.has_valid_spot_price && e.purchase_value.renormalized !== null)
  );

  if (eligible.length === 0) return {};

  const weightSets = generateSensitivityWeightSets(baseWeights);
  const stats = {};
  for (const e of eligible) {
    stats[e.sku_id] = {
      win_count: 0,
      top2_count: 0,
      worst_rank: 1,
      best_rank: eligible.length,
      total_runs: weightSets.length
    };
  }

  for (const ws of weightSets) {
    const scored = eligible.map((e) => {
      const agg = aggregateWeightedScore(e.criteria, ws.weights);
      return { sku_id: e.sku_id, score: agg.renormalized ?? 0 };
    });
    scored.sort((a, b) => b.score - a.score || a.sku_id.localeCompare(b.sku_id));

    scored.forEach((row, idx) => {
      const rank = idx + 1;
      const st = stats[row.sku_id];
      if (rank === 1) st.win_count += 1;
      if (rank <= 2) st.top2_count += 1;
      if (rank > st.worst_rank) st.worst_rank = rank;
      if (rank < st.best_rank) st.best_rank = rank;
    });
  }

  const output = {};
  for (const [skuId, st] of Object.entries(stats)) {
    output[skuId] = {
      win_rate_pct: round1((st.win_count / st.total_runs) * 100),
      top2_rate_pct: round1((st.top2_count / st.total_runs) * 100),
      maintains_top2: st.worst_rank <= 2,
      best_rank: st.best_rank,
      worst_rank: st.worst_rank,
      total_runs: st.total_runs
    };
  }
  return output;
}

/**
 * Compute concrete price flip threshold for a runner-up SKU against #1 winner.
 */
export function computePriceFlipThreshold(runnerUpEval, winnerScore, fullWeights, scenario) {
  const priceKey = scenario === "scenario_a" ? "price" : "price_capacity";
  const capacityTb = runnerUpEval.capacity_tb || 2;

  // Binary search NTD price in [500, 30000] to find price where runnerUp reaches winnerScore
  const evalAtPrice = (ntd) => {
    const perTb = ntd / capacityTb;
    const rawPriceScore = clamp(100 - ((perTb - 2000) / 5500) * 85, 5, 100);
    const patchedCriteria = {
      ...runnerUpEval.criteria,
      [priceKey]: { known: true, score: rawPriceScore, detail: `NT$${ntd}` }
    };
    return aggregateWeightedScore(patchedCriteria, fullWeights).renormalized ?? 0;
  };

  if (evalAtPrice(500) < winnerScore) {
    return null; // Even at NT$500 cannot catch up
  }
  if (evalAtPrice(30000) >= winnerScore) {
    return 30000;
  }

  let lo = 500;
  let hi = 30000;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (evalAtPrice(mid) >= winnerScore) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return Math.floor(lo / 10) * 10;
}

/**
 * Rank all SKUs for a scenario, verify the 4 Objective Winner award thresholds,
 * detect statistical ties, and compute flip conditions.
 */
export function rankScenario(products, scenario, options = {}) {
  const baseWeights =
    options.customWeights ||
    (scenario === "scenario_a"
      ? SCENARIO_A_WEIGHTS
      : scenario === "scenario_c"
      ? SCENARIO_C_WEIGHTS
      : SCENARIO_B_WEIGHTS);
  const priceKey = scenario === "scenario_a" ? "price" : "price_capacity";
  const fullWeights = normalizeWeights(baseWeights, []);
  const hardwareWeights = normalizeWeights(baseWeights, [priceKey]);

  const evaluations = products.map((p) => evaluateSku(p, scenario, options));
  const pvSensitivity = runSensitivityAnalysis(evaluations, fullWeights, "purchase_value");
  const hwSensitivity = runSensitivityAnalysis(evaluations, hardwareWeights, "hardware_fit");

  // Purchase value ranking (passing Hard Gate + valid spot price)
  const pvEligible = evaluations
    .filter((e) => e.hard_gate.status === "pass" && e.spot_price.has_valid_spot_price)
    .sort((a, b) => (b.purchase_value.renormalized ?? -1) - (a.purchase_value.renormalized ?? -1));

  // Hardware fit ranking (passing Hard Gate, regardless of stock/price)
  const hwEligible = evaluations
    .filter((e) => e.hard_gate.status === "pass")
    .sort((a, b) => (b.hardware_fit.renormalized ?? -1) - (a.hardware_fit.renormalized ?? -1));

  // Statistical tie check on purchase_value top 2
  let pvStatisticalTie = false;
  if (pvEligible.length >= 2) {
    const top1 = pvEligible[0].purchase_value;
    const top2 = pvEligible[1].purchase_value;
    const lead = (top1.renormalized ?? 0) - (top2.renormalized ?? 0);
    const overlap = Math.max(
      0,
      Math.min(top1.interval[1], top2.interval[1]) - Math.max(top1.interval[0], top2.interval[0])
    );
    if (lead < overlap) {
      pvStatisticalTie = true;
    }
  }

  let hwStatisticalTie = false;
  if (hwEligible.length >= 2) {
    const top1 = hwEligible[0].hardware_fit;
    const top2 = hwEligible[1].hardware_fit;
    const lead = (top1.renormalized ?? 0) - (top2.renormalized ?? 0);
    const overlap = Math.max(
      0,
      Math.min(top1.interval[1], top2.interval[1]) - Math.max(top1.interval[0], top2.interval[0])
    );
    if (lead < overlap) {
      hwStatisticalTie = true;
    }
  }

  // Attach ranks, sensitivity, and 4-condition award eligibility
  for (const ev of evaluations) {
    const pvIdx = pvEligible.findIndex((x) => x.sku_id === ev.sku_id);
    const hwIdx = hwEligible.findIndex((x) => x.sku_id === ev.sku_id);

    const pvSens = pvSensitivity[ev.sku_id] || null;
    const hwSens = hwSensitivity[ev.sku_id] || null;

    const objCond1 = ev.hard_gate.status === "pass";
    const objCond2 = ev.tier1_coverage.coverage_pct >= AWARD_THRESHOLD_TIER1_COVERAGE;
    const objCondCompat = scenario !== "scenario_c" || ev.criteria.compatibility?.known === true;
    const objCond3 = ev.spot_price.has_valid_spot_price === true;
    const objCond4 = pvIdx === 0 && Boolean(pvSens?.maintains_top2);

    const hwCond4 = hwIdx === 0 && Boolean(hwSens?.maintains_top2);

    ev.ranking = {
      purchase_value_rank: pvIdx >= 0 ? pvIdx + 1 : null,
      hardware_fit_rank: hwIdx >= 0 ? hwIdx + 1 : null,
      purchase_value_sensitivity: pvSens,
      hardware_fit_sensitivity: hwSens
    };

    ev.award_eligibility = {
      objective_winner: {
        eligible: objCond1 && objCond2 && objCondCompat && objCond3 && objCond4,
        conditions: {
          hard_gate_pass: objCond1,
          tier1_coverage_ge_80: objCond2,
          direct_compat_evidence: objCondCompat,
          valid_spot_price: objCond3,
          rank1_and_sensitivity_top2: objCond4
        },
        statistical_tie: pvIdx === 0 ? pvStatisticalTie : false,
        status_label:
          objCond1 && objCond2 && objCondCompat && objCond3 && objCond4
            ? pvStatisticalTie
              ? "客觀綜合勝出（統計並列／微小領先）"
              : "客觀綜合勝出"
            : pvIdx === 0 && objCond1 && (!objCond2 || !objCondCompat)
            ? !objCondCompat
              ? "缺直接相容實證（待補測試）"
              : "高潛力候選（待補驗證）"
            : "未授獎"
      },
      pure_hardware_best: {
        eligible: objCond1 && objCond2 && objCondCompat && hwCond4,
        conditions: {
          hard_gate_pass: objCond1,
          tier1_coverage_ge_80: objCond2,
          direct_compat_evidence: objCondCompat,
          valid_spot_price_exempt: true,
          rank1_and_sensitivity_top2: hwCond4
        },
        statistical_tie: hwIdx === 0 ? hwStatisticalTie : false,
        status_label:
          objCond1 && objCond2 && objCondCompat && hwCond4
            ? hwStatisticalTie
              ? "純硬體最優（統計並列／微小領先）"
              : "純硬體最優"
            : hwIdx === 0 && objCond1 && (!objCond2 || !objCondCompat)
            ? !objCondCompat
              ? "缺直接相容實證（待補測試）"
              : "高潛力硬體候選（待補驗證）"
            : "未授獎"
      }
    };
  }

  // Flip conditions for current top Purchase Value candidate
  const flipConditions = [];
  if (pvEligible.length >= 1) {
    const winner = pvEligible[0];
    const winnerScore = winner.purchase_value.renormalized;

    if (pvEligible.length >= 2) {
      const runnerUp = pvEligible[1];
      const targetNtd = computePriceFlipThreshold(runnerUp, winnerScore, fullWeights, scenario);
      if (targetNtd !== null && (!runnerUp.spot_price.total_ntd || targetNtd < runnerUp.spot_price.total_ntd)) {
        flipConditions.push(
          `若 ${runnerUp.brand} ${runnerUp.model} ${runnerUp.capacity_tb}TB 現貨含運價降至 NT$${targetNtd.toLocaleString()} 以下，綜合購買價值分將反超成為第 1 名。`
        );
      } else if (targetNtd === null) {
        flipConditions.push(
          `目前權重下，第 2 名 ${runnerUp.brand} ${runnerUp.model} ${runnerUp.capacity_tb}TB 單靠降價無法反超（須同步提高價格權重或有新競品加入）。`
        );
      }
    }

    // Pending-gate potential challengers
    const pendingChallengers = evaluations.filter(
      (e) =>
        e.hard_gate.status === "pending_gate" &&
        e.spot_price.has_valid_spot_price &&
        (e.purchase_value.renormalized ?? 0) >= winnerScore
    );
    for (const ch of pendingChallengers) {
      flipConditions.push(
        `若 ${ch.brand} ${ch.model} ${ch.capacity_tb}TB 補齊待驗證硬性條件（${ch.hard_gate.reasons.join("、")}），將憑 ${ch.purchase_value.renormalized} 分翻盤。`
      );
    }

    // Out-of-stock hardware challengers
    const oosChallengers = hwEligible.filter(
      (e) => !e.spot_price.has_valid_spot_price && e.sku_id !== winner.sku_id
    );
    for (const ch of oosChallengers.slice(0, 2)) {
      const targetNtd = computePriceFlipThreshold(ch, winnerScore, fullWeights, scenario);
      if (targetNtd !== null) {
        flipConditions.push(
          `若缺貨中的 ${ch.brand} ${ch.model} ${ch.capacity_tb}TB 恢復現貨且含運價 ≤ NT$${targetNtd.toLocaleString()}，將取代成為第 1 名。`
        );
      }
    }
  }

  return {
    scenario,
    weights: fullWeights,
    evaluations,
    ranked_purchase_value: pvEligible.map((e) => e.sku_id),
    ranked_hardware_fit: hwEligible.map((e) => e.sku_id),
    pending_gate_skus: evaluations.filter((e) => e.hard_gate.status === "pending_gate").map((e) => e.sku_id),
    failed_gate_skus: evaluations.filter((e) => e.hard_gate.status === "fail").map((e) => e.sku_id),
    flip_conditions: flipConditions
  };
}

/**
 * Same-Platform Anchor Comparison (Default: Crucial T500 2TB = 100%).
 * Only compares benchmarks that share the exact same test `platform`.
 */
export function computeAnchorComparison(products, anchorSkuId = "crucial-t500-2tb") {
  const anchor = products.find((p) => p.sku_id === anchorSkuId);
  if (!anchor || !Array.isArray(anchor.benchmarks) || anchor.benchmarks.length === 0) {
    return { anchor_sku_id: anchorSkuId, comparable_platforms: [], comparisons: [] };
  }

  const anchorByPlatform = new Map();
  for (const b of anchor.benchmarks) {
    if (b.platform && !anchorByPlatform.has(b.platform)) {
      anchorByPlatform.set(b.platform, b);
    }
  }

  const lowerIsBetter = new Set(["idle_power_w", "active_read_power_w", "active_write_power_w", "max_power_w", "max_temp_c"]);
  const comparisons = [];

  for (const product of products) {
    if (!Array.isArray(product.benchmarks)) continue;
    for (const b of product.benchmarks) {
      const anchorBench = anchorByPlatform.get(b.platform);
      if (!anchorBench) continue;

      const relative = {};
      for (const [metricKey, candVal] of Object.entries(b.metrics || {})) {
        const anchVal = anchorBench.metrics?.[metricKey];
        if (typeof candVal !== "number" || typeof anchVal !== "number" || anchVal <= 0) continue;
        const pctOfAnchor = round1((candVal / anchVal) * 100);
        relative[metricKey] = {
          candidate_value: candVal,
          anchor_value: anchVal,
          pct_of_anchor: pctOfAnchor,
          direction: lowerIsBetter.has(metricKey) ? "lower_is_better" : "higher_is_better"
        };
      }

      if (Object.keys(relative).length > 0) {
        comparisons.push({
          sku_id: product.sku_id,
          platform: b.platform,
          condition: b.condition,
          anchor_sku_id: anchorSkuId,
          metrics: relative
        });
      }
    }
  }

  return {
    anchor_sku_id: anchorSkuId,
    comparable_platforms: Array.from(anchorByPlatform.keys()),
    comparisons
  };
}
