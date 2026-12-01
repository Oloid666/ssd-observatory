# SSD Observatory — Sharded Zero-Conflict Data Contract (Phase 0 Lock)

本契約定義 `data/items/` 分片原始研究檔案與 `data/*.json` 合併輸出檔案的嚴格 JSON Schema。所有研究 Worker 僅得寫入各自負責的分片檔案，嚴禁直接修改合併後的 `data/*.json`（一律由 `scripts/build-data.mjs` 產生，並由 `scripts/validate-data.mjs` 驗證）。

---

## 一、核心紀律與通用規則

1. **獨立容量原則**：不同容量（如 `2TB` vs `4TB`）必須建立各自獨立的 `<sku-id>.json`，嚴禁跨容量套用規格、價格或實測數據。
2. **結構化指標物件（`MetricObject`）**：凡涉及數值、有版本差異或須證據支持之欄位，一律採用結構化物件，禁止將文字（如 `"~7400"`、`"640 / 1200"`、`"待查"`）混入數值欄位：
   ```json
   {
     "value": 7400,
     "unit": "MB/s",
     "status": "verified",
     "range": [7200, 7450],
     "evidence_type": "official",
     "confidence": "high",
     "source_ids": ["src-crucial-t500-spec"],
     "condition": "Crucial 官方規格書（2TB CT2000T500SSD8）",
     "notes": ""
   }
   ```
   - `value`:
     - 若欄位型別為 `number`：必須為有限數字（`number`）或 `null`（僅當 `status === "unknown"` 或純區間無代表值時允許 `null`；禁止字串）。
     - 若欄位型別為 `boolean`：必須為 `true` / `false` / `null`。
     - 若欄位型別為 `enum` 或 `text`：必須為 `string` 或 `null`。
   - `unit`: `string | null`（例：`"MB/s"`, `"W"`, `"C"`, `"TBW"`, `"TBW/TB"`, `"mm"`, `"years"`, `"MB"`, `"GB"`, `"KIOPS"`, `"us"`, `"s"`, `"%"`, `"J/GB"`, `"gen"`, `"lanes"`, `"boolean"`, `"enum"`, `"text"`）。
   - `status`: `"verified"` | `"conflicting"` | `"unknown"`。
   - `range`: `null` 或 `[minNumber, maxNumber]`（`minNumber <= maxNumber`，僅用於數值型指標存在多組實測或矛盾範圍時）。
   - `evidence_type`: `"official"` | `"lab_review"` | `"teardown"` | `"retail_listing"` | `"community"` | `"none"`。
   - `confidence`: `"high"` | `"medium"` | `"low"`。
   - `source_ids`: `string[]`。當 `status !== "unknown"` 時至少需有 1 個已存在於 `data/items/sources/` 的 `source_id`；當 `status === "unknown"` 時可填已查閱但未收錄該項數據的來源 ID（用於證明已執行 2 個權威來源止損查核）。
   - `condition`: `string`（測試平台、韌體、容量、環境條件；未知時可為 `""`）。
   - `notes`: `string`（補充說明、矛盾細節或查核備註）。
3. **檔案命名**：分片檔名採用小寫 kebab-case（`^[a-z0-9-]+\\.json$`）。以 `_` 開頭的檔案（如 `_template.json`）為範本，不納入正式合併輸出。

---

## 二、分片目錄結構

```text
data/
  items/
    products/<sku-id>.json        # 每款容量獨立一個 SKU 檔（例：crucial-t500-2tb.json）
    prices/<store>.json           # 每個台灣電商通路一個檔（例：pchome-24h.json）
    enclosures/<id>.json          # 每款外接盒一個檔（例：ugreen-cm400.json）
    compatibility/<id>.json       # 外接盒 / 主機相容測試矩陣分片（例：mac-apple-silicon-ugreen.json）
    controversies/<id>.json       # 重大爭議查核（例：01-crucial-t500.json）
    sources/<group>.json          # 來源註冊庫（例：official-specs.json、lab-reviews.json）
  products.json                   # [產出] 合併所有 SKU
  benchmarks.json                 # [產出] 同條件可比實測資料集（含 T500 錨點對比）
  prices.json                     # [產出] 合併通路報價與有效最低現貨價摘要
  enclosures.json                 # [產出] 合併外接盒與橋接晶片資料
  compatibility.json              # [產出] 合併相容性矩陣
  sources.json                    # [產出] 合併所有 source_id 索引
  controversies.json              # [產出] 合併五大與延伸爭議查核
  recommendations.json            # [產出] scoring.js 計算產出之客觀獲勝與建議結論
```

---

## 三、各分片 JSON Schema 定義

### 1. `data/items/products/<sku-id>.json`

