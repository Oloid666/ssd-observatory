/**
 * SSD Observatory — Pure ES Module Engineering Calculators
 * Usable identically in Node.js (tests) and Browser (interactive UI).
 * Implements Section 9 of PROMPT.md:
 * 1. Interface Bottleneck Calculator (Gen3 x2/x4, Gen4/5 x4, USB 5/10/20Gbps, USB4 40Gbps, TB3/4/5, custom)
 * 2. AI Model Load Estimator (5GB-1TB pure sequential read time, distinguishing init / mmap / OS page cache)
 * 3. SLC Write Cache Simulator (used space %, write size, cache estimation, in/post-cache speeds, source bottleneck)
 */

export const INTERFACE_PRESETS = Object.freeze({
  gen3_x2: {
    id: "gen3_x2",
    label: "PCIe 3.0 x2",
    protocol: "PCIe / NVMe",
    theoreticalMBps: 1969,
    effectiveCapMBps: 1700,
    note: "常見於部分輕薄筆電減半通道插槽，實測有效上限約 1,700 MB/s。"
  },
  gen3_x4: {
    id: "gen3_x4",
    label: "PCIe 3.0 x4",
    protocol: "PCIe / NVMe",
    theoreticalMBps: 3938,
    effectiveCapMBps: 3500,
    note: "標準 Gen3 M.2 插槽，實測有效上限約 3,500 MB/s。"
  },
  gen4_x4: {
    id: "gen4_x4",
    label: "PCIe 4.0 x4",
    protocol: "PCIe / NVMe",
    theoreticalMBps: 7877,
    effectiveCapMBps: 7100,
    note: "Gen4 主流內接上限，消費級實測最高約 7,100–7,450 MB/s。"
  },
  gen5_x4: {
    id: "gen5_x4",
    label: "PCIe 5.0 x4",
    protocol: "PCIe / NVMe",
    theoreticalMBps: 15754,
    effectiveCapMBps: 14200,
    note: "Gen5 旗艦內接上限，實測有效上限約 14,000–14,500 MB/s。"
  },
  usb_5gbps: {
    id: "usb_5gbps",
    label: "USB 3.2 Gen 1 (5Gbps)",
    protocol: "USB Bridge",
    theoreticalMBps: 625,
    effectiveCapMBps: 450,
    note: "8b/10b 編碼與 UASP 協定開銷後，實測上限約 450 MB/s。"
  },
  usb_10gbps: {
    id: "usb_10gbps",
    label: "USB 3.2 Gen 2 (10Gbps)",
    protocol: "USB Bridge",
    theoreticalMBps: 1250,
    effectiveCapMBps: 1000,
    note: "128b/132b 編碼與橋接開銷後，實測有效上限約 1,000 MB/s。"
  },
  usb_20gbps: {
    id: "usb_20gbps",
    label: "USB 3.2 Gen 2x2 (20Gbps)",
    protocol: "USB Bridge",
    theoreticalMBps: 2500,
    effectiveCapMBps: 2000,
    note: "Windows 實測約 2,000 MB/s；注意 Mac (macOS) 通常不支援 Gen 2x2，會降回 10Gbps（約 1,000 MB/s）。"
  },
  usb4_40gbps: {
    id: "usb4_40gbps",
    label: "USB4 (40Gbps)",
    protocol: "PCIe Tunneling",
    theoreticalMBps: 5000,
    effectiveCapMBps: 3800,
    note: "PCIe 隧道扣除保留頻寬後，ASM2464PD 等主控實測最高約 3,600–3,800 MB/s。"
  },
  tb3_40gbps: {
    id: "tb3_40gbps",
    label: "Thunderbolt 3 (40Gbps)",
    protocol: "PCIe Tunneling",
    theoreticalMBps: 5000,
    effectiveCapMBps: 2800,
    note: "TB3 控制器 PCIe 有效資料通道上限約 2,800 MB/s。"
  },
  tb4_40gbps: {
    id: "tb4_40gbps",
    label: "Thunderbolt 4 (40Gbps)",
    protocol: "PCIe Tunneling",
    theoreticalMBps: 5000,
    effectiveCapMBps: 3000,
    note: "常見 TB4 控制器（如 JHL7440/8440）實測上限約 2,800–3,100 MB/s。"
  },
  tb5_80gbps: {
    id: "tb5_80gbps",
    label: "Thunderbolt 5 (80Gbps)",
    protocol: "PCIe Tunneling",
    theoreticalMBps: 10000,
    effectiveCapMBps: 6500,
    note: "支援 PCIe 4.0 x4 隧道，實測上限約 6,000–6,500 MB/s。"
  }
});

function round1(val) {
  return Math.round(val * 10) / 10;
}

/**
 * 1. Interface Bottleneck Calculator
 */
