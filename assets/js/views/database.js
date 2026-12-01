/**
 * Views: Full Database Table (sticky header + sticky 1st col + evidence drawer) & Multi-SKU Comparison
 */

import {
  EVIDENCE_TYPE_LABELS,
  GATE_LABELS,
  TIER1_FIELD_LABELS,
  TIER2_FIELD_LABELS,
  esc,
  formatMetricValue,
  formatNtd
} from "../i18n.js";
import { computeAnchorComparison, getMetric } from "../scoring.js";

function renderEvidenceDrawer(product, evalA, evalB, data) {
  const sourceMap = new Map(data.sources.map((s) => [s.source_id, s]));
  const skuOffers = (data.prices.offers || []).filter((o) => o.sku_id === product.sku_id);

  const renderMetricGroup = (groupObj, labels) =>
    Object.entries(labels)
      .map(([k, label]) => {
        const m = groupObj?.[k];
        const status = m?.status || "unknown";
        const badgeCls = status === "verified" ? "badge-pass" : status === "conflicting" ? "badge-warn" : "";
        const srcHtml = (m?.source_ids || [])
          .map((sid) => {
            const s = sourceMap.get(sid);
            return s
              ? `<a class="source-chip" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" title="${esc(s.test_conditions || "")}">${esc(s.publisher)} (${esc(s.published_date || s.accessed_date)}) · ${esc(EVIDENCE_TYPE_LABELS[s.evidence_type] || s.evidence_type)} [${esc(s.credibility)}]</a>`
              : `<span class="source-chip">${esc(sid)}</span>`;
          })
          .join("");
        return `
          <div class="kv-item">
            <div class="kv-label">${esc(label)} <span class="badge ${badgeCls}" style="font-size:10px;padding:0 5px">${esc(status)}</span></div>
            <div class="kv-val num">${esc(formatMetricValue(m))}</div>
            ${m?.condition ? `<div class="muted" style="font-size:11px;margin-top:2px">條件：${esc(m.condition)}</div>` : ""}
            ${m?.notes ? `<div class="muted" style="font-size:11px;margin-top:2px">備註：${esc(m.notes)}</div>` : ""}
            ${srcHtml ? `<div style="margin-top:4px">${srcHtml}</div>` : ""}
          </div>
        `;
      })
      .join("");

  const offersHtml = skuOffers.length
    ? skuOffers
        .map(
          (o) =>
            `<li><strong>${esc(o.store_name)}</strong>：${o.is_valid_spot_price ? formatNtd(o.total_ntd) : "無有效現貨價"}（${esc(o.stock_status)}）— <a href="${esc(o.url)}" target="_blank" rel="noopener noreferrer">查看商品頁</a> · 查價時間 ${esc(o.checked_at)}</li>`
        )
        .join("")
    : "<li>目前收錄通路尚無此 SKU 列表（可於「台灣價格與覆寫」手動輸入實購價）。</li>";

  return `
    <div style="display:flex;flex-direction:column;gap:12px">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
        <div>
          <strong>${esc(product.brand)} ${esc(product.model)} ${product.capacity_tb}TB</strong>
          <span class="mono muted">(${esc(product.part_number || product.sku_id)})</span>
          <span class="badge">${esc(product.milestone)}</span>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <span class="badge ${GATE_LABELS[evalA.hard_gate.status].cls}">情境 A：${GATE_LABELS[evalA.hard_gate.status].text}</span>
          <span class="badge ${GATE_LABELS[evalB.hard_gate.status].cls}">情境 B：${GATE_LABELS[evalB.hard_gate.status].text}</span>
          <button type="button" class="btn btn-sm" data-action="toggle-drawer" data-sku="${esc(product.sku_id)}">收合證據抽屜</button>
        </div>
      </div>

      ${product.notes ? `<div class="callout" style="margin:0">${esc(product.notes)}</div>` : ""}

      <div>
        <div class="rec-pillar-title">台灣通路報價快照</div>
        <ul style="margin:4px 0 0;padding-left:18px;font-size:12px">${offersHtml}</ul>
      </div>

      <div>
        <div class="rec-pillar-title">Tier 1 核心規格與實測證據（覆蓋率 ${evalA.tier1_coverage.coverage_pct}%）</div>
        <div class="kv-grid">${renderMetricGroup(product.tier1, TIER1_FIELD_LABELS)}</div>
      </div>

      <div>
        <div class="rec-pillar-title">Tier 2 進階實測（查無以 unknown 止損標記）</div>
        <div class="kv-grid">${renderMetricGroup(product.tier2, TIER2_FIELD_LABELS)}</div>
      </div>
    </div>
  `;
}

