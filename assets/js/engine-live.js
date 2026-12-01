/**
 * SSD Observatory — Live Browser Scoring & Decision Card Synthesizer
 * Recomputes Scenario A / B rankings, Hard Gates, sensitivity win-rates,
 * flip conditions, and 4-pillar recommendation cards live from custom weights & manual prices.
 */

import {
  AWARD_THRESHOLD_TIER1_COVERAGE,
  INTERFACE_CAPS_MBPS,
  computeAnchorComparison,
  getMetric,
  rankScenario
} from "./scoring.js";
import { CRITERIA_LABELS, formatNtd } from "./i18n.js";

function buildWhyWon(ev, scoreKey, anchorEval, anchorProduct, product) {
  const breakdown = ev?.[scoreKey]?.breakdown || {};
  const top3 = Object.entries(breakdown)
    .filter(([, v]) => v.known)
    .sort((a, b) => b[1].score * b[1].weight - a[1].score * a[1].weight)
    .slice(0, 3)
    .map(([k, v]) => `${CRITERIA_LABELS[k] || k}：${v.score} 分（權重 ${v.weight}%，${v.detail}）`);

  if (anchorEval && ev.sku_id !== anchorEval.sku_id) {
    const anchScore = anchorEval?.[scoreKey]?.renormalized;
    const candScore = ev?.[scoreKey]?.renormalized;
    if (typeof anchScore === "number" && typeof candScore === "number") {
      const diff = Math.round((candScore - anchScore) * 10) / 10;
      const diffTxt = diff >= 0 ? `領先 T500 錨點 +${diff} 分` : `落後 T500 錨點 ${diff} 分`;
      const anchPrice = anchorEval.spot_price?.total_ntd;
      const candPrice = ev.spot_price?.total_ntd;
      const priceDiff =
        anchPrice && candPrice
          ? `；現貨價差 ${candPrice <= anchPrice ? "省 " + formatNtd(anchPrice - candPrice) : "貴 " + formatNtd(candPrice - anchPrice)}`
          : "";
      top3.push(`對比 ${anchorProduct?.brand || "Crucial"} ${anchorProduct?.model || "T500"} 錨點：${diffTxt}${priceDiff}`);
    }
  } else if (ev.sku_id === anchorEval?.sku_id) {
    top3.push("此款即為目前設定的基準錨點款。");
  }
  return top3;
}

function buildPrePurchaseChecks(product, scenarioKey) {
  const checks = [];
  const bom = getMetric(product, "tier1", "bom_swap_risk");
  if (bom.known && bom.value !== "none") {
    checks.push(`換料風險（${bom.value}）：${bom.obj?.notes || "下單前核對料號、批號與零售包裝規格。"}`);
  }
  const fw = getMetric(product, "tier1", "known_firmware_issues");
  if (fw.known && fw.value !== "none") {
    checks.push(`韌體狀態（${fw.value}）：${fw.obj?.notes || "裝機後立即透過原廠工具升級最新韌體。"}`);
  }
  const dist = getMetric(product, "tier1", "tw_distributor");
  if (dist.known) {
    checks.push(`台灣代理與保固：${dist.value}`);
  }
  if (scenarioKey === "scenario_b") {
    const ss = getMetric(product, "tier1", "single_sided");
    if (ss.known && ss.value === false) {
      checks.push("雙面顆粒（約 3.5mm）：裝入超薄 USB4 外接盒（如 CM642）時請確認背面導熱墊厚度避免壓迫。");
    }
  }
  if (checks.length === 0) {
    checks.push("核對零售封條、台灣代理商保固貼紙並確認最新韌體。");
  }
  return checks;
}