```json
{
  "sku_id": "crucial-t500-2tb",
  "model_id": "crucial-t500",
  "brand": "Crucial",
  "model": "T500",
  "part_number": "CT2000T500SSD8",
  "capacity_tb": 2,
  "capacity_gb": 2000,
  "milestone": "M1",
  "is_anchor": true,
  "last_verified": "2026-12-01",
  "tier1": {
    "pcie_gen": "MetricObject<number>",
    "pcie_lanes": "MetricObject<number>",
    "nvme_version": "MetricObject<text>",
    "form_factor": "MetricObject<text>",
    "thickness_mm": "MetricObject<number>",
    "single_sided": "MetricObject<boolean>",
    "heatsink_included": "MetricObject<boolean>",
    "controller": "MetricObject<text>",
    "nand_type": "MetricObject<enum: TLC|QLC|mixed>",
    "nand_detail": "MetricObject<text>",
    "dram_mb": "MetricObject<number>",
    "hmb_supported": "MetricObject<boolean>",
    "bom_swap_risk": "MetricObject<enum: none|low|medium|high>",
    "official_seq_read_mbps": "MetricObject<number>",
    "official_seq_write_mbps": "MetricObject<number>",
    "measured_seq_read_mbps": "MetricObject<number>",
    "measured_seq_write_mbps": "MetricObject<number>",
    "measured_4k_qd1_read_mbps": "MetricObject<number>",
    "measured_4k_qd1_write_mbps": "MetricObject<number>",
    "idle_power_w": "MetricObject<number>",
    "active_read_power_w": "MetricObject<number>",
    "active_write_power_w": "MetricObject<number>",
    "max_power_w": "MetricObject<number>",
    "max_temp_c": "MetricObject<number>",
    "thermal_throttling": "MetricObject<enum: none|mild|moderate|severe>",
    "warranty_years": "MetricObject<number>",
    "tbw": "MetricObject<number>",
    "tbw_per_tb": "MetricObject<number>",
    "tw_distributor": "MetricObject<text>",
    "known_firmware_issues": "MetricObject<enum: none|resolved|active>"
  },
  "tier2": {
    "random_read_iops_k": "MetricObject<number>",
    "random_write_iops_k": "MetricObject<number>",
    "latency_read_us": "MetricObject<number>",
    "slc_cache_strategy": "MetricObject<enum: static|dynamic|hybrid>",
    "slc_cache_size_gb": "MetricObject<number>",
    "slc_write_speed_mbps": "MetricObject<number>",
    "post_slc_avg_write_mbps": "MetricObject<number>",
    "post_slc_min_write_mbps": "MetricObject<number>",
    "full_drive_avg_write_mbps": "MetricObject<number>",
    "recovery_time_s": "MetricObject<number>",
    "high_fill_perf_retention_pct": "MetricObject<number>",
    "aspm_apst_support": "MetricObject<enum: verified_good|partial|poor>",
    "energy_per_gb_j": "MetricObject<number>"
  },
  "benchmarks": [
    {
      "benchmark_id": "tpu-2024-crucial-t500-2tb",
      "platform": "techpowerup-ryzen-x570-gen4",
      "test_suite": "TechPowerUp Real-World & Synthetic",
      "condition": "2TB, Windows 11, 空盤與常態實測",
      "source_ids": ["src-example"],
      "metrics": {
        "seq_read_mbps": 7400,
        "seq_write_mbps": 7000,
        "rand_4k_qd1_read_mbps": 85,
        "rand_4k_qd1_write_mbps": 280,
        "sustained_write_mbps": 1400,
        "full_drive_avg_write_mbps": 1400,
        "idle_power_w": 0.4,
        "active_read_power_w": 3.5,
        "active_write_power_w": 3.7,
        "max_power_w": 5.8,
        "max_temp_c": 68,
        "efficiency_mb_per_j": 1200
      }
    }
  ],
  "tags": ["m1-core"],
  "notes": ""
}
```

### 2. `data/items/prices/<store>.json`

```json
{
  "store_id": "pchome-24h",
  "store_name": "PChome 24h",
  "snapshot_date": "2026-12-01",
  "access_status": "ok",
  "access_notes": "",
  "offers": [
    {
      "offer_id": "pchome-crucial-t500-2tb",
      "sku_id": "crucial-t500-2tb",
      "url": "https://24h.pchome.com.tw/prod/...",
      "checked_at": "2026-12-01T12:00:00Z",
      "price_ntd": 5999,
      "shipping_ntd": 0,
      "total_ntd": 5999,
      "capacity_tb": 2,
      "price_per_tb": 2999.5,
      "promo_notes": "信用卡回饋另計",
      "stock_status": "in_stock",
      "condition": "new_retail",
      "channel_type": "authorized_tw",
      "warranty_info": "捷元代理 5 年保固",
      "source_ids": ["src-pchome-t500-2tb"],
      "is_valid_spot_price": true
    }
  ]
}
```
- `access_status`: `"ok"` | `"captcha_blocked"` | `"login_required"` | `"rate_limited"` | `"partial"`
- `stock_status`: `"in_stock"` | `"low_stock"` | `"out_of_stock"` | `"preorder"` | `"unverified"` | `"blocked"`
- `condition`: `"new_retail"` | `"oem_bulk"` | `"refurbished"` | `"used"`
- `is_valid_spot_price`: 僅當 `stock_status` 為 `in_stock` 或 `low_stock`、`condition === "new_retail"` 且 `total_ntd > 0` 時方得為 `true`。