export function calculateInterfaceBottleneck({
  presetId = "usb_10gbps",
  customEffectiveMBps = null,
  customTheoreticalMBps = null,
  ssdSpeedMBps = 7000,
  isMacHost = false
} = {}) {
  const ssdSpeed = Number(ssdSpeedMBps);
  if (!Number.isFinite(ssdSpeed) || ssdSpeed <= 0) {
    throw new Error("ssdSpeedMBps must be a positive finite number");
  }

  let label = "自訂介面";
  let protocol = "Custom";
  let theoreticalMBps = Number(customTheoreticalMBps);
  let effectiveCapMBps = Number(customEffectiveMBps);
  let note = "使用者自訂有效上限。";

  if (presetId !== "custom") {
    const preset = INTERFACE_PRESETS[presetId];
    if (!preset) {
      throw new Error(`Unknown interface preset: ${presetId}`);
    }
    label = preset.label;
    protocol = preset.protocol;
    theoreticalMBps = preset.theoreticalMBps;
    effectiveCapMBps = preset.effectiveCapMBps;
    note = preset.note;

    // Mac USB 3.2 Gen 2x2 negotiation downgrade behavior
    if (isMacHost && presetId === "usb_20gbps") {
      effectiveCapMBps = 1000;
      note = "Mac 主機不支援 USB 3.2 Gen 2x2 (20Gbps)，實際協商將降速為 10Gbps（約 1,000 MB/s 上限）。";
    }
  } else {
    if (!Number.isFinite(effectiveCapMBps) || effectiveCapMBps <= 0) {
      throw new Error("customEffectiveMBps must be a positive finite number when presetId is 'custom'");
    }
    if (!Number.isFinite(theoreticalMBps) || theoreticalMBps <= 0) {
      theoreticalMBps = round1(effectiveCapMBps * 1.25);
    }
  }

  const bottleneckedSpeedMBps = round1(Math.min(ssdSpeed, effectiveCapMBps));
  let bottleneckSource = "balanced";
  if (ssdSpeed > effectiveCapMBps) bottleneckSource = "interface";
  else if (ssdSpeed < effectiveCapMBps) bottleneckSource = "ssd";

  const wastedSsdPct = ssdSpeed > effectiveCapMBps ? round1(((ssdSpeed - effectiveCapMBps) / ssdSpeed) * 100) : 0;

  return {
    presetId,
    label,
    protocol,
    theoreticalMBps: round1(theoreticalMBps),
    effectiveCapMBps: round1(effectiveCapMBps),
    ssdSpeedMBps: round1(ssdSpeed),
    bottleneckedSpeedMBps,
    bottleneckSource,
    wastedSsdPct,
    note
  };
}

/**
 * 2. AI Model Pure Read Time Estimator (5GB - 1TB)
 * Explicitly separates:
 * - Pure Disk Sequential Read
 * - Model Init / Tensor Allocation / mmap overhead (excluded from disk read time)
 * - OS Page Cache Hit (warm reload behavior)
 */
export function estimateAiModelLoad({
  modelSizeGB = 55,
  ssdReadMBps = 7000,
  interfaceCapMBps = 1000,
  systemFreeRamGB = 48
} = {}) {
  const sizeGB = Number(modelSizeGB);
  const ssdRead = Number(ssdReadMBps);
  const ifCap = Number(interfaceCapMBps);
  const freeRam = Number(systemFreeRamGB);

  if (!Number.isFinite(sizeGB) || sizeGB < 5 || sizeGB > 1000) {
    throw new Error("modelSizeGB must be between 5 and 1000 GB");
  }
  if (!Number.isFinite(ssdRead) || ssdRead <= 0) {
    throw new Error("ssdReadMBps must be positive");
  }
  if (!Number.isFinite(ifCap) || ifCap <= 0) {
    throw new Error("interfaceCapMBps must be positive");
  }

  const effectiveReadMBps = Math.min(ssdRead, ifCap);
  const pureDiskReadSeconds = round1((sizeGB * 1000) / effectiveReadMBps);
  const fitsInPageCache = Number.isFinite(freeRam) && freeRam >= sizeGB * 1.1;

  return {
    modelSizeGB: sizeGB,
    effectiveReadMBps: round1(effectiveReadMBps),
    pureDiskReadSeconds,
    pureDiskReadMinutes: round1(pureDiskReadSeconds / 60),
    bottleneckedBy: ssdRead > ifCap ? "interface" : "ssd",
    fitsInOsPageCache: fitsInPageCache,
    phases: {
      pure_disk_read: {
        seconds: pureDiskReadSeconds,
        description: `冷啟動純磁碟循序讀取 ${sizeGB} GB（以 1 GB = 1,000 MB 換算，受限於 min(${ssdRead}, ${ifCap}) = ${round1(effectiveReadMBps)} MB/s）。`
      },
      model_init_and_mmap: {
        included_in_seconds: false,
        description: "模型初始化、權重解析、GPU/Unified Memory 映射（mmap）與 KV Cache 配置時間未計入；實際體感載入時間 = 純磁碟讀取 + 初始化開銷（兩者於部分框架會重疊執行）。"
      },
      os_page_cache_warm_reload: {
        likely_cached: fitsInPageCache,
        description: fitsInPageCache
          ? `系統可用記憶體 (${freeRam} GB) 足以容納模型，第二次起若未遭記憶體壓力驅逐，OS 頁面快取將直接命中 RAM，幾乎不經 SSD 讀取。`
          : `模型大小 (${sizeGB} GB) 接近或超過可用記憶體 (${freeRam} GB)，OS 頁面快取難以完整保留，重複切換模型時仍須重讀磁碟。`
      }
    }
  };
}

