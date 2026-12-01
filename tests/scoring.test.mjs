import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  INTERFACE_CAPS_MBPS,
  SCENARIO_A_WEIGHTS,
  SCENARIO_C_WEIGHTS,
  computeAnchorComparison,
  computeTier1Coverage,
  evaluateHardGate,
  evaluateSku,
  rankScenario
} from "../assets/js/scoring.js";
import {
  calculateInterfaceBottleneck,
  estimateAiModelLoad,
  simulateSlcWrite
} from "../assets/js/calculators.js";
import { buildAllData } from "../scripts/build-data.mjs";
import { validateDataset } from "../scripts/validate-data.mjs";

function metric(value, unit = "text", status = "verified", sourceIds = ["src-test"]) {
  return {
    value,
    unit,
    status,
    range: null,
    evidence_type: status === "unknown" ? "none" : "lab_review",
    confidence: status === "unknown" ? "low" : "high",
    source_ids: status === "unknown" ? [] : sourceIds,
    condition: status === "unknown" ? "" : "Test fixture",
    notes: ""
  };
}

function makeSku(skuId, overrides = {}) {
  const baseTier1 = {
    pcie_gen: metric(4, "gen"),
    pcie_lanes: metric(4, "lanes"),
    nvme_version: metric("2.0", "text"),
    form_factor: metric("M.2 2280", "text"),
    thickness_mm: metric(2.3, "mm"),
    single_sided: metric(true, "boolean"),
    heatsink_included: metric(false, "boolean"),
    controller: metric("TestCtrl", "text"),
    nand_type: metric("TLC", "enum"),
    nand_detail: metric("232L TLC", "text"),
    dram_mb: metric(2048, "MB"),
    hmb_supported: metric(false, "boolean"),
    bom_swap_risk: metric("none", "enum"),
    official_seq_read_mbps: metric(7000, "MB/s"),
    official_seq_write_mbps: metric(6500, "MB/s"),
    measured_seq_read_mbps: metric(7100, "MB/s"),
    measured_seq_write_mbps: metric(6400, "MB/s"),
    measured_4k_qd1_read_mbps: metric(85, "MB/s"),
    measured_4k_qd1_write_mbps: metric(250, "MB/s"),
    idle_power_w: metric(0.2, "W"),
    active_read_power_w: metric(3.0, "W"),
    active_write_power_w: metric(3.4, "W"),
    max_power_w: metric(5.0, "W"),
    max_temp_c: metric(62, "C"),
    thermal_throttling: metric("none", "enum"),
    warranty_years: metric(5, "years"),
    tbw: metric(1200, "TBW"),
    tbw_per_tb: metric(600, "TBW/TB"),
    tw_distributor: metric("TestTW", "text"),
    known_firmware_issues: metric("none", "enum")
  };

  const baseTier2 = {
    random_read_iops_k: metric(1000, "KIOPS"),
    random_write_iops_k: metric(1200, "KIOPS"),
    latency_read_us: metric(40, "us"),
    slc_cache_strategy: metric("dynamic", "enum"),
    slc_cache_size_gb: metric(200, "GB"),
    slc_write_speed_mbps: metric(6000, "MB/s"),
    post_slc_avg_write_mbps: metric(1500, "MB/s"),
    post_slc_min_write_mbps: metric(1200, "MB/s"),
    full_drive_avg_write_mbps: metric(1800, "MB/s"),
    recovery_time_s: metric(30, "s"),
    high_fill_perf_retention_pct: metric(90, "%"),
    aspm_apst_support: metric("verified_good", "enum"),
    energy_per_gb_j: metric(1.5, "J/GB")
  };

  return {
    sku_id: skuId,
    model_id: skuId.replace(/-\dtb$/, ""),
    brand: "TestBrand",
    model: skuId.toUpperCase(),
    part_number: "TEST-PART",
    capacity_tb: overrides.capacity_tb ?? 2,
    capacity_gb: (overrides.capacity_tb ?? 2) * 1000,
    milestone: "M1",
    is_anchor: Boolean(overrides.is_anchor),
    last_verified: "2026-12-01",
    tier1: { ...baseTier1, ...(overrides.tier1 || {}) },
    tier2: { ...baseTier2, ...(overrides.tier2 || {}) },
    benchmarks: overrides.benchmarks || [],
    tags: [],
    notes: ""
  };
}

