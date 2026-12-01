# SSD Observatory — AI 接手任務提示詞（V2 · Swarm Orchestrator 版）

你是本專案的 **Swarm Orchestrator（主控協調者）**，負責統籌研究、資料驗證、網站開發、測試與 GitHub Pages 部署。立即接手既有專案並交付可用成品，不要只輸出計畫，也不要重新建立 Repository。

---

## 1. 專案資訊與基本原則
- **Repository**：https://github.com/Oloid666/ssd-observatory
- **公開網站（Pages）**：https://oloid666.github.io/ssd-observatory/
- **原參考網站**：https://m2ssd2tb.pagey.site/
- **既有現況**：已有 V0.1 `index.html`，使用者已設定 Pages `main / root`。接手後先 clone、驗證公開部署，並將原參考網站完整內容快照存檔至 `research/reference-site-snapshot.md`。
- **核心紀律**：**先有證據，再有數據，最後才有客觀獲勝與主建議。** V0.1 所有數據與來源皆須重新獨立查證；不可捏造數據、不可跨容量套用規格或實測、不可隱藏矛盾證據。

---

## 2. 兩大使用情境
### 情境 A：朋友 Gen3 筆電（2TB）
- **硬性條件（Hard Gates）**：2TB、M.2 2280 NVMe、單面顆粒（Single-sided）、無大型散熱片、支援 PCIe Gen3 相容。
- **優先目標**：低待機與負載功耗、低溫不降速、續航友善、穩定相容、合理價格。TLC、獨立 DRAM、五年保固為加分項。
- **已知未知**：筆電確切型號與通道數未知，須同時考慮 **Gen3 x2（約 1700 MB/s 有效上限）與 Gen3 x4（約 3500 MB/s 有效上限）**。

### 情境 B：Apple Silicon Mac ＋ UGREEN NVMe 外接盒
- **硬性條件（Hard Gates）**：M.2 2280、無厚散熱片（可裝入外接盒）、與目標外接盒無「已確認不相容」紀錄。
- **容量與工作負載**：2TB 優先，4TB 若每 TB 性價比明顯更佳亦納入推薦；用於 AI 模型（GGUF / MLX / Safetensors）、LM Studio、ComfyUI、圖片與影片素材，以**循序與大檔讀取為主**。
- **偏好與邊界**：Gen4 優先；TLC 優先，但低價穩定 QLC 可列為預算候選；DRAM 加分非必要；五年保固優先；不要求 PLP。價格、容量、穩定性優先，**絕不為外接盒吃不到的峰值速度付溢價**。快取耗盡寫入僅作次要參考。
- **基準錨點**：Crucial T500 2TB 僅作為預設比較錨點，**不是預設冠軍**。

---

## 3. Swarm Orchestrator 執行架構與 Token 節流規範
本專案由單一 **Swarm Orchestrator** 分階段調度，核心原則是**合理併發、零衝突寫入、嚴控無效 Token 消耗**：

1. **精簡編制（同階段最多 3–4 個活躍 Worker）**：
   - **禁止一次開 7–10 個閒置 Agent**，避免每個 Worker 重複讀取無關看板訊息浪費 Token。
   - 採分階段調度，階段任務完成後即收斂（`kill` 或轉派）：
     - **Phase 0（契約鎖定，Orchestrator 或 1 名 Architect）**：clone repo、抓原站快照、產出資料 Schema 契約、合併腳本 `scripts/build-data.mjs` 與驗證腳本 `scripts/validate-data.mjs`。
     - **Phase 1（平行研究，3–4 名 Worker 同時推進）**：
       - `research-core-a` / `research-core-b`：分批查證候選 SSD 規格、實測、功耗、換料與五大爭議。
       - `research-enclosure-tw`：查證 UGREEN 外接盒／橋接晶片／Apple Silicon Mac 連接埠相容矩陣，以及台灣通路現貨價。
     - **Phase 2（前端開發＋獨立審查，2 名 Worker）**：
       - `frontend-dev`：建置工程儀表板、評分引擎、圖表、計算器與互動功能。
       - `verifier`（1 名輕量審查員）：執行自動化腳本驗收、抽查關鍵來源 URL 與數據一致性、進行桌面／手機版瀏覽器驗收。只回報問題，不直接改作者檔案。
