/**
 * SSD Observatory — Self-Contained SVG Chart Engine
 * Zero external libraries. Strictly enforces same-platform comparability.
 */

import { esc, formatNtd } from "./i18n.js";
import { INTERFACE_CAPS_MBPS, computeAnchorComparison, getMetric } from "./scoring.js";
import { INTERFACE_PRESETS, estimateAiModelLoad, simulateSlcWrite } from "./calculators.js";

function shortLabel(product) {
  return `${product.brand === "TEAMGROUP" ? "TEAM" : product.brand === "SK hynix" ? "SKh" : product.brand} ${product.model} ${product.capacity_tb}T`;
}

function chartShell(title, desc, bodyHtml, extraFooter = "") {
  return `
    <article class="chart-card">
      <h3 class="chart-title">${esc(title)}</h3>
      <p class="chart-desc">${esc(desc)}</p>
      <div class="chart-svg-wrap">${bodyHtml}</div>
      ${extraFooter ? `<p class="chart-desc" style="margin-top:8px;margin-bottom:0">${extraFooter}</p>` : ""}
    </article>
  `;
}

/**
 * 1. Price per TB Bar Chart (valid TW spot prices + manual overrides)
 */
export function renderPricePerTbChart(products, rankedA) {
  const rows = rankedA.evaluations
    .filter((e) => e.spot_price?.has_valid_spot_price && e.spot_price?.price_per_tb)
    .map((e) => {
      const p = products.find((x) => x.sku_id === e.sku_id);
      return {
        sku_id: e.sku_id,
        label: p ? shortLabel(p) : e.sku_id,
        cap: e.capacity_tb,
        perTb: e.spot_price.price_per_tb,
        total: e.spot_price.total_ntd,
        store: e.spot_price.store_name,
        manual: e.spot_price.is_manual_override
      };
    })
    .sort((a, b) => a.perTb - b.perTb);

  if (rows.length === 0) {
    return chartShell("1. 每 TB 現貨價格長條圖", "目前無有效台灣現貨報價可繪製。", `<p class="muted">請先於「台灣價格與覆寫」輸入價格。</p>`);
  }

  const W = 680;
  const rowH = 26;
  const padL = 175;
  const padR = 95;
  const padT = 18;
  const H = padT + rows.length * rowH + 18;
  const maxVal = Math.max(...rows.map((r) => r.perTb), 1000);

  const bars = rows
    .map((r, i) => {
      const y = padT + i * rowH;
      const bw = Math.max(4, ((W - padL - padR) * r.perTb) / maxVal);
      const color = r.manual ? "var(--amber)" : r.cap === 4 ? "var(--purple)" : "var(--accent)";
      return `
        <g>
          <text x="${padL - 8}" y="${y + 15}" text-anchor="end" fill="var(--text)" font-size="11.5">${esc(r.label)}</text>
          <rect x="${padL}" y="${y + 3}" width="${bw.toFixed(1)}" height="16" rx="4" fill="${color}" fill-opacity="0.88">
            <title>${esc(r.label)}：NT$${Math.round(r.perTb).toLocaleString()}/TB（總價 ${formatNtd(r.total)} @ ${esc(r.store)}）</title>
          </rect>
          <text x="${(padL + bw + 6).toFixed(1)}" y="${y + 15}" fill="var(--text-muted)" font-size="11" class="num">NT$${Math.round(r.perTb).toLocaleString()}/TB${r.manual ? " *" : ""}</text>
        </g>
      `;
    })
    .join("");

  const svg = `<svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="每 TB 現貨價格長條圖">${bars}</svg>`;
  return chartShell(
    "1. 每 TB 台灣現貨價格長條圖（含手動覆寫）",
    "僅計入已驗證現貨價或使用者手動覆寫報價（藍：2TB、紫：4TB、橘*：手動覆寫）。",
    svg
  );
}

/**
 * 2. Power & Thermal Comparison (strictly same-condition / annotated)
 */