function makeDecisionCard({
  kicker,
  title,
  ev,
  products,
  scoreKey,
  anchorEval,
  anchorProduct,
  flipConditions,
  scenarioKey,
  customNote = ""
}) {
  if (!ev) {
    return {
      kicker,
      title,
      sku_id: null,
      awarded: false,
      status_badge: "待補驗證",
      status_cls: "badge-warn",
      score: null,
      interval: null,
      tier1_coverage_pct: 0,
      why_won: ["目前篩選條件或庫存下無符合候選產品。"],
      sensitivity_robustness: "無法計算（無符合候選）。",
      flip_conditions: flipConditions || [],
      pre_purchase_checks: ["可切換 Hard Gate 檢視「待驗證閘門」款或輸入手動報價。"],
      custom_note: customNote
    };
  }

  const product = products.find((p) => p.sku_id === ev.sku_id);
  const awardInfo =
    scoreKey === "hardware_fit"
      ? ev.award_eligibility.pure_hardware_best
      : ev.award_eligibility.objective_winner;
  const sens =
    scoreKey === "hardware_fit"
      ? ev.ranking.hardware_fit_sensitivity
      : ev.ranking.purchase_value_sensitivity;

  const isVerifiedEnough = ev.tier1_coverage.coverage_pct >= AWARD_THRESHOLD_TIER1_COVERAGE;
  const hasDirectCompat = scenarioKey !== "scenario_c" || ev.criteria?.compatibility?.known === true;
  let statusBadge = awardInfo.status_label;
  let statusCls = awardInfo.eligible ? "badge-pass" : "badge-warn";
  if (scenarioKey === "scenario_c" && !hasDirectCompat && ev.hard_gate.status === "pass") {
    statusBadge = "缺直接相容實證";
    statusCls = "badge-warn";
  } else if (!awardInfo.eligible && !isVerifiedEnough && ev.hard_gate.status === "pass") {
    statusBadge = "高潛力候選（待補驗證）";
    statusCls = "badge-warn";
  } else if (awardInfo.eligible) {
    statusCls = "badge-pass";
  } else if (ev.hard_gate.status === "fail") {
    statusBadge = "不符閘門";
    statusCls = "badge-fail";
  }

  return {
    kicker,
    title,
    sku_id: ev.sku_id,
    brand: ev.brand,
    model: ev.model,
    capacity_tb: ev.capacity_tb,
    spot_price: ev.spot_price,
    awarded: awardInfo.eligible,
    is_provisional: !awardInfo.eligible && ev.hard_gate.status === "pass",
    status_badge: statusBadge,
    status_cls: statusCls,
    score: ev[scoreKey].renormalized,
    interval: ev[scoreKey].interval,
    tier1_coverage_pct: ev.tier1_coverage.coverage_pct,
    why_won: buildWhyWon(ev, scoreKey, anchorEval, anchorProduct, product),
    sensitivity_robustness: sens
      ? `±20% 權重擾動：第 1 名勝率 ${sens.win_rate_pct}%｜維持前 2 名率 ${sens.top2_rate_pct}%｜名次區間 #${sens.best_rank}–#${sens.worst_rank}`
      : "未納入主敏感度序列（如次選或替代款，請見完整評分表）。",
    flip_conditions: flipConditions || [],
    pre_purchase_checks: buildPrePurchaseChecks(product, scenarioKey),
    custom_note: customNote
  };
}