function makePrice(skuId, totalNtd, stockStatus = "in_stock", capacityTb = 2) {
  return {
    offer_id: `offer-${skuId}`,
    sku_id: skuId,
    store_id: "pchome-24h",
    store_name: "PChome 24h",
    url: "https://24h.pchome.com.tw/prod/test",
    checked_at: "2026-12-01T12:00:00Z",
    price_ntd: totalNtd,
    shipping_ntd: 0,
    total_ntd: totalNtd,
    capacity_tb: capacityTb,
    price_per_tb: totalNtd ? totalNtd / capacityTb : null,
    promo_notes: "",
    stock_status: stockStatus,
    condition: "new_retail",
    channel_type: "authorized_tw",
    warranty_info: "5 年保固",
    source_ids: ["src-test"],
    is_valid_spot_price: stockStatus === "in_stock" || stockStatus === "low_stock"
  };
}

describe("Hard Gate Filter (3-state: pass | fail | pending_gate)", () => {
  it("marks unknown single_sided as pending_gate instead of defaulting to pass", () => {
    const sku = makeSku("unknown-ss-2tb", {
      tier1: { single_sided: metric(null, "boolean", "unknown") }
    });
    const gate = evaluateHardGate(sku, "scenario_a");
    assert.equal(gate.status, "pending_gate");
    assert.ok(gate.reasons.some((r) => r.includes("單面顆粒")));
  });

  it("fails Scenario A when double-sided, thick heatsink, or 4TB", () => {
    const doubleSided = makeSku("ds-2tb", { tier1: { single_sided: metric(false, "boolean") } });
    const heatsink = makeSku("hs-2tb", { tier1: { heatsink_included: metric(true, "boolean") } });
    const fourTb = makeSku("ss-4tb", { capacity_tb: 4 });

    assert.equal(evaluateHardGate(doubleSided, "scenario_a").status, "fail");
    assert.equal(evaluateHardGate(heatsink, "scenario_a").status, "fail");
    assert.equal(evaluateHardGate(fourTb, "scenario_a").status, "fail");
  });

  it("checks enclosure-specific confirmed_incompatible in Scenario B", () => {
    const sku = makeSku("t500-2tb");
    const compat = [
      {
        compat_id: "c1",
        sku_id: "t500-2tb",
        target_context: "mac_enclosure",
        enclosure_id: "ugreen-asm2362",
        overall_status: "confirmed_incompatible",
        evidence_level: "confirmed_incompatible"
      },
      {
        compat_id: "c2",
        sku_id: "t500-2tb",
        target_context: "mac_enclosure",
        enclosure_id: "ugreen-cm400",
        overall_status: "compatible",
        evidence_level: "direct_test"
      }
    ];
    assert.equal(
      evaluateHardGate(sku, "scenario_b", { compatibility: compat, enclosureId: "ugreen-asm2362" }).status,
      "fail"
    );
    assert.equal(
      evaluateHardGate(sku, "scenario_b", { compatibility: compat, enclosureId: "ugreen-cm400" }).status,
      "pass"
    );
  });
});

