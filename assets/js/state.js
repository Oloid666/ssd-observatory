/**
 * SSD Observatory — Reactive State & URL Query Sync
 * Persists view, scenario modes, filters, compare SKUs, anchor, custom weights,
 * manual NTD spot-price overrides, and theme across reloads & shared links.
 */

import { SCENARIO_A_WEIGHTS, SCENARIO_B_WEIGHTS, SCENARIO_C_WEIGHTS } from "./scoring.js";

export const VIEW_IDS = [
  "overview",
  "modes",
  "t500",
  "database",
  "compare",
  "prices",
  "enclosures",
  "charts",
  "calculators",
  "controversies",
  "methodology"
];

const DEFAULT_COMPARE = [
  "crucial-t500-2tb",
  "samsung-990-evo-plus-2tb",
  "kioxia-exceria-g2-2tb",
  "teamgroup-mp44-2tb"
];

export const DEFAULT_T500_PEERS_2TB = [
  "samsung-990-evo-plus-2tb",
  "samsung-990-evo-plus-4tb",
  "kioxia-exceria-g2-2tb",
  "kioxia-exceria-basic-2tb",
  "teamgroup-mp44-2tb",
  "kingston-kc3000-2tb",
  "wd-black-sn850x-2tb"
];

export const DEFAULT_T500_PEERS_4TB = [
  "samsung-990-evo-plus-4tb",
  "kingston-kc3000-4tb",
  "samsung-990-pro-4tb",
  "wd-black-sn850x-4tb",
  "lexar-nm790-4tb",
  "teamgroup-mp44-4tb"
];

function parseWeightParam(raw, defaults) {
  const out = { ...defaults };
  if (!raw) return out;
  for (const pair of raw.split(",")) {
    const [k, v] = pair.split(":");
    if (k && Object.prototype.hasOwnProperty.call(out, k)) {
      const num = Number(v);
      if (Number.isFinite(num) && num >= 0 && num <= 100) {
        out[k] = num;
      }
    }
  }
  return out;
}

function serializeWeightParam(weights, defaults) {
  const changed = Object.entries(weights).some(([k, v]) => Number(v) !== Number(defaults[k]));
  if (!changed) return "";
  return Object.entries(weights)
    .map(([k, v]) => `${k}:${v}`)
    .join(",");
}

function parsePricesParam(raw) {
  const out = {};
  if (!raw) return out;
  for (const pair of raw.split(",")) {
    const idx = pair.lastIndexOf(":");
    if (idx <= 0) continue;
    const sku = pair.slice(0, idx).trim();
    const val = Number(pair.slice(idx + 1));
    if (sku && Number.isFinite(val) && val > 0) {
      out[sku] = Math.round(val);
    }
  }
  return out;
}

function serializePricesParam(overrides) {
  const entries = Object.entries(overrides || {}).filter(([, v]) => Number.isFinite(Number(v)) && Number(v) > 0);
  if (entries.length === 0) return "";
  return entries.map(([k, v]) => `${k}:${Math.round(Number(v))}`).join(",");
}