export function renderPowerThermalChart(products, platformFilter = "all") {
  const candidates = products
    .map((p) => {
      const idle = getMetric(p, "tier1", "idle_power_w");
      const maxP = getMetric(p, "tier1", "max_power_w");
      const temp = getMetric(p, "tier1", "max_temp_c");
      const bench = (p.benchmarks || []).find((b) => platformFilter === "all" || b.platform === platformFilter);
      if (platformFilter !== "all" && !bench) return null;
      const idleV = bench?.metrics?.idle_power_w ?? (idle.known ? idle.value : null);
      const maxV = bench?.metrics?.max_power_w ?? (maxP.known ? maxP.value : null);
      const tempV = bench?.metrics?.max_temp_c ?? (temp.known ? temp.value : null);
      if (idleV === null && maxV === null && tempV === null) return null;
      return {
        sku_id: p.sku_id,
        label: shortLabel(p),
        idleV,
        maxV,
        tempV,
        plat: bench?.platform || maxP.obj?.condition || "各實驗室實測"
      };
    })
    .filter(Boolean)
    .slice(0, 14);

  if (candidates.length === 0) {
    return chartShell("2. 功耗與溫度實測對照", "所選條件下無足夠可比對實測數據。", `<p class="muted">請切換回「全部已查證實測」。</p>`);
  }

  const W = 700;
  const rowH = 30;
  const padL = 175;
  const padT = 26;
  const H = padT + candidates.length * rowH + 20;
  const maxW = Math.max(...candidates.map((c) => c.maxV || 0), 8);
  const barArea = 220;

  const rowsSvg = candidates
    .map((c, i) => {
      const y = padT + i * rowH;
      const wBar = c.maxV !== null ? (c.maxV / maxW) * barArea : 0;
      const iBar = c.idleV !== null ? Math.min(barArea, (c.idleV / 1.5) * 90) : 0;
      const tWidth = c.tempV !== null ? Math.min(140, (c.tempV / 95) * 140) : 0;
      const tColor = c.tempV >= 78 ? "var(--red)" : c.tempV >= 68 ? "var(--amber)" : "var(--green)";
      return `
        <g>
          <text x="${padL - 8}" y="${y + 16}" text-anchor="end" fill="var(--text)" font-size="11.5">${esc(c.label)}</text>
          ${c.maxV !== null ? `<rect x="${padL}" y="${y + 4}" width="${wBar.toFixed(1)}" height="10" rx="3" fill="var(--accent)"><title>${esc(c.label)} 峰值功耗 ${c.maxV}W (${esc(c.plat)})</title></rect>` : ""}
          ${c.idleV !== null ? `<rect x="${padL}" y="${y + 16}" width="${Math.max(3, iBar).toFixed(1)}" height="6" rx="2" fill="var(--green)"><title>${esc(c.label)} 待機功耗 ${c.idleV}W</title></rect>` : ""}
          <text x="${padL + barArea + 8}" y="${y + 15}" fill="var(--text-muted)" font-size="10.5" class="num">${c.maxV !== null ? c.maxV + "W" : "?"} / ${c.idleV !== null ? c.idleV + "W" : "?"}</text>
          ${c.tempV !== null ? `<rect x="520" y="${y + 6}" width="${tWidth.toFixed(1)}" height="12" rx="3" fill="${tColor}"><title>${esc(c.label)} 最高溫 ${c.tempV}°C</title></rect>
          <text x="${(526 + tWidth).toFixed(1)}" y="${y + 16}" fill="var(--text-muted)" font-size="10.5" class="num">${c.tempV}°C</text>` : `<text x="520" y="${y + 16}" fill="var(--text-dim)" font-size="10.5">溫度未知</text>`}
        </g>
      `;
    })
    .join("");

  const header = `
    <text x="${padL}" y="14" fill="var(--text-muted)" font-size="11" font-weight="700">藍：峰值功耗 / 綠：待機功耗 (W)</text>
    <text x="520" y="14" fill="var(--text-muted)" font-size="11" font-weight="700">最高實測溫度 (°C)</text>
  `;

  const svg = `<svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="功耗與溫度實測對照">${header}${rowsSvg}</svg>`;
  return chartShell(
    "2. 功耗與溫度實測對照（依同平台或獨立實驗室紀錄）",
    platformFilter === "all"
      ? "注意：不同評測網站（Quarch vs 桌機 ASPM 關閉）待機基準不同；建議使用上方平台篩選或「多品對照」進行同平台精準比對。"
      : `已鎖定單一測試平台：${platformFilter}`,
    svg
  );
}