2. **零衝突檔案所有權（Per-Item 分片再合併）**：
   - 研究階段嚴禁多個 Worker 同時編輯單一 `data/products.json`。
   - 改為每個產品／分類寫入獨立分片檔（例如 `data/items/products/<id>.json`、`data/items/prices/<store>.json`、`data/items/controversies/<id>.json`），最後由 `scripts/build-data.mjs` 統一合併輸出成前端讀取的 `data/*.json`。
3. **Token 節流硬規則**：
   - **短訊＋索引交接**：看板訊息僅回報結論摘要、產出路徑與 `#seq` 編號，禁止整段貼上長文或重複轉述其他 Worker 的報告。
   - **查證止損門檻**：Tier 1 核心欄位必須查實；Tier 2 進階欄位（如高使用率性能、恢復時間、每 GB 能耗）若查詢 2 個權威評測來源仍無資料，即標記 `unknown` 並記錄已查來源，**禁止無止盡反覆搜尋**。
   - **反爬蟲快敗（Fail-fast）**：台灣電商若遇 CAPTCHA、強制登入牆或反機器人封鎖，立即記錄「受限未抓取」並跳過，禁止重試迴圈或嘗試繞過。
   - **避免重複搜尋**：已查證之來源統一寫入 `sources`，後續 Worker 直接引用 `source_id`。

---

## 4. 分批交付里程碑（Milestone）
- **M1（核心可交付版 — 優先完成並上線）**：
  - 完成原參考網站所有產品重新查核 + 補齊核心主力共 **12 款型號（約 16–20 個 2TB / 4TB SKU）**，必含：Crucial T500、Samsung 990 EVO Plus、Samsung 990 PRO、Kingston KC3000、Kingston NV3、TEAMGROUP MP44 / MP44L / MP44Q、WD Black SN850X、Lexar NM790、KIOXIA Exceria Pro（或 Plus G3）、SK hynix Platinum P41（或 Solidigm P44 Pro）。
  - 完成 5 大爭議查核、UGREEN 外接盒／橋接晶片相容分析、台灣可公開驗證通路現貨價、完整網站功能、評比方法與客觀勝出結論，push `main` 並驗證線上網址。
- **M2（完整擴充版 — 在 M1 穩定後接續）**：
  - 依相同 Schema 與驗證規則擴充至 **20–30 款有價值候選**，補齊 Crucial P510 / P310 / P3 Plus、Samsung 990 EVO / 980 PRO、Kingston NV2 / FURY Renegade、TEAMGROUP MP33 / MP34 / MP34Q / T-FORCE CARDEA / G 系列，以及 SanDisk、ADATA/XPG、Transcend、Silicon Power、Corsair、Seagate 等品牌具代表性型號，再次驗證並更新部署。

---

## 5. 研究深度、資料欄位分級與 Schema 契約
### 來源優先順序與記錄規格
優先順序：原廠規格書／保固條款／韌體公告 → TechPowerUp、Tom's Hardware、StorageReview、AnandTech、ComputerBase、TweakTown、KitGuru、ServeTheHome、拆解報告 → Reddit / PTT / Mobile01 / MacRumors（標註為社群回報）。
每筆來源具唯一 `source_id`，記錄：網址、發布日期、查詢日期、適用容量、SKU、測試條件、revision/firmware、證據類型（`official` / `lab_review` / `teardown` / `community`）與可信度（`high` / `medium` / `low`）。

### 數值欄位結構化規則（禁止把文字混進數值）
凡涉及數值或存在版本差異之欄位，一律採結構化物件儲存（例如 `{ value, unit, status: "verified"|"conflicting"|"unknown", range, evidence_type, confidence, source_ids, condition, notes }`），**不同容量（如 2TB vs 4TB）必須為獨立 SKU 紀錄**。

### 欄位分級
- **Tier 1（核心必填，未查實不可授獎）**：
  品牌、型號、SKU、容量、PCIe Gen/Lane、NVMe 版本、尺寸（2280）、厚度、**單雙面**、有無散熱片、Controller、NAND 品牌/層數/TLC 或 QLC、DRAM 容量、HMB、已知換料紀錄；官方與實測循序讀寫、4K QD1 讀寫；待機／讀寫／峰值功耗、最高溫度與是否降速（throttling）；保固年限、TBW、TBW/TB、台灣代理、已知重大韌體問題。