export function createInitialState(search = window.location.search) {
  const p = new URLSearchParams(search);
  const view = VIEW_IDS.includes(p.get("view")) ? p.get("view") : "overview";
  const theme = p.get("theme") === "light" ? "light" : "dark";
  const modeLegacy = p.get("mode"); // backward compatibility with v0.1 ?mode=lap|mac

  const scenParam = p.get("scen");
  const scenarioTab = scenParam === "c" ? "c" : scenParam === "b" || modeLegacy === "mac" ? "b" : "a";
  const scenarioALanes = p.get("lanes") === "gen3_x2" ? "gen3_x2" : "gen3_x4";
  const scenarioAGateFilter = ["all", "pass", "pending_gate", "fail"].includes(p.get("gate"))
    ? p.get("gate")
    : "all";
  const scenarioBProfile = p.get("bw") === "usb_10gbps" ? "usb_10gbps" : "usb4_40gbps";
  const scenarioBCap = ["all", "2", "4"].includes(p.get("bcap")) ? p.get("bcap") : "all";
  const scenarioBEnclosure = p.get("enc") || "";
  const scenarioCProfile = p.get("cbw") === "usb_10gbps" ? "usb_10gbps" : "usb4_40gbps";
  const scenarioCCap = ["all", "2", "4"].includes(p.get("ccap")) ? p.get("ccap") : "all";
  const scenarioCEnclosure = p.get("cenc") || "";

  const t500Cap = p.get("tcap") === "4" ? "4" : "2";
  const t500Scope = ["b40", "b10", "c40", "a4"].includes(p.get("tscope")) ? p.get("tscope") : "b40";
  const t500Peers2Param = p.get("tp2");
  const t500Peers4Param = p.get("tp4");
  const t500Peers2tb = t500Peers2Param
    ? t500Peers2Param.split(",").map((s) => s.trim()).filter(Boolean)
    : [...DEFAULT_T500_PEERS_2TB];
  const t500Peers4tb = t500Peers4Param
    ? t500Peers4Param.split(",").map((s) => s.trim()).filter(Boolean)
    : [...DEFAULT_T500_PEERS_4TB];

  const compareParam = p.get("compare");
  const compareSkus = compareParam
    ? compareParam.split(",").map((s) => s.trim()).filter(Boolean)
    : [...DEFAULT_COMPARE];

  const anchorSkuId = p.get("anchor") || "crucial-t500-2tb";

  return {
    view,
    theme,
    scenarioTab,
    scenarioALanes,
    scenarioAGateFilter,
    scenarioBProfile,
    scenarioBCap,
    scenarioBEnclosure,
    scenarioCProfile,
    scenarioCCap,
    scenarioCEnclosure,
    t500Cap,
    t500Scope,
    t500Peers2tb,
    t500Peers4tb,
    weightsA: parseWeightParam(p.get("wa"), SCENARIO_A_WEIGHTS),
    weightsB: parseWeightParam(p.get("wb"), SCENARIO_B_WEIGHTS),
    weightsC: parseWeightParam(p.get("wc"), SCENARIO_C_WEIGHTS),
    manualPriceOverrides: parsePricesParam(p.get("prices")),
    anchorSkuId,
    compareSkus,
    dbFilters: {
      query: p.get("q") || "",
      capacity: p.get("cap") || "all",
      nand: p.get("nand") || "all",
      dram: p.get("dram") || "all",
      singleSided: p.get("ss") || "all",
      gateScope: p.get("gs") || "scenario_a",
      gateStatus: p.get("gstat") || "all",
      stock: p.get("stock") || "all",
      sortBy: p.get("sort") || "pv_a",
      sortDir: p.get("dir") === "asc" ? "asc" : "desc"
    },
    expandedSkus: new Set(),
    enclosureFilter: {
      query: p.get("ug") || "",
      rate: p.get("ugr") || "all",
      compatContext: p.get("cc") || "all",
      compatStatus: p.get("cs") || "all",
      compatEvidence: p.get("ce") || "all",
      compatEnclosure: p.get("cenc") || "all"
    },
    calc: {
      ifacePreset: p.get("cp") || "usb4_40gbps",
      ifaceCustomEff: Number(p.get("cce")) || 2400,
      ifaceSsdSpeed: Number(p.get("css")) || 7000,
      ifaceIsMac: p.get("cmac") !== "0",
      aiModelGB: Number(p.get("aigb")) || 55,
      aiSsdRead: Number(p.get("ais")) || 7000,
      aiIfaceCap: Number(p.get("aic")) || 3800,
      aiFreeRamGB: Number(p.get("airam")) || 48,
      slcDriveGB: 2000,
      slcUsedPct: 50,
      slcWriteGB: 250,
      slcMaxCacheGB: 300,
      slcStrategy: "dynamic",
      slcNand: "TLC",
      slcInSpeed: 6000,
      slcPostSpeed: 1400,
      slcSourceCap: 0
    },
    sourceFilter: {
      query: "",
      type: "all",
      credibility: "all"
    }
  };
}