/**
 * 3. Effective Interface Bandwidth & Anti-Overpay Cap Chart
 */
export function renderInterfaceBandwidthChart() {
  const keys = ["usb_5gbps", "usb_10gbps", "gen3_x2", "usb_20gbps", "tb3_40gbps", "tb4_40gbps", "gen3_x4", "usb4_40gbps", "tb5_80gbps", "gen4_x4"];
  const W = 680;
  const rowH = 27;
  const padL = 205;
  const padR = 95;
  const padT = 24;
  const H = padT + keys.length * rowH + 16;
  const maxVal = 8000;

  const bars = keys
    .map((k, i) => {
      const p = INTERFACE_PRESETS[k];
      const y = padT + i * rowH;
      const tW = ((W - padL - padR) * Math.min(p.theoreticalMBps, maxVal)) / maxVal;
      const eW = ((W - padL - padR) * Math.min(p.effectiveCapMBps, maxVal)) / maxVal;
      return `
        <g>
          <text x="${padL - 8}" y="${y + 16}" text-anchor="end" fill="var(--text)" font-size="11.5">${esc(p.label)}</text>
          <rect x="${padL}" y="${y + 4}" width="${tW.toFixed(1)}" height="16" rx="4" fill="var(--surface-3)" stroke="var(--border-strong)">
            <title>${esc(p.label)} 理論頻寬 ${p.theoreticalMBps} MB/s</title>
          </rect>
          <rect x="${padL}" y="${y + 4}" width="${eW.toFixed(1)}" height="16" rx="4" fill="var(--accent)" fill-opacity="0.88">
            <title>${esc(p.label)} 實測有效上限 ${p.effectiveCapMBps} MB/s（${esc(p.note)}）</title>
          </rect>
          <text x="${(padL + Math.max(tW, eW) + 6).toFixed(1)}" y="${y + 16}" fill="var(--text-muted)" font-size="11" class="num">${p.effectiveCapMBps.toLocaleString()} / ${p.theoreticalMBps.toLocaleString()}</text>
        </g>
      `;
    })
    .join("");

  const header = `<text x="${padL}" y="14" fill="var(--text-muted)" font-size="11">實心藍：有效上限 MB/s ｜ 灰框：理論頻寬 MB/s（超過有效上限不計加分）</text>`;
  const svg = `<svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="介面有效頻寬圖">${header}${bars}</svg>`;
  return chartShell(
    "3. 介面理論頻寬 vs 有效封頂上限（Anti-Overpay Cap）",
    "視覺化呈現「為何買 7,400 MB/s 旗艦碟裝入 10Gbps (1,000 MB/s) 或 Gen3 x2 (1,700 MB/s) 無法獲得額外速度收益」。",
    svg
  );
}

/**
 * 4. AI Model Read Time Curve (5GB - 1000GB)
 */
