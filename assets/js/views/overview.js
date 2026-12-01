/**
 * Views: Home Overview & Laptop/Mac Mode Switchers
 */

import { CRITERIA_LABELS, GATE_LABELS, esc, formatNtd } from "../i18n.js";
import { SCENARIO_A_WEIGHTS, SCENARIO_B_WEIGHTS, SCENARIO_C_WEIGHTS, getMetric } from "../scoring.js";

function renderDecisionCard(card) {
  const cardCls = card.awarded ? "is-awarded" : card.is_provisional ? "is-provisional" : "";
  const spotTxt = card.spot_price?.has_valid_spot_price
    ? `${formatNtd(card.spot_price.total_ntd)}（${formatNtd(card.spot_price.price_per_tb)}/TB · ${esc(card.spot_price.store_name)}）`
    : "無現貨價（純硬體評分）";
  const intervalTxt = Array.isArray(card.interval) ? `[${card.interval[0]}–${card.interval[1]}]` : "—";

  return `
    <article class="rec-card ${cardCls}">
      <div class="rec-card-top">
        <div>
          <div class="rec-card-kicker">${esc(card.kicker)}</div>
          <h3 class="rec-sku-name">${card.sku_id ? `${esc(card.brand)} ${esc(card.model)} ${card.capacity_tb}TB` : esc(card.title)}</h3>
          <div class="muted" style="font-size:12px">${esc(card.title)}</div>
        </div>
        <span class="badge ${esc(card.status_cls)}">${esc(card.status_badge)}</span>
      </div>

      ${card.custom_note ? `<div class="callout callout-warn" style="margin:0;padding:7px 9px;font-size:12px">${esc(card.custom_note)}</div>` : ""}

      <div class="rec-metrics-row num">
        <span>評分：<strong class="text-accent">${card.score ?? "—"}</strong></span>
        <span>區間 [25–85]：<strong>${intervalTxt}</strong></span>
        <span>Tier 1 覆蓋：<strong>${card.tier1_coverage_pct}%</strong></span>
      </div>
      <div class="muted num" style="font-size:12px">台灣現貨：${spotTxt}</div>

      <div class="rec-pillar">
        <div class="rec-pillar-title">1. 為何勝出（前 3 得分拆解與 T500 錨點對比）</div>
        <ul>${(card.why_won || []).map((w) => `<li>${esc(w)}</li>`).join("")}</ul>
      </div>

      <div class="rec-pillar">
        <div class="rec-pillar-title">2. 敏感度穩健度（±20% 權重擾動）</div>
        <div>${esc(card.sensitivity_robustness || "—")}</div>
      </div>

      <div class="rec-pillar">
        <div class="rec-pillar-title">3. 翻盤條件（Flip Conditions）</div>
        <ul>${(card.flip_conditions && card.flip_conditions.length > 0 ? card.flip_conditions : ["目前無即時翻盤條件。"]).map((f) => `<li>${esc(f)}</li>`).join("")}</ul>
      </div>

      <div class="rec-pillar">
        <div class="rec-pillar-title">4. 購買前必檢風險</div>
        <ul>${(card.pre_purchase_checks || []).map((c) => `<li>${esc(c)}</li>`).join("")}</ul>
      </div>

      ${card.sku_id ? `
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:auto;padding-top:4px">
          <button type="button" class="btn btn-sm" data-action="inspect-sku" data-sku="${esc(card.sku_id)}">查看規格與證據</button>
          <button type="button" class="btn btn-sm" data-action="add-compare" data-sku="${esc(card.sku_id)}">加入多品對照</button>
        </div>
      ` : ""}
    </article>
  `;
}