export function syncStateToUrl(state) {
  const p = new URLSearchParams();
  if (state.view !== "overview") p.set("view", state.view);
  if (state.theme !== "dark") p.set("theme", state.theme);
  if (state.scenarioTab !== "a") p.set("scen", state.scenarioTab);
  if (state.scenarioALanes !== "gen3_x4") p.set("lanes", state.scenarioALanes);
  if (state.scenarioAGateFilter !== "all") p.set("gate", state.scenarioAGateFilter);
  if (state.scenarioBProfile !== "usb4_40gbps") p.set("bw", state.scenarioBProfile);
  if (state.scenarioBCap !== "all") p.set("bcap", state.scenarioBCap);
  if (state.scenarioBEnclosure) p.set("enc", state.scenarioBEnclosure);
  if (state.scenarioCProfile !== "usb4_40gbps") p.set("cbw", state.scenarioCProfile);
  if (state.scenarioCCap !== "all") p.set("ccap", state.scenarioCCap);
  if (state.scenarioCEnclosure) p.set("cenc", state.scenarioCEnclosure);
  if (state.t500Cap !== "2") p.set("tcap", state.t500Cap);
  if (state.t500Scope !== "b40") p.set("tscope", state.t500Scope);
  if (state.t500Peers2tb.join(",") !== DEFAULT_T500_PEERS_2TB.join(",")) {
    p.set("tp2", state.t500Peers2tb.join(","));
  }
  if (state.t500Peers4tb.join(",") !== DEFAULT_T500_PEERS_4TB.join(",")) {
    p.set("tp4", state.t500Peers4tb.join(","));
  }

  const wa = serializeWeightParam(state.weightsA, SCENARIO_A_WEIGHTS);
  if (wa) p.set("wa", wa);
  const wb = serializeWeightParam(state.weightsB, SCENARIO_B_WEIGHTS);
  if (wb) p.set("wb", wb);
  const wc = serializeWeightParam(state.weightsC, SCENARIO_C_WEIGHTS);
  if (wc) p.set("wc", wc);
  const pr = serializePricesParam(state.manualPriceOverrides);
  if (pr) p.set("prices", pr);

  if (state.anchorSkuId !== "crucial-t500-2tb") p.set("anchor", state.anchorSkuId);
  if (state.compareSkus.join(",") !== DEFAULT_COMPARE.join(",")) {
    p.set("compare", state.compareSkus.join(","));
  }

  const f = state.dbFilters;
  if (f.query) p.set("q", f.query);
  if (f.capacity !== "all") p.set("cap", f.capacity);
  if (f.nand !== "all") p.set("nand", f.nand);
  if (f.dram !== "all") p.set("dram", f.dram);
  if (f.singleSided !== "all") p.set("ss", f.singleSided);
  if (f.gateScope !== "scenario_a") p.set("gs", f.gateScope);
  if (f.gateStatus !== "all") p.set("gstat", f.gateStatus);
  if (f.stock !== "all") p.set("stock", f.stock);
  if (f.sortBy !== "pv_a") p.set("sort", f.sortBy);
  if (f.sortDir !== "desc") p.set("dir", f.sortDir);

  if (state.calc.ifacePreset !== "usb4_40gbps") p.set("cp", state.calc.ifacePreset);
  if (state.calc.ifaceSsdSpeed !== 7000) p.set("css", String(state.calc.ifaceSsdSpeed));
  if (!state.calc.ifaceIsMac) p.set("cmac", "0");
  if (state.calc.aiIfaceCap !== 3800) p.set("aic", String(state.calc.aiIfaceCap));

  const qs = p.toString();
  const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
  window.history.replaceState(null, "", nextUrl);
}
