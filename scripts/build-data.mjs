import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  INTERFACE_CAPS_MBPS,
  SCENARIO_A_WEIGHTS,
  SCENARIO_B_WEIGHTS,
  SCENARIO_C_WEIGHTS,
  computeAnchorComparison,
  rankScenario
} from "../assets/js/scoring.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ROOT = path.resolve(__dirname, "..");

function readJsonItems(dirPath) {
  if (!fs.existsSync(dirPath)) return [];
  const files = fs
    .readdirSync(dirPath)
    .filter((f) => f.endsWith(".json") && !f.startsWith("_"))
    .sort();
  return files.map((file) => {
    const fullPath = path.join(dirPath, file);
    const content = JSON.parse(fs.readFileSync(fullPath, "utf8"));
    return { file, fullPath, content };
  });
}

function buildScenarioCardSummary(rankedResult, products, scoreKey, label) {
  const evals = rankedResult.evaluations;
  const rankList =
    scoreKey === "hardware_fit" ? rankedResult.ranked_hardware_fit : rankedResult.ranked_purchase_value;

  if (rankList.length === 0) {
    return {
      title: label,
      status: "pending_verification",
      sku_id: null,
      awarded: false,
      summary: "目前尚無通過硬性閘門且具足夠資料的候選產品，待研究資料補齊後產生。",
      why_won: [],
      sensitivity_robustness: null,
      flip_conditions: rankedResult.flip_conditions,
      pre_purchase_checks: []
    };
  }

  const topSkuId = rankList[0];
  const topEval = evals.find((e) => e.sku_id === topSkuId);
  const topProduct = products.find((p) => p.sku_id === topSkuId);
  const awardInfo =
    scoreKey === "hardware_fit"
      ? topEval.award_eligibility.pure_hardware_best
      : topEval.award_eligibility.objective_winner;

  const breakdownEntries = Object.entries(topEval[scoreKey].breakdown || {})
    .filter(([, v]) => v.known)
    .sort((a, b) => b[1].score * b[1].weight - a[1].score * a[1].weight)
    .slice(0, 3)
    .map(([k, v]) => `${k}: ${v.score} 分（權重 ${v.weight}%，${v.detail}）`);

  const sens =
    scoreKey === "hardware_fit"
      ? topEval.ranking.hardware_fit_sensitivity
      : topEval.ranking.purchase_value_sensitivity;

  const checks = [];
  const bomRisk = topProduct?.tier1?.bom_swap_risk;
  if (bomRisk?.value && bomRisk.value !== "none") {
    checks.push(`換料風險（${bomRisk.value}）：${bomRisk.notes || "下單前核對料號與批號"}`);
  }
  const fw = topProduct?.tier1?.known_firmware_issues;
  if (fw?.value && fw.value !== "none") {
    checks.push(`韌體狀態（${fw.value}）：${fw.notes || "建議裝機後立即檢查並更新最新韌體"}`);
  }
  if (checks.length === 0) {
    checks.push("核對零售料號、台灣代理商貼紙與官方最新韌體版本。");
  }

  return {
    title: label,
    status: awardInfo.eligible ? "awarded" : "provisional_candidate",
    sku_id: topSkuId,
    awarded: awardInfo.eligible,
    status_label: awardInfo.status_label,
    statistical_tie: awardInfo.statistical_tie,
    score: topEval[scoreKey].renormalized,
    interval: topEval[scoreKey].interval,
    tier1_coverage_pct: topEval.tier1_coverage.coverage_pct,
    why_won: breakdownEntries,
    sensitivity_robustness: sens
      ? `±20% 權重擾動穩健勝率 ${sens.win_rate_pct}%（維持前 2 名率 ${sens.top2_rate_pct}%，最差名次 #${sens.worst_rank}）`
      : null,
    flip_conditions: rankedResult.flip_conditions,
    pre_purchase_checks: checks
  };
}