describe("Dual Scores, Interface Speed Cap, and Unknown Handling", () => {
  it("keeps hardwareFitScore intact when out of stock while withholding purchaseValueScore", () => {
    const sku = makeSku("oos-2tb");
    const oosPrice = makePrice("oos-2tb", 5000, "out_of_stock");
    const ev = evaluateSku(sku, "scenario_a", { prices: [oosPrice] });

    assert.equal(ev.spot_price.has_valid_spot_price, false);
    assert.ok(typeof ev.hardware_fit.renormalized === "number" && ev.hardware_fit.renormalized > 50);
    assert.equal(ev.purchase_value.renormalized, null);

    // Manual price override enables purchaseValueScore immediately
    const evManual = evaluateSku(sku, "scenario_a", {
      prices: [oosPrice],
      manualPriceOverrides: { "oos-2tb": 5500 }
    });
    assert.equal(evManual.spot_price.has_valid_spot_price, true);
    assert.equal(evManual.spot_price.total_ntd, 5500);
    assert.ok(typeof evManual.purchase_value.renormalized === "number");
  });

  it("caps excess sequential speed at interface cap (Anti-Overpay Cap)", () => {
    const fast7400 = makeSku("fast-2tb", {
      tier1: {
        measured_seq_read_mbps: metric(7400, "MB/s"),
        measured_seq_write_mbps: metric(7000, "MB/s")
      }
    });
    const moderate3500 = makeSku("mod-2tb", {
      tier1: {
        measured_seq_read_mbps: metric(3500, "MB/s"),
        measured_seq_write_mbps: metric(3500, "MB/s")
      }
    });

    const evFast = evaluateSku(fast7400, "scenario_a", { interfaceCapMbps: INTERFACE_CAPS_MBPS.gen3_x2 });
    const evMod = evaluateSku(moderate3500, "scenario_a", { interfaceCapMbps: INTERFACE_CAPS_MBPS.gen3_x2 });
    assert.equal(evFast.criteria.gen3_perf.score, evMod.criteria.gen3_perf.score);
    assert.equal(evFast.criteria.gen3_perf.capped_read_mbps, 1700);
  });

  it("renormalizes known criteria and computes Conservative(25)/Optimistic(85) intervals", () => {
    const partialSku = makeSku("partial-2tb", {
      tier1: {
        idle_power_w: metric(null, "W", "unknown"),
        active_read_power_w: metric(null, "W", "unknown"),
        active_write_power_w: metric(null, "W", "unknown"),
        max_power_w: metric(null, "W", "unknown")
      }
    });
    const ev = evaluateSku(partialSku, "scenario_a", { prices: [makePrice("partial-2tb", 6000)] });

    // Power weight is 25 out of 100 in Scenario A -> coverage should be 75%
    assert.equal(ev.purchase_value.coverage_pct, 75);
    assert.ok(ev.purchase_value.renormalized > 0);
    const [cons, opt] = ev.purchase_value.interval;
    assert.ok(cons < ev.purchase_value.renormalized);
    assert.ok(opt > ev.purchase_value.renormalized || Math.abs(opt - ev.purchase_value.renormalized) <= 10);
    // Exact check: opt - cons === 0.25 * (85 - 25) = 15.0
    assert.ok(Math.abs(opt - cons - 15) <= 0.2);
  });
});