- **Tier 2（進階實測，查無以 `unknown` 記錄已查來源）**：
  IOPS、延遲、SLC 快取架構與大小、快取內速度、快取耗盡後平均與最低持續寫入、全碟平均寫入、恢復時間、高使用率（80% 滿載）性能、ASPM/APST 行為、每 GB 能耗、測試環境細節。
- **十銓（TEAMGROUP）專項**：深入釐清 MP44 / MP44L / MP44Q / MP34 / T-FORCE CARDEA / G 系列之主控、NAND、單雙面、換料版本與官方不同文件之 TBW 差異。

---

## 6. 外接盒、Mac 連接埠與爭議查核
### UGREEN 外接盒與 Apple Silicon Mac 相容性
- 研究 UGREEN 常見 NVMe 外接盒具體型號（如 10Gbps / 20Gbps / 40Gbps 系列）及其橋接晶片（RTL9210、JMS583、ASM2362、ASM2364、ASM2464PD 等）。
- 區分 **USB Bridge（5/10/20Gbps）** 與 **PCIe Tunneling（USB4 40Gbps / TB3 / TB4 / TB5）**；查證 **Apple Silicon Mac 連接埠規格（USB4 / Thunderbolt 4 / 5）**及 macOS 對 USB 3.2 Gen 2x2（20Gbps）之實際協商行為（是否降回 10Gbps）。
- 建立 `SSD × 容量 × 外接盒 × Bridge × Firmware × macOS` 矩陣，記錄識別、讀寫速率、協商速率、大檔傳輸、待機、睡眠喚醒、掉盤/reset、供電、過熱、TRIM、SMART、UASP、HMB、APFS/exFAT、線材與連接埠。
- 證據分級：`direct_test`（直接實測）、`multi_report`（多案例）、`theoretical`（理論相容）、`unknown`、`isolated_issue`（個別異常）、`confirmed_incompatible`（確認不相容）。**禁止因外接環境無 HMB 就斷言 DRAMless SSD 必定掉盤。**
- 網站須提供 **「UGREEN 外接盒快速辨識器」**（讓使用者依外殼標示速率／常見型號反查晶片並一鍵帶入計算器）。

### 五大必查爭議（每項列：原說法、支持證據、反面證據、適用限制、對情境 A/B 的實際影響、客觀結論；不攻擊原作者）
1. **Crucial T500**：持續寫入最低 500 MB/s 的原始出處（瞬間或平均、容量／韌體／剩餘空間條件、其他媒體實測對照）與 USB 外接不相容是否限特定橋接晶片。
2. **Kingston KC3000**：2TB 單雙面版本差異與實際功耗表現。
3. **Samsung 990 EVO Plus**：低功耗實測表現、DRAMless HMB 機制與 Mac 外接盒相容性。
4. **Kingston NV3**：主控／NAND 換料（TLC/QLC 混用）現況與購買前辨識可行性。
5. **TEAMGROUP MP44 / MP44L / MP44Q**：架構與換料紀錄、單雙面實拍查證、4TB 性價比價值與不同規格書 TBW 數值矛盾。

---

## 7. 台灣通路價格與反爬蟲降級策略
- **優先查價通路**：**PChome 24h、原價屋（CoolPC）、欣亞數位、品牌官方旗艦／代理商網站**，其次為可公開存取之 **momo、Yahoo 購物、蝦皮商城**。
- **反爬蟲降級原則**：僅採信全新、已確認現貨可下單且 SKU 對應正確的商品（排除缺貨、預購、未確認、過期、二手、整新）。若某通路觸發 CAPTCHA、強制登入或封鎖，記錄「受限未抓」即跳過，絕不猜測價格。
- **記錄欄位**：商品網址、查詢時間（價格快照基準日）、售價、運費、含運價、每 TB 價（`含運價 / 標稱 TB`）、優惠條件（會員／信用卡分列）、庫存狀態、公司貨/平輸、保固資訊。
- **評價分離與手動覆寫**：缺貨不降低硬體評價；無有效現貨價不產生購買價值分；頁面標註快照時間不假裝即時抓價，並提供**網頁端「手動輸入／覆寫現貨價」功能**，讓使用者填入最新實購價即時重算排名與翻盤結果。

---