export function renderAiReadCurveChart(ssdReadMBps = 7000) {
  const sizes = [5, 30, 70, 150, 300, 500, 750, 1000];
  const lines = [
    { id: "usb_10gbps", label: "USB 10Gbps (1000 MB/s)", cap: INTERFACE_CAPS_MBPS.usb_10gbps, color: "var(--red)" },
    { id: "gen3_x2", label: "Gen3 x2 (1700 MB/s)", cap: INTERFACE_CAPS_MBPS.gen3_x2, color: "var(--amber)" },
    { id: "gen3_x4", label: "Gen3 x4 (3500 MB/s)", cap: INTERFACE_CAPS_MBPS.gen3_x4, color: "var(--accent)" },
    { id: "usb4_40gbps", label: "USB4 40Gbps (3800 MB/s)", cap: INTERFACE_CAPS_MBPS.usb4_40gbps, color: "var(--green)" }
  ];

  const W = 680;
  const H = 290;
  const padL = 62;
  const padR = 24;
  const padT = 26;
  const padB = 42;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const maxSec = 1000;

  const xPos = (gb) => padL + ((gb - 5) / 995) * plotW;
  const yPos = (sec) => padT + plotH - (Math.min(sec, maxSec) / maxSec) * plotH;

  const grid = [0, 250, 500, 750, 1000]
    .map((v) => {
      const y = yPos(v);
      return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--border)" stroke-dasharray="3,3"/>
              <text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="var(--text-muted)" font-size="10.5" class="num">${v}s</text>`;
    })
    .join("");

  const xTicks = [5, 150, 300, 500, 750, 1000]
    .map((gb) => {
      const x = xPos(gb);
      return `<text x="${x}" y="${H - 18}" text-anchor="middle" fill="var(--text-muted)" font-size="10.5" class="num">${gb}GB</text>`;
    })
    .join("");

  const polylines = lines
    .map((ln) => {
      const pts = sizes
        .map((gb) => {
          const est = estimateAiModelLoad({ modelSizeGB: gb, ssdReadMBps, interfaceCapMBps: ln.cap, systemFreeRamGB: 48 });
          return `${xPos(gb).toFixed(1)},${yPos(est.pureDiskReadSeconds).toFixed(1)}`;
        })
        .join(" ");
      const dots = sizes
        .map((gb) => {
          const est = estimateAiModelLoad({ modelSizeGB: gb, ssdReadMBps, interfaceCapMBps: ln.cap, systemFreeRamGB: 48 });
          return `<circle cx="${xPos(gb).toFixed(1)}" cy="${yPos(est.pureDiskReadSeconds).toFixed(1)}" r="3.2" fill="${ln.color}">
            <title>${esc(ln.label)} @ ${gb}GB 模型：純磁碟讀取 ${est.pureDiskReadSeconds} 秒（${est.pureDiskReadMinutes} 分）</title>
          </circle>`;
        })
        .join("");
      return `<polyline fill="none" stroke="${ln.color}" stroke-width="2.2" points="${pts}"/>${dots}`;
    })
    .join("");

  const legend = lines
    .map((ln, idx) => `<g transform="translate(${padL + idx * 150}, 14)"><rect width="10" height="10" rx="2" fill="${ln.color}"/><text x="14" y="9" fill="var(--text-muted)" font-size="10.5">${esc(ln.label.split(" ")[0] + " " + ln.label.split(" ")[1])}</text></g>`)
    .join("");

  const svg = `<svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="AI 模型讀取時間曲線">${legend}${grid}${xTicks}${polylines}</svg>`;
  return chartShell(
    "4. AI 模型純循序讀取時間曲線（5GB – 1TB）",
    "僅計算冷啟動純磁碟讀取時間；不含模型權重初始化、mmap 與 OS 頁面快取命中情境。",
    svg
  );
}

/**
 * 5. SLC Write Cache Curve Chart (avg write MB/s vs write size GB)
 */
export function renderSlcWriteCurveChart(simParams = {}) {
  const sizes = [25, 50, 100, 150, 200, 300, 450, 600, 800, 1000];
  const presets = [
    { name: "TLC 高緩外 (1500 MB/s)", cache: 280, inSpd: 6000, postSpd: 1500, nand: "TLC", color: "var(--green)" },
    { name: "T500 2TB 模型 (460 MB/s)", cache: 420, inSpd: 6400, postSpd: 460, nand: "TLC", color: "var(--amber)" },
    { name: "QLC 緩外懸崖 (200 MB/s)", cache: 250, inSpd: 5000, postSpd: 200, nand: "QLC", color: "var(--red)" }
  ];
  if (simParams && Number(simParams.writeSizeGB) > 0) {
    presets.unshift({
      name: "目前模擬器設定",
      cache: Number(simParams.slcCacheMaxGB) || 300,
      inSpd: Number(simParams.inCacheWriteMBps) || 6000,
      postSpd: Number(simParams.postCacheWriteMBps) || 1400,
      nand: simParams.nandType || "TLC",
      color: "var(--accent)"
    });
  }

  const W = 680;
  const H = 290;
  const padL = 64;
  const padR = 24;
  const padT = 30;
  const padB = 42;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const maxSpd = 6500;

  const xPos = (gb) => padL + ((gb - 25) / 975) * plotW;
  const yPos = (spd) => padT + plotH - (Math.min(spd, maxSpd) / maxSpd) * plotH;

  const grid = [0, 1500, 3000, 4500, 6000]
    .map((v) => {
      const y = yPos(v);
      return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--border)" stroke-dasharray="3,3"/>
              <text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="var(--text-muted)" font-size="10.5" class="num">${v}</text>`;
    })
    .join("");

  const xTicks = [25, 200, 450, 600, 800, 1000]
    .map((gb) => `<text x="${xPos(gb)}" y="${H - 18}" text-anchor="middle" fill="var(--text-muted)" font-size="10.5" class="num">${gb}GB</text>`)
    .join("");

  const usedPct = Number(simParams.usedPercent ?? 50);
  const srcCap = simParams.sourceCapMBps && Number(simParams.sourceCapMBps) > 0 ? Number(simParams.sourceCapMBps) : Infinity;

  const paths = presets
    .map((pr) => {
      const pts = sizes
        .map((gb) => {
          const r = simulateSlcWrite({
            driveCapacityGB: 2000,
            usedPercent: usedPct,
            writeSizeGB: gb,
            slcCacheMaxGB: pr.cache,
            slcStrategy: "dynamic",
            nandType: pr.nand,
            inCacheWriteMBps: pr.inSpd,
            postCacheWriteMBps: pr.postSpd,
            sourceCapMBps: srcCap
          });
          return `${xPos(gb).toFixed(1)},${yPos(r.avgWriteMBps).toFixed(1)}`;
        })
        .join(" ");
      return `<polyline fill="none" stroke="${pr.color}" stroke-width="2.2" points="${pts}"/>`;
    })
    .join("");

  const legend = presets
    .map((pr, idx) => `<g transform="translate(${padL + (idx % 2) * 260}, ${idx < 2 ? 10 : 24})"><rect width="10" height="8" rx="2" fill="${pr.color}"/><text x="14" y="8" fill="var(--text-muted)" font-size="10.5">${esc(pr.name)}</text></g>`)
    .join("");

  const svg = `<svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="SLC 寫入曲線">${legend}${grid}${xTicks}${paths}</svg>`;
  return chartShell(
    "5. SLC 快取耗盡與平均寫入速率曲線（簡化推估模型）",
    `以已用空間 ${usedPct}% 動態縮減模擬 25GB–1TB 連續寫入之平均速度變化（非特定韌體實測曲線）。`,
    svg
  );
}