describe("Objective Winner 4 Award Thresholds & Sensitivity", () => {
  it("withholds Objective Winner badge when Tier 1 coverage < 80%", () => {
    const lowCov = makeSku("lowcov-2tb", {
      tier1: {
        pcie_lanes: metric(null, "lanes", "unknown"),
        single_sided: metric(true, "boolean"),
        heatsink_included: metric(false, "boolean"),
        controller: metric(null, "text", "unknown"),
        nand_type: metric(null, "enum", "unknown"),
        dram_mb: metric(null, "MB", "unknown"),
        bom_swap_risk: metric(null, "enum", "unknown"),
        measured_seq_read_mbps: metric(null, "MB/s", "unknown"),
        measured_seq_write_mbps: metric(null, "MB/s", "unknown"),
        idle_power_w: metric(null, "W", "unknown"),
        active_read_power_w: metric(null, "W", "unknown"),
        max_temp_c: metric(null, "C", "unknown"),
        thermal_throttling: metric(null, "enum", "unknown")
      }
    });
    const cov = computeTier1Coverage(lowCov);
    assert.ok(cov.coverage_pct < 80);

    const ranked = rankScenario([lowCov], "scenario_a", {
      prices: [makePrice("lowcov-2tb", 5000)]
    });
    const ev = ranked.evaluations[0];
    assert.equal(ev.award_eligibility.objective_winner.eligible, false);
    assert.equal(ev.award_eligibility.objective_winner.status_label, "高潛力候選（待補驗證）");
  });

  it("awards Objective Winner when all 4 thresholds pass and computes flip conditions", () => {
    const winner = makeSku("winner-2tb", {
      tier1: {
        idle_power_w: metric(0.08, "W"),
        active_read_power_w: metric(2.2, "W"),
        active_write_power_w: metric(2.4, "W"),
        max_temp_c: metric(54, "C"),
        dram_mb: metric(2048, "MB"),
        nand_type: metric("TLC", "enum")
      }
    });
    const runnerUp = makeSku("runner-2tb", {
      tier1: {
        idle_power_w: metric(0.14, "W"),
        active_read_power_w: metric(2.6, "W"),
        active_write_power_w: metric(2.9, "W"),
        max_temp_c: metric(58, "C"),
        dram_mb: metric(2048, "MB"),
        nand_type: metric("TLC", "enum")
      }
    });

    const ranked = rankScenario([winner, runnerUp], "scenario_a", {
      prices: [makePrice("winner-2tb", 6500), makePrice("runner-2tb", 11500)]
    });

    const winEval = ranked.evaluations.find((e) => e.sku_id === "winner-2tb");
    assert.equal(winEval.award_eligibility.objective_winner.eligible, true);
    assert.equal(winEval.ranking.purchase_value_sensitivity.win_rate_pct, 100);
    assert.equal(winEval.ranking.purchase_value_sensitivity.maintains_top2, true);
    assert.ok(ranked.flip_conditions.some((msg) => msg.includes("NT$")));

    // Verify manual price override at NT$5000 actually flips runner-2tb to #1
    const flipped = rankScenario([winner, runnerUp], "scenario_a", {
      prices: [makePrice("winner-2tb", 6500), makePrice("runner-2tb", 11500)],
      manualPriceOverrides: { "runner-2tb": 5000 }
    });
    assert.equal(flipped.ranked_purchase_value[0], "runner-2tb");
  });

  it("compares T500 anchor ONLY within matching test platform", () => {
    const anchor = makeSku("crucial-t500-2tb", {
      is_anchor: true,
      benchmarks: [
        {
          benchmark_id: "b1",
          platform: "techpowerup-x570",
          condition: "Empty",
          source_ids: ["src-test"],
          metrics: { seq_read_mbps: 7000, active_read_power_w: 3.5 }
        }
      ]
    });
    const samePlat = makeSku("other-2tb", {
      benchmarks: [
        {
          benchmark_id: "b2",
          platform: "techpowerup-x570",
          condition: "Empty",
          source_ids: ["src-test"],
          metrics: { seq_read_mbps: 3500, active_read_power_w: 2.8 }
        },
        {
          benchmark_id: "b3",
          platform: "tomshardware-z790",
          condition: "Empty",
          source_ids: ["src-test"],
          metrics: { seq_read_mbps: 7200 }
        }
      ]
    });

    const cmp = computeAnchorComparison([anchor, samePlat], "crucial-t500-2tb");
    const otherComparisons = cmp.comparisons.filter((c) => c.sku_id === "other-2tb");
    assert.equal(otherComparisons.length, 1);
    assert.equal(otherComparisons[0].platform, "techpowerup-x570");
    assert.equal(otherComparisons[0].metrics.seq_read_mbps.pct_of_anchor, 50);
    assert.equal(otherComparisons[0].metrics.active_read_power_w.pct_of_anchor, 80);
  });
});