export function computeLiveDashboard(data, state) {
  const { products, prices, compatibility, enclosures } = data;
  const offers = prices.offers || [];
  const manual = state.manualPriceOverrides || {};
  const anchorProduct = products.find((p) => p.sku_id === state.anchorSkuId) || products.find((p) => p.sku_id === "crucial-t500-2tb");

  const rankedAX4 = rankScenario(products, "scenario_a", {
    prices: offers,
    compatibility,
    manualPriceOverrides: manual,
    customWeights: state.weightsA,
    interfaceCapMbps: INTERFACE_CAPS_MBPS.gen3_x4
  });

  const rankedAX2 = rankScenario(products, "scenario_a", {
    prices: offers,
    compatibility,
    manualPriceOverrides: manual,
    customWeights: state.weightsA,
    interfaceCapMbps: INTERFACE_CAPS_MBPS.gen3_x2
  });

  const rankedAActive = state.scenarioALanes === "gen3_x2" ? rankedAX2 : rankedAX4;

  const activeBProfileCap =
    state.scenarioBProfile === "usb4_40gbps"
      ? INTERFACE_CAPS_MBPS.usb4_40gbps
      : INTERFACE_CAPS_MBPS.usb_10gbps;

  const rankedB10G = rankScenario(products, "scenario_b", {
    prices: offers,
    compatibility,
    manualPriceOverrides: manual,
    customWeights: state.weightsB,
    interfaceCapMbps: INTERFACE_CAPS_MBPS.usb_10gbps,
    enclosureId: state.scenarioBEnclosure || null
  });

  const rankedB40G = rankScenario(products, "scenario_b", {
    prices: offers,
    compatibility,
    manualPriceOverrides: manual,
    customWeights: state.weightsB,
    interfaceCapMbps: INTERFACE_CAPS_MBPS.usb4_40gbps,
    enclosureId: state.scenarioBEnclosure || null
  });

  const rankedBActive = state.scenarioBProfile === "usb4_40gbps" ? rankedB40G : rankedB10G;

  const products2tb = products.filter((p) => p.capacity_tb === 2);
  const products4tb = products.filter((p) => p.capacity_tb === 4);

  const rankedB2tb = rankScenario(products2tb, "scenario_b", {
    prices: offers,
    compatibility,
    manualPriceOverrides: manual,
    customWeights: state.weightsB,
    interfaceCapMbps: activeBProfileCap,
    enclosureId: state.scenarioBEnclosure || null
  });

  const rankedB4tb = rankScenario(products4tb, "scenario_b", {
    prices: offers,
    compatibility,
    manualPriceOverrides: manual,
    customWeights: state.weightsB,
    interfaceCapMbps: activeBProfileCap,
    enclosureId: state.scenarioBEnclosure || null
  });

  // Scenario C: Long-Term External Miscellaneous Storage Mode
  const activeCProfileCap =
    state.scenarioCProfile === "usb_10gbps"
      ? INTERFACE_CAPS_MBPS.usb_10gbps
      : INTERFACE_CAPS_MBPS.usb4_40gbps;

  const rankedC10G = rankScenario(products, "scenario_c", {
    prices: offers,
    compatibility,
    manualPriceOverrides: manual,
    customWeights: state.weightsC,
    interfaceCapMbps: INTERFACE_CAPS_MBPS.usb_10gbps,
    enclosureId: state.scenarioCEnclosure || null
  });

  const rankedC40G = rankScenario(products, "scenario_c", {
    prices: offers,
    compatibility,
    manualPriceOverrides: manual,
    customWeights: state.weightsC,
    interfaceCapMbps: INTERFACE_CAPS_MBPS.usb4_40gbps,
    enclosureId: state.scenarioCEnclosure || null
  });

  const rankedCActive = state.scenarioCProfile === "usb_10gbps" ? rankedC10G : rankedC40G;

  const rankedC2tb = rankScenario(products2tb, "scenario_c", {
    prices: offers,
    compatibility,
    manualPriceOverrides: manual,
    customWeights: state.weightsC,
    interfaceCapMbps: activeCProfileCap,
    enclosureId: state.scenarioCEnclosure || null
  });

  const rankedC4tb = rankScenario(products4tb, "scenario_c", {
    prices: offers,
    compatibility,
    manualPriceOverrides: manual,
    customWeights: state.weightsC,
    interfaceCapMbps: activeCProfileCap,
    enclosureId: state.scenarioCEnclosure || null
  });

  const anchorEvalA = rankedAActive.evaluations.find((e) => e.sku_id === anchorProduct?.sku_id);
  const anchorEvalB = rankedBActive.evaluations.find((e) => e.sku_id === anchorProduct?.sku_id);
  const anchorEvalC = rankedCActive.evaluations.find((e) => e.sku_id === anchorProduct?.sku_id);

  // Scenario A 4 Cards
  const aPvTopId = rankedAActive.ranked_purchase_value[0];
  const aPvTopEval = rankedAActive.evaluations.find((e) => e.sku_id === aPvTopId);
  const aVerifiedTopEval = rankedAActive.ranked_purchase_value
    .map((id) => rankedAActive.evaluations.find((e) => e.sku_id === id))
    .find((e) => e && e.tier1_coverage.coverage_pct >= AWARD_THRESHOLD_TIER1_COVERAGE);

  const aHwTopId = rankedAActive.ranked_hardware_fit[0];
  const aHwTopEval = rankedAActive.evaluations.find((e) => e.sku_id === aHwTopId);

  // Budget / value runner-up: best NTD/TB among passing + valid spot price (preferring >=80% or <= NT$10,000)
  const aPassingPriced = rankedAActive.ranked_purchase_value.map((id) =>
    rankedAActive.evaluations.find((e) => e.sku_id === id)
  );
  const aBudgetEval =
    [...aPassingPriced]
      .filter((e) => e.sku_id !== aPvTopId)
      .sort((a, b) => (a.spot_price.total_ntd || 999999) - (b.spot_price.total_ntd || 999999))[0] ||
    aPassingPriced[1];

  // Low BOM-swap risk / alternative when OOS or avoiding multi-BOM
  const aStableAltEval =
    aPassingPriced.find((e) => {
      const p = products.find((x) => x.sku_id === e.sku_id);
      const risk = getMetric(p, "tier1", "bom_swap_risk")?.value;
      return e.sku_id !== aPvTopId && (risk === "none" || risk === "low") && e.tier1_coverage.coverage_pct >= 80;
    }) || aVerifiedTopEval;

  const cardsA = {
    primary: makeDecisionCard({
      kicker: `情境 A 主榜 #1（${state.scenarioALanes === "gen3_x2" ? "Gen3 x2" : "Gen3 x4"}）`,
      title:
        aPvTopEval && aPvTopEval.tier1_coverage.coverage_pct < AWARD_THRESHOLD_TIER1_COVERAGE
          ? "高潛力候選（待補驗證，暫居第 1）"
          : "客觀綜合勝出（主建議）",
      ev: aPvTopEval,
      products,
      scoreKey: "purchase_value",
      anchorEval: anchorEvalA,
      anchorProduct,
      flipConditions: rankedAActive.flip_conditions,
      scenarioKey: "scenario_a",
      customNote:
        aPvTopEval && aPvTopEval.tier1_coverage.coverage_pct < AWARD_THRESHOLD_TIER1_COVERAGE
          ? `注意：${aPvTopEval.brand} ${aPvTopEval.model} 帳面總分第 1，但 Tier 1 覆蓋率僅 ${aPvTopEval.tier1_coverage.coverage_pct}%（未達 80% 授獎門檻），故僅標示為「高潛力候選（待補驗證）」。`
          : ""
    }),
    verifiedTop:
      aPvTopEval && aVerifiedTopEval && aPvTopEval.sku_id !== aVerifiedTopEval.sku_id
        ? makeDecisionCard({
            kicker: "情境 A · 已完整驗證（Tier1 ≥ 80%）最高候選",
            title: "完整驗證組領先者（可直接安心採購）",
            ev: aVerifiedTopEval,
            products,
            scoreKey: "purchase_value",
            anchorEval: anchorEvalA,
            anchorProduct,
            flipConditions: rankedAActive.flip_conditions,
            scenarioKey: "scenario_a",
            customNote: `Tier 1 資料覆蓋率達 ${aVerifiedTopEval.tier1_coverage.coverage_pct}%（≥80% 門檻），實測功耗與溫度證據齊備。`
          })
        : null,
    pureHardware: makeDecisionCard({
      kicker: "情境 A · 純硬體最優（豁免價格與缺貨）",
      title: "純硬體適配冠軍",
      ev: aHwTopEval,
      products,
      scoreKey: "hardware_fit",
      anchorEval: anchorEvalA,
      anchorProduct,
      flipConditions: rankedAActive.flip_conditions,
      scenarioKey: "scenario_a"
    }),
    budget: makeDecisionCard({
      kicker: "情境 A · 預算／低總價次選",
      title: "低預算現貨之選",
      ev: aBudgetEval,
      products,
      scoreKey: "purchase_value",
      anchorEval: anchorEvalA,
      anchorProduct,
      flipConditions: [
        `目前現貨含運最低總價之一（${formatNtd(aBudgetEval?.spot_price?.total_ntd)}），適合預算優先或文書輕載。`
      ],
      scenarioKey: "scenario_a"
    }),
    stableAlt: makeDecisionCard({
      kicker: "情境 A · 缺貨或避開換料風險替代首選",
      title: "低換料風險／穩定替代方案",
      ev: aStableAltEval,
      products,
      scoreKey: "purchase_value",
      anchorEval: anchorEvalA,
      anchorProduct,
      flipConditions: rankedAActive.flip_conditions,
      scenarioKey: "scenario_a",
      customNote: "篩選條件：單面 2TB、低/無換料風險、且 Tier 1 實測覆蓋率 ≥ 80%。"
    })
  };

  // Scenario B Cards
  const b2TopId = rankedB2tb.ranked_purchase_value[0];
  const b2TopEval = rankedB2tb.evaluations.find((e) => e.sku_id === b2TopId);
  const b2VerifiedTopEval = rankedB2tb.ranked_purchase_value
    .map((id) => rankedB2tb.evaluations.find((e) => e.sku_id === id))
    .find((e) => e && e.tier1_coverage.coverage_pct >= AWARD_THRESHOLD_TIER1_COVERAGE);

  const b4TopId = rankedB4tb.ranked_purchase_value[0];
  const b4TopEval = rankedB4tb.evaluations.find((e) => e.sku_id === b4TopId);

  // Bandwidth split comparison: 10Gbps vs 40Gbps (plus 2TB+4TB combined winner)
  const bOverallTopId = rankedBActive.ranked_purchase_value[0];
  const bOverallTopEval = rankedBActive.evaluations.find((e) => e.sku_id === bOverallTopId);
  const b10TopId = rankedB10G.ranked_purchase_value[0];
  const b40TopId = rankedB40G.ranked_purchase_value[0];
  const b10TopEval = rankedB10G.evaluations.find((e) => e.sku_id === b10TopId);
  const b40TopEval = rankedB40G.evaluations.find((e) => e.sku_id === b40TopId);
  const bFlagship2tb = rankedBActive.evaluations.find((e) => e.sku_id === "samsung-990-pro-2tb");
  const bFlagship4tb = rankedBActive.evaluations.find((e) => e.sku_id === "samsung-990-pro-4tb");
  const active2tbTop = rankedB2tb.evaluations.find((e) => e.sku_id === b2TopId);
  const savingsVsFlagship2tb =
    active2tbTop?.spot_price?.total_ntd && bFlagship2tb?.spot_price?.total_ntd
      ? bFlagship2tb.spot_price.total_ntd - active2tbTop.spot_price.total_ntd
      : null;
  const savingsVsFlagship4tb =
    b4TopEval?.spot_price?.total_ntd && bFlagship4tb?.spot_price?.total_ntd
      ? bFlagship4tb.spot_price.total_ntd - b4TopEval.spot_price.total_ntd
      : null;
  const perTbSaving4vs2 =
    b2VerifiedTopEval?.spot_price?.price_per_tb && b4TopEval?.spot_price?.price_per_tb
      ? Math.round(b2VerifiedTopEval.spot_price.price_per_tb - b4TopEval.spot_price.price_per_tb)
      : null;

  const cardsB = {
    overallWinner: makeDecisionCard({
      kicker: `情境 B 全容量總冠軍（${state.scenarioBProfile === "usb4_40gbps" ? "40Gbps USB4" : "10Gbps USB"} · 含 2TB/4TB）`,
      title:
        bOverallTopEval && bOverallTopEval.tier1_coverage.coverage_pct < AWARD_THRESHOLD_TIER1_COVERAGE
          ? "高潛力候選（待補驗證，總榜第 1）"
          : "不分容量客觀綜合勝出",
      ev: bOverallTopEval,
      products,
      scoreKey: "purchase_value",
      anchorEval: anchorEvalB,
      anchorProduct,
      flipConditions: rankedBActive.flip_conditions,
      scenarioKey: "scenario_b",
      customNote:
        perTbSaving4vs2 && bOverallTopEval?.capacity_tb === 4
          ? `考量 4TB 容量與每 TB 價值後，${bOverallTopEval.brand} ${bOverallTopEval.model} 4TB 每 TB 較 2TB 版省 ${formatNtd(perTbSaving4vs2)}，且為單面顆粒，最契合 40Gbps USB4 外接盒。`
          : ""
    }),
    primary2tb: makeDecisionCard({
      kicker: `情境 B 2TB 主榜 #1（${state.scenarioBProfile === "usb4_40gbps" ? "40Gbps USB4" : "10Gbps USB"}）`,
      title:
        b2TopEval && b2TopEval.tier1_coverage.coverage_pct < AWARD_THRESHOLD_TIER1_COVERAGE
          ? "高潛力候選（待補驗證，2TB 暫居第 1）"
          : "2TB 客觀綜合勝出",
      ev: b2TopEval,
      products,
      scoreKey: "purchase_value",
      anchorEval: anchorEvalB,
      anchorProduct,
      flipConditions: rankedB2tb.flip_conditions,
      scenarioKey: "scenario_b",
      customNote:
        b2TopEval && b2TopEval.tier1_coverage.coverage_pct < AWARD_THRESHOLD_TIER1_COVERAGE
          ? `注意：${b2TopEval.brand} ${b2TopEval.model} 覆蓋率 ${b2TopEval.tier1_coverage.coverage_pct}% (<80%)，未授獎；完整驗證領先者為 ${b2VerifiedTopEval?.brand || ""} ${b2VerifiedTopEval?.model || ""}。`
          : ""
    }),
    verified2tb:
      b2TopEval && b2VerifiedTopEval && b2TopEval.sku_id !== b2VerifiedTopEval.sku_id
        ? makeDecisionCard({
            kicker: "情境 B 2TB · 已完整驗證（≥80%）最高候選",
            title: "2TB 完整驗證領先者",
            ev: b2VerifiedTopEval,
            products,
            scoreKey: "purchase_value",
            anchorEval: anchorEvalB,
            anchorProduct,
            flipConditions: rankedB2tb.flip_conditions,
            scenarioKey: "scenario_b"
          })
        : null,
    value4tb: makeDecisionCard({
      kicker: `情境 B · 4TB 大容量價值首選（${state.scenarioBProfile === "usb4_40gbps" ? "40Gbps USB4" : "10Gbps USB"}）`,
      title: "4TB 客觀綜合勝出",
      ev: b4TopEval,
      products,
      scoreKey: "purchase_value",
      anchorEval: anchorEvalB,
      anchorProduct,
      flipConditions: rankedB4tb.flip_conditions,
      scenarioKey: "scenario_b"
    }),
    bandwidthSplit: {
      sameWinner: b10TopId === b40TopId,
      top10G: b10TopEval,
      top40G: b40TopEval,
      savingsVsFlagship2tb,
      savingsVsFlagship4tb,
      perTbSaving4vs2,
      summary:
        b10TopId === b40TopId
          ? `無論使用 10Gbps USB 盒（封頂 1,000 MB/s）或 40Gbps USB4 盒（封頂 3,800 MB/s），第 1 名皆為 ${b10TopEval?.brand || ""} ${b10TopEval?.model || ""} ${b10TopEval?.capacity_tb || ""}TB，不建議為吃不到的 7,400 MB/s 旗艦高價買單。`
          : `預設 40Gbps USB4 盒（封頂 3,800 MB/s）全場總第 1 名為 ${b40TopEval?.brand || ""} ${b40TopEval?.model || ""} ${b40TopEval?.capacity_tb || ""}TB（單面 TLC、每 TB 更省）；若退回 10Gbps USB 盒（封頂 1,000 MB/s），則轉由 ${b10TopEval?.brand || ""} ${b10TopEval?.model || ""} ${b10TopEval?.capacity_tb || ""}TB 居首。`
    }
  };

  const cOverallTopId = rankedCActive.ranked_purchase_value[0];
  const cOverallTopEval = rankedCActive.evaluations.find((e) => e.sku_id === cOverallTopId);
  const c2TopId = rankedC2tb.ranked_purchase_value[0];
  const c2TopEval = rankedC2tb.evaluations.find((e) => e.sku_id === c2TopId);
  const c4TopId = rankedC4tb.ranked_purchase_value[0];
  const c4TopEval = rankedC4tb.evaluations.find((e) => e.sku_id === c4TopId);
  const c4EmpVerifiedEval = rankedC4tb.ranked_purchase_value
    .map((id) => rankedC4tb.evaluations.find((e) => e.sku_id === id))
    .find((e) => e && e.criteria?.compatibility?.known && e.tier1_coverage.coverage_pct >= AWARD_THRESHOLD_TIER1_COVERAGE);
  const cHwTopId = rankedCActive.ranked_hardware_fit[0];
  const cHwTopEval = rankedCActive.evaluations.find((e) => e.sku_id === cHwTopId);

  const cardsC = {
    overallWinner: makeDecisionCard({
      kicker: `情境 C · 長期外接儲存總榜 #1（${state.scenarioCProfile === "usb_10gbps" ? "10Gbps USB" : "40Gbps USB4"}）`,
      title: cOverallTopEval?.award_eligibility?.objective_winner?.eligible
        ? "客觀綜合勝出（具直接外接實證）"
        : "高潛力候選（待補直接相容實測）",
      ev: cOverallTopEval,
      products,
      scoreKey: "purchase_value",
      anchorEval: anchorEvalC,
      anchorProduct,
      flipConditions: rankedCActive.flip_conditions,
      scenarioKey: "scenario_c",
      customNote: "穩定相容占 40%，無直接相容實證絕不宣稱穩定或不穩定；不以 DRAM / TLC / TBW / 峰值溫度推導故障率。"
    }),
    value4tb: makeDecisionCard({
      kicker: "情境 C · 4TB 長期雜檔價值觀察",
      title: c4TopEval?.criteria?.compatibility?.known
        ? "4TB 客觀綜合勝出"
        : "4TB 帳面最高（缺直接外接實測，不授獎）",
      ev: c4TopEval,
      products,
      scoreKey: "purchase_value",
      anchorEval: anchorEvalC,
      anchorProduct,
      flipConditions: rankedC4tb.flip_conditions,
      scenarioKey: "scenario_c",
      customNote:
        c4TopEval && !c4TopEval.criteria?.compatibility?.known
          ? `誠實警語：${c4TopEval.brand} ${c4TopEval.model} 4TB 目前外接相容僅為理論推估（無直接實測），依規則標註 unknown 不授獎；具備實測紀錄之 4TB 選項為 ${c4EmpVerifiedEval ? `${c4EmpVerifiedEval.brand} ${c4EmpVerifiedEval.model} 4TB（相容分 ${c4EmpVerifiedEval.criteria.compatibility.score}）` : "待補測"}。`
          : ""
    }),
    primary2tb: makeDecisionCard({
      kicker: "情境 C · 2TB 長期外接首選",
      title: c2TopEval?.award_eligibility?.objective_winner?.eligible
        ? "2TB 客觀綜合勝出"
        : "2TB 高潛力候選",
      ev: c2TopEval,
      products,
      scoreKey: "purchase_value",
      anchorEval: anchorEvalC,
      anchorProduct,
      flipConditions: rankedC2tb.flip_conditions,
      scenarioKey: "scenario_c"
    }),
    pureHardware: makeDecisionCard({
      kicker: "情境 C · 純硬體穩定適配（不含價格）",
      title: "純硬體＋實證相容最高分",
      ev: cHwTopEval,
      products,
      scoreKey: "hardware_fit",
      anchorEval: anchorEvalC,
      anchorProduct,
      flipConditions: rankedCActive.flip_conditions,
      scenarioKey: "scenario_c"
    })
  };

  const anchorComparison = computeAnchorComparison(products, state.anchorSkuId);

  return {
    rankedAX4,
    rankedAX2,
    rankedAActive,
    rankedB10G,
    rankedB40G,
    rankedBActive,
    rankedB2tb,
    rankedB4tb,
    rankedC10G,
    rankedC40G,
    rankedCActive,
    rankedC2tb,
    rankedC4tb,
    cardsA,
    cardsB,
    cardsC,
    anchorProduct,
    anchorEvalA,
    anchorEvalB,
    anchorEvalC,
    anchorComparison,
    enclosures
  };
}
