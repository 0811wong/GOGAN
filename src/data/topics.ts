export interface CircuitTopic {
  id: string;
  num: string;
  title: string;
  shortTitle: string;
  category: string;
  tags: string[];
  summary: string;
  keywords: string;
  interactive: boolean;
  isCustom?: boolean;
  formulas?: string[];
  notes?: string[];
  pitfalls?: string[];
  spiceNetlist?: string;
  updatedAt: string;
}

export const BUILT_IN_TOPICS: CircuitTopic[] = [
  {
    id: 'rc',
    num: '01',
    title: 'RC 濾波器與截止頻率 fc',
    shortTitle: 'RC 濾波與 fc',
    category: '類比濾波',
    tags: ['LPF', 'HPF', 'Bode Plot', '-3dB', 'RC'],
    summary: '一階低通／高通標準畫法、波德圖 4 大標註重點、複數分壓推導與互動式頻率響應驗算。',
    keywords: 'RC 低通 高通 濾波器 截止頻率 fc Bode 波德圖 -3dB -20dB/dec 相移 45度 時間常數 tau 論文 60Hz SPICE AC',
    interactive: true,
    updatedAt: '2026-12-23',
  },
  {
    id: 'opa',
    num: '02',
    title: 'OPA 運算放大器：虛短・虛斷推導',
    shortTitle: 'OPA 虛短虛斷推導',
    category: '運算放大器',
    tags: ['Virtual Short', 'Inverting', 'MCP6002', 'CMRR', 'BMS Shunt'],
    summary: '掌握虛斷與虛短黃金法則，涵蓋反相、非反相、電壓隨耦器與 BMS 差動電流採樣放大器。',
    keywords: 'OPA 運算放大器 虛短 虛斷 負回授 反相放大 非反相放大 電壓隨耦器 Buffer MCP6002 差動放大器 CMRR Shunt 電流採樣',
    interactive: true,
    updatedAt: '2026-12-23',
  },
  {
    id: 'thevenin',
    num: '03',
    title: '分壓與戴維寧等效電路',
    shortTitle: '分壓與戴維寧等效',
    category: '電路分析',
    tags: ['Thevenin', 'Loading Effect', '最大功率轉移', 'ADC'],
    summary: '電源歸零口訣、三步驟等效圖解、負載效應（Loading Effect）即時計算與實務陷阱。',
    keywords: '戴維寧 Thevenin 等效電路 Vth Rth 分壓 負載效應 Loading Effect 最大功率轉移 DMM6500 ADC 高阻抗',
    interactive: true,
    updatedAt: '2026-12-23',
  },
  {
    id: 'mosfet',
    num: '04',
    title: 'MOSFET 損耗與 BMS 背對背開關',
    shortTitle: 'MOSFET 損耗與 BMS',
    category: '功率半導體',
    tags: ['N-MOS', 'P-MOS', 'Body Diode', 'BMS OVP/UVP', 'RDS(on)'],
    summary: '增強型 MOS 與寄生體二極體畫法、線性區 vs 飽和區陷阱、BMS 背對背保護模擬與導通／切換損耗計算。',
    keywords: 'MOSFET N-MOS P-MOS 體二極體 Body Diode 線性區 歐姆區 飽和區 BMS 背對背 OVP UVP OCP 導通損耗 切換損耗 RDS(on) 並聯 BBU',
    interactive: true,
    updatedAt: '2026-12-23',
  },
  {
    id: 'buck',
    num: '05',
    title: 'Buck 降壓穩壓器：同步整流、控制模式與保護時序',
    shortTitle: 'Buck 原理與控制保護',
    category: '電源轉換',
    tags: ['Sync vs Async', 'CCM / DCM', 'PWM / PFM', 'Current Mode', 'Pre-bias / UVLO'],
    summary: '非同步與同步整流電流路徑（含 PCB Hot Loop 高 di/dt 迴路）、CCM/DCM 輕載波形、PWM/PFM 與三大回授控制、保護機制與上電時序。',
    keywords: 'Buck 降壓轉換器 DC-DC PWM PFM 佔空比 Duty CCM DCM Forced-CCM 伏秒平衡 續流二極體 同步整流 Dead Time Shoot-Through Hot Loop Cbypass 電壓模式 電流模式 滯回控制 COT',
    interactive: true,
    updatedAt: '2026-12-23',
  },
  {
    id: 'ldo',
    num: '06',
    title: 'LDO 線性穩壓器原理與 Buck + LDO 混合供電架構',
    shortTitle: 'LDO 與 Buck+LDO 架構',
    category: '電源轉換',
    tags: ['LDO', 'Dropout Vdo', 'PSRR', 'Thermal Tj', 'Buck + LDO'],
    summary: 'PMOS/NMOS LDO 內部回授架構、壓差 Vdo 與熱阻溫升 Tj 推導、PSRR 高頻衰減與輸出電容 ESR 穩定度，以及單級 LDO / 單級 Buck / Buck+LDO 兩級供電互動對決。',
    keywords: 'LDO 線性穩壓器 Linear Regulator Pass Element PMOS NMOS Charge Pump 誤差放大器 Vref 壓差 Dropout Vdo 靜態電流 Iq 效率 熱損耗 接面溫度 Tj PSRR 漣波 ESR Buck+LDO',
    interactive: true,
    updatedAt: '2026-12-23',
  },
  {
    id: 'buck-design',
    num: '07',
    title: '非絕緣 Buck 實戰零件選型（高壓 DCM 設計流程）',
    shortTitle: 'Buck 實戰零件選型',
    category: '電源轉換',
    tags: ['DCM 選型', '電感飽和 Ip', '斜率補償 Rcs', 'RC Snubber', '二級 LC'],
    summary: '以高壓非絕緣降壓（AC 90–264V 轉 20V/0.2A）為例，完整推導輸入電容、DCM 臨界電感與最小導通時間峰值電流檢核、斜率補償檢流電阻、輸出電容阻抗與 EMI/Snubber 佈局對策。',
    keywords: '非絕緣 Buck AC-DC 高壓降壓 DCM 電流不連續 trr 反向恢復 輸入電容 Cin 耐壓 電感計算 Lcrit 最小ON時間 ton_min 峰值電流 ILpeak 磁飽和 電流檢測電阻 Rcs 斜率補償 輸出電容 ESR Snubber',
    interactive: true,
    updatedAt: '2026-12-23',
  },
];

export const STORAGE_KEYS = {
  notes: 'gogan_circuit_notes_v1',
  customTopics: 'gogan_custom_topics_v1',
  theme: 'gogan_theme_v1',
} as const;

export function loadLocalJSON<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveLocalJSON(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}
