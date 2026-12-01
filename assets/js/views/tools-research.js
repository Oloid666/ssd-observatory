/**
 * Views: Interactive Charts (9 charts), 3 Engineering Calculators,
 * 5 Controversies, and Methodology + Sources Explorer
 */

import {
  CONTROVERSY_STATUS_LABELS,
  CRITERIA_LABELS,
  EVIDENCE_TYPE_LABELS,
  TIER1_FIELD_LABELS,
  esc
} from "../i18n.js";
import {
  AWARD_THRESHOLD_TIER1_COVERAGE,
  SCENARIO_A_WEIGHTS,
  SCENARIO_B_WEIGHTS,
  SCENARIO_C_WEIGHTS,
  TIER1_COVERAGE_WEIGHTS
} from "../scoring.js";
import {
  INTERFACE_PRESETS,
  calculateInterfaceBottleneck,
  estimateAiModelLoad,
  simulateSlcWrite
} from "../calculators.js";
import {
  renderAiReadCurveChart,
  renderAnchorRelativeChart,
  renderCompatibilityHeatmap,
  renderInterfaceBandwidthChart,
  renderParetoScatterChart,
  renderPowerThermalChart,
  renderPricePerTbChart,
  renderSensitivityChart,
  renderSlcWriteCurveChart
} from "../charts.js";

export function renderChartsView(data, live, state) {
  const activeRanked =
    state.scenarioTab === "c"
      ? live.rankedCActive
      : state.scenarioTab === "b"
      ? live.rankedBActive
      : live.rankedAActive;
  return `
    <section class="panel">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">視覺化工程分析圖表（9 組自研 SVG 圖表）</h2>
          <p class="panel-subtitle">全部圖表皆由瀏覽器端即時數據渲染；隨自訂權重與手動報價即時更新，並嚴格區分同平台可比數據。</p>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="btn btn-sm" aria-pressed="${state.scenarioTab === "a"}" data-action="set-scen-tab" data-val="a">散佈圖／敏感度：情境 A</button>
          <button type="button" class="btn btn-sm" aria-pressed="${state.scenarioTab === "b"}" data-action="set-scen-tab" data-val="b">散佈圖／敏感度：情境 B</button>
        </div>
      </div>

      <div class="grid-2">
        ${renderPricePerTbChart(data.products, live.rankedAActive)}
        ${renderPowerThermalChart(data.products)}
        ${renderInterfaceBandwidthChart()}
        ${renderAiReadCurveChart(state.calc.aiSsdRead)}
        ${renderSlcWriteCurveChart({
          usedPercent: state.calc.slcUsedPct,
          writeSizeGB: state.calc.slcWriteGB,
          slcCacheMaxGB: state.calc.slcMaxCacheGB,
          inCacheWriteMBps: state.calc.slcInSpeed,
          postCacheWriteMBps: state.calc.slcPostSpeed,
          nandType: state.calc.slcNand,
          sourceCapMBps: state.calc.slcSourceCap
        })}
        ${renderAnchorRelativeChart(data.products, state.anchorSkuId)}
        ${renderParetoScatterChart(data.products, activeRanked)}
        ${renderSensitivityChart(data.products, activeRanked)}
      </div>

      <div style="margin-top:14px">
        ${renderCompatibilityHeatmap(data.products, data.enclosures, data.compatibility)}
      </div>
    </section>
  `;
}

