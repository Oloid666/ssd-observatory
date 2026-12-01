/**
 * Views: Taiwan Spot Prices + Manual Override, Enclosures + UGREEN Quick Identifier + Compatibility Matrix
 */

import {
  COMPAT_EVIDENCE_LABELS,
  COMPAT_STATUS_LABELS,
  STOCK_LABELS,
  esc,
  formatNtd,
  formatTimeShort
} from "../i18n.js";

export function renderPricesView(data, live, state) {
  const storesHtml = (data.prices.stores || [])
    .map((s) => {
      const cls =
        s.access_status === "ok"
          ? "badge-pass"
          : s.access_status === "partial"
          ? "badge-warn"
          : "badge-fail";
      const statusLabel =
        s.access_status === "ok"
          ? "正常抓取"
          : s.access_status === "rate_limited"
          ? "反爬蟲受限（HTTP 403 / WAF）"
          : s.access_status === "captcha_blocked"
          ? "CAPTCHA 阻擋"
          : "僅導購無直購價";
      return `
        <article class="kpi-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
            <strong>${esc(s.store_name)}</strong>
            <span class="badge ${cls}">${statusLabel}</span>
          </div>
          <div class="kpi-note num">快照基準日：${esc(s.snapshot_date)} · 有效筆數 ${s.offer_count}</div>
          <p class="muted" style="font-size:11.5px;margin:6px 0 0">${esc(s.access_notes)}</p>
        </article>
      `;
    })
    .join("");

  const evalAMap = new Map(live.rankedAActive.evaluations.map((e) => [e.sku_id, e]));
  const evalBMap = new Map(live.rankedBActive.evaluations.map((e) => [e.sku_id, e]));
  const offersBySku = new Map();
  for (const o of data.prices.offers || []) {
    if (!offersBySku.has(o.sku_id)) offersBySku.set(o.sku_id, []);
    offersBySku.get(o.sku_id).push(o);
  }

  const overrideCount = Object.keys(state.manualPriceOverrides || {}).length;

  const skuRows = data.products
    .map((p) => {
      const eA = evalAMap.get(p.sku_id);
      const eB = evalBMap.get(p.sku_id);
      const spot = eA.spot_price;
      const skuOffers = (offersBySku.get(p.sku_id) || []).sort((a, b) => (a.total_ntd || 999999) - (b.total_ntd || 999999));
      const manualVal = state.manualPriceOverrides?.[p.sku_id] ?? "";
      const isOos = !spot.has_valid_spot_price;

      const offersHtml = skuOffers.length
        ? skuOffers
            .map((o) => {
              const st = STOCK_LABELS[o.stock_status] || { text: o.stock_status, cls: "" };
              return `
                <div style="margin-bottom:4px;white-space:normal">
                  <span class="badge ${st.cls}">${st.text}</span>
                  <strong>${esc(o.store_name)}</strong>：
                  <span class="num">${o.total_ntd ? formatNtd(o.total_ntd) : "—"}</span>
                  ${o.promo_notes ? `<span class="muted">(${esc(o.promo_notes)})</span>` : ""}
                  · <a href="${esc(o.url)}" target="_blank" rel="noopener noreferrer">連結</a>
                </div>
              `;
            })
            .join("")
        : `<span class="muted">目前通路未列現貨</span>`;

      return `
        <tr class="${isOos ? "is-oos" : ""}">
          <td>
            <strong>${esc(p.brand)} ${esc(p.model)}</strong> <span class="badge">${p.capacity_tb}TB</span>
            ${isOos ? `<span class="badge badge-fail">缺貨 / 無現貨價</span>` : ""}
          </td>
          <td class="num">
            ${spot.has_valid_spot_price
              ? `<strong>${formatNtd(spot.total_ntd)}</strong><div class="muted" style="font-size:11px">${esc(spot.store_name)}</div>`
              : `<span class="badge badge-fail">無有效價</span>`}
          </td>
          <td class="num">${spot.price_per_tb ? `${formatNtd(spot.price_per_tb)}/TB` : "—"}</td>
          <td class="num">
            A: <strong>${eA.purchase_value.renormalized ?? "—"}</strong> / B: <strong>${eB.purchase_value.renormalized ?? "—"}</strong>
          </td>
          <td>
            <div style="display:flex;align-items:center;gap:4px">
              <input class="input input-sm num" type="number" min="500" max="99999" step="10" placeholder="輸入 NT$" value="${esc(manualVal)}" data-action="manual-price-input" data-sku="${esc(p.sku_id)}" style="width:105px" aria-label="${esc(p.sku_id)} 手動報價">
              ${manualVal ? `<button type="button" class="btn btn-sm" data-action="clear-manual-price" data-sku="${esc(p.sku_id)}">清除</button>` : ""}
            </div>
          </td>
          <td style="min-width:290px">${offersHtml}</td>
        </tr>
      `;
    })
    .join("");

  return `
    <section class="panel">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">台灣通路現貨快照與手動實購價覆寫</h2>
          <p class="panel-subtitle">快照基準：${esc(data.prices.generated_at ? formatTimeShort(data.prices.generated_at) : "2026-12-01")}；非即時自動抓價。任一欄位輸入最新含運實購價後，全站排名、客觀勝出與翻盤條件即時重算。</p>
        </div>
        ${overrideCount > 0 ? `<button type="button" class="btn btn-sm" data-action="clear-all-prices">清除全部手動覆寫 (${overrideCount})</button>` : ""}
      </div>

      <div class="callout callout-warn">
        <strong>反爬蟲降級原則（Fail-fast）：</strong>
        momo 購物網於查核時觸發 HTTP 403 WAF 反爬蟲封鎖，依研究規範立即標記「受限未抓」並跳過，絕不猜測報價；所有缺貨／無報價產品僅顯示庫存徽章，不影響其硬體適配分。
      </div>

      <div class="kpi-strip">${storesHtml}</div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>產品 SKU</th>
              <th>目前採計最低含運價</th>
              <th>每 TB 價格</th>
              <th>即時綜合購買價值分</th>
              <th>手動覆寫含運價 (NT$)</th>
              <th>各通路現貨明細與保固</th>
            </tr>
          </thead>
          <tbody>${skuRows}</tbody>
        </table>
      </div>
    </section>
  `;
}

