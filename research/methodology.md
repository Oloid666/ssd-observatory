# 研究方法與評比計分規範（Methodology & Evidence Rules）

本文件公開說明 SSD Observatory 所採用之證據分級、資料覆蓋計算、雙分數模型、速率封頂（Anti-Overpay Cap）、未知區間推估與客觀獲勝授獎門檻。所有演算法實作皆位於純 ES Module 模組 [`assets/js/scoring.js`](../assets/js/scoring.js) 與 [`assets/js/calculators.js`](../assets/js/calculators.js)，網頁即時試算與建置輸出完全同源一致。

---

## 一、證據優先順序與研究紀律

1. **獨立容量與獨立來源**：2TB 與 4TB 視為獨立 SKU，不可跨容量推論顆粒層數、單雙面、SLC 快取或功耗。
2. **來源可信度排序**：
   1. `official`：原廠規格書、保固條款、台灣代理商條款與官方韌體公告。
   2. `lab_review` / `teardown`：TechPowerUp、Tom's Hardware、StorageReview、AnandTech、ComputerBase、TweakTown、KitGuru、ServeTheHome 等公開測試與拆解報告。
   3. `retail_listing`：PChome 24h、原價屋、欣亞數位、momo 等現貨報價頁面（遇到 CAPTCHA 或封鎖即 Fail-fast 記錄受限，絕不猜測）。
   4. `community`：Reddit / PTT / Mobile01 / MacRumors 等社群案例（僅標註為社群回報，用於相容性與批次換料風險交叉檢視）。
3. **禁止數值欄位混入文字**：所有數值與有版本爭議之欄位採 `MetricObject`，以 `status`（`verified` | `conflicting` | `unknown`）與 `range: [min, max]` 表達差異，不在數字中夾帶註解字串。
4. **Tier 2 止損原則**：進階欄位若於 2 個權威評測來源仍未收錄，即標記為 `unknown` 並於 `source_ids` 記錄已查來源，避免無止盡重複搜尋。

---

## 二、三層評分架構

### 第一層：硬性閘門（Hard Gate Filter）
每個情境獨立檢查必要硬性條件，輸出三態之一：
- `pass`：所有必要條件皆經查實通過。
- `fail`：任一必要條件確定違反（如情境 A 的雙面顆粒、附厚散熱片、非 2TB；或情境 B 與指定外接盒確認不相容）。
- `pending_gate`：任一必要條件尚為 `unknown`（例如尚未拆解驗證單雙面）。**未知條件絕不默認通過。**

### 第二層：雙分數分離與有效速率封頂（0–100 分）
1. **硬體適配分（`hardwareFitScore`）**：移除價格權重後，將其餘硬體權重等比例縮放至 100%，純粹評估硬體適配度，**完全不受缺貨或無台灣現貨價影響**。
2. **綜合購買價值分（`purchaseValueScore`）**：僅對具備已驗證台灣全新現貨價（或使用者手動覆寫報價）之 SKU，依完整權重計算：
   - **情境 A（筆電 Gen3 2TB）**：功耗 25、價格 20、散熱 15、穩定相容 15、TLC 8、Gen3 性能 7、DRAM 5、保固 5。
   - **情境 B（Apple Silicon Mac ＋ UGREEN 外接盒）**：價格與容量價值 30、穩定相容 25、功耗與散熱 15、讀取表現 10、TLC 7、DRAM 5、保固 5、持續寫入 3。
   - **情境 C（長期外接雜檔儲存模式）**：穩定性與相容性 40、價格與容量 30、保固 9、功耗與散熱 8、TLC 6、讀取性能 3、DRAM 3、持續寫入 1。
     - **反偏見與實證規則**：無直接外接相容測試證據（僅理論推估）者不得宣稱穩定或不穩定，相容指標標為未知且不授獎；散熱優先考慮待機／日常溫控代理與持續降速表現，壓力測試峰值溫度僅佔 15% 次要參考；峰值功耗只用於檢核外接盒供電限制，不等同長期功耗；**禁止以 DRAM、TLC、TBW 或峰值溫度直接推導故障率**。
3. **有效速率封頂（Anti-Overpay Cap）**：
   所有循序讀寫速率在正規化前先取：
   $$\text{effectiveSpeed} = \min(\text{measuredSpeed}, \text{interfaceCapMBps})$$
   - 情境 A 預設對照 Gen3 x4（`3500 MB/s`）並同步檢視 Gen3 x2（`1700 MB/s`）。
   - 情境 B 依目標外接盒區分 10Gbps USB（`1000 MB/s`）與 40Gbps USB4（`3800 MB/s`）。
   超過介面有效上限之頻寬**不給予任何加分**。

### 第三層：未知資料處理與 ±20% 權重敏感度檢驗
1. **未知不計 0 分**：對於缺少實測數據之指標，輸出三項指標：
   - **已知權重重歸一化分（`renormalized`）**：僅以已知指標權重加權平均。
   - **資料覆蓋率（`coverage_pct`）**：已知指標權重佔總權重之百分比。
   - **不確定區間（`interval: [conservative, optimistic]`）**：將未知指標分別代入保守分 **25** 與樂觀分 **85** 計算理論上下界。
2. **±20% 權重敏感度分析**：
   對每一項大於 0 的權重分別執行 `× 0.8` 與 `× 1.2` 擾動（其餘權重等比例重歸一化），檢視第 1 名維持首位的**穩健勝率（`win_rate_pct`）**與是否全程維持**前 2 名（`maintains_top2`）**。

---

## 三、客觀獲勝（Objective Winner）授獎門檻

候選 SKU 必須**同時**滿足下列 4 項條件，方可獲頒客觀勝出徽章：
1. 該情境全部硬性閘門為 `pass`；
2. **Tier 1 加權資料覆蓋率 $\ge 80\%$**（`verified` 計 100%，具紀錄之 `conflicting` 計 50%，`unknown` 計 0%）；
3. 具備已驗證之台灣現貨含運價（純硬體最優獎豁免此項）；
4. 於綜合購買價值分排名第 1，且於所有 $\pm 20\%$ 單維權重擾動中維持前 2 名。若第 1 名領先第 2 名之分差小於兩者不確定區間之重疊幅度，強制標註為**「統計並列／微小領先」**。

---

## 四、同條件 T500 錨點對比規則

`Crucial T500 2TB`（`crucial-t500-2tb`）為預設對照基準錨點。僅當兩款產品於**完全相同測試平台與測試條件**（相同的 `benchmark.platform`）皆具實測值時，方將錨點設為 `100%` 並換算相對百分比；嚴禁將官方規格與媒體實測混算相對值。