export function renderCalculatorsView(data, state) {
  const c = state.calc;

  let ifaceRes;
  let ifaceErr = null;
  try {
    ifaceRes = calculateInterfaceBottleneck({
      presetId: c.ifacePreset,
      customEffectiveMBps: c.ifaceCustomEff,
      ssdSpeedMBps: c.ifaceSsdSpeed,
      isMacHost: c.ifaceIsMac
    });
  } catch (err) {
    ifaceErr = err.message;
  }

  let aiRes;
  let aiErr = null;
  try {
    aiRes = estimateAiModelLoad({
      modelSizeGB: c.aiModelGB,
      ssdReadMBps: c.aiSsdRead,
      interfaceCapMBps: c.aiIfaceCap,
      systemFreeRamGB: c.aiFreeRamGB
    });
  } catch (err) {
    aiErr = err.message;
  }

  let slcRes;
  let slcErr = null;
  try {
    slcRes = simulateSlcWrite({
      driveCapacityGB: c.slcDriveGB,
      usedPercent: c.slcUsedPct,
      writeSizeGB: c.slcWriteGB,
      slcCacheMaxGB: c.slcMaxCacheGB,
      slcStrategy: c.slcStrategy,
      nandType: c.slcNand,
      inCacheWriteMBps: c.slcInSpeed,
      postCacheWriteMBps: c.slcPostSpeed,
      sourceCapMBps: c.slcSourceCap > 0 ? c.slcSourceCap : Infinity
    });
  } catch (err) {
    slcErr = err.message;
  }

  return `
    <div class="grid-3">
      <!-- 1. Interface Bottleneck Calculator -->
      <section class="panel" style="margin:0">
        <h2 class="panel-title">1. 介面瓶頸計算器</h2>
        <p class="panel-subtitle">並列理論頻寬與實測有效上限，立即抓出「買太快吃不到」的溢價浪費。</p>

        <div class="field-stack" style="margin-top:10px">
          <label>目標介面 / 外接盒協議
            <select class="select" data-action="calc-input" data-key="ifacePreset">
              ${Object.values(INTERFACE_PRESETS).map((p) => `<option value="${esc(p.id)}" ${c.ifacePreset === p.id ? "selected" : ""}>${esc(p.label)} (${p.effectiveCapMBps} MB/s)</option>`).join("")}
              <option value="custom" ${c.ifacePreset === "custom" ? "selected" : ""}>自訂有效上限...</option>
            </select>
          </label>
          ${c.ifacePreset === "custom" ? `
            <label>自訂有效上限 (MB/s)
              <input class="input num" type="number" min="50" max="20000" value="${c.ifaceCustomEff}" data-action="calc-input" data-key="ifaceCustomEff">
            </label>
          ` : ""}
          <label>SSD 實測循序讀取 (MB/s)
            <input class="input num" type="number" min="100" max="20000" value="${c.ifaceSsdSpeed}" data-action="calc-input" data-key="ifaceSsdSpeed">
          </label>
          <label style="display:flex;align-items:center;gap:6px;margin-top:4px">
            <input type="checkbox" ${c.ifaceIsMac ? "checked" : ""} data-action="calc-check" data-key="ifaceIsMac">
            Apple Silicon Mac 主機（啟用 20Gbps 降回 10Gbps 檢核）
          </label>
        </div>

        ${ifaceErr ? `<div class="callout callout-danger" style="margin-top:10px">${esc(ifaceErr)}</div>` : `
          <div class="calc-output">
            <div class="muted" style="font-size:11.5px">${esc(ifaceRes.protocol)} · ${esc(ifaceRes.label)}</div>
            <div class="calc-big">${ifaceRes.bottleneckedSpeedMBps.toLocaleString()} MB/s</div>
            <div class="num" style="font-size:12px;margin-top:4px">
              理論頻寬：${ifaceRes.theoreticalMBps.toLocaleString()} MB/s ｜ 有效上限：${ifaceRes.effectiveCapMBps.toLocaleString()} MB/s<br>
              主要瓶頸：<strong>${ifaceRes.bottleneckSource === "interface" ? "介面／外接盒頻寬受限" : ifaceRes.bottleneckSource === "ssd" ? "SSD 本身速度" : "兩者平衡"}</strong>
              ${ifaceRes.wastedSsdPct > 0 ? `<br><span class="text-amber">SSD 峰值浪費率：${ifaceRes.wastedSsdPct}%</span>` : ""}
            </div>
            <p class="muted" style="font-size:11.5px;margin:8px 0 0">${esc(ifaceRes.note)}</p>
          </div>
        `}
      </section>

      <!-- 2. AI Model Load Estimator -->
      <section class="panel" style="margin:0">
        <h2 class="panel-title">2. AI 模型載入估算器（5GB–1TB）</h2>
        <p class="panel-subtitle">嚴格區分「冷啟動純磁碟讀取」、「初始化 / mmap 開銷」與「OS 頁面快取」。</p>

        <div class="field-stack" style="margin-top:10px">
          <label>模型檔案大小 (GB，5–1000)
            <input class="input num" type="number" min="5" max="1000" value="${c.aiModelGB}" data-action="calc-input" data-key="aiModelGB">
          </label>
          <label>SSD 實測讀取 (MB/s)
            <input class="input num" type="number" min="100" max="20000" value="${c.aiSsdRead}" data-action="calc-input" data-key="aiSsdRead">
          </label>
          <label>外接盒 / 插槽上限 (MB/s)
            <input class="input num" type="number" min="100" max="20000" value="${c.aiIfaceCap}" data-action="calc-input" data-key="aiIfaceCap">
          </label>
          <label>系統可用 RAM (GB)
            <input class="input num" type="number" min="4" max="512" value="${c.aiFreeRamGB}" data-action="calc-input" data-key="aiFreeRamGB">
          </label>
        </div>

        ${aiErr ? `<div class="callout callout-danger" style="margin-top:10px">${esc(aiErr)}</div>` : `
          <div class="calc-output">
            <div class="muted" style="font-size:11.5px">純磁碟循序讀取時間（受限於 ${aiRes.effectiveReadMBps.toLocaleString()} MB/s）</div>
            <div class="calc-big">${aiRes.pureDiskReadSeconds} 秒 <span style="font-size:14px;color:var(--text-muted)">(${aiRes.pureDiskReadMinutes} 分)</span></div>
            <ul style="margin:8px 0 0;padding-left:16px;font-size:12px">
              <li><strong>純磁碟讀取：</strong>${esc(aiRes.phases.pure_disk_read.description)}</li>
              <li><strong>初始化 / mmap（未計入）：</strong>${esc(aiRes.phases.model_init_and_mmap.description)}</li>
              <li><strong>OS 頁面快取：</strong><span class="${aiRes.fitsInOsPageCache ? "text-green" : "text-amber"}">${esc(aiRes.phases.os_page_cache_warm_reload.description)}</span></li>
            </ul>
          </div>
        `}
      </section>

      <!-- 3. SLC Write Cache Simulator -->
      <section class="panel" style="margin:0">
        <h2 class="panel-title">3. SLC 快取寫入模擬器</h2>
        <p class="panel-subtitle">依已用空間比例、寫入量、快取內外速與來源瓶頸推估耗時。</p>

        <div class="grid-2" style="gap:8px;margin-top:10px">
          <label class="field-stack">總容量 (GB)
            <input class="input input-sm num" type="number" min="250" max="8000" value="${c.slcDriveGB}" data-action="calc-input" data-key="slcDriveGB">
          </label>
          <label class="field-stack">已用空間 (%)
            <input class="input input-sm num" type="number" min="0" max="95" value="${c.slcUsedPct}" data-action="calc-input" data-key="slcUsedPct">
          </label>
          <label class="field-stack">寫入檔案 (GB)
            <input class="input input-sm num" type="number" min="1" max="4000" value="${c.slcWriteGB}" data-action="calc-input" data-key="slcWriteGB">
          </label>
          <label class="field-stack">空盤最大快取 (GB)
            <input class="input input-sm num" type="number" min="0" max="2000" value="${c.slcMaxCacheGB}" data-action="calc-input" data-key="slcMaxCacheGB">
          </label>
          <label class="field-stack">快取策略 / NAND
            <select class="select input-sm" data-action="calc-input" data-key="slcStrategy">
              <option value="dynamic" ${c.slcStrategy === "dynamic" ? "selected" : ""}>Dynamic (動態)</option>
              <option value="static" ${c.slcStrategy === "static" ? "selected" : ""}>Static (固定)</option>
              <option value="hybrid" ${c.slcStrategy === "hybrid" ? "selected" : ""}>Hybrid (混合)</option>
            </select>
          </label>
          <label class="field-stack">顆粒類型
            <select class="select input-sm" data-action="calc-input" data-key="slcNand">
              <option value="TLC" ${c.slcNand === "TLC" ? "selected" : ""}>TLC (3-bit)</option>
              <option value="QLC" ${c.slcNand === "QLC" ? "selected" : ""}>QLC (4-bit)</option>
            </select>
          </label>
          <label class="field-stack">快取內速 (MB/s)
            <input class="input input-sm num" type="number" min="100" max="15000" value="${c.slcInSpeed}" data-action="calc-input" data-key="slcInSpeed">
          </label>
          <label class="field-stack">緩外速 (MB/s)
            <input class="input input-sm num" type="number" min="50" max="8000" value="${c.slcPostSpeed}" data-action="calc-input" data-key="slcPostSpeed">
          </label>
        </div>
        <label class="field-stack" style="margin-top:8px">來源端 / 外接盒上限 MB/s（填 0 = 無上限）
          <input class="input input-sm num" type="number" min="0" max="20000" value="${c.slcSourceCap}" data-action="calc-input" data-key="slcSourceCap">
        </label>

        ${slcErr ? `<div class="callout callout-danger" style="margin-top:10px">${esc(slcErr)}</div>` : `
          <div class="calc-output">
            <div class="muted" style="font-size:11.5px">推估總時間 / 全程平均寫入速率</div>
            <div class="calc-big">${slcRes.totalTimeSec} 秒 · ${slcRes.avgWriteMBps.toLocaleString()} MB/s</div>
            <div class="num" style="font-size:12px;margin-top:4px">
              可用推估快取：<strong>${slcRes.effectiveSlcCacheGB} GB</strong> ${slcRes.cacheExhausted ? `<span class="badge badge-warn">已耗盡快取</span>` : `<span class="badge badge-pass">快取內完成</span>`}<br>
              快取內寫入 ${slcRes.inCacheWrittenGB} GB (${slcRes.inCacheTimeSec}s) ＋ 緩外寫入 ${slcRes.postCacheWrittenGB} GB (${slcRes.postCacheTimeSec}s)
            </div>
            <div class="callout callout-warn" style="margin:8px 0 0;padding:7px 9px;font-size:11.5px">
              <strong>模型假設與非實測警語：</strong>
              <ul style="margin:3px 0 0;padding-left:16px">
                ${slcRes.assumptions.map((a) => `<li>${esc(a)}</li>`).join("")}
              </ul>
              <div style="margin-top:4px">⚠ ${esc(slcRes.disclaimer)}</div>
            </div>
          </div>
        `}
      </section>
    </div>
  `;
}

