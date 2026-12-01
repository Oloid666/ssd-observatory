# SSD Observatory — 驗證與驗收紀錄（Verification Log）

- **里程碑**：M1 核心實證交付版
- **價格與資料快照基準日**：`2026-12-01`
- **專案架構**：零建置純靜態 ES Modules（`index.html` + `assets/css/styles.css` + `assets/js/*.js` + `data/*.json`）

---

## 一、Phase 0 / Phase 1 / Phase 2 自動化腳本驗證

| 檢查項目 | 指令 | 結果 | 備註 |
| --- | --- | --- | --- |
| 資料建置與評分產出 | `node scripts/build-data.mjs` | PASS | 合併 `data/items/*` 產出 `23` 款獨立 SKU、`126` 筆來源、`41` 筆通路報價、`6` 款 UGREEN 外接盒、`72` 筆相容性紀錄、`5` 大爭議與 `recommendations.json` |
| 資料契約與授獎門檻驗證 | `node scripts/validate-data.mjs` | PASS（0 errors） | 0 schema error、0 孤立 `source_id`、0 數值字串混入、所有授獎項目符合 4 項客觀門檻 |
| 評分與計算器單元測試 | `node --test tests/scoring.test.mjs` | PASS（13/13） | 5 suites 全過：三態 Hard Gate、速率封頂、未知重歸一化與 [25–85] 區間、≥80% 覆蓋率門檻、±20% 敏感度與翻盤、3 大計算器、建置防呆 |
| 前端 JS 語法檢查 | `node --check assets/js/**/*.js` | PASS | 所有 ES Module 檔案零語法錯誤 |
| 禁用詞全面清查 | 針對特定未公開機型與記憶體規格字串執行全文 `grep` 清查 | PASS（0 matches） | 全庫統一採用 `Apple Silicon Mac` |

---

## 二、無頭瀏覽器（Headless Chrome）雙視窗 QA 驗收

由獨立審查員（`verifier`）透過本地靜態伺服器於真實無頭瀏覽器完成驗收：

- **Desktop（1440×900）與 Mobile（390×844）**：
  - `0` console error、`0` uncaught page error、`0` failed network request（`0` 404）。
  - 全站 10 個視圖皆維持 `scrollWidth <= innerWidth`（零整頁水平溢出）。
  - 資料表支援獨立橫向捲動（手機端 2178px 寬表於 338px 容器內平順捲動），`th:first-child, td:first-child` 固定首欄定位正常；缺貨列僅標示庫存徽章，未將整列淡化（`opacity: 1`）。
- **互動功能實測通過**：
  - 深色 / 淺色主題切換
  - 10 個功能分頁切換與狀態保留
  - 即時搜尋、篩選、排序與證據展開抽屜（驗證 77 筆外部來源連結）
  - 多品對照與 Crucial T500 2TB 錨點切換（同平台相對百分比正確隔離跨平台數據）
  - 權重滑桿即時重算排名與翻盤條件
  - 手動現貨價覆寫即時重算（驗證分數與排名同步變化）
  - UGREEN 外接盒快速辨識器一鍵帶入介面瓶頸計算器
  - 3 大工程計算器與 9 組互動式 SVG/矩陣圖表
  - CSV（3,894 B）與 JSON（337,723 B）即時匯出
  - URL Query 分享連結重新整理後完整還原狀態

---

## 三、台灣通路快照與反爬蟲記錄（2026-12-01）

- **PChome 24h**：`ok`（17 筆報價，含 24h 直營倉與廠商出貨標記）
- **原價屋 CoolPC**：`ok`（10 筆報價，含現貨與缺貨型號）
- **欣亞數位 Sinya**：`ok`（14 筆報價，依加入購物車狀態核定現貨）
- **品牌台灣官網**：`partial`（提供規格與授權經銷導購，無直接 B2C 結帳報價）
- **momo 購物網**：`rate_limited`（HTTP 403 WAF 反爬蟲阻擋，依 Fail-fast 原則記錄受限並跳過，不猜測價格）

---

## 四、已知待補項與 M2 後續建議

1. **未達 80% Tier 1 覆蓋率之高潛力候選**：部分型號（如 `KIOXIA Exceria G2 2TB`，目前 Tier 1 覆蓋率 `72.6%`）缺少同條件實驗室主動讀寫功耗與最高溫度實測，依規則暫列「高潛力候選（待補驗證）」，不授與客觀綜合勝出徽章。
2. **缺貨款觀察**：`Lexar NM790`、`KIOXIA Exceria Pro`、`SK hynix Platinum P41`、`TEAMGROUP MP44` 目前台灣查無有效現貨報價，僅計算硬體適配分，待恢復供貨後可於網頁手動輸入實購價試算或待 M2 更新價格快照。
3. **M2 擴充路線**：於 M1 穩定後，依相同分片 Schema 擴充 Crucial P510 / P3 Plus、Kingston FURY Renegade、TEAMGROUP MP33 / MP34 / G 系列、SanDisk / ADATA / Transcend / Corsair / Seagate 等候選。
