# SSD Observatory — AI 接手任務

你是主要研究員、工程師與開發者。立即執行研究、開發、測試、提交與部署，不要只提供計畫。

## 專案
- Repository: https://github.com/Oloid666/ssd-observatory
- Pages: https://oloid666.github.io/ssd-observatory/
- 參考網站: https://m2ssd2tb.pagey.site/
- 已有 V0.1 index.html，使用者已設定 Pages main / root 並 Save；先驗證公開部署。沿用網址與 repository，不重新建立。
- V0.1 所有數據及來源均需重新查證。

## 使用情境
A：朋友 Gen3 筆電，2TB、M.2 2280 NVMe、單面、無大型散熱片為必要條件；低待機及負載功耗、低溫、續航、穩定、價格優先。TLC、DRAM、五年保固加分。筆電型號與 lane 未知，支援 Gen3 x2/x4。
B：Mac mini M5 Pro 64GB，UGREEN NVMe 外接盒（型號未知），2TB 優先、4TB 性價比好亦可；AI 模型 GGUF/MLX/Safetensors、LM Studio、ComfyUI、圖片影片素材，以讀取為主。2280 無散熱片、Gen4 優先、TLC 優先但便宜 QLC 可考慮、DRAM 加分非必要、五年保固優先、不要求 PLP。價格容量穩定性優先，不為無法利用的速度付溢價。快取耗盡寫入只供參考。T500 2TB 是錨點而非預設冠軍。

## 研究
獨立查證原參考網站所有產品，擴充至 20–30 款有價值候選。包含 Crucial T500/P510/P310/P3 Plus、Samsung 990 EVO Plus/990 EVO/990 PRO/980 PRO、Kingston KC3000/NV3/NV2/FURY Renegade、TEAMGROUP MP33/MP34/MP34Q/MP44/MP44L/MP44Q/T-FORCE CARDEA/G 系列，以及 KIOXIA、WD/SanDisk、Lexar、ADATA/XPG、Transcend、Silicon Power、SK hynix、Solidigm、Corsair、Seagate。十銓必須深入研究。
來源優先原廠規格、保固、韌體、TechPowerUp、Tom's Hardware、StorageReview、AnandTech、ComputerBase、TweakTown、KitGuru、ServeTheHome、拆解、Reddit/PTT/Mobile01/MacRumors。每筆資料記錄網址、發布與查詢日期、容量、SKU、測試條件、revision/firmware、證據類型與可信度。矛盾並列；未知標未知；不可捏造或跨容量套用。

## 資料欄位
品牌、型號、SKU、容量、PCIe generation/lane、NVMe、尺寸、厚度、單雙面、散熱片、controller、NAND 品牌/層數/TLC/QLC、DRAM 容量、HMB、SLC 架構及換料紀錄；官方與實測循序讀寫、4K QD1、IOPS、延遲、快取大小、快取內速度、耗盡後平均與最低速度、全碟平均、恢復時間、高使用率性能；idle/低功耗/讀寫/峰值功耗、ASPM/APST、每 GB 能耗、溫度、測試環境、throttling；保固、TBW、TBW/TB、台灣代理、韌體更新與已確認問題。不同容量獨立記錄。

## 外接盒
研究 UGREEN 具體型號、RTL9210、JMS583、ASM2362/2364/2464PD 等。USB 5/10/20Gbps、USB4 40Gbps、TB3/4/5；區分 USB bridge 與 PCIe tunneling，查證 Mac 20Gbps 支援。矩陣 SSD × 容量 × 外接盒 × bridge × firmware × macOS。記錄識別、讀寫、協商速率、大檔、待機、睡眠喚醒、掉盤/reset、供電、過熱、TRIM、SMART、UASP、HMB、APFS/exFAT、線材及連接埠。區分直接實測、多案例、理論相容、未知、個別異常、確認不相容；不能因 HMB 不可用就宣稱 DRAMless 必定掉盤。

## 爭議查核
T500 最低持續寫入 500MB/s 原始來源、瞬間或平均、容量/韌體/剩餘空間、其他實測、USB 不相容是否特定 bridge；KC3000 單雙面功耗；990 EVO Plus 低功耗及相容性；NV3 換料與辨識；十銓 MP44/MP44L/MP44Q 架構、單面、4TB 價值與 TBW 差異。每項列原說法、支持反面證據、限制、兩人實際影響、結論。不攻擊原作者。

## 價格
查 PChome、momo、蝦皮商城、Yahoo、原價屋、欣亞、官方及可信台灣通路。只採全新、已確認現貨且可下單的正確 SKU；排除缺貨、預購、未確認、過期、二手、整新品。記錄商品網址、時間、售價、運費、含運價、優惠條件、庫存、公司貨/平輸、保固。每 TB 價=含運價/標稱 TB；會員與信用卡優惠分列。缺貨不降低硬體評價，無有效價不產生購買價值分數。不假裝即時查價。

## 評分
硬性條件獨立判定，未知不得默認符合。筆電權重：功耗25、價格20、散熱15、穩定相容15、TLC8、DRAM5、Gen3性能7、保固5。Mac：價格容量30、穩定相容25、功耗散熱15、讀取10、TLC7、DRAM5、保固5、持續寫入3。可調權重、公開公式及正規化、敏感度分析。未知非零分，顯示區間或不可比較，證據可信度獨立。不得捏造故障率或重複加權。T500 固定預設比較欄，可更換；同條件實測才可設 T500=100% 計算相對值。

## 網站
繁體中文、NTD、工程儀表板。首頁、完整資料庫、多品比較、筆電/Mac 模式、價格、相容性、計算器、爭議查核、方法與來源。深淺模式、手機/桌面、搜尋篩選排序、固定表頭第一欄、來源展開、自訂權重、CSV/JSON 匯出、URL 分享比較狀態。缺貨只標庫存，不淡化整款。圖表：價格/TB、功耗溫度、實際頻寬、讀取時間、SLC 曲線、T500 相對值、相容矩陣、散佈圖、敏感度、Pareto。只比較可比數據。
計算器：Gen3 x2/x4、Gen4/5 x4、USB/TB 及自訂頻寬，顯示理論/有效速度；AI 5GB–1TB 純讀取時間與初始化/mmap/快取區分；SLC 模擬已用容量、檔案大小、快取大小、內外速度、來源/外接盒/網路瓶頸，假設明確標示。

## 架構與部署
原生 HTML/JS 或 React/TS/Vite，按需要選擇。資料與程式分離：data/products.json、benchmarks.json、prices.json、enclosures.json、compatibility.json、sources.json、controversies.json；research/methodology.md、verification-log.md、tests、README。來源唯一 ID。不得提交 secrets。
保留 Pages main/root；若需要建置才改 GitHub Actions，正確 base path、重新整理及 URL 分享。每個可靠版本 push main 並驗證公開網址。若需要 gh auth，請使用者授權，不要終止。無付費伺服器、無需本機開機、無登入閱讀。

## 執行與驗收
先 clone、確認部署、重新驗證 V0.1 與原站，再完成第一批資料（含十銓）並優先上線，逐批擴充。可分 Agent：主控、規格、實測、價格、相容性、開發、獨立審查，共用資料格式。測試手機 Safari/桌面、篩選排序比較、權重、計算器、來源、庫存/未知、匯出、分享、console、部署。最終提供公開網址、repo、commit SHA、版本、研究完成度、產品與來源數、測試、未知及更新方法。除授權、付費、破壞性操作外自主執行，記錄重要決策。先有證據，再有數據，最後才有推薦。