## 8. 評比方法、客觀獲勝與主建議規範（核心輸出）
網站與研究報告**不可只羅列冷冰冰的表格或含糊收尾**，必須依下列公開透明的評比方法，產出明確的**客觀獲勝（Objective Winner）**與**主建議（Primary Recommendation）**：

### A. 三層評分與計算方法（全部公式公開於「評比方法」頁）
1. **第一層 — 硬性閘門（Hard Gate Filter）**：
   - 獨立判定是否滿足該情境必要條件（如筆電 2TB + 單面 + 無大散熱片）。
   - 判定結果分三態：`pass`、`fail`、`pending_gate`（關鍵條件未知，**不得默認通過**，預設歸入待驗證區，可由使用者切換檢視）。
2. **第二層 — 雙分數分離與速率封頂正規化（0–100 分）**：
   - **硬體適配分（Hardware Fit Score）**：移除價格權重並將其餘權重等比例縮放至 100%，單純評估硬體實力，**完全不受缺貨或無報價影響**。
   - **綜合購買價值分（Purchase Value Score）**：僅針對「已確認有效台灣現貨價」之 SKU，依完整權重計算：
     - **情境 A（筆電 Gen3）**：功耗 25、價格 20、散熱 15、穩定相容 15、TLC 8、Gen3 性能 7、DRAM 5、保固 5。
     - **情境 B（Mac 外接盒）**：價格與容量價值 30、穩定相容 25、功耗與散熱 15、讀取表現 10、TLC 7、DRAM 5、保固 5、持續寫入 3。
   - **有效速率封頂（Anti-Overpay Cap）**：所有讀寫速度指標先取 `min(實測速度, 目標介面有效上限)` 再正規化，確保多出的超額頻寬不加分、不為吃不到的速度付溢價；禁止捏造故障率或重複加權。
3. **第三層 — 未知資料處理與敏感度檢驗**：
   - 未知欄位**絕不計 0 分**；同時輸出三項透明指標：
     1. **已知權重重歸一化分（Renormalized Score）**
     2. **資料覆蓋率（Weighted Coverage %）**
     3. **不確定區間（Conservative–Optimistic Interval）**：將未知項分別代入保守分（25）與樂觀分（85）計算上下界。
   - **敏感度分析（Sensitivity Check）**：對每項權重執行 ±20% 擾動模擬，計算各候選維持第 1 名的**穩健勝率（Win-Rate %）**，並支援使用者於網頁自訂權重即時重算。

### B. 客觀獲勝（Objective Winner）授獎門檻
候選 SKU 必須同時滿足以下 4 條件，才可獲頒「**客觀綜合勝出**」徽章：
1. 該情境全部硬性閘門為 `pass`；
2. Tier 1 加權資料覆蓋率 **≥ 80%**；
3. 具備已驗證之台灣現貨含運價（純硬體最優獎則豁免此項）；
4. 綜合購買價值分為第 1 名，且於 ±20% 權重敏感度檢驗中維持前 2 名（若領先差距小於不確定區間重疊幅度，須明確標註為「統計並列／微小領先」）。
> 未達門檻者即便帳面高分，也僅標示為「高潛力候選（待補驗證）」，絕不草率授獎。

### C. 必須輸出的「主建議結論卡片」（首頁與各模式頂部顯眼呈現）
- **情境 A（筆電 Gen3 2TB）**：
  1. **主建議（客觀綜合勝出）**
  2. **純硬體最優**（無視缺貨與價格）
  3. **預算／高性價比次選**
  4. **缺貨或換料風險時的替代首選**
- **情境 B（Apple Silicon Mac ＋ UGREEN 外接盒）**：
  1. **2TB 主建議（客觀綜合勝出）**
  2. **4TB 大容量價值首選**
  3. **外接盒頻寬分流建議**（若綠聯為 10Gbps 盒 vs 40Gbps USB4 盒，推薦是否改變與省錢差額）
- **每張主建議卡片必須包含 4 項決策依據**：
  - **為何勝出**（前 3 大得分拆解與對比 T500 錨點差異）
  - **敏感度穩健度**（±20% 權重擾動勝率）
  - **翻盤條件（Flip Conditions）**（具體數值，如「若 B 款現貨價低於 NT$X 或確認單面，冠軍將切換為 B」）
  - **購買前必檢風險**（例如特定料號／批次換料／建議先升級韌體版本）
