/**
 * SSD Observatory — Main Application Entry (Zero-Build ES Modules)
 */

import { SCENARIO_A_WEIGHTS, SCENARIO_B_WEIGHTS, SCENARIO_C_WEIGHTS, getMetric } from "./scoring.js";
import { createInitialState, syncStateToUrl } from "./state.js";
import { computeLiveDashboard } from "./engine-live.js";
import { renderOverviewView, renderModesView } from "./views/overview.js";
import { renderT500SpotlightView } from "./views/t500-spotlight.js";
import { renderCompareView, renderDatabaseView } from "./views/database.js";
import { renderEnclosuresView, renderPricesView } from "./views/prices-enclosures.js";
import {
  renderCalculatorsView,
  renderChartsView,
  renderControversiesView,
  renderMethodologyView
} from "./views/tools-research.js";

const NAV_ITEMS = [
  { id: "overview", label: "總覽與客觀勝出" },
  { id: "modes", label: "筆電 / Mac / 長期儲存" },
  { id: "t500", label: "T500 主角對照" },
  { id: "database", label: "完整資料庫" },
  { id: "compare", label: "多品對照" },
  { id: "prices", label: "台灣價格與覆寫" },
  { id: "enclosures", label: "外接盒與相容" },
  { id: "charts", label: "互動圖表" },
  { id: "calculators", label: "工程計算器" },
  { id: "controversies", label: "五大爭議" },
  { id: "methodology", label: "評比方法與來源" }
];

let appData = null;
let state = createInitialState();
let toastTimer = null;

function showToast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}

function applyTheme() {
  document.documentElement.dataset.theme = state.theme;
  const btn = document.getElementById("theme-toggle");
  if (btn) {
    btn.textContent = state.theme === "dark" ? "淺色模式" : "深色模式";
    btn.setAttribute("aria-pressed", state.theme === "light" ? "true" : "false");
  }
}

function captureFocus() {
  const el = document.activeElement;
  if (!el || !el.dataset) return null;
  const { action, key, sku, scen } = el.dataset;
  if (!action) return null;
  return {
    id: el.id || null,
    action,
    key: key || null,
    sku: sku || null,
    scen: scen || null,
    selStart: typeof el.selectionStart === "number" ? el.selectionStart : null,
    selEnd: typeof el.selectionEnd === "number" ? el.selectionEnd : null
  };
}

function restoreFocus(snap) {
  if (!snap) return;
  let target = snap.id ? document.getElementById(snap.id) : null;
  if (!target) {
    const parts = [`[data-action="${snap.action}"]`];
    if (snap.key) parts.push(`[data-key="${snap.key}"]`);
    if (snap.sku) parts.push(`[data-sku="${snap.sku}"]`);
    if (snap.scen) parts.push(`[data-scen="${snap.scen}"]`);
    target = document.querySelector(parts.join(""));
  }
  if (target && typeof target.focus === "function") {
    target.focus({ preventScroll: true });
    if (snap.selStart !== null && typeof target.setSelectionRange === "function") {
      try {
        target.setSelectionRange(snap.selStart, snap.selEnd);
      } catch {
        // ignore non-text inputs
      }
    }
  }
}

function renderNav() {
  const nav = document.getElementById("nav-tabs");
  if (!nav) return;
  nav.innerHTML = NAV_ITEMS.map(
    (item) =>
      `<button type="button" class="nav-tab ${state.view === item.id ? "active" : ""}" role="tab" aria-selected="${state.view === item.id}" data-action="nav" data-view="${item.id}">${item.label}</button>`
  ).join("");
}

function renderApp() {
  if (!appData) return;
  const focusSnap = captureFocus();
  applyTheme();
  renderNav();
  syncStateToUrl(state);

  const live = computeLiveDashboard(appData, state);
  const root = document.getElementById("app-root");
  if (!root) return;

  switch (state.view) {
    case "overview":
      root.innerHTML = renderOverviewView(appData, live, state);
      break;
    case "modes":
      root.innerHTML = renderModesView(appData, live, state);
      break;
    case "t500":
      root.innerHTML = renderT500SpotlightView(appData, live, state);
      break;
    case "database":
      root.innerHTML = renderDatabaseView(appData, live, state);
      break;
    case "compare":
      root.innerHTML = renderCompareView(appData, live, state);
      break;
    case "prices":
      root.innerHTML = renderPricesView(appData, live, state);
      break;
    case "enclosures":
      root.innerHTML = renderEnclosuresView(appData, live, state);
      break;
    case "charts":
      root.innerHTML = renderChartsView(appData, live, state);
      break;
    case "calculators":
      root.innerHTML = renderCalculatorsView(appData, state);
      break;
    case "controversies":
      root.innerHTML = renderControversiesView(appData);
      break;
    case "methodology":
      root.innerHTML = renderMethodologyView(appData, state);
      break;
    default:
      root.innerHTML = renderOverviewView(appData, live, state);
  }

  restoreFocus(focusSnap);
}

function triggerDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportCsv() {
  if (!appData) return;
  const live = computeLiveDashboard(appData, state);
  const evalAMap = new Map(live.rankedAActive.evaluations.map((e) => [e.sku_id, e]));
  const evalBMap = new Map(live.rankedBActive.evaluations.map((e) => [e.sku_id, e]));
  const evalCMap = new Map(live.rankedCActive.evaluations.map((e) => [e.sku_id, e]));

  const headers = [
    "sku_id",
    "brand",
    "model",
    "capacity_tb",
    "single_sided",
    "nand_type",
    "dram_mb",
    "controller",
    "measured_seq_read_mbps",
    "idle_power_w",
    "max_temp_c",
    "tbw",
    "tier1_coverage_pct",
    "spot_price_ntd",
    "price_per_tb_ntd",
    "spot_store",
    "scenario_a_gate",
    "scenario_a_hw_fit",
    "scenario_a_purchase_val",
    "scenario_b_gate",
    "scenario_b_hw_fit",
    "scenario_b_purchase_val",
    "scenario_c_gate",
    "scenario_c_hw_fit",
    "scenario_c_purchase_val"
  ];

  const csvEsc = (v) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const rows = appData.products.map((p) => {
    const eA = evalAMap.get(p.sku_id);
    const eB = evalBMap.get(p.sku_id);
    const eC = evalCMap.get(p.sku_id);
    return [
      p.sku_id,
      p.brand,
      p.model,
      p.capacity_tb,
      getMetric(p, "tier1", "single_sided").value,
      getMetric(p, "tier1", "nand_type").value,
      getMetric(p, "tier1", "dram_mb").value,
      getMetric(p, "tier1", "controller").value,
      getMetric(p, "tier1", "measured_seq_read_mbps").value,
      getMetric(p, "tier1", "idle_power_w").value,
      getMetric(p, "tier1", "max_temp_c").value,
      getMetric(p, "tier1", "tbw").value,
      eA.tier1_coverage.coverage_pct,
      eA.spot_price.total_ntd,
      eA.spot_price.price_per_tb,
      eA.spot_price.store_name,
      eA.hard_gate.status,
      eA.hardware_fit.renormalized,
      eA.purchase_value.renormalized,
      eB.hard_gate.status,
      eB.hardware_fit.renormalized,
      eB.purchase_value.renormalized,
      eC.hard_gate.status,
      eC.hardware_fit.renormalized,
      eC.purchase_value.renormalized
    ].map(csvEsc).join(",");
  });

  const bom = "\uFEFF";
  triggerDownload("ssd-observatory-export.csv", bom + [headers.join(","), ...rows].join("\n"), "text/csv;charset=utf-8");
  showToast("已匯出 CSV（含即時評分與手動報價）");
}

function exportJson() {
  if (!appData) return;
  const live = computeLiveDashboard(appData, state);
  const payload = {
    exported_at: new Date().toISOString(),
    state: {
      scenarioALanes: state.scenarioALanes,
      scenarioBProfile: state.scenarioBProfile,
      scenarioCProfile: state.scenarioCProfile,
      weightsA: state.weightsA,
      weightsB: state.weightsB,
      weightsC: state.weightsC,
      manualPriceOverrides: state.manualPriceOverrides,
      anchorSkuId: state.anchorSkuId
    },
    cards_scenario_a: live.cardsA,
    cards_scenario_b: live.cardsB,
    cards_scenario_c: live.cardsC,
    evaluations_scenario_a: live.rankedAActive.evaluations,
    evaluations_scenario_b: live.rankedBActive.evaluations,
    evaluations_scenario_c: live.rankedCActive.evaluations
  };
  triggerDownload("ssd-observatory-live.json", JSON.stringify(payload, null, 2), "application/json;charset=utf-8");
  showToast("已匯出完整 JSON 評分快照");
}

