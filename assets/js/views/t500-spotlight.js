/**
 * View: Crucial T500 Spotlight & Head-to-Head Matchup
 * Puts Crucial T500 (2TB / 4TB) center-stage with What-If restock pricing,
 * exact flip-price calculation, strengths/weaknesses diagnosis, and head-to-head matrix.
 */

import { estimateAiModelLoad } from "../calculators.js";
import { CONTROVERSY_STATUS_LABELS, GATE_LABELS, esc, formatMetricValue, formatNtd } from "../i18n.js";
import {
  INTERFACE_CAPS_MBPS,
  SCENARIO_A_WEIGHTS,
  SCENARIO_B_WEIGHTS,
  SCENARIO_C_WEIGHTS,
  computeAnchorComparison,
  evaluateSku,
  getMetric
} from "../scoring.js";

function computeExactFlipThreshold(t500Product, competitorScore, scenario, evalOptions) {
  if (!t500Product || typeof competitorScore !== "number") return null;

  const evalAtPrice = (priceNtd) => {
    const res = evaluateSku(t500Product, scenario, {
      ...evalOptions,
      manualPriceOverrides: {
        ...(evalOptions.manualPriceOverrides || {}),
        [t500Product.sku_id]: priceNtd
      }
    });
    return res?.purchase_value?.renormalized ?? null;
  };

  const maxScoreAtLow = evalAtPrice(2000);
  if (maxScoreAtLow === null) return null;
  if (maxScoreAtLow <= competitorScore) {
    return {
      achievable: false,
      maxPossibleScore: maxScoreAtLow,
      gapAtMinPrice: Math.round((competitorScore - maxScoreAtLow) * 10) / 10
    };
  }

  let lo = 2000;
  let hi = 35000;
  for (let i = 0; i < 24; i++) {
    const mid = Math.round((lo + hi) / 2);
    const s = evalAtPrice(mid);
    if (s !== null && s > competitorScore) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const threshold = Math.floor(lo / 10) * 10;
  return {
    achievable: true,
    thresholdNtd: threshold,
    perTbThreshold: Math.round(threshold / t500Product.capacity_tb)
  };
}

function cmpBadge(diff, higherIsBetter = true, unit = "") {
  if (diff === null || diff === undefined || Number.isNaN(diff)) {
    return `<span class="cmp-tag cmp-eq">待查</span>`;
  }
  if (Math.abs(diff) < 0.05) {
    return `<span class="cmp-tag cmp-eq">打平</span>`;
  }
  const t500Better = higherIsBetter ? diff > 0 : diff < 0;
  const sign = diff > 0 ? "+" : "";
  const formatted = Math.abs(diff) >= 100 ? Math.round(diff) : Math.round(diff * 10) / 10;
  return `<span class="cmp-tag ${t500Better ? "cmp-win" : "cmp-lose"}">${t500Better ? "T500 領先" : "T500 落後"} (${sign}${formatted}${unit})</span>`;
}

export function renderT500SpotlightView(data, live, state) {
  const is4tb = state.t500Cap === "4";
  const t500SkuId = is4tb ? "crucial-t500-4tb" : "crucial-t500-2tb";
  const t500Product = data.products.find((p) => p.sku_id === t500SkuId) || data.products[0];

  const scopeMeta = {
    b40: {
      id: "b40",
      label: "情境 B · Apple Silicon Mac ＋ 40Gbps USB4 盒 (3,800 MB/s)",
      scenario: "scenario_b",
      cap: INTERFACE_CAPS_MBPS.usb4_40gbps,
      ranked: live.rankedB40G,
      weights: state.weightsB || SCENARIO_B_WEIGHTS
    },
    b10: {
      id: "b10",
      label: "情境 B · Apple Silicon Mac ＋ 10Gbps USB 盒 (1,000 MB/s)",
      scenario: "scenario_b",
      cap: INTERFACE_CAPS_MBPS.usb_10gbps,
      ranked: live.rankedB10G,
      weights: state.weightsB || SCENARIO_B_WEIGHTS
    },
    c40: {
      id: "c40",
      label: "情境 C · 長期外接雜檔儲存模式 (40Gbps USB4 · 穩定40%/價容30%)",
      scenario: "scenario_c",
      cap: INTERFACE_CAPS_MBPS.usb4_40gbps,
      ranked: live.rankedC40G,
      weights: state.weightsC || SCENARIO_C_WEIGHTS
    },
    a4: {
      id: "a4",
      label: "情境 A · Gen3 x4 筆電 (3,500 MB/s · 限 2TB 單面)",
      scenario: "scenario_a",
      cap: INTERFACE_CAPS_MBPS.gen3_x4,
      ranked: live.rankedAX4,
      weights: state.weightsA || SCENARIO_A_WEIGHTS
    }
  }[state.t500Scope] || {
    id: "b40",
    label: "情境 B · Apple Silicon Mac ＋ 40Gbps USB4 盒 (3,800 MB/s)",
    scenario: "scenario_b",
    cap: INTERFACE_CAPS_MBPS.usb4_40gbps,
    ranked: live.rankedB40G,
    weights: state.weightsB || SCENARIO_B_WEIGHTS
  };

  const ranked = scopeMeta.ranked;
  const evalMap = new Map(ranked.evaluations.map((e) => [e.sku_id, e]));
  const t500Eval = evalMap.get(t500SkuId);

  const pvOrder = ranked.ranked_purchase_value || [];
  const hwOrder = ranked.ranked_hardware_fit || [];
  const t500PvRank = pvOrder.indexOf(t500SkuId) >= 0 ? pvOrder.indexOf(t500SkuId) + 1 : null;
  const t500HwRank = hwOrder.indexOf(t500SkuId) >= 0 ? hwOrder.indexOf(t500SkuId) + 1 : null;

  // Top competitor excluding T500 itself (same capacity if Scenario B 4TB comparison makes sense, plus overall top)
  const topPeerOverall = pvOrder
    .filter((id) => id !== t500SkuId)
    .map((id) => evalMap.get(id))
    .find(Boolean);

  const topPeerSameCap = pvOrder
    .filter((id) => id !== t500SkuId)
    .map((id) => evalMap.get(id))
    .find((e) => e && e.capacity_tb === t500Product.capacity_tb);

  const targetCompetitor = is4tb && scopeMeta.scenario === "scenario_b"
    ? topPeerSameCap || topPeerOverall
    : topPeerOverall;

  const flipCalc = computeExactFlipThreshold(
    t500Product,
    targetCompetitor?.purchase_value?.renormalized ?? null,
    scopeMeta.scenario,
    {
      prices: data.prices.offers || [],
      compatibility: data.compatibility || [],
      manualPriceOverrides: state.manualPriceOverrides || {},
      customWeights: scopeMeta.weights,
      interfaceCapMbps: scopeMeta.cap,
      enclosureId: scopeMeta.scenario === "scenario_b" ? (state.scenarioBEnclosure || null) : null
    }
  );

  const hasManual = Object.prototype.hasOwnProperty.call(state.manualPriceOverrides || {}, t500SkuId);
  const currentPrice = t500Eval?.spot_price?.total_ntd ?? null;
  const currentPerTb = t500Eval?.spot_price?.price_per_tb ?? null;

  // What-If presets
  const whatIfPresets = is4tb
    ? [
        { label: "目前現貨 NT$23,999", price: 23999 },
        { label: "同 990 EVO Plus 4TB (NT$20,999)", price: 20999 },
        { label: "促銷假設 NT$19,500", price: 19500 }
      ]
    : [
        { label: "目前 3P 現貨 NT$13,450", price: 13450 },
        { label: "補貨原價假設 NT$11,500", price: 11500 },
        { label: "特價假設 NT$10,500", price: 10500 }
      ];

  // Peer list
  const rawPeers = is4tb ? state.t500Peers4tb : state.t500Peers2tb;
  const peerIds = rawPeers.filter((id) => id !== t500SkuId && evalMap.has(id));
  const cols = [t500Product, ...peerIds.map((id) => data.products.find((p) => p.sku_id === id)).filter(Boolean)];

  const availableToAdd = data.products.filter(
    (p) => p.sku_id !== t500SkuId && !peerIds.includes(p.sku_id)
  );

  const cmp = computeAnchorComparison(data.products, t500SkuId);
  const sourceMap = new Map(data.sources.map((s) => [s.source_id, s]));
  const t500Controversy = (data.controversies || []).find((c) => c.controversy_id === "01-crucial-t500");

  const t500Gate = GATE_LABELS[t500Eval?.hard_gate?.status || "pending_gate"];
  const t500PvScore = t500Eval?.purchase_value?.renormalized ?? null;
  const t500HwScore = t500Eval?.hardware_fit?.renormalized ?? null;

  const t500Read = getMetric(t500Product, "tier1", "measured_seq_read_mbps").known
    ? getMetric(t500Product, "tier1", "measured_seq_read_mbps").value
    : getMetric(t500Product, "tier1", "official_seq_read_mbps").value;
  const t500Idle = getMetric(t500Product, "tier1", "idle_power_w").value;
  const t500Temp = getMetric(t500Product, "tier1", "max_temp_c").value;
  const t500Sust = getMetric(t500Product, "tier2", "post_slc_avg_write_mbps").value;
  const t500TbwTb = getMetric(t500Product, "tier1", "tbw_per_tb").value;

  const matrixRows = [
    {
      label: "購買價值分 & 榜內排名",
      render: (p) => {
        const ev = evalMap.get(p.sku_id);
        const s = ev?.purchase_value?.renormalized ?? null;
        const rk = pvOrder.indexOf(p.sku_id) >= 0 ? `#${pvOrder.indexOf(p.sku_id) + 1}` : "未入榜";
        const g = GATE_LABELS[ev?.hard_gate?.status || "pending_gate"];
        const diffHtml =
          p.sku_id !== t500SkuId && s !== null && t500PvScore !== null
            ? cmpBadge(t500PvScore - s, true, " 分")
            : "";
        return `
          <div><strong>${s !== null ? s : "無報價"}</strong> <span class="badge ${g.cls}">${p.sku_id === t500SkuId ? rk : `${rk} · ${g.text}`}</span></div>
          ${diffHtml}
        `;
      }
    },
    {
      label: "純硬體適配分（無價格）",
      render: (p) => {
        const ev = evalMap.get(p.sku_id);
        const s = ev?.hardware_fit?.renormalized ?? null;
        const rk = hwOrder.indexOf(p.sku_id) >= 0 ? `#${hwOrder.indexOf(p.sku_id) + 1}` : "—";
        const diffHtml =
          p.sku_id !== t500SkuId && s !== null && t500HwScore !== null
            ? cmpBadge(t500HwScore - s, true, " 分")
            : "";
        return `<div><strong>${s ?? "—"}</strong> <span class="muted">(${rk})</span></div>${diffHtml}`;
      }
    },
    {
      label: "有效現貨價 / 每 TB 價",
      render: (p) => {
        const ev = evalMap.get(p.sku_id);
        if (!ev?.spot_price?.has_valid_spot_price) {
          return `<span class="badge badge-fail">缺貨 / 無現貨價</span>`;
        }
        const ptb = ev.spot_price.price_per_tb;
        const diffHtml =
          p.sku_id !== t500SkuId && ptb && currentPerTb
            ? cmpBadge(currentPerTb - ptb, false, "/TB")
            : "";
        return `
          <div><strong>${formatNtd(ev.spot_price.total_ntd)}</strong></div>
          <div class="muted" style="font-size:11px">${formatNtd(ptb)}/TB · ${esc(ev.spot_price.store_name)}${ev.spot_price.is_manual_override ? " (模擬)" : ""}</div>
          ${diffHtml}
        `;
      }
    },
    {
      label: "待機 / 讀 / 峰值功耗",
      render: (p) => {
        const id = getMetric(p, "tier1", "idle_power_w");
        const rd = getMetric(p, "tier1", "active_read_power_w");
        const mx = getMetric(p, "tier1", "max_power_w");
        const diffHtml =
          p.sku_id !== t500SkuId && id.known && t500Idle !== null && t500Idle !== undefined
            ? cmpBadge(Number(t500Idle) - Number(id.value), false, "W待機")
            : "";
        return `
          <div>${id.known ? id.value + "W" : "未知"} / ${rd.known ? rd.value + "W" : "未知"} / ${mx.known ? mx.value + "W" : "未知"}</div>
          ${diffHtml}
        `;
      }
    },
    {
      label: "最高溫度 / 溫控降速",
      render: (p) => {
        const tp = getMetric(p, "tier1", "max_temp_c");
        const th = getMetric(p, "tier1", "thermal_throttling");
        const diffHtml =
          p.sku_id !== t500SkuId && tp.known && t500Temp !== null && t500Temp !== undefined
            ? cmpBadge(Number(t500Temp) - Number(tp.value), false, "°C")
            : "";
        return `<div>${tp.known ? tp.value + "°C" : "未知"} / ${th.known ? esc(th.value) : "未知"}</div>${diffHtml}`;
      }
    },
    {
      label: `有效讀速（上限 ${scopeMeta.cap} MB/s）& 40GB 模型讀檔`,
      render: (p) => {
        const mRead = getMetric(p, "tier1", "measured_seq_read_mbps").known
          ? getMetric(p, "tier1", "measured_seq_read_mbps")
          : getMetric(p, "tier1", "official_seq_read_mbps");
        if (!mRead.known) return `<span class="muted">未知</span>`;
        const eff = Math.min(Number(mRead.value), scopeMeta.cap);
        const ai = estimateAiModelLoad({ modelSizeGB: 40, ssdReadMBps: Number(mRead.value), interfaceCapMBps: scopeMeta.cap });
        const t500Eff = t500Read ? Math.min(Number(t500Read), scopeMeta.cap) : null;
        const diffHtml =
          p.sku_id !== t500SkuId && t500Eff !== null
            ? cmpBadge(t500Eff - eff, true, " MB/s")
            : "";
        return `
          <div><strong>${eff} MB/s</strong> <span class="muted">(原始 ${mRead.value})</span></div>
          <div class="muted" style="font-size:11px">40GB 純讀約 ${ai.pureDiskReadSeconds} 秒</div>
          ${diffHtml}
        `;
      }
    },
    {
      label: "緩外持續寫入（Tier 2）",
      render: (p) => {
        const sw = getMetric(p, "tier2", "post_slc_avg_write_mbps");
        const diffHtml =
          p.sku_id !== t500SkuId && sw.known && t500Sust !== null && t500Sust !== undefined
            ? cmpBadge(Number(t500Sust) - Number(sw.value), true, " MB/s")
            : "";
        return `<div>${sw.known ? sw.value + " MB/s" : "未知"}</div>${diffHtml}`;
      }
    },
    {
      label: "單雙面 / NAND / DRAM",
      render: (p) => {
        const ss = getMetric(p, "tier1", "single_sided");
        const thick = getMetric(p, "tier1", "thickness_mm");
        const nand = getMetric(p, "tier1", "nand_type");
        const dram = getMetric(p, "tier1", "dram_mb");
        return `
          <div>${ss.known ? (ss.value ? "單面" : "雙面") : "未知"} ${thick.known ? `(${thick.value}mm)` : ""}</div>
          <div class="muted" style="font-size:11px">${esc(nand.value ?? "未知")} · ${dram.known ? (Number(dram.value) > 0 ? dram.value + "MB DRAM" : "DRAM-less HMB") : "DRAM 未知"}</div>
        `;
      }
    },
    {
      label: "保固 / TBW/TB / 換料風險",
      render: (p) => {
        const yr = getMetric(p, "tier1", "warranty_years");
        const tbw = getMetric(p, "tier1", "tbw_per_tb");
        const bom = getMetric(p, "tier1", "bom_swap_risk");
        const diffHtml =
          p.sku_id !== t500SkuId && tbw.known && t500TbwTb !== null && t500TbwTb !== undefined
            ? cmpBadge(Number(t500TbwTb) - Number(tbw.value), true, " TBW/TB")
            : "";
        return `
          <div>${yr.known ? yr.value + "年" : "?"} · ${tbw.known ? tbw.value + " TBW/TB" : "?"}</div>
          <div class="muted" style="font-size:11px">換料風險：${esc(bom.value ?? "未知")}</div>
          ${diffHtml}
        `;
      }
    },
    {
      label: "同測試平台相對值（T500 = 100%）",
      render: (p) => {
        if (p.sku_id === t500SkuId) {
          return `<span class="badge badge-accent">基準 100%</span><div class="muted" style="font-size:11px">${esc(cmp.comparable_platforms.join(", ") || "無")}</div>`;
        }
        const match = cmp.comparisons.find((c) => c.sku_id === p.sku_id);
        if (!match) {
          return `<span class="badge badge-warn">非同平台不可換算</span>`;
        }
        const mRead = match.metrics.seq_read_mbps;
        const mIdle = match.metrics.idle_power_w;
        const mSust = match.metrics.sustained_write_mbps;
        return `
          <div style="font-size:11.5px;white-space:normal">
            <div><code>${esc(match.platform)}</code></div>
            ${mRead ? `<div>讀速：${mRead.pct_of_anchor}%</div>` : ""}
            ${mIdle ? `<div>待機：${mIdle.pct_of_anchor}%</div>` : ""}
            ${mSust ? `<div>緩外寫：${mSust.pct_of_anchor}%</div>` : ""}
          </div>
        `;
      }
    }
  ];

  const t500ReadMbpsForCalc = t500Read || 7400;

  return `
    <section class="panel">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">Crucial T500 主角對照工作台（${t500Product.capacity_tb}TB）</h2>
          <p class="panel-subtitle">以 <strong>Crucial T500</strong> 為對決主角，透過實測數據、What-If 補貨模擬價與精準翻盤價，檢視「究竟是介面封頂、高溫還是台灣現貨溢價讓它失分」。</p>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="btn btn-sm" aria-pressed="${!is4tb}" data-action="set-t500-cap" data-val="2">Crucial T500 2TB</button>
          <button type="button" class="btn btn-sm" aria-pressed="${is4tb}" data-action="set-t500-cap" data-val="4">Crucial T500 4TB</button>
          <button type="button" class="btn btn-sm" data-action="inspect-sku" data-sku="${esc(t500SkuId)}">展開 T500 證據抽屜</button>
          <button type="button" class="btn btn-sm btn-primary" data-action="t500-to-calc" data-speed="${esc(t500ReadMbpsForCalc)}" data-scope="${esc(scopeMeta.id)}">帶入計算器 →</button>
        </div>
      </div>

      <div class="toolbar">
        <span class="muted">對決情境視角：</span>
        <button type="button" class="btn btn-sm" aria-pressed="${scopeMeta.id === "b40"}" data-action="set-t500-scope" data-val="b40">情境 B · 40Gbps USB4 盒 (3,800 MB/s)</button>
        <button type="button" class="btn btn-sm" aria-pressed="${scopeMeta.id === "b10"}" data-action="set-t500-scope" data-val="b10">情境 B · 10Gbps USB 盒 (1,000 MB/s)</button>
        <button type="button" class="btn btn-sm" aria-pressed="${scopeMeta.id === "c40"}" data-action="set-t500-scope" data-val="c40">情境 C · 長期外接雜檔儲存 (40G)</button>
        <button type="button" class="btn btn-sm" aria-pressed="${scopeMeta.id === "a4"}" data-action="set-t500-scope" data-val="a4">情境 A · Gen3 x4 筆電 (3,500 MB/s)</button>
      </div>

      <div class="kpi-strip">
        <div class="kpi-card">
          <div class="kpi-label">T500 ${t500Product.capacity_tb}TB 綜合購買排名</div>
          <div class="kpi-value">${t500PvRank ? `#${t500PvRank}` : "—"} <span style="font-size:14px;color:var(--accent)">(${t500PvScore ?? "無報價"} 分)</span></div>
          <div class="kpi-note">
            <span class="badge ${t500Gate.cls}">${t500Gate.text}</span>
            <span class="muted">覆蓋 ${t500Eval?.tier1_coverage?.coverage_pct ?? 0}%</span>
          </div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">純硬體適配分（無價格影響）</div>
          <div class="kpi-value">${t500HwRank ? `#${t500HwRank}` : "—"} <span style="font-size:14px;color:var(--green)">(${t500HwScore ?? "—"} 分)</span></div>
          <div class="kpi-note">單面 + 獨立 DRAM + 低讀功耗實力</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">目前採用價格（${hasManual ? "模擬價" : "台灣現貨"}）</div>
          <div class="kpi-value" style="font-size:18px">${currentPrice ? formatNtd(currentPrice) : "缺貨"}</div>
          <div class="kpi-note">
            ${currentPerTb ? `${formatNtd(currentPerTb)}/TB` : "無現貨價"}
            ${targetCompetitor?.spot_price?.price_per_tb && currentPerTb
              ? ` · 較 #1 (${esc(targetCompetitor.model)} ${targetCompetitor.capacity_tb}TB) ${currentPerTb > targetCompetitor.spot_price.price_per_tb ? "貴" : "省"} ${formatNtd(Math.abs(currentPerTb - targetCompetitor.spot_price.price_per_tb))}/TB`
              : ""}
          </div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">反超「${esc(targetCompetitor?.model || "冠軍")} ${targetCompetitor?.capacity_tb || ""}TB」門檻</div>
          <div class="kpi-value" style="font-size:17px">
            ${t500Eval?.hard_gate?.status === "fail"
              ? "受限 Hard Gate"
              : flipCalc?.achievable
              ? (t500PvRank === 1 ? `已居第 1（≤ ${formatNtd(flipCalc.thresholdNtd)}）` : `≤ ${formatNtd(flipCalc.thresholdNtd)}`)
              : "單靠降價無法反超"}
          </div>
          <div class="kpi-note">
            ${t500Eval?.hard_gate?.status === "fail"
              ? esc(t500Eval.hard_gate.reasons[0] || "不符此情境硬性條件")
              : flipCalc?.achievable
              ? `約 ${formatNtd(flipCalc.perTbThreshold)}/TB 即可在此視角反超第 1 名`
              : `即便價格滿分仍落後約 ${flipCalc?.gapAtMinPrice ?? "?"} 分（溫控/相容差）`}
          </div>
        </div>
      </div>

      <div class="callout callout-info whatif-bar">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
          <div>
            <strong>What-If T500 ${t500Product.capacity_tb}TB 補貨價模擬：</strong>
            <span class="muted">一鍵測試通路補貨回穩後 T500 是否翻盤（同步連動全站「台灣價格」手動覆寫）。</span>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
            ${whatIfPresets.map((pr) => `
              <button type="button" class="btn btn-sm" aria-pressed="${Number(currentPrice) === pr.price}" data-action="set-t500-whatif" data-sku="${esc(t500SkuId)}" data-price="${pr.price}">${esc(pr.label)}</button>
            `).join("")}
            <label class="field-inline">自訂 NTD
              <input class="input input-sm num" type="number" min="500" step="100" style="width:104px" value="${currentPrice || ""}" placeholder="輸入金額" data-action="manual-price-input" data-sku="${esc(t500SkuId)}">
            </label>
            ${hasManual ? `<button type="button" class="btn btn-sm" data-action="clear-manual-price" data-sku="${esc(t500SkuId)}">還原實際現貨</button>` : ""}
          </div>
        </div>
      </div>
    </section>

    <section class="panel">
      <div class="grid-2">
        <div class="panel" style="margin:0;background:var(--surface-2)">
          <h3 class="panel-title" style="font-size:14px;color:var(--green);margin-bottom:8px">T500 ${t500Product.capacity_tb}TB 贏在哪（實證硬體優點）</h3>
          <ul style="margin:0;padding-left:18px;font-size:12.5px;display:flex;flex-direction:column;gap:5px">
            <li><strong>單面薄型結構（2.3mm）</strong>：無論 ${is4tb ? "4TB" : "2TB"} 皆為單面顆粒，裝進空間只有 2.5mm 的薄型 40Gbps USB4 外接盒（如 UGREEN CM642）完全不壓迫背面墊片。</li>
            <li><strong>獨立 LPDDR4 DRAM（${is4tb ? "4GB" : "2GB"}）</strong>：隨機小檔與系統混合負載穩定度優於 DRAM-less 碟，在情境 ${is4tb ? "B" : "A/B"} 的 DRAM 指標拿滿分 100。</li>
            ${!is4tb
              ? `<li><strong>讀取能效優秀（TPU 2.3W / ASPM 待機 0.088W）</strong>：情境 A 功耗得分高達 84.1，並非高耗電發熱怪物。</li>`
              : `<li><strong>95.3% 高資料覆蓋率</strong>：原廠與 Tom's Hardware 4TB 實測齊備（寫入僅微幅缺少獨立 Quarch 功耗表），可信度遠高於無實測的 4TB 產品。</li>`}
            <li><strong>讀速在 40Gbps / Gen3 皆跑滿上限</strong>：實測讀速 7,100–7,400 MB/s，對 40Gbps USB4（3,800 MB/s）與 Gen3（3,500 MB/s）都拿滿速度分。</li>
          </ul>
        </div>
        <div class="panel" style="margin:0;background:var(--surface-2)">
          <h3 class="panel-title" style="font-size:14px;color:var(--amber);margin-bottom:8px">T500 ${t500Product.capacity_tb}TB 輸在哪（實際扣分原因）</h3>
          <ul style="margin:0;padding-left:18px;font-size:12.5px;display:flex;flex-direction:column;gap:5px">
            <li><strong>Gen4 峰值紅利被介面封頂吃掉</strong>：40Gbps USB4 盒上限 3,800 MB/s、Gen3 筆電上限 3,500 MB/s，T500 與 990 EVO Plus 都封頂拿同分，拉不開讀寫差距。</li>
            <li><strong>台灣現貨溢價過高</strong>：${is4tb ? "4TB 賣 NT$23,999，比單面同級的 Samsung 990 EVO Plus 4TB（NT$20,999）貴了 NT$3,000（+750/TB）。" : "直營與欣亞（NT$11,500）缺貨，只剩 3P 現貨 NT$13,450，比 990 EVO Plus 2TB 貴 NT$2,250。"}</li>
            <li><strong>溫控與外接相容分數較低</strong>：裸條高載達 78°C（mild throttling），對比 990 EVO Plus（65°C / 51°C 無降速）；早期搭配 JMS583 等舊 USB 橋接有斷線紀錄，且 Crucial Storage Executive 僅支援 Windows。</li>
            <li><strong>緩外持續寫入落差</strong>：超出 ~422–700GB SLC 快取後會降至 ~460 MB/s（僅於情境 B 佔 3% 權重，屬次要考量）。</li>
          </ul>
        </div>
      </div>
    </section>

    <section class="panel">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">T500 單挑逐項對決矩陣（${esc(scopeMeta.label)}）</h2>
          <p class="panel-subtitle">左側固定項目欄，第二欄高亮為 <strong>Crucial T500 ${t500Product.capacity_tb}TB</strong>；右側可自由增減任何容量對手比對。</p>
        </div>
        <div class="toolbar" style="margin:0">
          <label class="field-inline">加入單挑對手
            <select class="select input-sm" data-action="add-t500-peer">
              <option value="">＋ 選擇產品加入對決...</option>
              ${availableToAdd.map((p) => `<option value="${esc(p.sku_id)}">${esc(p.brand)} ${esc(p.model)} ${p.capacity_tb}TB</option>`).join("")}
            </select>
          </label>
        </div>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>對決指標</th>
              ${cols.map((p) => {
                const isHero = p.sku_id === t500SkuId;
                return `
                  <th class="${isHero ? "t500-hero-col" : ""}">
                    ${esc(p.brand)} ${esc(p.model)} ${p.capacity_tb}TB
                    ${isHero
                      ? `<span class="badge badge-accent">主角</span>`
                      : `<button type="button" class="btn btn-sm" style="margin-left:4px" data-action="remove-t500-peer" data-sku="${esc(p.sku_id)}">移除</button>`}
                  </th>
                `;
              }).join("")}
            </tr>
          </thead>
          <tbody>
            ${matrixRows.map((row) => `
              <tr>
                <td><strong>${esc(row.label)}</strong></td>
                ${cols.map((p) => `
                  <td class="num ${p.sku_id === t500SkuId ? "t500-hero-col" : ""}" style="white-space:normal;min-width:175px">
                    ${row.render(p)}
                  </td>
                `).join("")}
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </section>

    ${t500Controversy ? `
      <section class="panel">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Crucial T500 核心爭議獨立查核快覽</h2>
            <p class="panel-subtitle">${esc(t500Controversy.topic)}</p>
          </div>
          <span class="badge ${(CONTROVERSY_STATUS_LABELS[t500Controversy.status] || { cls: "badge-warn" }).cls}">
            ${esc((CONTROVERSY_STATUS_LABELS[t500Controversy.status] || { text: t500Controversy.status }).text)}
          </span>
        </div>
        <div class="kv-grid">
          <div class="kv-item">
            <div class="kv-label">原說法</div>
            <div class="kv-val" style="font-weight:400">${esc(t500Controversy.original_claim)}</div>
          </div>
          <div class="kv-item">
            <div class="kv-label">實證結論</div>
            <div class="kv-val" style="font-weight:400">${esc(t500Controversy.conclusion)}</div>
          </div>
          <div class="kv-item">
            <div class="kv-label">對情境 A / B 實際影響</div>
            <div class="kv-val" style="font-weight:400">
              <div><strong>A：</strong>${esc(t500Controversy.impact_scenario_a)}</div>
              <div style="margin-top:4px"><strong>B：</strong>${esc(t500Controversy.impact_scenario_b)}</div>
            </div>
          </div>
        </div>
        <div style="margin-top:8px">
          ${(t500Controversy.source_ids || []).map((sid) => {
            const s = sourceMap.get(sid);
            return s ? `<a class="source-chip" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.publisher)} (${esc(s.published_date || s.accessed_date)})</a>` : "";
          }).join("")}
        </div>
      </section>
    ` : ""}
  `;
}