### 3. `data/items/enclosures/<id>.json`

```json
{
  "enclosure_id": "ugreen-cm400",
  "brand": "UGREEN",
  "model": "CM400",
  "product_name": "UGREEN M.2 NVMe 外接盒 10Gbps",
  "advertised_rate_gbps": 10,
  "interface_type": "usb_bridge",
  "usb_spec": "USB 3.2 Gen 2 (10Gbps)",
  "bridge_chip": "RTL9210B",
  "bridge_chip_status": "verified",
  "effective_cap_mbps": 1000,
  "macos_negotiation_note": "macOS 原生支援 10Gbps (約 1000 MB/s 上限)",
  "max_ssd_thickness_mm": 3.5,
  "supports_double_sided": true,
  "thermal_design": "鋁合金外殼含導熱矽膠墊",
  "quick_id_hints": ["10Gbps", "CM400", "USB-C 3.2 Gen2"],
  "source_ids": ["src-ugreen-cm400"]
}
```
- `interface_type`: `"usb_bridge"` | `"pcie_tunneling"`
- `bridge_chip_status`: `"verified"` | `"revision_dependent"` | `"unknown"`

### 4. `data/items/compatibility/<id>.json`

```json
{
  "group_id": "mac-apple-silicon-ugreen",
  "entries": [
    {
      "compat_id": "compat-t500-2tb-cm400",
      "sku_id": "crucial-t500-2tb",
      "capacity_tb": 2,
      "target_context": "mac_enclosure",
      "host_device": "Apple Silicon Mac",
      "enclosure_id": "ugreen-cm400",
      "bridge_chip": "RTL9210B",
      "firmware_version": "P8CR003",
      "os_version": "macOS Sequoia / Tahoe",
      "evidence_level": "direct_test",
      "overall_status": "compatible",
      "details": {
        "recognized": true,
        "negotiated_rate_gbps": 10,
        "read_mbps": 980,
        "write_mbps": 950,
        "large_file_transfer": "穩定無降速異常",
        "idle_behavior": "正常休眠",
        "sleep_wake": "喚醒後正常掛載",
        "disconnect_reset": "無掉盤記錄",
        "power_draw": "符合 USB-C 供電上限",
        "thermal_throttling": "未觸發嚴重降速",
        "trim_support": false,
        "smart_passthru": true,
        "uasp": true,
        "hmb_active": false,
        "filesystem": "APFS",
        "cable_port": "隨附 USB-C to C 10Gbps"
      },
      "notes": "",
      "source_ids": ["src-example"]
    }
  ]
}
```
- `target_context`: `"mac_enclosure"` | `"laptop_gen3"`
- `evidence_level`: `"direct_test"` | `"multi_report"` | `"theoretical"` | `"unknown"` | `"isolated_issue"` | `"confirmed_incompatible"`
- `overall_status`: `"compatible"` | `"caution"` | `"unknown"` | `"confirmed_incompatible"`

### 5. `data/items/controversies/<id>.json`

```json
{
  "controversy_id": "crucial-t500-sustained-write-and-usb",
  "order": 1,
  "title": "Crucial T500 持續寫入低谷與 USB 外接盒相容性爭議",
  "related_sku_ids": ["crucial-t500-2tb"],
  "original_claim": "原推薦表稱 T500 最低持續寫入 500 MB/s、USB 3 外接盒可能不相容。",
  "supporting_evidence": {
    "summary": "",
    "source_ids": ["src-example"]
  },
  "counter_evidence": {
    "summary": "",
    "source_ids": ["src-example"]
  },
  "applicable_limits": "",
  "impact_scenario_a": "",
  "impact_scenario_b": "",
  "objective_conclusion": "",
  "status": "under_investigation"
}
```
- `status`: `"verified_resolved"` | `"partially_confirmed"` | `"disputed"` | `"under_investigation"`

### 6. `data/items/sources/<group>.json`

```json
{
  "group_id": "official-specs",
  "sources": [
    {
      "source_id": "src-example",
      "title": "Crucial T500 Product Flyer / Spec Sheet",
      "publisher": "Crucial / Micron",
      "url": "https://www.crucial.com/...",
      "published_date": "2023-10",
      "accessed_date": "2026-12-01",
      "applicable_capacities_tb": [2],
      "applicable_skus": ["crucial-t500-2tb"],
      "test_conditions": "原廠規格表",
      "revision_firmware": null,
      "evidence_type": "official",
      "credibility": "high",
      "notes": ""
    }
  ]
}
```
- `evidence_type`: `"official"` | `"lab_review"` | `"teardown"` | `"retail_listing"` | `"community"`
- `credibility`: `"high"` | `"medium"` | `"low"`