export function renderDatabaseView(data, live, state) {
  const f = state.dbFilters;
  const evalAMap = new Map(live.rankedAActive.evaluations.map((e) => [e.sku_id, e]));
  const evalBMap = new Map(live.rankedBActive.evaluations.map((e) => [e.sku_id, e]));

  let items = data.products.map((p) => {
    const eA = evalAMap.get(p.sku_id);
    const eB = evalBMap.get(p.sku_id);
    return { p, eA, eB };
  });

  // Filters
  const q = f.query.trim().toLowerCase();
  if (q) {
    items = items.filter(({ p }) => {
      const hay = `${p.brand} ${p.model} ${p.sku_id} ${p.part_number || ""} ${getMetric(p, "tier1", "controller").value || ""} ${getMetric(p, "tier1", "nand_detail").value || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }
  if (f.capacity !== "all") items = items.filter(({ p }) => String(p.capacity_tb) === f.capacity);
  if (f.nand !== "all") items = items.filter(({ p }) => getMetric(p, "tier1", "nand_type").value === f.nand);
  if (f.dram !== "all") {
    items = items.filter(({ p }) => {
      const dm = getMetric(p, "tier1", "dram_mb");
      if (f.dram === "yes") return dm.known && Number(dm.value) > 0;
      if (f.dram === "no") return dm.known && Number(dm.value) === 0;
      return true;
    });
  }
  if (f.singleSided !== "all") {
    items = items.filter(({ p }) => {
      const ss = getMetric(p, "tier1", "single_sided");
      if (f.singleSided === "yes") return ss.known && ss.value === true;
      if (f.singleSided === "no") return ss.known && ss.value === false;
      if (f.singleSided === "unknown") return !ss.known;
      return true;
    });
  }
  if (f.gateStatus !== "all") {
    items = items.filter(({ eA, eB }) => {
      const g = f.gateScope === "scenario_b" ? eB.hard_gate.status : eA.hard_gate.status;
      return g === f.gateStatus;
    });
  }
  if (f.stock !== "all") {
    items = items.filter(({ eA }) =>
      f.stock === "in_stock" ? eA.spot_price.has_valid_spot_price : !eA.spot_price.has_valid_spot_price
    );
  }

  // Sort
  const getSortVal = ({ p, eA, eB }) => {
    switch (f.sortBy) {
      case "pv_a": return eA.purchase_value.renormalized ?? -1;
      case "hw_a": return eA.hardware_fit.renormalized ?? -1;
      case "pv_b": return eB.purchase_value.renormalized ?? -1;
      case "price": return eA.spot_price.total_ntd ?? 9999999;
      case "price_tb": return eA.spot_price.price_per_tb ?? 9999999;
      case "cov": return eA.tier1_coverage.coverage_pct ?? 0;
      case "seq_r": return getMetric(p, "tier1", "measured_seq_read_mbps").value ?? getMetric(p, "tier1", "official_seq_read_mbps").value ?? 0;
      case "idle_w": return getMetric(p, "tier1", "idle_power_w").value ?? 999;
      case "tbw": return getMetric(p, "tier1", "tbw").value ?? 0;
      default: return p.sku_id;
    }
  };
  items.sort((a, b) => {
    const va = getSortVal(a);
    const vb = getSortVal(b);
    if (typeof va === "string" && typeof vb === "string") {
      return f.sortDir === "asc" ? va.localeCompare(vb) : vb.localeCompare(va);
    }
    return f.sortDir === "asc" ? va - vb : vb - va;
  });

  const sortBtn = (col, label) => {
    const arrow = f.sortBy === col ? (f.sortDir === "asc" ? " ▲" : " ▼") : "";
    return `<button type="button" class="sort-btn" data-action="db-sort" data-col="${col}">${esc(label)}${arrow}</button>`;
  };

  const rowsHtml = items
    .map(({ p, eA, eB }) => {
      const isExpanded = state.expandedSkus.has(p.sku_id);
      const isCompared = state.compareSkus.includes(p.sku_id);
      const isOos = !eA.spot_price.has_valid_spot_price;
      const ss = getMetric(p, "tier1", "single_sided");
      const nand = getMetric(p, "tier1", "nand_type");
      const dram = getMetric(p, "tier1", "dram_mb");
      const seqR = getMetric(p, "tier1", "measured_seq_read_mbps");
      const offR = getMetric(p, "tier1", "official_seq_read_mbps");
      const idleW = getMetric(p, "tier1", "idle_power_w");
      const temp = getMetric(p, "tier1", "max_temp_c");
      const tbw = getMetric(p, "tier1", "tbw");
      const bom = getMetric(p, "tier1", "bom_swap_risk");
      const gA = GATE_LABELS[eA.hard_gate.status];
      const gB = GATE_LABELS[eB.hard_gate.status];

      return `
        <tr class="${isOos ? "is-oos" : ""}">
          <td>
            <div style="display:flex;align-items:center;gap:6px">
              <input type="checkbox" ${isCompared ? "checked" : ""} data-action="toggle-compare" data-sku="${esc(p.sku_id)}" aria-label="勾選 ${esc(p.sku_id)} 加入對照">
              <div>
                <strong>${esc(p.brand)} ${esc(p.model)}</strong> <span class="badge">${p.capacity_tb}TB</span>
                ${p.is_anchor ? `<span class="badge badge-accent">T500錨點</span>` : ""}
                ${isOos ? `<span class="badge badge-fail">缺貨/無現貨價</span>` : ""}
              </div>
            </div>
          </td>
          <td class="num">${p.capacity_tb} TB</td>
          <td>Gen${getMetric(p, "tier1", "pcie_gen").value ?? "?"} x${getMetric(p, "tier1", "pcie_lanes").value ?? "?"}</td>
          <td>${ss.known ? (ss.value ? `<span class="badge badge-pass">單面</span>` : `<span class="badge badge-warn">雙面</span>`) : `<span class="badge">未知</span>`}</td>
          <td><span class="badge ${nand.value === "TLC" ? "badge-pass" : nand.value === "QLC" ? "badge-warn" : "badge-red"}">${esc(nand.value ?? "未知")}</span></td>
          <td class="num">${dram.known ? (Number(dram.value) > 0 ? `${dram.value} MB` : "無 (HMB)") : "未知"}</td>
          <td>${esc(getMetric(p, "tier1", "controller").value || "未知")}</td>
          <td class="num">${seqR.known ? `${seqR.value} (實測)` : offR.known ? `${offR.value} (官)` : "未知"}</td>
          <td class="num">${idleW.known ? `${idleW.value}W` : "未知"} / ${temp.known ? `${temp.value}°C` : "未知"}</td>
          <td class="num">${tbw.known ? tbw.value : "未知"}</td>
          <td><span class="badge ${bom.value === "high" ? "badge-fail" : bom.value === "medium" ? "badge-warn" : ""}">${esc(bom.value || "未知")}</span></td>
          <td class="num">
            ${eA.spot_price.has_valid_spot_price
              ? `<strong>${formatNtd(eA.spot_price.total_ntd)}</strong><div class="muted" style="font-size:11px">${formatNtd(eA.spot_price.price_per_tb)}/TB · ${esc(eA.spot_price.store_name)}</div>`
              : `<span class="badge badge-fail">缺貨 / 無報價</span>`}
          </td>
          <td class="num">${eA.tier1_coverage.coverage_pct}%</td>
          <td class="num"><strong>${eA.purchase_value.renormalized ?? "—"}</strong> / ${eA.hardware_fit.renormalized ?? "—"} <span class="badge ${gA.cls}" style="font-size:10px">${gA.text}</span></td>
          <td class="num"><strong>${eB.purchase_value.renormalized ?? "—"}</strong> / ${eB.hardware_fit.renormalized ?? "—"} <span class="badge ${gB.cls}" style="font-size:10px">${gB.text}</span></td>
          <td>
            <button type="button" class="btn btn-sm ${isExpanded ? "btn-primary" : ""}" data-action="toggle-drawer" data-sku="${esc(p.sku_id)}">
              ${isExpanded ? "收合" : "來源與細節"}
            </button>
          </td>
        </tr>
        ${isExpanded ? `<tr class="drawer-row"><td colspan="16">${renderEvidenceDrawer(p, eA, eB, data)}</td></tr>` : ""}
      `;
    })
    .join("");

  return `
    <section class="panel">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">完整 SSD 產品與證據資料庫（${items.length} / ${data.products.length} SKU）</h2>
          <p class="panel-subtitle">資料表支援橫向捲動與固定首欄（Sticky First Column）；缺貨品僅標示庫存徽章、絕不將整列淡化或扣除硬體適配分。</p>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="btn btn-sm btn-primary" data-action="goto-view" data-view="compare">開啟已勾選對照 (${state.compareSkus.length})</button>
          <button type="button" class="btn btn-sm" data-action="db-reset">重設篩選</button>
        </div>
      </div>

      <div class="toolbar">
        <input class="input" type="search" placeholder="搜尋品牌 / 型號 / 主控 / 料號..." value="${esc(f.query)}" data-action="db-filter" data-key="query" style="min-width:210px">
        <select class="select" data-action="db-filter" data-key="capacity">
          <option value="all" ${f.capacity === "all" ? "selected" : ""}>容量：全部</option>
          <option value="2" ${f.capacity === "2" ? "selected" : ""}>2TB</option>
          <option value="4" ${f.capacity === "4" ? "selected" : ""}>4TB</option>
        </select>
        <select class="select" data-action="db-filter" data-key="nand">
          <option value="all" ${f.nand === "all" ? "selected" : ""}>NAND：全部</option>
          <option value="TLC" ${f.nand === "TLC" ? "selected" : ""}>TLC</option>
          <option value="QLC" ${f.nand === "QLC" ? "selected" : ""}>QLC</option>
          <option value="mixed" ${f.nand === "mixed" ? "selected" : ""}>混料 (mixed)</option>
        </select>
        <select class="select" data-action="db-filter" data-key="dram">
          <option value="all" ${f.dram === "all" ? "selected" : ""}>DRAM：全部</option>
          <option value="yes" ${f.dram === "yes" ? "selected" : ""}>有獨立 DRAM</option>
          <option value="no" ${f.dram === "no" ? "selected" : ""}>無 DRAM</option>
        </select>
        <select class="select" data-action="db-filter" data-key="singleSided">
          <option value="all" ${f.singleSided === "all" ? "selected" : ""}>單雙面：全部</option>
          <option value="yes" ${f.singleSided === "yes" ? "selected" : ""}>單面顆粒</option>
          <option value="no" ${f.singleSided === "no" ? "selected" : ""}>雙面顆粒</option>
          <option value="unknown" ${f.singleSided === "unknown" ? "selected" : ""}>未知</option>
        </select>
        <select class="select" data-action="db-filter" data-key="gateStatus">
          <option value="all" ${f.gateStatus === "all" ? "selected" : ""}>情境 A 閘門：全部</option>
          <option value="pass" ${f.gateStatus === "pass" ? "selected" : ""}>閘門通過</option>
          <option value="pending_gate" ${f.gateStatus === "pending_gate" ? "selected" : ""}>待驗證</option>
          <option value="fail" ${f.gateStatus === "fail" ? "selected" : ""}>不符</option>
        </select>
        <select class="select" data-action="db-filter" data-key="stock">
          <option value="all" ${f.stock === "all" ? "selected" : ""}>庫存：全部</option>
          <option value="in_stock" ${f.stock === "in_stock" ? "selected" : ""}>僅有有效現貨價</option>
          <option value="oos" ${f.stock === "oos" ? "selected" : ""}>缺貨 / 無現貨價</option>
        </select>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>${sortBtn("sku_id", "型號 SKU（勾選對照）")}</th>
              <th>容量</th>
              <th>介面</th>
              <th>單雙面</th>
              <th>NAND</th>
              <th>DRAM</th>
              <th>主控</th>
              <th>${sortBtn("seq_r", "循序讀 MB/s")}</th>
              <th>${sortBtn("idle_w", "待機 / 最高溫")}</th>
              <th>${sortBtn("tbw", "TBW")}</th>
              <th>換料風險</th>
              <th>${sortBtn("price", "台灣最低現貨價")}</th>
              <th>${sortBtn("cov", "Tier1 覆蓋")}</th>
              <th>${sortBtn("pv_a", "情境 A 購買/硬體")}</th>
              <th>${sortBtn("pv_b", "情境 B 購買/硬體")}</th>
              <th>證據抽屜</th>
            </tr>
          </thead>
          <tbody>${rowsHtml || `<tr><td colspan="16" class="muted">無符合篩選條件的產品。</td></tr>`}</tbody>
        </table>
      </div>
    </section>
  `;
}

export function renderCompareView(data, live, state) {
  const anchorId = state.anchorSkuId;
  const anchorProduct = data.products.find((p) => p.sku_id === anchorId) || data.products[0];
  const cmp = computeAnchorComparison(data.products, anchorProduct.sku_id);

  // Ensure anchor is first in comparison columns, followed by selected compareSkus
  const selectedIds = [
    anchorProduct.sku_id,
    ...state.compareSkus.filter((id) => id !== anchorProduct.sku_id)
  ].slice(0, 5);

  const selectedProducts = selectedIds
    .map((id) => data.products.find((p) => p.sku_id === id))
    .filter(Boolean);

  const evalAMap = new Map(live.rankedAActive.evaluations.map((e) => [e.sku_id, e]));
  const evalBMap = new Map(live.rankedBActive.evaluations.map((e) => [e.sku_id, e]));

  const specRows = [
    { label: "台灣最低現貨含運價", fn: (p) => { const e = evalAMap.get(p.sku_id); return e?.spot_price?.has_valid_spot_price ? `${formatNtd(e.spot_price.total_ntd)} (${formatNtd(e.spot_price.price_per_tb)}/TB)` : "缺貨 / 無報價"; } },
    { label: "情境 A 硬體適配 / 購買價值", fn: (p) => { const e = evalAMap.get(p.sku_id); return `${e?.hardware_fit?.renormalized ?? "—"} / ${e?.purchase_value?.renormalized ?? "—"} (${GATE_LABELS[e.hard_gate.status].text})`; } },
    { label: "情境 B 硬體適配 / 購買價值", fn: (p) => { const e = evalBMap.get(p.sku_id); return `${e?.hardware_fit?.renormalized ?? "—"} / ${e?.purchase_value?.renormalized ?? "—"} (${GATE_LABELS[e.hard_gate.status].text})`; } },
    { label: "Tier 1 資料覆蓋率", fn: (p) => `${evalAMap.get(p.sku_id)?.tier1_coverage?.coverage_pct ?? 0}%` },
    { label: "單雙面 / 厚度", fn: (p) => `${formatMetricValue(p.tier1.single_sided)} (${formatMetricValue(p.tier1.thickness_mm)})` },
    { label: "主控 / NAND / DRAM", fn: (p) => `${formatMetricValue(p.tier1.controller)} / ${formatMetricValue(p.tier1.nand_type)} / ${formatMetricValue(p.tier1.dram_mb)}` },
    { label: "換料風險 / 韌體狀態", fn: (p) => `${formatMetricValue(p.tier1.bom_swap_risk)} / ${formatMetricValue(p.tier1.known_firmware_issues)}` },
    { label: "實測循序讀 / 寫", fn: (p) => `${formatMetricValue(p.tier1.measured_seq_read_mbps)} / ${formatMetricValue(p.tier1.measured_seq_write_mbps)}` },
    { label: "實測 4K QD1 讀 / 寫", fn: (p) => `${formatMetricValue(p.tier1.measured_4k_qd1_read_mbps)} / ${formatMetricValue(p.tier1.measured_4k_qd1_write_mbps)}` },
    { label: "待機 / 讀 / 寫 / 峰值功耗", fn: (p) => `${formatMetricValue(p.tier1.idle_power_w)} / ${formatMetricValue(p.tier1.active_read_power_w)} / ${formatMetricValue(p.tier1.active_write_power_w)} / ${formatMetricValue(p.tier1.max_power_w)}` },
    { label: "最高溫 / 降速", fn: (p) => `${formatMetricValue(p.tier1.max_temp_c)} / ${formatMetricValue(p.tier1.thermal_throttling)}` },
    { label: "緩外平均寫入 / 快取策略", fn: (p) => `${formatMetricValue(p.tier2.post_slc_avg_write_mbps)} / ${formatMetricValue(p.tier2.slc_cache_strategy)} (${formatMetricValue(p.tier2.slc_cache_size_gb)})` },
    { label: "保固 / TBW / 台灣代理", fn: (p) => `${formatMetricValue(p.tier1.warranty_years)} / ${formatMetricValue(p.tier1.tbw)} / ${formatMetricValue(p.tier1.tw_distributor)}` }
  ];

  // Relative comparison rows (ONLY matching platform!)
  const metricLabels = {
    seq_read_mbps: "循序讀取 (MB/s)",
    seq_write_mbps: "循序寫入 (MB/s)",
    rand_4k_qd1_read_mbps: "4K QD1 讀 (MB/s)",
    sustained_write_mbps: "緩外持續寫 (MB/s)",
    idle_power_w: "待機功耗 (W，越低越省)",
    active_write_power_w: "寫入功耗 (W，越低越省)",
    max_power_w: "峰值功耗 (W，越低越省)",
    max_temp_c: "最高溫度 (°C，越低越涼)",
    efficiency_mb_per_j: "每焦耳效率 (MB/J)"
  };

  const relTableRows = selectedProducts
    .filter((p) => p.sku_id !== anchorProduct.sku_id)
    .map((p) => {
      const matches = cmp.comparisons.filter((c) => c.sku_id === p.sku_id);
      if (matches.length === 0) {
        const ownPlats = (p.benchmarks || []).map((b) => b.platform).join(", ") || "無實測紀錄";
        return `
          <tr>
            <td><strong>${esc(p.brand)} ${esc(p.model)} ${p.capacity_tb}TB</strong></td>
            <td colspan="2"><span class="badge badge-warn">非同平台不可換算相對 %</span> <span class="muted">此款實測平台為 [${esc(ownPlats)}]，與錨點 [${esc(cmp.comparable_platforms.join(", ") || "無")}] 不一致。</span></td>
          </tr>
        `;
      }
      return matches
        .map((m) => {
          const pills = Object.entries(m.metrics)
            .filter(([k]) => metricLabels[k])
            .map(([k, val]) => {
              const better = val.direction === "lower_is_better" ? val.pct_of_anchor < 100 : val.pct_of_anchor > 100;
              return `<span class="source-chip"><strong>${esc(metricLabels[k])}</strong>：${val.candidate_value} vs ${val.anchor_value} (<span class="${better ? "text-green" : "text-amber"} num">${val.pct_of_anchor}%</span>)</span>`;
            })
            .join("");
          return `
            <tr>
              <td><strong>${esc(p.brand)} ${esc(p.model)} ${p.capacity_tb}TB</strong></td>
              <td><code>${esc(m.platform)}</code><div class="muted" style="font-size:11px">${esc(m.condition || "")}</div></td>
              <td style="white-space:normal">${pills}</td>
            </tr>
          `;
        })
        .join("");
    })
    .join("");

  return `
    <section class="panel">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">多品並排對照（基準錨點可自由切換）</h2>
          <p class="panel-subtitle">預設以 Crucial T500 2TB 為 100% 對照錨點（非預設冠軍）；相對百分比僅於完全相同測試平台成立時計算。</p>
        </div>
        <div class="toolbar" style="margin:0">
          <label class="field-inline">基準錨點款
            <select class="select" data-action="set-anchor">
              ${data.products.map((p) => `<option value="${esc(p.sku_id)}" ${p.sku_id === anchorProduct.sku_id ? "selected" : ""}>${esc(p.brand)} ${esc(p.model)} ${p.capacity_tb}TB</option>`).join("")}
            </select>
          </label>
          <label class="field-inline">加入候選
            <select class="select" data-action="add-compare-select">
              <option value="">＋ 選擇加入比較...</option>
              ${data.products.filter((p) => !selectedIds.includes(p.sku_id)).map((p) => `<option value="${esc(p.sku_id)}">${esc(p.brand)} ${esc(p.model)} ${p.capacity_tb}TB</option>`).join("")}
            </select>
          </label>
        </div>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>比較項目</th>
              ${selectedProducts.map((p) => `
                <th>
                  ${esc(p.brand)} ${esc(p.model)} ${p.capacity_tb}TB
                  ${p.sku_id === anchorProduct.sku_id ? `<span class="badge badge-accent">錨點</span>` : `<button type="button" class="btn btn-sm" style="margin-left:4px" data-action="remove-compare" data-sku="${esc(p.sku_id)}">移除</button>`}
                </th>
              `).join("")}
            </tr>
          </thead>
          <tbody>
            ${specRows.map((r) => `
              <tr>
                <td><strong>${esc(r.label)}</strong></td>
                ${selectedProducts.map((p) => `<td class="num" style="white-space:normal;min-width:170px">${esc(r.fn(p))}</td>`).join("")}
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </section>

    <section class="panel">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">同測試平台相對百分比（錨點 ${esc(anchorProduct.brand)} ${esc(anchorProduct.model)} ${anchorProduct.capacity_tb}TB = 100%）</h2>
          <p class="panel-subtitle">嚴格比對 <code>benchmark.platform</code>：僅顯示同一實驗室、同測試機台實測之相對百分比；跨平台組合明確標記「不可直接換算」。</p>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>候選 SKU</th><th>共同測試平台與條件</th><th>相對錨點表現（100% = 錨點）</th></tr></thead>
          <tbody>${relTableRows || `<tr><td colspan="3" class="muted">請加入更多對照產品。</td></tr>`}</tbody>
        </table>
      </div>
    </section>
  `;
}