export function renderEnclosuresView(data, live, state) {
  const ef = state.enclosureFilter;
  const eq = ef.query.trim().toLowerCase();

  const matchedEnclosures = data.enclosures.filter((enc) => {
    if (ef.rate !== "all" && String(enc.advertised_rate_gbps) !== ef.rate) return false;
    if (!eq) return true;
    const hay = `${enc.enclosure_id} ${enc.model} ${enc.product_name} ${enc.bridge_chip} ${(enc.quick_id_hints || []).join(" ")}`.toLowerCase();
    return hay.includes(eq);
  });

  const encCardsHtml = matchedEnclosures
    .map((enc) => {
      const is20G = enc.advertised_rate_gbps === 20;
      const isTunnel = enc.interface_type === "pcie_tunneling";
      const calcPreset =
        enc.advertised_rate_gbps === 40
          ? "usb4_40gbps"
          : enc.advertised_rate_gbps === 20
          ? "usb_20gbps"
          : "usb_10gbps";

      return `
        <article class="rec-card ${is20G ? "is-provisional" : isTunnel ? "is-awarded" : ""}">
          <div class="rec-card-top">
            <div>
              <div class="rec-card-kicker">${esc(isTunnel ? "PCIe Tunneling · USB4 40Gbps" : `USB Bridge · ${enc.advertised_rate_gbps}Gbps`)}</div>
              <h3 class="rec-sku-name">${esc(enc.model)}</h3>
              <div class="muted" style="font-size:12px">${esc(enc.product_name)}</div>
            </div>
            <span class="badge ${isTunnel ? "badge-pass" : is20G ? "badge-warn" : "badge-accent"}">${enc.advertised_rate_gbps}Gbps</span>
          </div>

          <div class="kv-grid">
            <div class="kv-item">
              <div class="kv-label">橋接晶片（狀態：${esc(enc.bridge_chip_status)}）</div>
              <div class="kv-val">${esc(enc.bridge_chip)}</div>
            </div>
            <div class="kv-item">
              <div class="kv-label">Mac 實際有效上限</div>
              <div class="kv-val num">${enc.effective_cap_mbps.toLocaleString()} MB/s</div>
            </div>
            <div class="kv-item">
              <div class="kv-label">雙面支援 / 最大厚度</div>
              <div class="kv-val">${enc.supports_double_sided ? "支援" : "僅單面"} (${enc.max_ssd_thickness_mm} mm)</div>
            </div>
          </div>

          <div class="callout ${is20G ? "callout-warn" : ""}" style="margin:0;font-size:12px">
            <strong>Apple Silicon Mac 協商行為：</strong>${esc(enc.macos_negotiation_note)}
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:auto">
            <span class="muted" style="font-size:11.5px">${esc(enc.thermal_design)}</span>
            <button type="button" class="btn btn-sm btn-primary" data-action="send-enc-to-calc" data-preset="${calcPreset}">
              帶入介面瓶頸計算器 →
            </button>
          </div>
        </article>
      `;
    })
    .join("");

  // Compatibility Matrix Filtering
  const compatRows = data.compatibility.filter((c) => {
    if (ef.compatContext !== "all" && c.target_context !== ef.compatContext) return false;
    if (ef.compatStatus !== "all" && c.overall_status !== ef.compatStatus) return false;
    if (ef.compatEvidence !== "all" && c.evidence_level !== ef.compatEvidence) return false;
    if (ef.compatEnclosure !== "all" && (c.enclosure_id || "") !== ef.compatEnclosure) return false;
    return true;
  });

  const prodMap = new Map(data.products.map((p) => [p.sku_id, p]));
  const encMap = new Map(data.enclosures.map((e) => [e.enclosure_id, e]));

  const compatTableHtml = compatRows
    .map((c) => {
      const p = prodMap.get(c.sku_id);
      const enc = c.enclosure_id ? encMap.get(c.enclosure_id) : null;
      const st = COMPAT_STATUS_LABELS[c.overall_status] || COMPAT_STATUS_LABELS.unknown;
      const evLbl = COMPAT_EVIDENCE_LABELS[c.evidence_level] || c.evidence_level;
      const d = c.details || {};
      return `
        <tr>
          <td><strong>${esc(p ? `${p.brand} ${p.model} ${p.capacity_tb}TB` : c.sku_id)}</strong></td>
          <td>${c.target_context === "mac_enclosure" ? "Mac 外接盒" : "Gen3 筆電"}</td>
          <td>${esc(enc ? enc.model.split(" ")[0] : c.host_device)}</td>
          <td><code>${esc(c.bridge_chip || "原生 PCIe")}</code></td>
          <td><span class="badge ${st.cls}">${st.text}</span></td>
          <td><span class="badge">${esc(evLbl)}</span></td>
          <td class="num">${d.negotiated_rate_gbps ? `${d.negotiated_rate_gbps}Gbps` : "—"} · ${d.read_mbps ?? "?"}/${d.write_mbps ?? "?"} MB/s</td>
          <td>${d.trim_support ? "TRIM✓" : "TRIM✗"} / ${d.smart_passthru ? "SMART✓" : "SMART✗"} / ${d.hmb_active ? "HMB✓" : "HMB✗"}</td>
          <td style="white-space:normal;min-width:240px">${esc(d.disconnect_reset || "")}；${esc(c.notes || "")}</td>
        </tr>
      `;
    })
    .join("");

  return `
    <section class="panel">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">UGREEN 外接盒快速辨識器（型號 / 速率 → 橋接晶片 → 計算器）</h2>
          <p class="panel-subtitle">輸入綠聯包裝型號（如 CM400、CM559、CM642、CM850、25573、90264）或點選標示速率，立即辨識內部橋接晶片與 Mac 實際上限。</p>
        </div>
      </div>

      <div class="callout callout-warn">
        <strong>Apple Silicon Mac 重大相容提醒：</strong>
        (1) <strong>macOS 不支援 USB 3.2 Gen 2x2 (20Gbps)</strong>，購買 20Gbps 盒（ASM2364）接在 Mac 上會自動降回 <strong>10Gbps（約 1,000 MB/s）</strong>；
        (2) <strong>USB Bridge（RTL9210B/JMS583）</strong> 不傳遞 HMB 且 macOS 不自動送出 USB UNMAP TRIM；<strong>PCIe Tunneling（USB4 ASM2464PD）</strong> 可達 ~3,800 MB/s 並支援 APFS 原生 TRIM 與 SMART；
        (3) 嚴禁僅因外接環境無 HMB 就斷言 DRAM-less SSD 必定掉盤。
      </div>

      <div class="toolbar">
        <input class="input" type="search" placeholder="輸入 UGREEN 型號 / 料號 / 晶片 (例：CM400, 25573, ASM2464PD)..." value="${esc(ef.query)}" data-action="enc-filter" data-key="query" style="min-width:270px">
        ${[
          ["all", "全部速率"],
          ["10", "10Gbps (USB 3.2 Gen2)"],
          ["20", "20Gbps (Mac 降速 10G!)"],
          ["40", "40Gbps (USB4 PCIe 隧道)"]
        ].map(([val, lbl]) => `<button type="button" class="btn btn-sm" aria-pressed="${ef.rate === val}" data-action="enc-rate" data-val="${val}">${lbl}</button>`).join("")}
      </div>

      <div class="grid-auto">${encCardsHtml || `<p class="muted">找不到符合的 UGREEN 外接盒。</p>`}</div>
    </section>

    <section class="panel">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">SSD × 外接盒 × 主機 相容性矩陣（${compatRows.length} / ${data.compatibility.length} 筆紀錄）</h2>
          <p class="panel-subtitle">依證據分級標示：直接實測（direct_test）、多案例回報（multi_report）、理論推估（theoretical）。</p>
        </div>
      </div>

      <div class="toolbar">
        <select class="select" data-action="enc-filter" data-key="compatContext">
          <option value="all" ${ef.compatContext === "all" ? "selected" : ""}>情境：全部</option>
          <option value="mac_enclosure" ${ef.compatContext === "mac_enclosure" ? "selected" : ""}>Mac 外接盒</option>
          <option value="laptop_gen3" ${ef.compatContext === "laptop_gen3" ? "selected" : ""}>Gen3 筆電</option>
        </select>
        <select class="select" data-action="enc-filter" data-key="compatEnclosure">
          <option value="all" ${ef.compatEnclosure === "all" ? "selected" : ""}>外接盒：全部</option>
          ${data.enclosures.map((e) => `<option value="${esc(e.enclosure_id)}" ${ef.compatEnclosure === e.enclosure_id ? "selected" : ""}>${esc(e.model)}</option>`).join("")}
        </select>
        <select class="select" data-action="enc-filter" data-key="compatStatus">
          <option value="all" ${ef.compatStatus === "all" ? "selected" : ""}>狀態：全部</option>
          <option value="compatible" ${ef.compatStatus === "compatible" ? "selected" : ""}>相容穩定</option>
          <option value="caution" ${ef.compatStatus === "caution" ? "selected" : ""}>需注意條件</option>
          <option value="confirmed_incompatible" ${ef.compatStatus === "confirmed_incompatible" ? "selected" : ""}>確認不相容</option>
        </select>
        <select class="select" data-action="enc-filter" data-key="compatEvidence">
          <option value="all" ${ef.compatEvidence === "all" ? "selected" : ""}>證據等級：全部</option>
          <option value="direct_test" ${ef.compatEvidence === "direct_test" ? "selected" : ""}>直接實測</option>
          <option value="multi_report" ${ef.compatEvidence === "multi_report" ? "selected" : ""}>多案例回報</option>
          <option value="theoretical" ${ef.compatEvidence === "theoretical" ? "selected" : ""}>理論推估</option>
        </select>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>SSD SKU</th>
              <th>目標情境</th>
              <th>主機 / 外接盒</th>
              <th>橋接 / 介面</th>
              <th>相容狀態</th>
              <th>證據分級</th>
              <th>協商速率 / 讀寫</th>
              <th>TRIM / SMART / HMB</th>
              <th>休眠、掉盤與備註</th>
            </tr>
          </thead>
          <tbody>${compatTableHtml || `<tr><td colspan="9" class="muted">無符合篩選的相容紀錄。</td></tr>`}</tbody>
        </table>
      </div>
    </section>
  `;
}