function handleActionClick(e) {
  const target = e.target.closest("[data-action]");
  if (!target) return;
  const action = target.dataset.action;

  switch (action) {
    case "nav":
    case "goto-view":
      state.view = target.dataset.view || "overview";
      renderApp();
      window.scrollTo({ top: 0, behavior: "smooth" });
      break;

    case "goto-mode":
      state.scenarioTab = ["a", "b", "c"].includes(target.dataset.scen) ? target.dataset.scen : "a";
      state.view = "modes";
      renderApp();
      window.scrollTo({ top: 0, behavior: "smooth" });
      break;

    case "goto-t500-4tb":
      state.t500Cap = "4";
      state.t500Scope = state.scenarioBProfile === "usb_10gbps" ? "b10" : "b40";
      state.view = "t500";
      renderApp();
      window.scrollTo({ top: 0, behavior: "smooth" });
      break;

    case "set-t500-cap":
      state.t500Cap = target.dataset.val === "4" ? "4" : "2";
      renderApp();
      break;

    case "set-t500-scope":
      state.t500Scope = ["b40", "b10", "c40", "a4"].includes(target.dataset.val) ? target.dataset.val : "b40";
      renderApp();
      break;

    case "set-t500-whatif": {
      const sku = target.dataset.sku;
      const price = Number(target.dataset.price);
      if (sku && Number.isFinite(price) && price > 0) {
        state.manualPriceOverrides[sku] = Math.round(price);
        renderApp();
        showToast(`已套用模擬價格 NT$${Math.round(price).toLocaleString("zh-TW")}`);
      }
      break;
    }

    case "remove-t500-peer": {
      const sku = target.dataset.sku;
      if (state.t500Cap === "4") {
        state.t500Peers4tb = state.t500Peers4tb.filter((id) => id !== sku);
      } else {
        state.t500Peers2tb = state.t500Peers2tb.filter((id) => id !== sku);
      }
      renderApp();
      break;
    }

    case "t500-to-calc": {
      const speed = Number(target.dataset.speed) || 7400;
      const scope = target.dataset.scope || "b40";
      const preset = scope === "a4" ? "gen3_x4" : scope === "b10" ? "usb_10gbps" : "usb4_40gbps";
      const cap = scope === "a4" ? 3500 : scope === "b10" ? 1000 : 3800;
      state.calc.ifacePreset = preset;
      state.calc.ifaceSsdSpeed = speed;
      state.calc.ifaceIsMac = scope !== "a4";
      state.calc.aiSsdRead = speed;
      state.calc.aiIfaceCap = cap;
      state.view = "calculators";
      renderApp();
      showToast("已將 Crucial T500 規格與目前視角介面帶入計算器");
      break;
    }

    case "set-scen-tab":
      state.scenarioTab = ["a", "b", "c"].includes(target.dataset.val) ? target.dataset.val : "a";
      renderApp();
      break;

    case "set-a-lanes":
      state.scenarioALanes = target.dataset.val === "gen3_x2" ? "gen3_x2" : "gen3_x4";
      renderApp();
      break;

    case "set-a-gate":
      state.scenarioAGateFilter = target.dataset.val || "all";
      renderApp();
      break;

    case "set-b-profile":
      state.scenarioBProfile = target.dataset.val === "usb4_40gbps" ? "usb4_40gbps" : "usb_10gbps";
      renderApp();
      break;

    case "set-c-profile":
      state.scenarioCProfile = target.dataset.val === "usb_10gbps" ? "usb_10gbps" : "usb4_40gbps";
      renderApp();
      break;

    case "reset-weights":
      if (target.dataset.scen === "c") {
        state.weightsC = { ...SCENARIO_C_WEIGHTS };
      } else if (target.dataset.scen === "b") {
        state.weightsB = { ...SCENARIO_B_WEIGHTS };
      } else {
        state.weightsA = { ...SCENARIO_A_WEIGHTS };
      }
      renderApp();
      showToast("已重設為預設權重");
      break;

    case "inspect-sku": {
      const sku = target.dataset.sku;
      state.expandedSkus.add(sku);
      state.view = "database";
      state.dbFilters.query = "";
      renderApp();
      break;
    }

    case "toggle-drawer": {
      const sku = target.dataset.sku;
      if (state.expandedSkus.has(sku)) state.expandedSkus.delete(sku);
      else state.expandedSkus.add(sku);
      renderApp();
      break;
    }

    case "add-compare": {
      const sku = target.dataset.sku;
      if (sku && !state.compareSkus.includes(sku)) {
        state.compareSkus.push(sku);
        showToast(`已將 ${sku} 加入多品對照`);
      }
      state.view = "compare";
      renderApp();
      break;
    }

    case "remove-compare": {
      const sku = target.dataset.sku;
      state.compareSkus = state.compareSkus.filter((id) => id !== sku);
      renderApp();
      break;
    }

    case "db-sort": {
      const col = target.dataset.col;
      if (state.dbFilters.sortBy === col) {
        state.dbFilters.sortDir = state.dbFilters.sortDir === "desc" ? "asc" : "desc";
      } else {
        state.dbFilters.sortBy = col;
        state.dbFilters.sortDir = col === "price" || col === "price_tb" || col === "idle_w" || col === "sku_id" ? "asc" : "desc";
      }
      renderApp();
      break;
    }

    case "db-reset":
      state.dbFilters = {
        query: "",
        capacity: "all",
        nand: "all",
        dram: "all",
        singleSided: "all",
        gateScope: "scenario_a",
        gateStatus: "all",
        stock: "all",
        sortBy: "pv_a",
        sortDir: "desc"
      };
      renderApp();
      break;

    case "clear-manual-price": {
      const sku = target.dataset.sku;
      delete state.manualPriceOverrides[sku];
      renderApp();
      showToast(`已清除 ${sku} 手動覆寫價格`);
      break;
    }

    case "clear-all-prices":
      state.manualPriceOverrides = {};
      renderApp();
      showToast("已清除所有手動報價覆寫");
      break;

    case "enc-rate":
      state.enclosureFilter.rate = target.dataset.val || "all";
      renderApp();
      break;

    case "send-enc-to-calc": {
      const preset = target.dataset.preset || "usb_10gbps";
      state.calc.ifacePreset = preset;
      state.calc.ifaceIsMac = true;
      state.calc.aiIfaceCap = preset === "usb4_40gbps" ? 3800 : 1000;
      state.view = "calculators";
      renderApp();
      showToast(`已帶入 ${preset} 至介面瓶頸與 AI 計算器`);
      break;
    }

    default:
      break;
  }
}