function renderScenarioB4tbPanel(data, live, state) {
  const capLabel = state.scenarioBProfile === "usb4_40gbps" ? "40Gbps USB4 (3,800 MB/s)" : "10Gbps USB (1,000 MB/s)";
  const rows4tb = [...live.rankedB4tb.evaluations].sort((a, b) => {
    const ap = a.purchase_value?.renormalized ?? -1;
    const bp = b.purchase_value?.renormalized ?? -1;
    if (bp !== ap) return bp - ap;
    return (b.hardware_fit?.renormalized ?? 0) - (a.hardware_fit?.renormalized ?? 0);
  });

  const bodyHtml = rows4tb
    .map((ev) => {
      const p = data.products.find((x) => x.sku_id === ev.sku_id);
      const ss = getMetric(p, "tier1", "single_sided");
      const thick = getMetric(p, "tier1", "thickness_mm");
      const nand = getMetric(p, "tier1", "nand_type");
      const dram = getMetric(p, "tier1", "dram_mb");
      const seqR = getMetric(p, "tier1", "measured_seq_read_mbps").known
        ? getMetric(p, "tier1", "measured_seq_read_mbps")
        : getMetric(p, "tier1", "official_seq_read_mbps");
      const isOos = !ev.spot_price.has_valid_spot_price;
      const isDouble = ss.known && ss.value === false;
      const fitNote = isDouble
        ? "雙面（裝 CM642 等薄型 40G 盒偏緊，需留意背面墊片）"
        : ss.known && ss.value === true
        ? "單面（薄型 40Gbps 盒最友善）"
        : "單雙面待查";
      return `
        <tr class="${isOos ? "is-oos" : ""}">
          <td>
            <strong>${esc(ev.brand)} ${esc(ev.model)}</strong> <span class="badge">4TB</span>
            ${ev.award_eligibility.objective_winner.eligible ? `<span class="badge badge-pass">客觀勝出</span>` : ""}
            ${isOos ? `<span class="badge badge-fail">缺貨/無現貨價</span>` : ""}
          </td>
          <td class="num">${ev.purchase_value.renormalized !== null ? `<strong>${ev.purchase_value.renormalized}</strong>` : `<span class="muted">無報價</span>`}</td>
          <td class="num"><strong>${ev.hardware_fit.renormalized ?? "—"}</strong></td>
          <td class="num">${ev.tier1_coverage.coverage_pct}%</td>
          <td class="num">${isOos ? `<span class="badge badge-fail">缺貨</span>` : `${formatNtd(ev.spot_price.total_ntd)}<div class="muted" style="font-size:11px">${formatNtd(ev.spot_price.price_per_tb)}/TB</div>`}</td>
          <td>${ss.known ? `<span class="badge ${isDouble ? "badge-warn" : "badge-pass"}">${isDouble ? "雙面" : "單面"}</span>` : "未知"} <span class="muted" style="font-size:11px">${thick.known ? thick.value + "mm" : ""}</span></td>
          <td>${esc(nand.value ?? "未知")} / ${dram.known ? (Number(dram.value) > 0 ? dram.value + "MB" : "HMB") : "未知"}</td>
          <td class="num">${seqR.known ? `${Math.min(Number(seqR.value), state.scenarioBProfile === "usb4_40gbps" ? 3800 : 1000)} MB/s` : "未知"}</td>
          <td style="white-space:normal;min-width:190px;font-size:12px">${esc(fitNote)}</td>
        </tr>
      `;
    })
    .join("");

  return `
    <div style="margin-top:14px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">
        <div>
          <strong style="font-size:13.5px">情境 B · 4TB 大容量專區對照（${esc(capLabel)}）</strong>
          <div class="muted" style="font-size:12px">同時納入試場現貨 4TB 與高硬體分缺貨觀察（如 Lexar NM790 4TB / TEAMGROUP MP44 4TB），並標註 40Gbps 盒（2.5mm 內部空間）單雙面裝配差異。</div>
        </div>
        <button type="button" class="btn btn-sm" data-action="goto-t500-4tb">在 T500 主角頁看 4TB 單挑 →</button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>4TB 候選 SKU</th>
              <th>購買價值分</th>
              <th>硬體適配分</th>
              <th>Tier1 覆蓋</th>
              <th>現貨價 / 每 TB</th>
              <th>單雙面 / 厚度</th>
              <th>NAND / DRAM</th>
              <th>封頂有效讀速</th>
              <th>40Gbps 盒裝配提示</th>
            </tr>
          </thead>
          <tbody>${bodyHtml}</tbody>
        </table>
      </div>
    </div>
  `;
}