/**
 * 6. T500 Anchor Same-Platform Relative % Chart
 */
export function renderAnchorRelativeChart(products, anchorSkuId = "crucial-t500-2tb") {
  const cmp = computeAnchorComparison(products, anchorSkuId);
  if (!cmp.comparisons.length) {
    return chartShell(
      "6. 基準錨點同平台相對值比較圖",
      `選定錨點 ${anchorSkuId} 目前無與其他產品完全相同測試平台之 benchmark 紀錄。`,
      `<p class="muted">依科學對照原則，跨平台數據不進行 100% 相對換算。</p>`
    );
  }

  const metricKey = "seq_read_mbps";
  const rows = cmp.comparisons
    .filter((c) => c.metrics[metricKey] && c.sku_id !== anchorSkuId)
    .slice(0, 10)
    .map((c) => {
      const p = products.find((x) => x.sku_id === c.sku_id);
      const eff = c.metrics.efficiency_mb_per_j?.pct_of_anchor ?? null;
      return {
        label: `${p ? shortLabel(p) : c.sku_id} (${c.platform.split("-")[0]})`,
        readPct: c.metrics[metricKey].pct_of_anchor,
        effPct: eff,
        tempPct: c.metrics.max_temp_c?.pct_of_anchor ?? null
      };
    });

  const W = 680;
  const rowH = 28;
  const padL = 215;
  const padR = 65;
  const padT = 26;
  const H = padT + rows.length * rowH + 18;
  const maxPct = Math.max(140, ...rows.map((r) => Math.max(r.readPct || 0, r.effPct || 0)));
  const x100 = padL + ((W - padL - padR) * 100) / maxPct;

  const bars = rows
    .map((r, i) => {
      const y = padT + i * rowH;
      const rw = ((W - padL - padR) * r.readPct) / maxPct;
      const ew = r.effPct ? ((W - padL - padR) * r.effPct) / maxPct : 0;
      return `
        <g>
          <text x="${padL - 8}" y="${y + 16}" text-anchor="end" fill="var(--text)" font-size="11">${esc(r.label)}</text>
          <rect x="${padL}" y="${y + 3}" width="${rw.toFixed(1)}" height="9" rx="2" fill="var(--accent)"><title>同平台循序讀相對錨點：${r.readPct}%</title></rect>
          ${ew > 0 ? `<rect x="${padL}" y="${y + 14}" width="${ew.toFixed(1)}" height="8" rx="2" fill="var(--green)"><title>同平台每焦耳效率相對錨點：${r.effPct}%</title></rect>` : ""}
          <text x="${(padL + Math.max(rw, ew) + 6).toFixed(1)}" y="${y + 15}" fill="var(--text-muted)" font-size="10.5" class="num">${r.readPct}%${r.effPct ? " / 能效 " + r.effPct + "%" : ""}</text>
        </g>
      `;
    })
    .join("");

  const refLine = `<line x1="${x100.toFixed(1)}" y1="${padT - 6}" x2="${x100.toFixed(1)}" y2="${H - 10}" stroke="var(--amber)" stroke-dasharray="4,3" stroke-width="1.5"/>
    <text x="${x100.toFixed(1)}" y="14" text-anchor="middle" fill="var(--amber)" font-size="10.5" font-weight="700">錨點=100%</text>`;
  const svg = `<svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="同平台相對錨點比較圖">${refLine}${bars}</svg>`;

  return chartShell(
    `6. 同平台基準錨點相對值比較（錨點 = ${anchorSkuId}）`,
    `僅限共享相同測試平台 (${cmp.comparable_platforms.join(", ")}) 之實測比較；藍條=循序讀%，綠條=每焦耳能效%。`,
    svg
  );
}