export function renderControversiesView(data) {
  const sourceMap = new Map(data.sources.map((s) => [s.source_id, s]));
  const linkSources = (ids) =>
    (ids || [])
      .map((id) => {
        const s = sourceMap.get(id);
        return s
          ? `<a class="source-chip" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.publisher)} · ${esc(s.title)}</a>`
          : `<span class="source-chip">${esc(id)}</span>`;
      })
      .join("");

  const cards = data.controversies
    .map((c) => {
      const st = CONTROVERSY_STATUS_LABELS[c.status] || { text: c.status, cls: "" };
      return `
        <article class="panel">
          <div class="panel-header">
            <div>
              <div class="rec-card-kicker">爭議查核 #${c.order} · 關聯 SKU：${esc((c.related_sku_ids || []).join(", "))}</div>
              <h2 class="panel-title">${esc(c.title)}</h2>
            </div>
            <span class="badge ${st.cls}">${st.text}</span>
          </div>

          <div class="callout" style="margin-bottom:10px">
            <strong>原說法：</strong>${esc(c.original_claim)}
          </div>

          <div class="grid-2">
            <div class="kv-item">
              <div class="kv-label text-green" style="font-weight:700">支持證據（Supporting Evidence）</div>
              <p style="margin:4px 0 8px;white-space:pre-line">${esc(c.supporting_evidence?.summary || "")}</p>
              <div>${linkSources(c.supporting_evidence?.source_ids)}</div>
            </div>
            <div class="kv-item">
              <div class="kv-label text-amber" style="font-weight:700">反面與修正證據（Counter Evidence）</div>
              <p style="margin:4px 0 8px;white-space:pre-line">${esc(c.counter_evidence?.summary || "")}</p>
              <div>${linkSources(c.counter_evidence?.source_ids)}</div>
            </div>
          </div>

          <div class="grid-3" style="margin-top:10px">
            <div class="kv-item">
              <div class="kv-label">適用邊界與限制</div>
              <div>${esc(c.applicable_limits)}</div>
            </div>
            <div class="kv-item">
              <div class="kv-label">對情境 A（筆電 Gen3）影響</div>
              <div>${esc(c.impact_scenario_a)}</div>
            </div>
            <div class="kv-item">
              <div class="kv-label">對情境 B（Mac 外接盒）影響</div>
              <div>${esc(c.impact_scenario_b)}</div>
            </div>
          </div>

          <div class="callout callout-info" style="margin-top:10px;margin-bottom:0">
            <strong>客觀結論：</strong>${esc(c.objective_conclusion)}
          </div>
        </article>
      `;
    })
    .join("");

  return `
    <section class="panel">
      <h2 class="panel-title">五大核心爭議獨立查核報告</h2>
      <p class="panel-subtitle">對原參考清單之說法逐一對照原廠規格書、獨立實驗室測試與社群回報，客觀陳述適用條件，不攻擊原作者。</p>
    </section>
    ${cards}
  `;
}

