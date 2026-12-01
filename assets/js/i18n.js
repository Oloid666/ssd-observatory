/**
 * SSD Observatory — Traditional Chinese Labels & Formatting Helpers
 */

export function esc(val) {
  if (val === null || val === undefined) return "";
  return String(val)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export const CRITERIA_LABELS = Object.freeze({
  power: "功耗效率",
  price: "價格性價比",
  thermal: "溫度與降速",
  compatibility: "穩定與相容",
  tlc: "TLC 顆粒",
  gen3_perf: "Gen3 實測效能",
  dram: "獨立 DRAM",
  warranty: "保固與 TBW",
  price_capacity: "價格與容量價值",
  power_thermal: "功耗與溫控",
  read_perf: "讀取表現（封頂）",
  sustained_write: "緩外持續寫入"
});

export const TIER1_FIELD_LABELS = Object.freeze({
  pcie_gen: "PCIe 世代",
  pcie_lanes: "PCIe 通道數",
  nvme_version: "NVMe 版本",
  form_factor: "外觀尺寸",
  thickness_mm: "厚度 (mm)",
  single_sided: "單面顆粒",
  heatsink_included: "內建厚散熱片",
  controller: "主控晶片",
  nand_type: "NAND 類型",
  nand_detail: "NAND 顆粒細節",
  dram_mb: "DRAM 容量 (MB)",
  hmb_supported: "支援 HMB",
  bom_swap_risk: "換料風險",
  official_seq_read_mbps: "官方循序讀取",
  official_seq_write_mbps: "官方循序寫入",
  measured_seq_read_mbps: "實測循序讀取",
  measured_seq_write_mbps: "實測循序寫入",
  measured_4k_qd1_read_mbps: "實測 4K QD1 讀",
  measured_4k_qd1_write_mbps: "實測 4K QD1 寫",
  idle_power_w: "待機功耗",
  active_read_power_w: "讀取功耗",
  active_write_power_w: "寫入功耗",
  max_power_w: "峰值功耗",
  max_temp_c: "最高溫度",
  thermal_throttling: "溫控降速",
  warranty_years: "保固年限",
  tbw: "總寫入壽命 TBW",
  tbw_per_tb: "每 TB 耐久 (TBW/TB)",
  tw_distributor: "台灣代理／保固",
  known_firmware_issues: "已知韌體問題"
});

export const TIER2_FIELD_LABELS = Object.freeze({
  random_read_iops_k: "隨機讀取 IOPS (K)",
  random_write_iops_k: "隨機寫入 IOPS (K)",
  latency_read_us: "讀取延遲 (μs)",
  slc_cache_strategy: "SLC 快取策略",
  slc_cache_size_gb: "SLC 快取容量 (GB)",
  slc_write_speed_mbps: "快取內寫入速度",
  post_slc_avg_write_mbps: "緩外平均寫入",
  post_slc_min_write_mbps: "緩外最低寫入",
  full_drive_avg_write_mbps: "全碟平均寫入",
  recovery_time_s: "快取恢復時間 (s)",
  high_fill_perf_retention_pct: "高填充效能維持率 (%)",
  aspm_apst_support: "ASPM / APST 省電",
  energy_per_gb_j: "每 GB 能耗 (J/GB)"
});

export const GATE_LABELS = Object.freeze({
  pass: { text: "閘門通過", cls: "badge-pass" },
  pending_gate: { text: "待驗證閘門", cls: "badge-warn" },
  fail: { text: "不符閘門", cls: "badge-fail" }
});

export const STOCK_LABELS = Object.freeze({
  in_stock: { text: "現貨可購", cls: "badge-pass" },
  low_stock: { text: "少量現貨", cls: "badge-warn" },
  out_of_stock: { text: "缺貨 / 無現貨價", cls: "badge-fail" },
  preorder: { text: "預購中（不計價）", cls: "badge-warn" },
  unverified: { text: "庫存未驗證", cls: "badge-warn" },
  blocked: { text: "通路受限未抓", cls: "badge-fail" }
});

export const EVIDENCE_TYPE_LABELS = Object.freeze({
  official: "原廠規格",
  lab_review: "實驗室評測",
  teardown: "拆解實拍",
  retail_listing: "台灣通路報價",
  community: "社群回報",
  none: "尚無實測"
});

export const COMPAT_STATUS_LABELS = Object.freeze({
  compatible: { text: "相容穩定", cls: "badge-pass" },
  caution: { text: "需注意條件", cls: "badge-warn" },
  unknown: { text: "未知待測", cls: "badge-accent" },
  confirmed_incompatible: { text: "確認不相容", cls: "badge-fail" }
});

export const COMPAT_EVIDENCE_LABELS = Object.freeze({
  direct_test: "直接實測",
  multi_report: "多案例回報",
  theoretical: "理論推估",
  unknown: "未知",
  isolated_issue: "個別異常",
  confirmed_incompatible: "確認不相容"
});

export const CONTROVERSY_STATUS_LABELS = Object.freeze({
  verified_resolved: { text: "已查證釐清", cls: "badge-pass" },
  partially_confirmed: { text: "部分證實（有限制條件）", cls: "badge-warn" },
  disputed: { text: "仍有爭議", cls: "badge-red" },
  under_investigation: { text: "持續追蹤中", cls: "badge-accent" }
});

export function formatNtd(val) {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return "—";
  return `NT$${Math.round(Number(val)).toLocaleString("zh-TW")}`;
}

export function formatMetricValue(metric) {
  if (!metric || typeof metric !== "object") return "未知";
  if (metric.status === "unknown" || metric.value === null || metric.value === undefined) {
    if (Array.isArray(metric.range) && metric.range.length === 2) {
      return `${metric.range[0]}–${metric.range[1]} ${metric.unit || ""}`.trim();
    }
    return "未知";
  }
  const v = metric.value;
  let formatted;
  if (typeof v === "boolean") {
    formatted = v ? "是" : "否";
  } else if (typeof v === "number") {
    const unit = metric.unit && metric.unit !== "text" && metric.unit !== "enum" && metric.unit !== "boolean"
      ? ` ${metric.unit}`
      : "";
    formatted = `${Number.isInteger(v) ? v.toLocaleString("zh-TW") : v}${unit}`;
  } else {
    formatted = String(v);
  }
  if (metric.status === "conflicting" && Array.isArray(metric.range) && metric.range.length === 2) {
    return `${formatted} (差異 ${metric.range[0]}–${metric.range[1]})`;
  }
  return formatted;
}

export function formatTimeShort(iso) {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleString("zh-TW", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    });
  } catch {
    return String(iso);
  }
}