function handleInputOrChange(e) {
  const target = e.target;
  if (!target || !target.dataset || !target.dataset.action) return;
  const action = target.dataset.action;

  switch (action) {
    case "weight-slider": {
      const scen = target.dataset.scen;
      const key = target.dataset.key;
      const val = Number(target.value);
      if (scen === "c") state.weightsC[key] = val;
      else if (scen === "b") state.weightsB[key] = val;
      else state.weightsA[key] = val;
      renderApp();
      break;
    }

    case "set-b-cap":
      state.scenarioBCap = target.value;
      renderApp();
      break;

    case "set-b-enc":
      state.scenarioBEnclosure = target.value;
      renderApp();
      break;

    case "set-c-cap":
      state.scenarioCCap = target.value;
      renderApp();
      break;

    case "set-c-enc":
      state.scenarioCEnclosure = target.value;
      renderApp();
      break;

    case "db-filter":
      state.dbFilters[target.dataset.key] = target.value;
      renderApp();
      break;

    case "toggle-compare": {
      const sku = target.dataset.sku;
      if (target.checked) {
        if (!state.compareSkus.includes(sku)) state.compareSkus.push(sku);
      } else {
        state.compareSkus = state.compareSkus.filter((id) => id !== sku);
      }
      renderApp();
      break;
    }

    case "set-anchor":
      state.anchorSkuId = target.value;
      renderApp();
      break;

    case "add-compare-select":
      if (target.value && !state.compareSkus.includes(target.value)) {
        state.compareSkus.push(target.value);
        renderApp();
      }
      break;

    case "add-t500-peer": {
      const sku = target.value;
      if (sku) {
        const list = state.t500Cap === "4" ? state.t500Peers4tb : state.t500Peers2tb;
        if (!list.includes(sku)) {
          list.push(sku);
          renderApp();
        }
      }
      break;
    }

    case "manual-price-input": {
      if (e.type !== "change" && e.type !== "input") break;
      const sku = target.dataset.sku;
      const raw = target.value.trim();
      if (!raw) {
        delete state.manualPriceOverrides[sku];
        renderApp();
      } else {
        const val = Number(raw);
        if (Number.isFinite(val) && val >= 500) {
          state.manualPriceOverrides[sku] = Math.round(val);
          renderApp();
        }
      }
      break;
    }

    case "enc-filter":
      state.enclosureFilter[target.dataset.key] = target.value;
      renderApp();
      break;

    case "src-filter":
      state.sourceFilter[target.dataset.key] = target.value;
      renderApp();
      break;

    case "calc-input": {
      const k = target.dataset.key;
      const numericKeys = new Set([
        "ifaceCustomEff",
        "ifaceSsdSpeed",
        "aiModelGB",
        "aiSsdRead",
        "aiIfaceCap",
        "aiFreeRamGB",
        "slcDriveGB",
        "slcUsedPct",
        "slcWriteGB",
        "slcMaxCacheGB",
        "slcInSpeed",
        "slcPostSpeed",
        "slcSourceCap"
      ]);
      state.calc[k] = numericKeys.has(k) ? Number(target.value) : target.value;
      renderApp();
      break;
    }

    case "calc-check":
      state.calc[target.dataset.key] = target.checked;
      renderApp();
      break;

    default:
      break;
  }
}

