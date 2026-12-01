import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AWARD_THRESHOLD_TIER1_COVERAGE } from "../assets/js/scoring.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ROOT = path.resolve(__dirname, "..");

const KEBAB_JSON_RE = /^[a-z0-9-]+\.json$/;
const VALID_METRIC_STATUS = new Set(["verified", "conflicting", "unknown"]);
const VALID_EVIDENCE_TYPES = new Set(["official", "lab_review", "teardown", "retail_listing", "community", "none"]);
const VALID_CONFIDENCE = new Set(["high", "medium", "low"]);

const TIER1_FIELD_TYPES = {
  pcie_gen: "number",
  pcie_lanes: "number",
  nvme_version: "text",
  form_factor: "text",
  thickness_mm: "number",
  single_sided: "boolean",
  heatsink_included: "boolean",
  controller: "text",
  nand_type: ["TLC", "QLC", "mixed"],
  nand_detail: "text",
  dram_mb: "number",
  hmb_supported: "boolean",
  bom_swap_risk: ["none", "low", "medium", "high"],
  official_seq_read_mbps: "number",
  official_seq_write_mbps: "number",
  measured_seq_read_mbps: "number",
  measured_seq_write_mbps: "number",
  measured_4k_qd1_read_mbps: "number",
  measured_4k_qd1_write_mbps: "number",
  idle_power_w: "number",
  active_read_power_w: "number",
  active_write_power_w: "number",
  max_power_w: "number",
  max_temp_c: "number",
  thermal_throttling: ["none", "mild", "moderate", "severe"],
  warranty_years: "number",
  tbw: "number",
  tbw_per_tb: "number",
  tw_distributor: "text",
  known_firmware_issues: ["none", "resolved", "active"]
};

const TIER2_FIELD_TYPES = {
  random_read_iops_k: "number",
  random_write_iops_k: "number",
  latency_read_us: "number",
  slc_cache_strategy: ["static", "dynamic", "hybrid"],
  slc_cache_size_gb: "number",
  slc_write_speed_mbps: "number",
  post_slc_avg_write_mbps: "number",
  post_slc_min_write_mbps: "number",
  full_drive_avg_write_mbps: "number",
  recovery_time_s: "number",
  high_fill_perf_retention_pct: "number",
  aspm_apst_support: ["verified_good", "partial", "poor"],
  energy_per_gb_j: "number"
};

function readShardedDir(dirPath, errors) {
  if (!fs.existsSync(dirPath)) return [];
  const entries = fs.readdirSync(dirPath).filter((f) => f.endsWith(".json") && !f.startsWith("_"));
  const items = [];
  for (const file of entries) {
    if (!KEBAB_JSON_RE.test(file)) {
      errors.push(`Invalid shard filename (must be kebab-case): ${path.join(dirPath, file)}`);
    }
    const fullPath = path.join(dirPath, file);
    try {
      const data = JSON.parse(fs.readFileSync(fullPath, "utf8"));
      items.push({ file, fullPath, data });
    } catch (err) {
      errors.push(`Invalid JSON in ${fullPath}: ${err.message}`);
    }
  }
  return items;
}

function assertFiniteNumberOrNull(val, ctx, errors) {
  if (val === null) return;
  if (typeof val !== "number" || !Number.isFinite(val)) {
    errors.push(`Numeric field contamination at ${ctx}: expected finite number or null, got ${JSON.stringify(val)}`);
  }
}