/**
 * 7. Compatibility Heatmap (SSD × UGREEN Enclosure)
 */
export function renderCompatibilityHeatmap(products, enclosures, compatibility) {
  const macEntries = compatibility.filter((c) => c.target_context === "mac_enclosure");
  const skuIds = [...new Set(macEntries.map((c) => c.sku_id))].slice(0, 14);
  const encIds = enclosures.map((e) => e.enclosure_id);

  const cellColor = (status) => {
    if (status === "compatible") return { bg: "var(--green-bg)", bd: "var(--green-border)", tx: "var(--green)", txt: "相容" };
    if (status === "caution") return { bg: "var(--amber-bg)", bd: "var(--amber-border)", tx: "var(--amber)", txt: "留意" };
    if (status === "confirmed_incompatible") return { bg: "var(--red-bg)", bd: "var(--red-border)", tx: "var(--red)", txt: "不相容" };
    return { bg: "var(--surface-2)", bd: "var(--border)", tx: "var(--text-dim)", txt: "未知" };
  };

  const ths = encIds.map((eid) => {
    const enc = enclosures.find((x) => x.enclosure_id === eid);
    return `<th>${esc(enc ? enc.model.split(" ")[0] + " (" + enc.advertised_rate_gbps + "G)" : eid)}</th>`;
  }).join("");

  const trs = skuIds.map((sid) => {
    const p = products.find((x) => x.sku_id === sid);
    const tds = encIds.map((eid) => {
      const rec = macEntries.find((c) => c.sku_id === sid && c.enclosure_id === eid);
      if (!rec) return `<td><span class="badge">—</span></td>`;
      const st = cellColor(rec.overall_status);
      return `<td title="${esc(rec.notes || "")}"><span class="badge" style="background:${st.bg};border-color:${st.bd};color:${st.tx}">${st.txt} · ${esc(rec.evidence_level === "direct_test" ? "實測" : rec.evidence_level === "multi_report" ? "多例" : "理論")}</span></td>`;
    }).join("");
    return `<tr><td><strong>${esc(p ? shortLabel(p) : sid)}</strong></td>${tds}</tr>`;
  }).join("");

  const html = `<div class="table-wrap"><table class="data-table"><thead><tr><th>SSD SKU</th>${ths}</tr></thead><tbody>${trs}</tbody></table></div>`;
  return chartShell(
    "7. Apple Silicon Mac × UGREEN 外接盒相容性熱力矩陣",
    "顯示各 SSD 與不同 UGREEN 外接盒／橋接晶片之證據狀態（相容 / 留意 / 不相容）與證據等級（實測 / 多例 / 理論）。",
    html
  );
}

/**
 * 8. Price vs Hardware Fit Scatter Plot with Pareto Frontier
 */