export function renderOverviewView(data, live, state) {
  const manualCount = Object.keys(state.manualPriceOverrides || {}).length;
  const anchorP = live.anchorProduct;
  const anchSeqR = getMetric(anchorP, "tier1", "measured_seq_read_mbps");
  const anchIdle = getMetric(anchorP, "tier1", "idle_power_w");
  const anchSust = getMetric(anchorP, "tier2", "post_slc_avg_write_mbps");

  const validSpotCount = new Set(
    (data.prices.offers || []).filter((o) => o.is_valid_spot_price).map((o) => o.sku_id)
  ).size;

  const { cardsA, cardsB, cardsC } = live;

  return `
    <div class="kpi-strip">
      <div class="kpi-card">
        <div class="kpi-label">已收錄獨立 SKU</div>
        <div class="kpi-value">${data.products.length}</div>
        <div class="kpi-note">2TB / 4TB 嚴格獨立建檔</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">已查證來源庫</div>
        <div class="kpi-value">${data.sources.length}</div>
        <div class="kpi-note">含原廠規格、實驗室評測與拆解</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">台灣有效現貨 SKU</div>
        <div class="kpi-value">${validSpotCount}<span style="font-size:13px;color:var(--text-muted)"> / ${data.products.length}</span></div>
        <div class="kpi-note">${manualCount > 0 ? `含 ${manualCount} 筆手動覆寫報價` : "未含缺貨與無報價款"}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">情境 A 主榜領先（Gen3 x4）</div>
        <div class="kpi-value" style="font-size:15px">${esc(cardsA.primary.brand || "")} ${esc(cardsA.primary.model || "—")}</div>
        <div class="kpi-note"><span class="badge ${cardsA.primary.status_cls}">${esc(cardsA.primary.status_badge)}</span></div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">情境 B（40Gbps USB4 · 2TB/4TB）勝出</div>
        <div class="kpi-value" style="font-size:15px">${esc(cardsB.overallWinner.brand || cardsB.value4tb.brand || "")} ${esc(cardsB.overallWinner.model || cardsB.value4tb.model || "—")} ${cardsB.overallWinner.capacity_tb || 4}TB</div>
        <div class="kpi-note"><span class="badge ${cardsB.overallWinner.status_cls}">${esc(cardsB.overallWinner.status_badge)}</span></div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">情境 C（長期外接雜檔儲存）勝出</div>
        <div class="kpi-value" style="font-size:15px">${esc(cardsC.overallWinner.brand || "")} ${esc(cardsC.overallWinner.model || "—")} ${cardsC.overallWinner.capacity_tb || ""}TB</div>
        <div class="kpi-note"><span class="badge ${cardsC.overallWinner.status_cls}">${esc(cardsC.overallWinner.status_badge)}</span></div>
      </div>
    </div>

    <div class="callout callout-info">
      <strong>證據先行紀律：</strong>
      「客觀綜合勝出」徽章須同時滿足（1）硬性閘門 <code>pass</code>、（2）Tier 1 加權資料覆蓋率 <strong>≥ 80%</strong>、（3）具已驗證台灣現貨價（純硬體獎豁免）、（4）±20% 權重擾動維持前 2 名。
      未達 80% 覆蓋率之領先者僅標註為<strong>「高潛力候選（待補驗證）」</strong>，同時並排展示「已完整驗證 ≥80% 最高候選」。
    </div>

    <section class="panel">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">情境 A：朋友 Gen3 筆電（2TB 單面無大散熱片）</h2>
          <p class="panel-subtitle">預設以 Gen3 x4 (3,500 MB/s) 封頂評分；可於下方或「筆電 / Mac 模式」切換 Gen3 x2 (1,700 MB/s) 並檢視待驗證閘門。</p>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="btn btn-sm" aria-pressed="${state.scenarioALanes === "gen3_x4"}" data-action="set-a-lanes" data-val="gen3_x4">Gen3 x4 (3500 MB/s)</button>
          <button type="button" class="btn btn-sm" aria-pressed="${state.scenarioALanes === "gen3_x2"}" data-action="set-a-lanes" data-val="gen3_x2">Gen3 x2 (1700 MB/s)</button>
          <button type="button" class="btn btn-sm btn-primary" data-action="goto-mode" data-scen="a">開啟完整筆電模式 &amp; 權重滑桿 →</button>
        </div>
      </div>

      <div class="grid-auto">
        ${renderDecisionCard(cardsA.primary)}
        ${cardsA.verifiedTop ? renderDecisionCard(cardsA.verifiedTop) : ""}
        ${renderDecisionCard(cardsA.pureHardware)}
        ${renderDecisionCard(cardsA.budget)}
        ${renderDecisionCard(cardsA.stableAlt)}
      </div>
    </section>

    <section class="panel">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">情境 B：Apple Silicon Mac ＋ UGREEN NVMe 外接盒（預設 40Gbps USB4 · 兼顧 2TB/4TB）</h2>
          <p class="panel-subtitle">預設以 <strong>40Gbps USB4（ASM2464PD，有效上限 3,800 MB/s）</strong> 評分，同時考量 2TB 與 4TB 每 TB 價值；可一鍵切換 10Gbps USB 盒對照。</p>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="btn btn-sm" aria-pressed="${state.scenarioBProfile === "usb4_40gbps"}" data-action="set-b-profile" data-val="usb4_40gbps">40Gbps USB4 盒 (3800 MB/s)</button>
          <button type="button" class="btn btn-sm" aria-pressed="${state.scenarioBProfile === "usb_10gbps"}" data-action="set-b-profile" data-val="usb_10gbps">10Gbps USB 盒 (1000 MB/s)</button>
          <button type="button" class="btn btn-sm btn-primary" data-action="goto-mode" data-scen="b">開啟完整 Mac 模式 &amp; 2TB/4TB 對照 →</button>
        </div>
      </div>

      <div class="grid-auto">
        ${renderDecisionCard(cardsB.overallWinner)}
        ${renderDecisionCard(cardsB.value4tb)}
        ${renderDecisionCard(cardsB.primary2tb)}
        ${cardsB.verified2tb ? renderDecisionCard(cardsB.verified2tb) : ""}
        <article class="rec-card">
          <div class="rec-card-top">
            <div>
              <div class="rec-card-kicker">情境 B · 外接盒頻寬與 4TB 分流建議</div>
              <h3 class="rec-sku-name">40Gbps USB4 vs 10Gbps USB ＋ 2TB/4TB 策略</h3>
            </div>
            <span class="badge badge-accent">${cardsB.bandwidthSplit.sameWinner ? "10G / 40G 同冠軍" : "依外接盒分流"}</span>
          </div>
          <p style="margin:0;font-size:13px">${esc(cardsB.bandwidthSplit.summary)}</p>
          <div class="rec-pillar">
            <div class="rec-pillar-title">為何 40Gbps 盒更值得考慮 4TB、且不買高價旗艦</div>
            <ul>
              <li>40Gbps USB4（ASM2464PD，3,800 MB/s）支援 Mac 原生 APFS TRIM 與 SMART；此頻寬下 <strong>Samsung 990 EVO Plus 4TB</strong> 每 TB（NT$5,250）比 2TB 版（NT$5,600）還省${cardsB.bandwidthSplit.perTbSaving4vs2 ? `約 <strong>${formatNtd(cardsB.bandwidthSplit.perTbSaving4vs2)}/TB</strong>` : ""}，且為單面、裝盒不卡背面導熱墊。</li>
              ${cardsB.bandwidthSplit.savingsVsFlagship4tb !== null ? `<li>4TB 選用 990 EVO Plus 4TB 較買 990 PRO 4TB 現省約 <strong>${formatNtd(cardsB.bandwidthSplit.savingsVsFlagship4tb)}</strong>；2TB 若選完整驗證領先者亦可較 990 PRO 2TB 省 <strong>${formatNtd(cardsB.bandwidthSplit.savingsVsFlagship2tb)}</strong>。</li>` : ""}
              <li>若手中是 10Gbps 盒（或誤買 20Gbps ASM2364 在 Mac 降回 10Gbps），所有碟皆封頂 1,000 MB/s，沒必要為高速 Gen4 付溢價。</li>
            </ul>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:auto">
            <button type="button" class="btn btn-sm" data-action="goto-view" data-view="enclosures">UGREEN 外接盒辨識器 →</button>
            <button type="button" class="btn btn-sm btn-primary" data-action="goto-view" data-view="t500">T500 主角對照 →</button>
          </div>
        </article>
      </div>

      ${renderScenarioB4tbPanel(data, live, state)}
    </section>

    <section class="panel">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">情境 C：長期外接雜檔儲存模式（不以 DRAM / TLC / TBW / 峰值溫度推導故障率）</h2>
          <p class="panel-subtitle">針對「存放一般雜檔、AI 模型、影音與備份（非系統碟、低頻率寫入）」重新配權：<strong>穩定相容 40% · 價容 30% · 保固 9% · 功耗散熱 8% · TLC 6% · 讀取 3% · DRAM 3% · 持續寫入 1%</strong>。</p>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="btn btn-sm" aria-pressed="${state.scenarioCProfile === "usb4_40gbps"}" data-action="set-c-profile" data-val="usb4_40gbps">40Gbps USB4 盒 (3800 MB/s)</button>
          <button type="button" class="btn btn-sm" aria-pressed="${state.scenarioCProfile === "usb_10gbps"}" data-action="set-c-profile" data-val="usb_10gbps">10Gbps USB 盒 (1000 MB/s)</button>
          <button type="button" class="btn btn-sm btn-primary" data-action="goto-mode" data-scen="c">開啟完整長期儲存模式 &amp; 自訂權重滑桿 →</button>
        </div>
      </div>

      <div class="callout callout-info" style="margin-bottom:12px">
        <strong>長期外接模式三條反偏見規則：</strong>
        （1）沒有直接外接相容測試證據（僅理論推估），<strong>不得宣稱穩定或不穩定</strong>，相容指標標註為未知且不授獎；
        （2）散熱優先評估高溫降速與待機發熱代理，壓測峰值溫度僅作 15% 次要參考；峰值功耗僅檢核 USB 供電上限，不等同長期功耗；
        （3）嚴禁以 DRAM、TLC、TBW 或壓測峰值溫度直接推導故障率，不預設任何品牌獲勝。
      </div>

      <div class="grid-auto">
        ${renderDecisionCard(cardsC.overallWinner)}
        ${renderDecisionCard(cardsC.primary2tb)}
        ${renderDecisionCard(cardsC.value4tb)}
        ${renderDecisionCard(cardsC.pureHardware)}
      </div>
    </section>

    <section class="panel">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">基準錨點摘要：${esc(anchorP?.brand || "Crucial")} ${esc(anchorP?.model || "T500")} ${anchorP?.capacity_tb || 2}TB（僅為預設對照錨點，非預設冠軍）</h2>
          <p class="panel-subtitle">所有候選的相對百分比僅在「完全相同測試平台」成立時換算；可在「多品對照」更換錨點。</p>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="btn btn-sm btn-primary" data-action="goto-view" data-view="t500">開啟 T500 主角對照頁 →</button>
          <button type="button" class="btn btn-sm" data-action="goto-view" data-view="compare">前往同平台多品對照 →</button>
        </div>
      </div>
      <div class="kv-grid">
        <div class="kv-item">
          <div class="kv-label">情境 A 分數（硬體 / 購買價值）</div>
          <div class="kv-val num">${live.anchorEvalA?.hardware_fit?.renormalized ?? "—"} / ${live.anchorEvalA?.purchase_value?.renormalized ?? "無報價"}</div>
        </div>
        <div class="kv-item">
          <div class="kv-label">情境 B 分數（硬體 / 購買價值）</div>
          <div class="kv-val num">${live.anchorEvalB?.hardware_fit?.renormalized ?? "—"} / ${live.anchorEvalB?.purchase_value?.renormalized ?? "無報價"}</div>
        </div>
        <div class="kv-item">
          <div class="kv-label">實測循序讀 / 待機功耗</div>
          <div class="kv-val num">${anchSeqR.known ? anchSeqR.value + " MB/s" : "未知"} / ${anchIdle.known ? anchIdle.value + " W" : "未知"}</div>
        </div>
        <div class="kv-item">
          <div class="kv-label">緩外持續平均寫入（爭議重點）</div>
          <div class="kv-val num">${anchSust.known ? anchSust.value + " MB/s" : "未知"}</div>
        </div>
        <div class="kv-item">
          <div class="kv-label">同平台可對比平台數</div>
          <div class="kv-val num">${live.anchorComparison.comparable_platforms.length} 個實驗室平台</div>
        </div>
      </div>
    </section>
  `;
}