function validateMetricObject(obj, expectedType, ctx, sourceIdSet, errors) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    errors.push(`Missing or non-object MetricObject at ${ctx}`);
    return;
  }
  if (!VALID_METRIC_STATUS.has(obj.status)) {
    errors.push(`Invalid status "${obj.status}" at ${ctx}`);
  }
  if (!VALID_EVIDENCE_TYPES.has(obj.evidence_type)) {
    errors.push(`Invalid evidence_type "${obj.evidence_type}" at ${ctx}`);
  }
  if (!VALID_CONFIDENCE.has(obj.confidence)) {
    errors.push(`Invalid confidence "${obj.confidence}" at ${ctx}`);
  }
  if (!Array.isArray(obj.source_ids)) {
    errors.push(`source_ids must be an array at ${ctx}`);
  } else {
    if (obj.status !== "unknown" && obj.source_ids.length === 0) {
      errors.push(`Verified/conflicting metric at ${ctx} must reference at least 1 source_id`);
    }
    for (const sid of obj.source_ids) {
      if (!sourceIdSet.has(sid)) {
        errors.push(`Orphan source_id "${sid}" at ${ctx}`);
      }
    }
  }

  // Value type validation (no string contamination in numeric fields!)
  if (expectedType === "number") {
    assertFiniteNumberOrNull(obj.value, `${ctx}.value`, errors);
    if (obj.range !== null && obj.range !== undefined) {
      if (
        !Array.isArray(obj.range) ||
        obj.range.length !== 2 ||
        typeof obj.range[0] !== "number" ||
        typeof obj.range[1] !== "number" ||
        !Number.isFinite(obj.range[0]) ||
        !Number.isFinite(obj.range[1]) ||
        obj.range[0] > obj.range[1]
      ) {
        errors.push(`Invalid numeric range at ${ctx}.range: ${JSON.stringify(obj.range)}`);
      }
    }
  } else if (expectedType === "boolean") {
    if (obj.value !== null && typeof obj.value !== "boolean") {
      errors.push(`Boolean field at ${ctx}.value got ${typeof obj.value}: ${JSON.stringify(obj.value)}`);
    }
  } else if (Array.isArray(expectedType)) {
    if (obj.value !== null && !expectedType.includes(obj.value)) {
      errors.push(`Enum field at ${ctx}.value got "${obj.value}", expected one of ${expectedType.join("|")}`);
    }
  } else if (expectedType === "text") {
    if (obj.value !== null && typeof obj.value !== "string") {
      errors.push(`Text field at ${ctx}.value must be string or null`);
    }
  }
}