export function renderParetoScatterChart(products, rankedEval) {
  const pts = rankedEval.evaluations
    .filter((e) => e.hard_gate.status !== "fail" && e.spot_price?.has_valid_spot_price && e.hardware_fit?.renormalized !== null)
    .map((e) => {
      const p = products.find((x) => x.sku_id === e.sku_id);
      return {
        sku_id: e.sku_id,
        label: p ? shortLabel(p) : e.sku_id,
        x: e.spot_price.price_per_tb,
        y: e.hardware_fit.renormalized,
        gate: e.hard_gate.status,
        cov: e.tier1_coverage.coverage_pct
      };
    });

  if (pts.length < 2) {
    return chartShell("8. 每 TB 價格 vs 硬體適配分分散佈圖（Pareto 前緣）", "有效點數不足 2 筆，無法繪製 Pareto 前緣。", `<p class="muted">請檢查篩選條件或報價。</p>`);
  }

  // Compute Pareto frontier: minimize x (price/TB), maximize y (hardware_fit)
  const sortedByX = [...pts].sort((a, b) => a.x - b.x || b.y - a.y);
  const pareto = [];
  let bestY = -Infinity;
  for (const pt of sortedByX) {
    if (pt.y > bestY) {
      pareto.push(pt);
      bestY = pt.y;
    }
  }
  const paretoSet = new Set(pareto.map((p) => p.sku_id));

  const W = 680;
  const H = 310;
  const padL = 62;
  const padR = 30;
  const padT = 24;
  const padB = 46;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const minX = Math.max(1500, Math.floor(Math.min(...pts.map((p) => p.x)) / 500) * 500 - 300);
  const maxX = Math.ceil(Math.max(...pts.map((p) => p.x)) / 500) * 500 + 300;
  const minY = Math.max(30, Math.floor(Math.min(...pts.map((p) => p.y)) / 10) * 10 - 5);
  const maxY = 100;

  const sx = (v) => padL + ((v - minX) / (maxX - minX)) * plotW;
  const sy = (v) => padT + plotH - ((v - minY) / (maxY - minY)) * plotH;

  const gridY = [40, 60, 80, 100]
    .filter((v) => v >= minY && v <= maxY)
    .map((v) => {
      const y = sy(v);
      return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--border)" stroke-dasharray="3,3"/>
              <text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="var(--text-muted)" font-size="10.5" class="num">${v}</text>`;
    })
    .join("");

  const paretoLine = pareto.length >= 2
    ? `<polyline fill="none" stroke="var(--green)" stroke-width="2" stroke-dasharray="5,3" points="${pareto.map((p) => `${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(" ")}"/>`
    : "";

  const dots = pts
    .map((pt) => {
      const cx = sx(pt.x);
      const cy = sy(pt.y);
      const isP = paretoSet.has(pt.sku_id);
      const fill = pt.gate === "pending_gate" ? "var(--amber)" : isP ? "var(--green)" : "var(--accent)";
      return `
        <g>
          <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${isP ? 6.5 : 4.8}" fill="${fill}" stroke="var(--bg)" stroke-width="1.5">
            <title>${esc(pt.label)}：NT$${Math.round(pt.x).toLocaleString()}/TB，硬體適配 ${pt.y} 分（覆蓋 ${pt.cov}%）${isP ? " [Pareto 前緣]" : ""}</title>
          </circle>
          ${isP ? `<text x="${(cx + 8).toFixed(1)}" y="${(cy - 6).toFixed(1)}" fill="var(--text)" font-size="10.5" font-weight="600">${esc(pt.label)}</text>` : ""}
        </g>
      `;
    })
    .join("");

  const axesLabels = `
    <text x="${padL + plotW / 2}" y="${H - 10}" text-anchor="middle" fill="var(--text-muted)" font-size="11">每 TB 含運價 (NT$/TB) ← 越左越便宜</text>
    <text x="14" y="${padT + plotH / 2}" text-anchor="middle" transform="rotate(-90 14 ${padT + plotH / 2})" fill="var(--text-muted)" font-size="11">硬體適配分 ↑ 越高越優</text>
  `;

  const svg = `<svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="價格與硬體適配分散佈圖">${gridY}${paretoLine}${dots}${axesLabels}</svg>`;
  return chartShell(
    "8. 每 TB 價格 vs 硬體適配度散佈圖（綠線為 Pareto 前緣）",
    "左上角（低每 TB 價格＋高硬體適配分）為無支配最優邊界（Pareto Frontier）；橘點代表尚有待驗證硬性閘門。",
    svg
  );
}

/**
 * 9. Weight Sensitivity Win-Rate & Uncertainty Interval Chart
 */
export function renderSensitivityChart(products, rankedEval) {
  const rows = rankedEval.ranked_purchase_value
    .slice(0, 8)
    .map((sid) => {
      const ev = rankedEval.evaluations.find((x) => x.sku_id === sid);
      const p = products.find((x) => x.sku_id === sid);
      const sens = ev?.ranking?.purchase_value_sensitivity;
      return {
        label: p ? shortLabel(p) : sid,
        score: ev?.purchase_value?.renormalized ?? 0,
        interval: ev?.purchase_value?.interval || [0, 0],
        winRate: sens?.win_rate_pct ?? 0,
        top2Rate: sens?.top2_rate_pct ?? 0,
        cov: ev?.tier1_coverage?.coverage_pct ?? 0
      };
    });

  if (rows.length === 0) {
    return chartShell("9. ±20% 權重敏感度勝率與不確定區間圖", "尚無可計算之候選排名。", `<p class="muted">無通過閘門且具現貨報價之 SKU。</p>`);
  }

  const W = 680;
  const rowH = 30;
  const padL = 175;
  const padT = 26;
  const H = padT + rows.length * rowH + 18;

  const bars = rows
    .map((r, i) => {
      const y = padT + i * rowH;
      const winW = (r.winRate / 100) * 140;
      const top2W = (r.top2Rate / 100) * 140;
      const sx = (s) => 415 + (s / 100) * 200;
      const xLo = sx(r.interval[0]);
      const xHi = sx(r.interval[1]);
      const xMid = sx(r.score);
      return `
        <g>
          <text x="${padL - 8}" y="${y + 16}" text-anchor="end" fill="var(--text)" font-size="11.5">${esc(r.label)}</text>
          <rect x="${padL}" y="${y + 6}" width="140" height="12" rx="3" fill="var(--surface-3)"/>
          <rect x="${padL}" y="${y + 6}" width="${top2W.toFixed(1)}" height="12" rx="3" fill="var(--accent)" fill-opacity="0.35"><title>前 2 名保持率 ${r.top2Rate}%</title></rect>
          <rect x="${padL}" y="${y + 6}" width="${winW.toFixed(1)}" height="12" rx="3" fill="var(--green)"><title>第 1 名勝率 ${r.winRate}%</title></rect>
          <text x="${padL + 146}" y="${y + 16}" fill="var(--text-muted)" font-size="10.5" class="num">${r.winRate}% / Top2 ${r.top2Rate}%</text>
          <line x1="${xLo.toFixed(1)}" y1="${y + 12}" x2="${xHi.toFixed(1)}" y2="${y + 12}" stroke="var(--amber)" stroke-width="2.5"/>
          <circle cx="${xMid.toFixed(1)}" cy="${y + 12}" r="4" fill="var(--accent)"><title>重歸一化 ${r.score} 分｜區間 [${r.interval[0]}–${r.interval[1]}]｜Tier1覆蓋 ${r.cov}%</title></circle>
          <text x="622" y="${y + 16}" fill="var(--text-muted)" font-size="10.5" class="num">${r.score}</text>
        </g>
      `;
    })
    .join("");

  const header = `
    <text x="${padL}" y="14" fill="var(--text-muted)" font-size="11" font-weight="700">±20% 權重擾動：綠=#1 勝率 / 淡藍=Top2 保持率</text>
    <text x="415" y="14" fill="var(--text-muted)" font-size="11" font-weight="700">分數與 [25–85] 不確定區間</text>
  `;
  const svg = `<svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="權重敏感度與不確定區間圖">${header}${bars}</svg>`;
  return chartShell(
    "9. ±20% 權重敏感度勝率與 [25–85] 不確定區間",
    "隨權重滑桿或手動價格覆寫即時重算；橘線越長代表未知欄位造成的不確定區間越大。",
    svg
  );
}