export function renderModesView(data, live, state) {
  const mode = ["a", "b", "c"].includes(state.scenarioTab) ? state.scenarioTab : "a";
  const isA = mode === "a";
  const isB = mode === "b";
  const isC = mode === "c";
  const ranked = isA ? live.rankedAActive : isC ? live.rankedCActive : live.rankedBActive;
  const weights = isA ? state.weightsA : isC ? state.weightsC : state.weightsB;
  const defaultWeights = isA ? SCENARIO_A_WEIGHTS : isC ? SCENARIO_C_WEIGHTS : SCENARIO_B_WEIGHTS;

  const weightSum = Object.values(weights).reduce((a, b) => a + Number(b || 0), 0);

  let rows = ranked.evaluations;
  if (isA) {
    if (state.scenarioAGateFilter !== "all") {
      rows = rows.filter((e) => e.hard_gate.status === state.scenarioAGateFilter);
    }
  } else if (isB) {
    if (state.scenarioBCap !== "all") {
      rows = rows.filter((e) => String(e.capacity_tb) === state.scenarioBCap);
    }
  } else {
    if (state.scenarioCCap !== "all") {
      rows = rows.filter((e) => String(e.capacity_tb) === state.scenarioCCap);
    }
  }

  rows = [...rows].sort((a, b) => {
    const order = { pass: 0, pending_gate: 1, fail: 2 };
    const gd = (order[a.hard_gate.status] ?? 9) - (order[b.hard_gate.status] ?? 9);
    if (gd !== 0) return gd;
    const sa = a.purchase_value.renormalized ?? -1;
    const sb = b.purchase_value.renormalized ?? -1;
    if (sb !== sa) return sb - sa;
    return (b.hardware_fit.renormalized ?? 0) - (a.hardware_fit.renormalized ?? 0);
  });

  const slidersHtml = Object.entries(weights)
    .map(([key, val]) => `
      <div class="slider-row">
        <label for="w-${key}">${esc(CRITERIA_LABELS[key] || key)} <span class="muted">(預設 ${defaultWeights[key]})</span></label>
        <input id="w-${key}" type="range" min="0" max="60" step="1" value="${val}" data-action="weight-slider" data-scen="${mode}" data-key="${key}">
        <span class="num" style="text-align:right">${val}</span>
      </div>
    `)
    .join("");

  // 2TB vs 4TB value summary in Scenario B & Scenario C
  const b2vs4Html = !isA
    ? (() => {
        const r2 = isC ? live.rankedC2tb : live.rankedB2tb;
        const r4 = isC ? live.rankedC4tb : live.rankedB4tb;
        const prof = isC ? state.scenarioCProfile : state.scenarioBProfile;
        const top2tb = r2.ranked_purchase_value[0];
        const e2 = r2.evaluations.find((x) => x.sku_id === top2tb);
        const top4tb = r4.ranked_purchase_value[0];
        const e4 = r4.evaluations.find((x) => x.sku_id === top4tb);
        return `
          <div class="callout callout-info" style="margin-top:12px">
            <strong>2TB vs 4TB 容量價值對照（目前頻寬上限 ${prof === "usb4_40gbps" ? "3,800" : "1,000"} MB/s）：</strong><br>
            • 2TB 榜首：<strong>${e2 ? `${esc(e2.brand)} ${esc(e2.model)} 2TB` : "—"}</strong>（${e2?.purchase_value?.renormalized ?? "—"} 分｜${formatNtd(e2?.spot_price?.price_per_tb)}/TB｜加權覆蓋 ${e2?.purchase_value?.coverage_pct ?? 0}%）<br>
            • 4TB 榜首：<strong>${e4 ? `${esc(e4.brand)} ${esc(e4.model)} 4TB` : "—"}</strong>（${e4?.purchase_value?.renormalized ?? "—"} 分｜${formatNtd(e4?.spot_price?.price_per_tb)}/TB｜加權覆蓋 ${e4?.purchase_value?.coverage_pct ?? 0}%）
          </div>
        `;
      })()
    : "";

  const tableRowsHtml = rows
    .map((ev) => {
      const gate = GATE_LABELS[ev.hard_gate.status] || GATE_LABELS.pending_gate;
      const pv = ev.purchase_value;
      const hw = ev.hardware_fit;
      const sens = ev.ranking.purchase_value_sensitivity;
      const cov = ev.tier1_coverage.coverage_pct;
      const isOos = !ev.spot_price.has_valid_spot_price;
      const objAward = ev.award_eligibility.objective_winner;
      const compatCrit = ev.criteria?.compatibility;
      const compatEvidenceHtml = isC
        ? compatCrit?.known
          ? `<span class="badge badge-pass">${compatCrit.evidence_status === "direct_test" ? "直接實測" : "多案例實證"} (${compatCrit.empirical_count} 筆)</span><div class="muted" style="font-size:11px">相容分 ${compatCrit.score}</div>`
          : `<span class="badge badge-warn">無直接實測（僅理論）</span><div class="muted" style="font-size:11px">不宣稱穩定或不穩定</div>`
        : "";

      return `
        <tr class="${isOos ? "is-oos" : ""}">
          <td>
            <strong>${esc(ev.brand)} ${esc(ev.model)}</strong> <span class="badge">${ev.capacity_tb}TB</span>
            ${ev.is_anchor ? `<span class="badge badge-accent">錨點</span>` : ""}
            ${isOos ? `<span class="badge badge-fail">缺貨/無現貨價</span>` : ""}
          </td>
          <td>
            <span class="badge ${gate.cls}" title="${esc(ev.hard_gate.reasons.join("; "))}">${gate.text}</span>
            ${ev.hard_gate.reasons.length ? `<div class="muted" style="font-size:11px;max-width:220px;white-space:normal">${esc(ev.hard_gate.reasons[0])}</div>` : ""}
          </td>
          ${isC ? `<td>${compatEvidenceHtml}</td>` : ""}
          <td class="num">
            <span class="cov-bar"><span class="cov-fill ${cov >= 80 ? "ok" : "low"}" style="width:${cov}%"></span></span>${cov}%
          </td>
          <td class="num">
            <strong>${hw.renormalized ?? "—"}</strong>
            <div class="muted" style="font-size:11px">[${hw.interval ? hw.interval.join("–") : "—"}]</div>
          </td>
          <td class="num">
            ${pv.renormalized !== null ? `<strong>${pv.renormalized}</strong><div class="muted" style="font-size:11px">[${pv.interval.join("–")}]</div>` : `<span class="muted">不計分</span>`}
          </td>
          <td class="num">
            ${ev.spot_price.has_valid_spot_price
              ? `${formatNtd(ev.spot_price.total_ntd)}<div class="muted" style="font-size:11px">${formatNtd(ev.spot_price.price_per_tb)}/TB${ev.spot_price.is_manual_override ? " (手動)" : ""}</div>`
              : `<span class="badge badge-fail">無現貨</span>`}
          </td>
          <td class="num">
            ${sens ? `勝率 ${sens.win_rate_pct}%<div class="muted" style="font-size:11px">Top2 ${sens.top2_rate_pct}% (#${sens.best_rank}–#${sens.worst_rank})</div>` : "—"}
          </td>
          <td>
            <span class="badge ${objAward.eligible ? "badge-pass" : objAward.status_label.includes("高潛力") || objAward.status_label.includes("實證") ? "badge-warn" : ""}">${esc(objAward.status_label)}</span>
          </td>
          <td>
            <button type="button" class="btn btn-sm" data-action="inspect-sku" data-sku="${esc(ev.sku_id)}">證據</button>
          </td>
        </tr>
      `;
    })
    .join("");

  return `
    <section class="panel">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">筆電 Gen3 / Mac 外接 / 長期雜檔儲存 專屬評分控制台</h2>
          <p class="panel-subtitle">調整通道、外接盒頻寬與自訂權重滑桿後，立即在瀏覽器端透過 <code>scoring.js</code> 重算排名、敏感度與翻盤條件。</p>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="btn" aria-pressed="${isA}" data-action="set-scen-tab" data-val="a">情境 A：筆電 Gen3 (2TB)</button>
          <button type="button" class="btn" aria-pressed="${isB}" data-action="set-scen-tab" data-val="b">情境 B：Mac ＋ 外接盒</button>
          <button type="button" class="btn" aria-pressed="${isC}" data-action="set-scen-tab" data-val="c">情境 C：長期外接雜檔儲存</button>
        </div>
      </div>

      ${isC ? `
        <div class="callout callout-info" style="margin-bottom:12px">
          <strong>情境 C 評比基準：</strong>
          穩定相容 (40) 僅採信「直接實測／多案例」睡眠喚醒、長時間連接、掉盤、USB Reset 與韌體證據；僅具理論推估者標記為未知（不授獎）。散熱優先看持續降速與待機代理，壓測峰值溫度與供電限制不推導故障率；不預設任何品牌獲勝。
        </div>
      ` : ""}

      <div class="grid-2">
        <div class="panel" style="margin:0;background:var(--surface-2)">
          <h3 class="panel-title" style="font-size:14px;margin-bottom:10px">條件與介面切換</h3>
          ${isA ? `
            <div class="toolbar">
              <span class="muted">筆電通道上限：</span>
              <button type="button" class="btn btn-sm" aria-pressed="${state.scenarioALanes === "gen3_x4"}" data-action="set-a-lanes" data-val="gen3_x4">Gen3 x4 (3,500 MB/s)</button>
              <button type="button" class="btn btn-sm" aria-pressed="${state.scenarioALanes === "gen3_x2"}" data-action="set-a-lanes" data-val="gen3_x2">Gen3 x2 (1,700 MB/s)</button>
            </div>
            <div class="toolbar">
              <span class="muted">Hard Gate 狀態：</span>
              ${[
                ["all", "全部"],
                ["pass", "僅通過 (pass)"],
                ["pending_gate", "待驗證 (pending_gate)"],
                ["fail", "不符 (fail)"]
              ].map(([k, lbl]) => `<button type="button" class="btn btn-sm" aria-pressed="${state.scenarioAGateFilter === k}" data-action="set-a-gate" data-val="${k}">${lbl}</button>`).join("")}
            </div>
            <p class="muted" style="margin:0;font-size:12px">Hard Gate：2TB、M.2 2280、單面顆粒（未知者不默認通過）、無厚散熱片、Gen3 相容。</p>
          ` : isB ? `
            <div class="toolbar">
              <span class="muted">外接盒頻寬上限：</span>
              <button type="button" class="btn btn-sm" aria-pressed="${state.scenarioBProfile === "usb4_40gbps"}" data-action="set-b-profile" data-val="usb4_40gbps">40Gbps USB4 (3,800 MB/s)</button>
              <button type="button" class="btn btn-sm" aria-pressed="${state.scenarioBProfile === "usb_10gbps"}" data-action="set-b-profile" data-val="usb_10gbps">10Gbps USB (1,000 MB/s)</button>
            </div>
            <div class="toolbar">
              <label class="field-inline">容量檢視
                <select class="select input-sm" data-action="set-b-cap">
                  <option value="all" ${state.scenarioBCap === "all" ? "selected" : ""}>2TB + 4TB 全部</option>
                  <option value="2" ${state.scenarioBCap === "2" ? "selected" : ""}>僅 2TB</option>
                  <option value="4" ${state.scenarioBCap === "4" ? "selected" : ""}>僅 4TB</option>
                </select>
              </label>
              <label class="field-inline">指定 UGREEN 外接盒
                <select class="select input-sm" data-action="set-b-enc">
                  <option value="">全部外接盒（綜合相容）</option>
                  ${data.enclosures.map((enc) => `<option value="${esc(enc.enclosure_id)}" ${state.scenarioBEnclosure === enc.enclosure_id ? "selected" : ""}>${esc(enc.model)} (${enc.advertised_rate_gbps}G)</option>`).join("")}
                </select>
              </label>
            </div>
            ${b2vs4Html}
          ` : `
            <div class="toolbar">
              <span class="muted">外接盒頻寬上限：</span>
              <button type="button" class="btn btn-sm" aria-pressed="${state.scenarioCProfile === "usb4_40gbps"}" data-action="set-c-profile" data-val="usb4_40gbps">40Gbps USB4 (3,800 MB/s)</button>
              <button type="button" class="btn btn-sm" aria-pressed="${state.scenarioCProfile === "usb_10gbps"}" data-action="set-c-profile" data-val="usb_10gbps">10Gbps USB (1,000 MB/s)</button>
            </div>
            <div class="toolbar">
              <label class="field-inline">容量檢視
                <select class="select input-sm" data-action="set-c-cap">
                  <option value="all" ${state.scenarioCCap === "all" ? "selected" : ""}>2TB + 4TB 全部</option>
                  <option value="2" ${state.scenarioCCap === "2" ? "selected" : ""}>僅 2TB</option>
                  <option value="4" ${state.scenarioCCap === "4" ? "selected" : ""}>僅 4TB</option>
                </select>
              </label>
              <label class="field-inline">指定 UGREEN 外接盒
                <select class="select input-sm" data-action="set-c-enc">
                  <option value="">全部外接盒（綜合實證相容）</option>
                  ${data.enclosures.map((enc) => `<option value="${esc(enc.enclosure_id)}" ${state.scenarioCEnclosure === enc.enclosure_id ? "selected" : ""}>${esc(enc.model)} (${enc.advertised_rate_gbps}G)</option>`).join("")}
                </select>
              </label>
            </div>
            ${b2vs4Html}
          `}
        </div>

        <div class="panel" style="margin:0;background:var(--surface-2)">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:8px;flex-wrap:wrap">
            <h3 class="panel-title" style="font-size:14px">自訂評分權重（目前總和：<span class="num">${weightSum}</span>，引擎自動歸一化至 100%）</h3>
            <button type="button" class="btn btn-sm" data-action="reset-weights" data-scen="${mode}">重設預設權重</button>
          </div>
          ${slidersHtml}
        </div>
      </div>

      ${ranked.flip_conditions.length > 0 ? `
        <div class="callout callout-warn" style="margin-top:12px">
          <strong>即時翻盤條件（Live Flip Conditions）：</strong>
          <ul style="margin:4px 0 0;padding-left:18px">
            ${ranked.flip_conditions.map((f) => `<li>${esc(f)}</li>`).join("")}
          </ul>
        </div>
      ` : ""}

      <div class="table-wrap" style="margin-top:12px">
        <table class="data-table">
          <thead>
            <tr>
              <th>產品 SKU</th>
              <th>Hard Gate</th>
              ${isC ? `<th>外接相容實測證據</th>` : ""}
              <th>Tier 1 覆蓋</th>
              <th>硬體適配分</th>
              <th>購買價值分</th>
              <th>有效最低現貨價</th>
              <th>±20% 敏感度</th>
              <th>授獎狀態</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>${tableRowsHtml}</tbody>
        </table>
      </div>
    </section>
  `;
}