describe("Engineering Calculators", () => {
  it("calculates interface bottlenecks and Mac USB 3.2 Gen 2x2 downgrade", () => {
    const usb10 = calculateInterfaceBottleneck({ presetId: "usb_10gbps", ssdSpeedMBps: 7400 });
    assert.equal(usb10.effectiveCapMBps, 1000);
    assert.equal(usb10.bottleneckedSpeedMBps, 1000);
    assert.equal(usb10.bottleneckSource, "interface");

    const mac20 = calculateInterfaceBottleneck({
      presetId: "usb_20gbps",
      ssdSpeedMBps: 7400,
      isMacHost: true
    });
    assert.equal(mac20.effectiveCapMBps, 1000);
    assert.equal(mac20.bottleneckedSpeedMBps, 1000);

    const custom = calculateInterfaceBottleneck({
      presetId: "custom",
      customEffectiveMBps: 2400,
      ssdSpeedMBps: 2100
    });
    assert.equal(custom.bottleneckedSpeedMBps, 2100);
    assert.equal(custom.bottleneckSource, "ssd");
  });

  it("estimates AI model pure disk read time and separates init/mmap/page-cache", () => {
    const est = estimateAiModelLoad({
      modelSizeGB: 100,
      ssdReadMBps: 7000,
      interfaceCapMBps: 1000,
      systemFreeRamGB: 48
    });
    assert.equal(est.effectiveReadMBps, 1000);
    assert.equal(est.pureDiskReadSeconds, 100);
    assert.equal(est.phases.model_init_and_mmap.included_in_seconds, false);
    assert.equal(est.fitsInOsPageCache, false);

    assert.throws(() => estimateAiModelLoad({ modelSizeGB: 2 }), /between 5 and 1000/);
  });

  it("simulates SLC write exhaustion and source bottleneck", () => {
    const sim = simulateSlcWrite({
      driveCapacityGB: 2000,
      usedPercent: 50,
      writeSizeGB: 250,
      slcCacheMaxGB: 300,
      slcStrategy: "dynamic",
      nandType: "TLC",
      inCacheWriteMBps: 6000,
      postCacheWriteMBps: 1000,
      sourceCapMBps: Infinity
    });
    // 50% used -> 1000GB free, dynamic cache = 300 * 0.5 = 150GB (< 1000/3)
    assert.equal(sim.effectiveSlcCacheGB, 150);
    assert.equal(sim.inCacheWrittenGB, 150);
    assert.equal(sim.postCacheWrittenGB, 100);
    assert.equal(sim.cacheExhausted, true);
    // 150*1000/6000 = 25s; 100*1000/1000 = 100s -> total 125s -> avg 2000 MB/s
    assert.equal(sim.totalTimeSec, 125);
    assert.equal(sim.avgWriteMBps, 2000);
    assert.ok(sim.disclaimer.includes("簡化模擬"));
  });
});

