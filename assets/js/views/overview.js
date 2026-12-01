/**
 * Views: Home Overview & Laptop/Mac Mode Switchers
 */

import { CRITERIA_LABELS, GATE_LABELS, esc, formatNtd } from "../i18n.js";
import { SCENARIO_A_WEIGHTS, SCENARIO_B_WEIGHTS, getMetric } from "../scoring.js";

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

export function renderOverviewView(data, live, state) {
  const manualCount = Object.keys(state.manualPriceOverrides || {}).length;
  const anchorP = live.anchorProduct;
  const anchSeqR = getMetric(anchorP, "tier1", "measured_seq_read_mbps");
  const anchIdle = getMetric(anchorP, "tier1", "idle_power_w");
  const anchSust = getMetric(anchorP, "tier2", "post_slc_avg_write_mbps");

  const validSpotCount = new Set(
    (data.prices.offers || []).filter((o) => o.is_valid_spot_price).map((o) => o.sku_id)
  ).size;

  const { cardsA, cardsB } = live;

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
        <div class="kpi-label">情境 B 4TB 客觀勝出</div>
        <div class="kpi-value" style="font-size:15px">${esc(cardsB.value4tb.brand || "")} ${esc(cardsB.value4tb.model || "—")} 4TB</div>
        <div class="kpi-note"><span class="badge ${cardsB.value4tb.status_cls}">${esc(cardsB.value4tb.status_badge)}</span></div>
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
          <h2 class="panel-title">情境 B：Apple Silicon Mac ＋ UGREEN NVMe 外接盒</h2>
          <p class="panel-subtitle">AI 模型（GGUF / MLX / Safetensors）與影音大檔讀取為主；不為外接盒吃不到的峰值速度付溢價。</p>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="btn btn-sm" aria-pressed="${state.scenarioBProfile === "usb_10gbps"}" data-action="set-b-profile" data-val="usb_10gbps">10Gbps USB 盒 (1000 MB/s)</button>
          <button type="button" class="btn btn-sm" aria-pressed="${state.scenarioBProfile === "usb4_40gbps"}" data-action="set-b-profile" data-val="usb4_40gbps">40Gbps USB4 盒 (3800 MB/s)</button>
          <button type="button" class="btn btn-sm btn-primary" data-action="goto-mode" data-scen="b">開啟完整 Mac 模式 &amp; 2TB/4TB 對照 →</button>
        </div>
      </div>

      <div class="grid-auto">
        ${renderDecisionCard(cardsB.primary2tb)}
        ${cardsB.verified2tb ? renderDecisionCard(cardsB.verified2tb) : ""}
        ${renderDecisionCard(cardsB.value4tb)}
        <article class="rec-card">
          <div class="rec-card-top">
            <div>
              <div class="rec-card-kicker">情境 B · 外接盒頻寬分流建議</div>
              <h3 class="rec-sku-name">10Gbps USB vs 40Gbps USB4 策略</h3>
            </div>
            <span class="badge badge-accent">${cardsB.bandwidthSplit.sameWinner ? "10G / 40G 同冠軍" : "依外接盒分流"}</span>
          </div>
          <p style="margin:0;font-size:13px">${esc(cardsB.bandwidthSplit.summary)}</p>
          <div class="rec-pillar">
            <div class="rec-pillar-title">為何不為旗艦峰值付溢價</div>
            <ul>
              <li>10Gbps USB（RTL9210B / 20Gbps 盒在 Mac 降速後）有效上限僅 <strong>1,000 MB/s</strong>，所有 Gen4 碟讀取皆封頂為 1,000 MB/s。</li>
              ${cardsB.bandwidthSplit.savingsVsFlagship !== null ? `<li>相較於購買 Samsung 990 PRO 2TB，選用 10Gbps 首選可現省約 <strong>${formatNtd(cardsB.bandwidthSplit.savingsVsFlagship)}</strong>。</li>` : ""}
              <li>若使用 40Gbps USB4（ASM2464PD，有效上限 3,800 MB/s）且需大量寫入模型，請留意 4TB TLC 大容量每 TB 性價比與雙面散熱墊厚度。</li>
            </ul>
          </div>
          <div style="margin-top:auto">
            <button type="button" class="btn btn-sm" data-action="goto-view" data-view="enclosures">前往 UGREEN 外接盒辨識器 →</button>
          </div>
        </article>
      </div>
    </section>

    <section class="panel">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">基準錨點摘要：${esc(anchorP?.brand || "Crucial")} ${esc(anchorP?.model || "T500")} ${anchorP?.capacity_tb || 2}TB（僅為預設對照錨點，非預設冠軍）</h2>
          <p class="panel-subtitle">所有候選的相對百分比僅在「完全相同測試平台」成立時換算；可在「多品對照」更換錨點。</p>
        </div>
        <button type="button" class="btn btn-sm" data-action="goto-view" data-view="compare">前往同平台多品對照 →</button>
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
  const isA = state.scenarioTab === "a";
  const ranked = isA ? live.rankedAActive : live.rankedBActive;
  const weights = isA ? state.weightsA : state.weightsB;
  const defaultWeights = isA ? SCENARIO_A_WEIGHTS : SCENARIO_B_WEIGHTS;

  const weightSum = Object.values(weights).reduce((a, b) => a + Number(b || 0), 0);

  let rows = ranked.evaluations;
  if (isA) {
    if (state.scenarioAGateFilter !== "all") {
      rows = rows.filter((e) => e.hard_gate.status === state.scenarioAGateFilter);
    }
  } else {
    if (state.scenarioBCap !== "all") {
      rows = rows.filter((e) => String(e.capacity_tb) === state.scenarioBCap);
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
        <input id="w-${key}" type="range" min="0" max="60" step="1" value="${val}" data-action="weight-slider" data-scen="${state.scenarioTab}" data-key="${key}">
        <span class="num" style="text-align:right">${val}</span>
      </div>
    `)
    .join("");

  // 2TB vs 4TB value summary in Scenario B
  const b2vs4Html = !isA
    ? (() => {
        const top2tb = live.rankedB2tb.ranked_purchase_value[0];
        const e2 = live.rankedB2tb.evaluations.find((x) => x.sku_id === top2tb);
        const top4tb = live.rankedB4tb.ranked_purchase_value[0];
        const e4 = live.rankedB4tb.evaluations.find((x) => x.sku_id === top4tb);
        return `
          <div class="callout callout-info" style="margin-top:12px">
            <strong>2TB vs 4TB 容量價值對照（目前頻寬上限 ${state.scenarioBProfile === "usb4_40gbps" ? "3,800" : "1,000"} MB/s）：</strong><br>
            • 2TB 榜首：<strong>${e2 ? `${esc(e2.brand)} ${esc(e2.model)} 2TB` : "—"}</strong>（${e2?.purchase_value?.renormalized ?? "—"} 分｜${formatNtd(e2?.spot_price?.price_per_tb)}/TB｜覆蓋 ${e2?.tier1_coverage?.coverage_pct ?? 0}%）<br>
            • 4TB 榜首：<strong>${e4 ? `${esc(e4.brand)} ${esc(e4.model)} 4TB` : "—"}</strong>（${e4?.purchase_value?.renormalized ?? "—"} 分｜${formatNtd(e4?.spot_price?.price_per_tb)}/TB｜覆蓋 ${e4?.tier1_coverage?.coverage_pct ?? 0}%）
          </div>
        `;
      })()
    : "";

  const tableRowsHtml = rows
    .map((ev) => {
      const p = data.products.find((x) => x.sku_id === ev.sku_id);
      const gate = GATE_LABELS[ev.hard_gate.status] || GATE_LABELS.pending_gate;
      const pv = ev.purchase_value;
      const hw = ev.hardware_fit;
      const sens = ev.ranking.purchase_value_sensitivity;
      const cov = ev.tier1_coverage.coverage_pct;
      const isOos = !ev.spot_price.has_valid_spot_price;
      const objAward = ev.award_eligibility.objective_winner;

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
            <span class="badge ${objAward.eligible ? "badge-pass" : objAward.status_label.includes("高潛力") ? "badge-warn" : ""}">${esc(objAward.status_label)}</span>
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
          <h2 class="panel-title">筆電 Gen3 / Apple Silicon Mac 專屬評分控制台</h2>
          <p class="panel-subtitle">調整通道、外接盒頻寬與自訂權重滑桿後，立即在瀏覽器端透過 <code>scoring.js</code> 重算排名、敏感度與翻盤條件。</p>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="btn" aria-pressed="${isA}" data-action="set-scen-tab" data-val="a">情境 A：筆電 Gen3 (2TB)</button>
          <button type="button" class="btn" aria-pressed="${!isA}" data-action="set-scen-tab" data-val="b">情境 B：Mac ＋ UGREEN 外接盒</button>
        </div>
      </div>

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
          ` : `
            <div class="toolbar">
              <span class="muted">外接盒頻寬上限：</span>
              <button type="button" class="btn btn-sm" aria-pressed="${state.scenarioBProfile === "usb_10gbps"}" data-action="set-b-profile" data-val="usb_10gbps">10Gbps USB (1,000 MB/s)</button>
              <button type="button" class="btn btn-sm" aria-pressed="${state.scenarioBProfile === "usb4_40gbps"}" data-action="set-b-profile" data-val="usb4_40gbps">40Gbps USB4 (3,800 MB/s)</button>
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
          `}
        </div>

        <div class="panel" style="margin:0;background:var(--surface-2)">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:8px;flex-wrap:wrap">
            <h3 class="panel-title" style="font-size:14px">自訂評分權重（目前總和：<span class="num">${weightSum}</span>，引擎自動歸一化至 100%）</h3>
            <button type="button" class="btn btn-sm" data-action="reset-weights" data-scen="${state.scenarioTab}">重設預設權重</button>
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
