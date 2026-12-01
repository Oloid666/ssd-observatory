# SSD Observatory — 台灣 2TB / 4TB NVMe SSD 實證選購觀測站

> **先有證據，再有數據，最後才有客觀獲勝與主建議。**

本專案為零建置、純靜態 ES Modules 工程儀表板，針對台灣現貨市場之 2TB / 4TB M.2 NVMe SSD 進行獨立查核與量化評比，並鎖定兩大真實使用情境：
- **情境 A**：Gen3 筆電（2TB、M.2 2280、單面顆粒、無厚散熱片、Gen3 x4 / x2 頻寬封頂）
- **情境 B**：Apple Silicon Mac ＋ UGREEN NVMe 外接盒（2TB / 4TB、AI 模型與大檔讀取、10Gbps USB vs 40Gbps USB4）

## 專案目錄與架構

- `index.html`：主儀表板頁面（零外部 CDN、支援深淺主題、Desktop 1440×900 與 Mobile 390×844 響應式）
- `prompt.html` / `PROMPT.md`：專案研究規格與 AI 協作規範文件
- `assets/css/styles.css`：工程儀表板樣式與固定首欄橫向捲動表格系統
- `assets/js/scoring.js`：三層評分引擎（Hard Gate 三態、雙分數分離、速率封頂、未知重歸一化與 [25–85] 區間、±20% 權重敏感度、授獎 4 門檻與具體翻盤條件）
- `assets/js/calculators.js`：介面瓶頸計算器、AI 模型純讀取估算器、SLC 快取寫入模擬器
- `assets/js/charts.js`：9 組自研純 SVG 互動工程圖表
- `assets/js/app.js`、`state.js`、`engine-live.js`、`i18n.js`、`views/*.js`：即時動態重算、手動現貨價覆寫、UGREEN 外接盒辨識器、CSV/JSON 匯出與 URL Query 狀態分享
- `data/items/*`：分片原始研究資料，經 `scripts/build-data.mjs` 合併為 `data/*.json`
- `scripts/validate-data.mjs`：Schema 契約、零孤立 `source_id` 與授獎門檻自動檢查
- `tests/scoring.test.mjs`：評分引擎與計算器單元測試

## 本地開發與驗證指令

```bash
# 1. 重新合併分片資料並產生 data/*.json 與 recommendations.json
node scripts/build-data.mjs

# 2. 驗證資料 Schema、來源完整性與授獎門檻
node scripts/validate-data.mjs

# 3. 執行單元測試
node --test tests/scoring.test.mjs

# 4. 啟動本地靜態伺服器預覽（避免 file:// CORS 限制）
python3 -m http.server 8080
```