async function init() {
  applyTheme();
  renderNav();

  document.getElementById("theme-toggle")?.addEventListener("click", () => {
    state.theme = state.theme === "dark" ? "light" : "dark";
    renderApp();
  });

  document.getElementById("share-url-btn")?.addEventListener("click", async () => {
    syncStateToUrl(state);
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast("已複製完整狀態分享連結（含權重、報價覆寫與對照）");
    } catch {
      showToast("網址列已更新為最新狀態連結，可直接複製網址分享");
    }
  });

  document.getElementById("export-csv-btn")?.addEventListener("click", exportCsv);
  document.getElementById("export-json-btn")?.addEventListener("click", exportJson);

  document.body.addEventListener("click", handleActionClick);
  document.body.addEventListener("input", handleInputOrChange);
  document.body.addEventListener("change", handleInputOrChange);

  try {
    const [productsRes, pricesRes, enclosuresRes, compatRes, sourcesRes, controRes, recsRes] =
      await Promise.all([
        fetch("./data/products.json"),
        fetch("./data/prices.json"),
        fetch("./data/enclosures.json"),
        fetch("./data/compatibility.json"),
        fetch("./data/sources.json"),
        fetch("./data/controversies.json"),
        fetch("./data/recommendations.json")
      ]);

    const allOk = [productsRes, pricesRes, enclosuresRes, compatRes, sourcesRes, controRes, recsRes].every(
      (r) => r.ok
    );
    if (!allOk) throw new Error("部分 JSON 資料檔載入失敗（HTTP 非 200）");

    const [productsJson, pricesJson, enclosuresJson, compatJson, sourcesJson, controJson, recsJson] =
      await Promise.all([
        productsRes.json(),
        pricesRes.json(),
        enclosuresRes.json(),
        compatRes.json(),
        sourcesRes.json(),
        controRes.json(),
        recsRes.json()
      ]);

    appData = {
      products: productsJson.products || [],
      prices: pricesJson,
      enclosures: enclosuresJson.enclosures || [],
      compatibility: compatJson.entries || [],
      sources: sourcesJson.sources || [],
      controversies: controJson.controversies || [],
      recommendations: recsJson
    };

    renderApp();
  } catch (err) {
    const root = document.getElementById("app-root");
    if (root) {
      root.innerHTML = `
        <div class="callout callout-danger">
          <strong>資料載入失敗：</strong>${err.message}<br>
          請透過靜態伺服器（如 <code>npx serve</code> 或 <code>python3 -m http.server</code>）或 GitHub Pages 開啟本網站，避免 <code>file://</code> CORS 限制。
        </div>
      `;
    }
  }
}

init();