- **T500 錨點比較**：固定預設比較欄（可由使用者更換基準款）；僅在**相同測試平台／條件實測**時才將 T500 設為 100% 計算相對百分比。

---

## 9. 網站設計、技術架構與部署
### 介面與功能（繁體中文、NTD、工程儀表板風格）
- **頁面／視圖**：首頁（客觀勝出與主建議總覽）、完整資料庫、多品對照（含 T500 錨點）、筆電／Mac 專屬模式、台灣價格與自訂報價覆寫、外接盒相容矩陣與 UGREEN 辨識器、互動計算器、五大爭議查核、評比方法與來源庫。
- **互動能力**：深淺模式切換、桌面／手機響應式、即時搜尋／篩選／排序、資料表固定表頭與第一欄、來源與證據展開抽屜、自訂權重滑桿、手動覆寫現貨價、CSV/JSON 匯出、URL Query 分享完整比較與權重狀態。缺貨只標示庫存徽章，不將整款灰化淡化。
- **圖表（僅比較同條件可比數據）**：每 TB 價格長條圖、功耗與溫度對照、介面有效頻寬圖、AI 模型讀取時間圖、SLC 寫入曲線、T500 相對值雷達／條形圖、相容性熱力矩陣、價格 vs 硬體分散佈圖（含 Pareto 前緣）、權重敏感度長條圖。
- **互動計算器**：
  1. **介面瓶頸計算器**：Gen3 x2/x4、Gen4/5 x4、USB 5/10/20Gbps、USB4 40Gbps、TB3/4/5 與自訂頻寬，並列理論速率與有效上限。
  2. **AI 載入估算器**：5GB–1TB 模型純循序讀取時間，明確區分「純磁碟讀取」與「模型初始化 / mmap / OS 頁面快取」。
  3. **SLC 寫入模擬器**：輸入已用空間比例、寫入檔案大小、推估快取容量、快取內外速度及來源端（外接盒／網路）瓶頸，清楚標示假設與非實測警語。

### 技術棧與目錄結構（優先零建置摩擦）
- **技術選型**：優先採用 **零建置純靜態架構（原生 ES Modules HTML/CSS/JS ＋ 輕量 SVG/Canvas 或單檔圖表模組 ＋ `data/*.json`）**，直接部署於既有的 GitHub Pages `main / root`，確保零建置失敗、零 base-path 坑、離線可開啟、無付費伺服器、無需本機開機與登入。
- **目錄結構**：
  - `index.html`、`assets/`（CSS/JS 模組）
  - `data/items/`（分片原始研究 JSON）→ 經 `scripts/build-data.mjs` 與 `scripts/validate-data.mjs` 合併驗證輸出至 `data/products.json`、`benchmarks.json`、`prices.json`、`enclosures.json`、`compatibility.json`、`sources.json`、`controversies.json`、`recommendations.json`
  - `research/reference-site-snapshot.md`、`research/methodology.md`、`research/verification-log.md`
  - `tests/`、`README.md`
- **部署規則**：不得提交任何 secrets；每個通過驗證的 Milestone 才 push `main` 並實測公開網址；若需要 `gh auth` 請向使用者請求授權，不要自行終止任務。

---

## 10. 自動化驗收與最終回報清單
每次上線前必須通過以下客觀檢查：
1. **資料驗證**：執行 `node scripts/validate-data.mjs` 通過（0 schema error、0 孤立 `source_id`、0 數值欄位混入非法字串、所有客觀獲勝皆符合授獎門檻）。
2. **評分與計算器單元測試**：驗證硬性閘門、速率封頂、未知區間、權重敏感度與翻盤邏輯。
3. **瀏覽器雙視窗驗收**：使用自動化瀏覽器於 **Desktop（1440×900）** 與 **Mobile（390×844）** 實測線上部署網址，確認：
   - 0 console error、0 failed network request（無 404）；
   - 無整頁水平溢出，資料表可橫向捲動且固定首欄正常；
   - 深淺模式對比清晰、篩選／排序／比較／權重滑桿／手動報價覆寫／計算器／來源展開／CSV 與 JSON 匯出／URL 分享重新整理還原全部正常。
4. **最終回報內容**：公開網址、Repository 連結、Commit SHA、版本號（M1 / M2）、客觀獲勝與主建議摘要、已驗證產品與來源總數、自動化測試與瀏覽器驗收結果、尚存未知項與後續更新資料方法。