export function buildAllData(rootDir = DEFAULT_ROOT) {
  const itemsDir = path.join(rootDir, "data", "items");
  const outDir = path.join(rootDir, "data");
  fs.mkdirSync(outDir, { recursive: true });

  const nowIso = new Date().toISOString();

  // 1. Sources
  const sourceGroups = readJsonItems(path.join(itemsDir, "sources"));
  const sources = [];
  for (const g of sourceGroups) {
    for (const s of g.content.sources || []) {
      sources.push({ ...s, group_id: g.content.group_id });
    }
  }
  sources.sort((a, b) => a.source_id.localeCompare(b.source_id));

  // 2. Products
  const productItems = readJsonItems(path.join(itemsDir, "products"));
  const products = productItems.map((p) => p.content).sort((a, b) => a.sku_id.localeCompare(b.sku_id));

  // 3. Prices
  const priceFiles = readJsonItems(path.join(itemsDir, "prices"));
  const stores = [];
  const offers = [];
  for (const pf of priceFiles) {
    const { store_id, store_name, snapshot_date, access_status, access_notes, offers: storeOffers } = pf.content;
    stores.push({
      store_id,
      store_name,
      snapshot_date,
      access_status,
      access_notes: access_notes || "",
      offer_count: (storeOffers || []).length
    });
    for (const o of storeOffers || []) {
      offers.push({ ...o, store_id, store_name });
    }
  }
  const lowestSpotBySku = {};
  for (const o of offers) {
    if (
      o.is_valid_spot_price === true &&
      (o.stock_status === "in_stock" || o.stock_status === "low_stock") &&
      o.condition === "new_retail" &&
      typeof o.total_ntd === "number" &&
      o.total_ntd > 0
    ) {
      if (!lowestSpotBySku[o.sku_id] || o.total_ntd < lowestSpotBySku[o.sku_id].total_ntd) {
        lowestSpotBySku[o.sku_id] = o;
      }
    }
  }

  // 4. Enclosures
  const enclosureItems = readJsonItems(path.join(itemsDir, "enclosures"));
  const enclosures = enclosureItems.map((e) => e.content).sort((a, b) => a.enclosure_id.localeCompare(b.enclosure_id));

  // 5. Compatibility
  const compatItems = readJsonItems(path.join(itemsDir, "compatibility"));
  const compatibility = [];
  for (const ci of compatItems) {
    for (const entry of ci.content.entries || []) {
      compatibility.push({ ...entry, group_id: ci.content.group_id });
    }
  }
  compatibility.sort((a, b) => a.compat_id.localeCompare(b.compat_id));

  // 6. Controversies
  const controversyItems = readJsonItems(path.join(itemsDir, "controversies"));
  const controversies = controversyItems
    .map((c) => c.content)
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || a.controversy_id.localeCompare(b.controversy_id));

  // 7. Benchmarks & Anchor comparison
  const benchmarkRecords = [];
  for (const p of products) {
    for (const b of p.benchmarks || []) {
      benchmarkRecords.push({
        ...b,
        sku_id: p.sku_id,
        brand: p.brand,
        model: p.model,
        capacity_tb: p.capacity_tb
      });
    }
  }
  const anchorComparison = computeAnchorComparison(products, "crucial-t500-2tb");

  // 8. Recommendations via scoring.js
  const scenarioAX4 = rankScenario(products, "scenario_a", {
    prices: offers,
    compatibility,
    interfaceCapMbps: INTERFACE_CAPS_MBPS.gen3_x4
  });
  const scenarioAX2 = rankScenario(products, "scenario_a", {
    prices: offers,
    compatibility,
    interfaceCapMbps: INTERFACE_CAPS_MBPS.gen3_x2
  });

  const scenarioB10G = rankScenario(products, "scenario_b", {
    prices: offers,
    compatibility,
    interfaceCapMbps: INTERFACE_CAPS_MBPS.usb_10gbps
  });
  const scenarioB40G = rankScenario(products, "scenario_b", {
    prices: offers,
    compatibility,
    interfaceCapMbps: INTERFACE_CAPS_MBPS.usb4_40gbps
  });

  const scenarioB2tbProducts = products.filter((p) => p.capacity_tb === 2);
  const scenarioB4tbProducts = products.filter((p) => p.capacity_tb === 4);
  const scenarioB2tb = rankScenario(scenarioB2tbProducts, "scenario_b", {
    prices: offers,
    compatibility,
    interfaceCapMbps: INTERFACE_CAPS_MBPS.usb4_40gbps
  });
  const scenarioB4tb = rankScenario(scenarioB4tbProducts, "scenario_b", {
    prices: offers,
    compatibility,
    interfaceCapMbps: INTERFACE_CAPS_MBPS.usb4_40gbps
  });

  const scenarioC10G = rankScenario(products, "scenario_c", {
    prices: offers,
    compatibility,
    interfaceCapMbps: INTERFACE_CAPS_MBPS.usb_10gbps
  });
  const scenarioC40G = rankScenario(products, "scenario_c", {
    prices: offers,
    compatibility,
    interfaceCapMbps: INTERFACE_CAPS_MBPS.usb4_40gbps
  });
  const scenarioC2tb = rankScenario(scenarioB2tbProducts, "scenario_c", {
    prices: offers,
    compatibility,
    interfaceCapMbps: INTERFACE_CAPS_MBPS.usb4_40gbps
  });
  const scenarioC4tb = rankScenario(scenarioB4tbProducts, "scenario_c", {
    prices: offers,
    compatibility,
    interfaceCapMbps: INTERFACE_CAPS_MBPS.usb4_40gbps
  });

  const objectiveWinners = [];
  const collectAward = (ranked, scenarioKey, awardType, scoreKey) => {
    const rankList = scoreKey === "hardware_fit" ? ranked.ranked_hardware_fit : ranked.ranked_purchase_value;
    if (rankList.length === 0) return;
    const topEval = ranked.evaluations.find((e) => e.sku_id === rankList[0]);
    const eligibility =
      awardType === "pure_hardware_best"
        ? topEval.award_eligibility.pure_hardware_best
        : topEval.award_eligibility.objective_winner;
    if (eligibility.eligible) {
      const sens =
        scoreKey === "hardware_fit"
          ? topEval.ranking.hardware_fit_sensitivity
          : topEval.ranking.purchase_value_sensitivity;
      objectiveWinners.push({
        scenario: scenarioKey,
        award_type: awardType,
        sku_id: topEval.sku_id,
        hard_gate_status: topEval.hard_gate.status,
        tier1_coverage_pct: topEval.tier1_coverage.coverage_pct,
        has_valid_spot_price: topEval.spot_price.has_valid_spot_price,
        rank: 1,
        maintains_top2_in_sensitivity: Boolean(sens?.maintains_top2),
        win_rate_pct: sens?.win_rate_pct ?? null,
        statistical_tie: eligibility.statistical_tie
      });
    }
  };

  collectAward(scenarioAX4, "scenario_a", "objective_winner", "purchase_value");
  collectAward(scenarioAX4, "scenario_a", "pure_hardware_best", "hardware_fit");
  collectAward(scenarioB2tb, "scenario_b_2tb", "objective_winner", "purchase_value");
  collectAward(scenarioB4tb, "scenario_b_4tb", "objective_winner", "purchase_value");
  collectAward(scenarioC2tb, "scenario_c_2tb", "objective_winner", "purchase_value");
  collectAward(scenarioC4tb, "scenario_c_4tb", "objective_winner", "purchase_value");

  const recommendations = {
    generated_at: nowIso,
    anchor_sku_id: "crucial-t500-2tb",
    scenario_a: {
      weights: SCENARIO_A_WEIGHTS,
      interface_caps_mbps: {
        gen3_x4: INTERFACE_CAPS_MBPS.gen3_x4,
        gen3_x2: INTERFACE_CAPS_MBPS.gen3_x2
      },
      x4_ranking: scenarioAX4,
      x2_ranking: scenarioAX2,
      cards: {
        objective_winner: buildScenarioCardSummary(scenarioAX4, products, "purchase_value", "情境 A 主建議（客觀綜合勝出）"),
        pure_hardware_best: buildScenarioCardSummary(scenarioAX4, products, "hardware_fit", "情境 A 純硬體最優（豁免價格與缺貨）")
      }
    },
    scenario_b: {
      default_profile: "usb4_40gbps",
      weights: SCENARIO_B_WEIGHTS,
      bandwidth_profiles: {
        usb4_40gbps: { cap_mbps: INTERFACE_CAPS_MBPS.usb4_40gbps, ranking: scenarioB40G },
        usb_10gbps: { cap_mbps: INTERFACE_CAPS_MBPS.usb_10gbps, ranking: scenarioB10G }
      },
      cards: {
        overall_winner: buildScenarioCardSummary(scenarioB40G, products, "purchase_value", "情境 B 40Gbps 不分容量總建議（2TB/4TB）"),
        objective_winner_2tb: buildScenarioCardSummary(scenarioB2tb, products, "purchase_value", "情境 B 2TB 主建議（40Gbps USB4）"),
        capacity_value_4tb: buildScenarioCardSummary(scenarioB4tb, products, "purchase_value", "情境 B 4TB 大容量價值首選（40Gbps USB4）")
      }
    },
    scenario_c: {
      default_profile: "usb4_40gbps",
      weights: SCENARIO_C_WEIGHTS,
      bandwidth_profiles: {
        usb4_40gbps: { cap_mbps: INTERFACE_CAPS_MBPS.usb4_40gbps, ranking: scenarioC40G },
        usb_10gbps: { cap_mbps: INTERFACE_CAPS_MBPS.usb_10gbps, ranking: scenarioC10G }
      },
      cards: {
        overall_winner: buildScenarioCardSummary(scenarioC40G, products, "purchase_value", "情境 C 長期外接雜檔總建議（2TB/4TB）"),
        objective_winner_2tb: buildScenarioCardSummary(scenarioC2tb, products, "purchase_value", "情境 C 2TB 長期外接儲存首選"),
        capacity_value_4tb: buildScenarioCardSummary(scenarioC4tb, products, "purchase_value", "情境 C 4TB 長期外接儲存首選")
      }
    },
    objective_winners: objectiveWinners
  };

  const outputs = {
    "products.json": { generated_at: nowIso, count: products.length, products },
    "benchmarks.json": {
      generated_at: nowIso,
      count: benchmarkRecords.length,
      benchmarks: benchmarkRecords,
      anchor_comparison: anchorComparison
    },
    "prices.json": {
      generated_at: nowIso,
      store_count: stores.length,
      offer_count: offers.length,
      stores,
      offers,
      lowest_spot_by_sku: lowestSpotBySku
    },
    "enclosures.json": { generated_at: nowIso, count: enclosures.length, enclosures },
    "compatibility.json": { generated_at: nowIso, count: compatibility.length, entries: compatibility },
    "sources.json": { generated_at: nowIso, count: sources.length, sources },
    "controversies.json": { generated_at: nowIso, count: controversies.length, controversies },
    "recommendations.json": recommendations
  };

  for (const [filename, payload] of Object.entries(outputs)) {
    fs.writeFileSync(path.join(outDir, filename), JSON.stringify(payload, null, 2) + "\n", "utf8");
  }

  return outputs;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const outputs = buildAllData(DEFAULT_ROOT);
  console.log(
    `[build-data] Built ${outputs["products.json"].count} products, ` +
      `${outputs["sources.json"].count} sources, ` +
      `${outputs["prices.json"].offer_count} price offers, ` +
      `${outputs["enclosures.json"].count} enclosures, ` +
      `${outputs["compatibility.json"].count} compatibility entries, ` +
      `${outputs["controversies.json"].count} controversies, ` +
      `${outputs["recommendations.json"].objective_winners.length} objective winners.`
  );
}