export function renderMethodologyView(data, state) {
  const sf = state.sourceFilter;
  const q = sf.query.trim().toLowerCase();
  const filteredSources = data.sources.filter((s) => {
    if (sf.type !== "all" && s.evidence_type !== sf.type) return false;
    if (sf.credibility !== "all" && s.credibility !== sf.credibility) return false;
    if (q) {
      const hay = `${s.source_id} ${s.title} ${s.publisher} ${(s.applicable_skus || []).join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const srcRows = filteredSources
    .map((s) => `
      <tr>
        <td><code>${esc(s.source_id)}</code></td>
        <td><span class="badge">${esc(EVIDENCE_TYPE_LABELS[s.evidence_type] || s.evidence_type)}</span></td>
        <td><span class="badge ${s.credibility === "high" ? "badge-pass" : s.credibility === "medium" ? "badge-warn" : "badge-fail"}">${esc(s.credibility)}</span></td>
        <td>${esc(s.publisher)}</td>
        <td style="white-space:normal;min-width:260px"><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a></td>
        <td class="num">${esc(s.published_date || "—")} / ${esc(s.accessed_date)}</td>
        <td style="white-space:normal;min-width:180px">${esc(s.test_conditions || "")}</td>
      </tr>
    `)
    .join("");

  return `
    <section class="panel">
      <h2 class="panel-title">評比方法與計算公式（完全公開，與 <code>assets/js/scoring.js</code> 100% 同源）</h2>
      <div class="grid-2" style="margin-top:10px">
        <div class="kv-item">
          <div class="kv-label">第一層：三態硬性閘門（Hard Gate Filter）</div>
          <ul style="margin:6px 0 0;padding-left:16px">
            <li><code>pass</code>：全部必要條件查實通過。</li>
            <li><code>fail</code>：確定違反（例：情境 A 非 2TB、雙面顆粒、附厚散熱片；情境 B 與指定外接盒確認不相容）。</li>
            <li><code>pending_gate</code>：關鍵條件未知（如單雙面未查實），<strong>絕不默認通過</strong>。</li>
          </ul>
        </div>
        <div class="kv-item">
          <div class="kv-label">第二層：雙分數分離 ＋ 速率封頂（Anti-Overpay Cap）</div>
          <ul style="margin:6px 0 0;padding-left:16px">
            <li><strong>硬體適配分</strong>：移除價格權重後等比例縮放至 100%，缺貨不扣分。</li>
            <li><strong>綜合購買價值分</strong>：僅對具備有效台灣現貨價（或手動覆寫價）之 SKU 計算。</li>
            <li><strong>速率封頂公式</strong>：<code>effectiveSpeed = min(measured, interfaceCapMBps)</code>，超過介面上限完全不加分。</li>
          </ul>
        </div>
        <div class="kv-item">
          <div class="kv-label">第三層：未知處理與 ±20% 敏感度分析</div>
          <ul style="margin:6px 0 0;padding-left:16px">
            <li>未知指標絕不計 0 分；同步輸出「已知重歸一化分」、「加權覆蓋率 %」與「[保守25–樂觀85] 不確定區間」。</li>
            <li>針對每項非零權重執行 ×0.8 / ×1.2 擾動模擬，計算穩健勝率與 Top-2 維持率。</li>
          </ul>
        </div>
        <div class="kv-item">
          <div class="kv-label">客觀獲勝（Objective Winner）4 授獎門檻</div>
          <ol style="margin:6px 0 0;padding-left:16px">
            <li>硬性閘門為 <code>pass</code>；</li>
            <li>Tier 1 加權資料覆蓋率 <strong>≥ ${AWARD_THRESHOLD_TIER1_COVERAGE}%</strong>；</li>
            <li>具已驗證台灣現貨含運價（純硬體最優獎豁免）；</li>
            <li>購買價值第 1 名且於 ±20% 權重擾動全程維持前 2 名（差距小於區間重疊時標記「統計並列／微小領先」）。</li>
          </ol>
        </div>
      </div>

      <div class="grid-3" style="margin-top:12px">
        <div class="kv-item">
          <div class="kv-label">情境 A 預設權重（總和 100）</div>
          <ul style="margin:4px 0 0;padding-left:16px">${Object.entries(SCENARIO_A_WEIGHTS).map(([k, v]) => `<li>${esc(CRITERIA_LABELS[k] || k)}：<strong>${v}</strong></li>`).join("")}</ul>
        </div>
        <div class="kv-item">
          <div class="kv-label">情境 B 預設權重（總和 100）</div>
          <ul style="margin:4px 0 0;padding-left:16px">${Object.entries(SCENARIO_B_WEIGHTS).map(([k, v]) => `<li>${esc(CRITERIA_LABELS[k] || k)}：<strong>${v}</strong></li>`).join("")}</ul>
        </div>
        <div class="kv-item">
          <div class="kv-label">情境 C：長期外接雜檔儲存（總和 100）</div>
          <ul style="margin:4px 0 0;padding-left:16px">${Object.entries(SCENARIO_C_WEIGHTS).map(([k, v]) => `<li>${esc(CRITERIA_LABELS[k] || k)}：<strong>${v}</strong></li>`).join("")}</ul>
          <p class="muted" style="font-size:11.5px;margin:6px 0 0">散熱看降速與待機代理（壓測峰值僅 15%）；峰值功耗只檢核 USB 供電上限；無直接相容測試不宣稱穩定，不以 DRAM/TLC/TBW/峰值溫度推導故障率。</p>
        </div>
      </div>
      <div class="kv-item" style="margin-top:10px">
        <div class="kv-label">Tier 1 覆蓋率權重（總和 100）</div>
        <div class="muted" style="font-size:11.5px;margin-top:4px">${Object.entries(TIER1_COVERAGE_WEIGHTS).map(([k, v]) => `${esc(TIER1_FIELD_LABELS[k] || k)}(${v})`).join(" · ")}</div>
      </div>
    </section>

    <section class="panel">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">獨立查證來源註冊庫（${filteredSources.length} / ${data.sources.length} 筆）</h2>
          <p class="panel-subtitle">每筆指標與爭議皆綁定唯一 <code>source_id</code>，絕無孤立或未註明出處的數據。</p>
        </div>
      </div>

      <div class="toolbar">
        <input class="input" type="search" placeholder="搜尋來源標題 / 發布商 / source_id / SKU..." value="${esc(sf.query)}" data-action="src-filter" data-key="query" style="min-width:250px">
        <select class="select" data-action="src-filter" data-key="type">
          <option value="all" ${sf.type === "all" ? "selected" : ""}>證據類型：全部</option>
          <option value="official" ${sf.type === "official" ? "selected" : ""}>原廠規格 (official)</option>
          <option value="lab_review" ${sf.type === "lab_review" ? "selected" : ""}>實驗室評測 (lab_review)</option>
          <option value="teardown" ${sf.type === "teardown" ? "selected" : ""}>拆解報告 (teardown)</option>
          <option value="retail_listing" ${sf.type === "retail_listing" ? "selected" : ""}>台灣通路 (retail_listing)</option>
          <option value="community" ${sf.type === "community" ? "selected" : ""}>社群回報 (community)</option>
        </select>
        <select class="select" data-action="src-filter" data-key="credibility">
          <option value="all" ${sf.credibility === "all" ? "selected" : ""}>可信度：全部</option>
          <option value="high" ${sf.credibility === "high" ? "selected" : ""}>高 (high)</option>
          <option value="medium" ${sf.credibility === "medium" ? "selected" : ""}>中 (medium)</option>
          <option value="low" ${sf.credibility === "low" ? "selected" : ""}>低 (low)</option>
        </select>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>source_id</th>
              <th>證據類型</th>
              <th>可信度</th>
              <th>發布來源</th>
              <th>標題與原始網址</th>
              <th>發布 / 查核日</th>
              <th>測試條件</th>
            </tr>
          </thead>
          <tbody>${srcRows}</tbody>
        </table>
      </div>
    </section>
  `;
}