export function validateDataset(rootDir = DEFAULT_ROOT) {
  const errors = [];
  const itemsDir = path.join(rootDir, "data", "items");
  const mergedDir = path.join(rootDir, "data");

  // 1. Validate sources first to build complete source_id index
  const sourceIdSet = new Set();
  const sourceFiles = readShardedDir(path.join(itemsDir, "sources"), errors);
  for (const sf of sourceFiles) {
    if (!sf.data.group_id || !Array.isArray(sf.data.sources)) {
      errors.push(`Source file ${sf.file} must have group_id and sources array`);
      continue;
    }
    for (const s of sf.data.sources) {
      if (!s.source_id || typeof s.source_id !== "string") {
        errors.push(`Source missing source_id in ${sf.file}`);
        continue;
      }
      if (sourceIdSet.has(s.source_id)) {
        errors.push(`Duplicate source_id "${s.source_id}" in ${sf.file}`);
      }
      sourceIdSet.add(s.source_id);
      if (!s.url || !/^https?:\/\//.test(s.url)) {
        errors.push(`Invalid source url for "${s.source_id}": ${s.url}`);
      }
      if (!["official", "lab_review", "teardown", "retail_listing", "community"].includes(s.evidence_type)) {
        errors.push(`Invalid evidence_type on source "${s.source_id}": ${s.evidence_type}`);
      }
      if (!VALID_CONFIDENCE.has(s.credibility)) {
        errors.push(`Invalid credibility on source "${s.source_id}": ${s.credibility}`);
      }
    }
  }

  // 2. Validate products
  const skuMap = new Map();
  const productFiles = readShardedDir(path.join(itemsDir, "products"), errors);
  for (const pf of productFiles) {
    const p = pf.data;
    if (!p.sku_id || typeof p.sku_id !== "string") {
      errors.push(`Product missing sku_id in ${pf.file}`);
      continue;
    }
    if (pf.file !== `${p.sku_id}.json`) {
      errors.push(`Product filename "${pf.file}" must match sku_id "${p.sku_id}.json"`);
    }
    if (skuMap.has(p.sku_id)) {
      errors.push(`Duplicate sku_id "${p.sku_id}"`);
    }
    skuMap.set(p.sku_id, p);

    if (typeof p.capacity_tb !== "number" || !Number.isFinite(p.capacity_tb) || p.capacity_tb <= 0) {
      errors.push(`Product ${p.sku_id} capacity_tb must be positive finite number`);
    }
    if (typeof p.capacity_gb !== "number" || !Number.isFinite(p.capacity_gb) || p.capacity_gb <= 0) {
      errors.push(`Product ${p.sku_id} capacity_gb must be positive finite number`);
    }
    if (!["M1", "M2"].includes(p.milestone)) {
      errors.push(`Product ${p.sku_id} milestone must be M1 or M2`);
    }

    for (const [k, expectedType] of Object.entries(TIER1_FIELD_TYPES)) {
      validateMetricObject(p.tier1?.[k], expectedType, `${p.sku_id}.tier1.${k}`, sourceIdSet, errors);
    }
    for (const [k, expectedType] of Object.entries(TIER2_FIELD_TYPES)) {
      validateMetricObject(p.tier2?.[k], expectedType, `${p.sku_id}.tier2.${k}`, sourceIdSet, errors);
    }

    if (p.benchmarks !== undefined) {
      if (!Array.isArray(p.benchmarks)) {
        errors.push(`${p.sku_id}.benchmarks must be an array`);
      } else {
        p.benchmarks.forEach((b, idx) => {
          if (!b.benchmark_id || !b.platform) {
            errors.push(`${p.sku_id}.benchmarks[${idx}] missing benchmark_id or platform`);
          }
          if (!Array.isArray(b.source_ids) || b.source_ids.length === 0) {
            errors.push(`${p.sku_id}.benchmarks[${idx}] must reference >=1 source_id`);
          } else {
            for (const sid of b.source_ids) {
              if (!sourceIdSet.has(sid)) errors.push(`Orphan source_id "${sid}" in ${p.sku_id}.benchmarks[${idx}]`);
            }
          }
          for (const [mk, mv] of Object.entries(b.metrics || {})) {
            assertFiniteNumberOrNull(mv, `${p.sku_id}.benchmarks[${idx}].metrics.${mk}`, errors);
          }
        });
      }
    }
  }

  // 3. Validate prices
  const priceFiles = readShardedDir(path.join(itemsDir, "prices"), errors);
  const offerIdSet = new Set();
  for (const prf of priceFiles) {
    const store = prf.data;
    if (!store.store_id || !Array.isArray(store.offers)) {
      errors.push(`Price file ${prf.file} must have store_id and offers array`);
      continue;
    }
    if (!["ok", "captcha_blocked", "login_required", "rate_limited", "partial"].includes(store.access_status)) {
      errors.push(`Invalid access_status in ${prf.file}: ${store.access_status}`);
    }
    for (const o of store.offers) {
      if (!o.offer_id) {
        errors.push(`Offer missing offer_id in ${prf.file}`);
      } else if (offerIdSet.has(o.offer_id)) {
        errors.push(`Duplicate offer_id "${o.offer_id}"`);
      } else {
        offerIdSet.add(o.offer_id);
      }

      assertFiniteNumberOrNull(o.price_ntd, `${prf.file}.${o.offer_id}.price_ntd`, errors);
      assertFiniteNumberOrNull(o.shipping_ntd, `${prf.file}.${o.offer_id}.shipping_ntd`, errors);
      assertFiniteNumberOrNull(o.total_ntd, `${prf.file}.${o.offer_id}.total_ntd`, errors);
      assertFiniteNumberOrNull(o.capacity_tb, `${prf.file}.${o.offer_id}.capacity_tb`, errors);
      assertFiniteNumberOrNull(o.price_per_tb, `${prf.file}.${o.offer_id}.price_per_tb`, errors);

      if (skuMap.has(o.sku_id) && o.capacity_tb !== skuMap.get(o.sku_id).capacity_tb) {
        errors.push(`Offer ${o.offer_id} capacity_tb (${o.capacity_tb}) mismatches SKU ${o.sku_id}`);
      }
      if (!Array.isArray(o.source_ids)) {
        errors.push(`Offer ${o.offer_id} source_ids must be array`);
      } else {
        for (const sid of o.source_ids) {
          if (!sourceIdSet.has(sid)) errors.push(`Orphan source_id "${sid}" in offer ${o.offer_id}`);
        }
      }
      if (o.is_valid_spot_price === true) {
        if (!["in_stock", "low_stock"].includes(o.stock_status)) {
          errors.push(`Offer ${o.offer_id} marked is_valid_spot_price=true but stock_status is ${o.stock_status}`);
        }
        if (o.condition !== "new_retail") {
          errors.push(`Offer ${o.offer_id} marked is_valid_spot_price=true but condition is ${o.condition}`);
        }
        if (typeof o.total_ntd !== "number" || o.total_ntd <= 0) {
          errors.push(`Offer ${o.offer_id} marked is_valid_spot_price=true with invalid total_ntd ${o.total_ntd}`);
        }
        if (!o.source_ids || o.source_ids.length === 0) {
          errors.push(`Offer ${o.offer_id} marked is_valid_spot_price=true without source_ids`);
        }
      }
    }
  }

  // 4. Validate enclosures
  const enclosureIds = new Set();
  const enclosureFiles = readShardedDir(path.join(itemsDir, "enclosures"), errors);
  for (const ef of enclosureFiles) {
    const enc = ef.data;
    if (!enc.enclosure_id) {
      errors.push(`Enclosure missing enclosure_id in ${ef.file}`);
      continue;
    }
    enclosureIds.add(enc.enclosure_id);
    assertFiniteNumberOrNull(enc.advertised_rate_gbps, `${enc.enclosure_id}.advertised_rate_gbps`, errors);
    assertFiniteNumberOrNull(enc.effective_cap_mbps, `${enc.enclosure_id}.effective_cap_mbps`, errors);
    assertFiniteNumberOrNull(enc.max_ssd_thickness_mm, `${enc.enclosure_id}.max_ssd_thickness_mm`, errors);
    if (!["usb_bridge", "pcie_tunneling"].includes(enc.interface_type)) {
      errors.push(`Enclosure ${enc.enclosure_id} invalid interface_type ${enc.interface_type}`);
    }
    for (const sid of enc.source_ids || []) {
      if (!sourceIdSet.has(sid)) errors.push(`Orphan source_id "${sid}" in enclosure ${enc.enclosure_id}`);
    }
  }

  // 5. Validate compatibility
  const compatFiles = readShardedDir(path.join(itemsDir, "compatibility"), errors);
  for (const cf of compatFiles) {
    for (const entry of cf.data.entries || []) {
      if (!entry.compat_id || !entry.sku_id) {
        errors.push(`Compatibility entry missing compat_id/sku_id in ${cf.file}`);
        continue;
      }
      if (
        !["direct_test", "multi_report", "theoretical", "unknown", "isolated_issue", "confirmed_incompatible"].includes(
          entry.evidence_level
        )
      ) {
        errors.push(`Compatibility ${entry.compat_id} invalid evidence_level ${entry.evidence_level}`);
      }
      if (!["compatible", "caution", "unknown", "confirmed_incompatible"].includes(entry.overall_status)) {
        errors.push(`Compatibility ${entry.compat_id} invalid overall_status ${entry.overall_status}`);
      }
      if (entry.details) {
        assertFiniteNumberOrNull(entry.details.negotiated_rate_gbps, `${entry.compat_id}.details.negotiated_rate_gbps`, errors);
        assertFiniteNumberOrNull(entry.details.read_mbps, `${entry.compat_id}.details.read_mbps`, errors);
        assertFiniteNumberOrNull(entry.details.write_mbps, `${entry.compat_id}.details.write_mbps`, errors);
      }
      for (const sid of entry.source_ids || []) {
        if (!sourceIdSet.has(sid)) errors.push(`Orphan source_id "${sid}" in compatibility ${entry.compat_id}`);
      }
    }
  }

  // 6. Validate controversies
  const controversyFiles = readShardedDir(path.join(itemsDir, "controversies"), errors);
  for (const cvf of controversyFiles) {
    const c = cvf.data;
    if (!c.controversy_id || !c.title) {
      errors.push(`Controversy missing controversy_id/title in ${cvf.file}`);
    }
    for (const sid of c.supporting_evidence?.source_ids || []) {
      if (!sourceIdSet.has(sid)) errors.push(`Orphan source_id "${sid}" in controversy ${c.controversy_id} supporting_evidence`);
    }
    for (const sid of c.counter_evidence?.source_ids || []) {
      if (!sourceIdSet.has(sid)) errors.push(`Orphan source_id "${sid}" in controversy ${c.controversy_id} counter_evidence`);
    }
  }

  // 7. Validate merged data/*.json & Objective Winner 4 thresholds
  const requiredMerged = [
    "products.json",
    "benchmarks.json",
    "prices.json",
    "enclosures.json",
    "compatibility.json",
    "sources.json",
    "controversies.json",
    "recommendations.json"
  ];
  for (const f of requiredMerged) {
    const fp = path.join(mergedDir, f);
    if (!fs.existsSync(fp)) {
      errors.push(`Missing merged output file: data/${f} (run scripts/build-data.mjs)`);
    }
  }

  const recPath = path.join(mergedDir, "recommendations.json");
  if (fs.existsSync(recPath)) {
    try {
      const rec = JSON.parse(fs.readFileSync(recPath, "utf8"));
      for (const w of rec.objective_winners || []) {
        if (w.hard_gate_status !== "pass") {
          errors.push(`Objective winner ${w.sku_id} (${w.scenario}) fails Hard Gate threshold: ${w.hard_gate_status}`);
        }
        if (typeof w.tier1_coverage_pct !== "number" || w.tier1_coverage_pct < AWARD_THRESHOLD_TIER1_COVERAGE) {
          errors.push(
            `Objective winner ${w.sku_id} (${w.scenario}) fails Tier 1 coverage >= ${AWARD_THRESHOLD_TIER1_COVERAGE}%: ${w.tier1_coverage_pct}%`
          );
        }
        if (w.award_type !== "pure_hardware_best" && w.has_valid_spot_price !== true) {
          errors.push(`Objective winner ${w.sku_id} (${w.scenario}) lacks verified valid TW spot price`);
        }
        if (w.rank !== 1 || w.maintains_top2_in_sensitivity !== true) {
          errors.push(
            `Objective winner ${w.sku_id} (${w.scenario}) fails rank=1 & ±20% sensitivity top-2 stability check`
          );
        }
      }
    } catch (err) {
      errors.push(`Invalid JSON in data/recommendations.json: ${err.message}`);
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    counts: {
      sources: sourceIdSet.size,
      products: skuMap.size,
      offers: offerIdSet.size,
      enclosures: enclosureIds.size
    }
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const result = validateDataset(DEFAULT_ROOT);
  if (!result.ok) {
    console.error(`[validate-data] FAILED with ${result.errors.length} error(s):`);
    for (const e of result.errors) {
      console.error(`  - ${e}`);
    }
    process.exit(1);
  }
  console.log(
    `[validate-data] PASS — 0 errors (${result.counts.products} products, ` +
      `${result.counts.sources} sources, ${result.counts.offers} offers, ` +
      `${result.counts.enclosures} enclosures).`
  );
}