describe("Build & Validation Pipeline Integrity", () => {
  it("rejects orphan source_ids and numeric string contamination in temp dataset", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ssd-obs-test-"));
    for (const sub of ["products", "prices", "enclosures", "compatibility", "controversies", "sources"]) {
      fs.mkdirSync(path.join(tmpDir, "data", "items", sub), { recursive: true });
    }
    fs.writeFileSync(
      path.join(tmpDir, "data", "items", "sources", "test-sources.json"),
      JSON.stringify({
        group_id: "test-sources",
        sources: [
          {
            source_id: "src-test",
            title: "Test Source",
            publisher: "Lab",
            url: "https://example.com/review",
            published_date: "2026-12-01",
            accessed_date: "2026-12-01",
            applicable_capacities_tb: [2],
            applicable_skus: ["bad-2tb"],
            test_conditions: "Test",
            revision_firmware: null,
            evidence_type: "lab_review",
            credibility: "high",
            notes: ""
          }
        ]
      })
    );

    const badSku = makeSku("bad-2tb", {
      tier1: {
        measured_seq_read_mbps: metric("~7000 MB/s", "MB/s", "verified", ["src-missing"])
      }
    });
    fs.writeFileSync(path.join(tmpDir, "data", "items", "products", "bad-2tb.json"), JSON.stringify(badSku));

    buildAllData(tmpDir);
    const validation = validateDataset(tmpDir);
    assert.equal(validation.ok, false);
    assert.ok(validation.errors.some((e) => e.includes("Numeric field contamination")));
    assert.ok(validation.errors.some((e) => e.includes('Orphan source_id "src-missing"')));

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
});

describe("Scenario C: Long-Term External Miscellaneous Storage Mode", () => {
  it("defines exact Scenario C default weights summing to 100", () => {
    const sum = Object.values(SCENARIO_C_WEIGHTS).reduce((a, b) => a + b, 0);
    assert.equal(sum, 100);
    assert.deepEqual(SCENARIO_C_WEIGHTS, {
      compatibility: 40,
      price_capacity: 30,
      warranty: 9,
      power_thermal: 8,
      tlc: 6,
      read_perf: 3,
      dram: 3,
      sustained_write: 1
    });
  });

  it("withholds compatibility score and Objective Winner when only theoretical evidence exists", () => {
    const theoSku = makeSku("theo-only-2tb");
    const theoCompat = [
      {
        compat_id: "c-theo",
        sku_id: "theo-only-2tb",
        target_context: "mac_enclosure",
        enclosure_id: "ugreen-cm850",
        evidence_level: "theoretical",
        overall_status: "compatible",
        details: { sleep_wake: "理論相容", disconnect_reset: "未實測" }
      }
    ];
    const ranked = rankScenario([theoSku], "scenario_c", {
      prices: [makePrice("theo-only-2tb", 7000)],
      compatibility: theoCompat
    });
    const ev = ranked.evaluations[0];
    assert.equal(ev.criteria.compatibility.known, false);
    assert.equal(ev.criteria.compatibility.evidence_status, "no_direct_evidence");
    assert.equal(ev.award_eligibility.objective_winner.eligible, false);
    assert.equal(ev.award_eligibility.objective_winner.conditions.direct_compat_evidence, false);
  });

  it("never infers compatibility or failure rate from DRAM, TLC, TBW, or peak stress temp", () => {
    const skuA = makeSku("no-bias-a-2tb", {
      tier1: {
        dram_mb: metric(0, "MB"),
        nand_type: metric("QLC", "enum"),
        tbw_per_tb: metric(200, "TBW/TB"),
        max_temp_c: metric(95, "C")
      }
    });
    const skuB = makeSku("no-bias-b-2tb", {
      tier1: {
        dram_mb: metric(2048, "MB"),
        nand_type: metric("TLC", "enum"),
        tbw_per_tb: metric(600, "TBW/TB"),
        max_temp_c: metric(50, "C")
      }
    });
    const compat = [
      {
        compat_id: "c-emp-a",
        sku_id: "no-bias-a-2tb",
        target_context: "mac_enclosure",
        enclosure_id: "ugreen-cm850",
        evidence_level: "direct_test",
        overall_status: "compatible",
        details: { sleep_wake: "正常", disconnect_reset: "穩定", idle_behavior: "正常" }
      },
      {
        compat_id: "c-emp-b",
        sku_id: "no-bias-b-2tb",
        target_context: "mac_enclosure",
        enclosure_id: "ugreen-cm850",
        evidence_level: "direct_test",
        overall_status: "compatible",
        details: { sleep_wake: "正常", disconnect_reset: "穩定", idle_behavior: "正常" }
      }
    ];
    const evA = evaluateSku(skuA, "scenario_c", { prices: [makePrice("no-bias-a-2tb", 8000)], compatibility: compat });
    const evB = evaluateSku(skuB, "scenario_c", { prices: [makePrice("no-bias-b-2tb", 8000)], compatibility: compat });
    assert.equal(evA.criteria.compatibility.score, evB.criteria.compatibility.score);
  });

  it("prioritizes idle/throttling in power_thermal and flags high peak bus power > 7.5W", () => {
    const highPeak = makeSku("high-peak-2tb", {
      tier1: {
        idle_power_w: metric(0.06, "W"),
        active_read_power_w: metric(2.5, "W"),
        max_power_w: metric(9.8, "W"),
        max_temp_c: metric(62, "C"),
        thermal_throttling: metric("none", "enum")
      }
    });
    const ev = evaluateSku(highPeak, "scenario_c", { prices: [makePrice("high-peak-2tb", 9000)] });
    assert.equal(ev.criteria.power_thermal.known, true);
    assert.ok(ev.criteria.power_thermal.detail.includes("留意 USB 供電上限"));
    assert.ok(ev.criteria.power_thermal.detail.includes("壓測峰值 62°C 僅作次要參考"));
  });
});