/**
 * 3. SLC Write Cache Simulator
 * Includes explicit assumptions & non-measured disclaimer.
 */
export function simulateSlcWrite({
  driveCapacityGB = 2000,
  usedPercent = 50,
  writeSizeGB = 200,
  slcCacheMaxGB = 300,
  slcStrategy = "dynamic",
  nandType = "TLC",
  inCacheWriteMBps = 6000,
  postCacheWriteMBps = 1400,
  sourceCapMBps = Infinity
} = {}) {
  const capGB = Number(driveCapacityGB);
  const usedPct = Number(usedPercent);
  const writeGB = Number(writeSizeGB);
  const maxCache = Number(slcCacheMaxGB);
  const inSpeed = Number(inCacheWriteMBps);
  const postSpeed = Number(postCacheWriteMBps);
  const srcCap = sourceCapMBps === null || sourceCapMBps === undefined ? Infinity : Number(sourceCapMBps);

  if (!Number.isFinite(capGB) || capGB <= 0) throw new Error("driveCapacityGB must be positive");
  if (!Number.isFinite(usedPct) || usedPct < 0 || usedPct >= 100) throw new Error("usedPercent must be in [0, 100)");
  if (!Number.isFinite(writeGB) || writeGB <= 0) throw new Error("writeSizeGB must be positive");
  if (!Number.isFinite(maxCache) || maxCache < 0) throw new Error("slcCacheMaxGB must be >= 0");
  if (!Number.isFinite(inSpeed) || inSpeed <= 0) throw new Error("inCacheWriteMBps must be positive");
  if (!Number.isFinite(postSpeed) || postSpeed <= 0) throw new Error("postCacheWriteMBps must be positive");
  if (srcCap <= 0) throw new Error("sourceCapMBps must be positive");

  const freeSpaceGB = capGB * (1 - usedPct / 100);
  const bitsPerCell = nandType === "QLC" ? 4 : 3;
  const physicalSlcCeilingGB = freeSpaceGB / bitsPerCell;

  let effectiveSlcCacheGB;
  if (slcStrategy === "static") {
    effectiveSlcCacheGB = Math.min(maxCache, physicalSlcCeilingGB);
  } else {
    // dynamic or hybrid scales with remaining free space ratio
    effectiveSlcCacheGB = Math.min(maxCache * (1 - usedPct / 100), physicalSlcCeilingGB);
  }
  effectiveSlcCacheGB = round1(Math.max(0, effectiveSlcCacheGB));

  const effectiveInCacheMBps = round1(Math.min(inSpeed, srcCap));
  const effectivePostCacheMBps = round1(Math.min(postSpeed, srcCap));

  const inCacheWrittenGB = round1(Math.min(writeGB, effectiveSlcCacheGB));
  const postCacheWrittenGB = round1(Math.max(0, writeGB - inCacheWrittenGB));

  const inCacheTimeSec = inCacheWrittenGB > 0 ? (inCacheWrittenGB * 1000) / effectiveInCacheMBps : 0;
  const postCacheTimeSec = postCacheWrittenGB > 0 ? (postCacheWrittenGB * 1000) / effectivePostCacheMBps : 0;
  const totalTimeSec = round1(inCacheTimeSec + postCacheTimeSec);
  const avgWriteMBps = totalTimeSec > 0 ? round1((writeGB * 1000) / totalTimeSec) : effectiveInCacheMBps;

  return {
    driveCapacityGB: capGB,
    usedPercent: usedPct,
    freeSpaceGB: round1(freeSpaceGB),
    effectiveSlcCacheGB,
    writeSizeGB: writeGB,
    inCacheWrittenGB,
    postCacheWrittenGB,
    cacheExhausted: writeGB > effectiveSlcCacheGB,
    effectiveInCacheMBps,
    effectivePostCacheMBps,
    sourceBottlenecked: srcCap < inSpeed,
    inCacheTimeSec: round1(inCacheTimeSec),
    postCacheTimeSec: round1(postCacheTimeSec),
    totalTimeSec,
    avgWriteMBps,
    assumptions: [
      `剩餘空間 ${round1(freeSpaceGB)} GB，以 ${nandType} (${bitsPerCell}-bit) 折算最大實體 SLC 空間上限約 ${round1(physicalSlcCeilingGB)} GB。`,
      `快取策略為 ${slcStrategy}，推估可用快取為 ${effectiveSlcCacheGB} GB。`,
      Number.isFinite(srcCap)
        ? `來源端／外接盒頻寬上限設為 ${srcCap} MB/s。`
        : "假設來源端無瓶頸（純本地高速對拷）。"
    ],
    disclaimer: "此為簡化模擬推估值，非特定固件與溫度下的實測曲線；實際 SLC 折減與背景 GC 回收行為會隨連續寫入與主控溫度變化。"
  };
}
