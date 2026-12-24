import type { SpicePreset } from './types.ts';

export const SPICE_PRESETS: SpicePreset[] = [
  {
    id: 'rc-lpf',
    chapterId: 'rc',
    name: 'CH 01 · RC 低通濾波器（論文 60Hz AC 掃頻 + 步階響應）',
    category: '類比濾波',
    description: '驗證一階低通 R=10kΩ, C=10µF（fc = 1.59 Hz）的波德圖衰減斜率 -20dB/dec 與 60Hz 處 -31.5 dB 抑噪效果。',
    analysisSummary: '.OP + .AC (0.1Hz–1kHz) + .TRAN (0–500ms)',
    defaultProbeNodes: ['out', 'in'],
    netlist: `* CH 01 - RC Low-Pass Filter (R=10k, C=10uF, fc=1.59Hz)
Vin in 0 DC 0 AC 1 PULSE(0 5 10m 100u 100u 250m 500m)
R1 in out 10k
C1 out 0 10u
.OP
.AC DEC 25 0.1 1k
.TRAN 2m 400m
.END`,
  },
  {
    id: 'rc-hpf',
    chapterId: 'rc',
    name: 'CH 01 · RC 高通濾波器（AC 耦合阻隔直流 + 截止頻率 fc）',
    category: '類比濾波',
    description: '驗證一階高通 C=10µF, R=10kΩ（fc = 1.59 Hz）的 +20dB/dec 低頻滾降、通帶 +0 dB 與 fc 處 +45° 相移。',
    analysisSummary: '.OP + .AC (0.1Hz–1kHz) + .TRAN (0–500ms)',
    defaultProbeNodes: ['out', 'in'],
    netlist: `* CH 01 - RC High-Pass Filter (C=10uF, R=10k, fc=1.59Hz)
Vin in 0 DC 0 AC 1 PULSE(0 5 10m 100u 100u 250m 500m)
C1 in out 10u
R1 out 0 10k
.OP
.AC DEC 25 0.1 1k
.TRAN 2m 400m
.END`,
  },
  {
    id: 'opa-inverting',
    chapterId: 'opa',
    name: 'CH 02 · OPA 反相放大器（虛短虛斷驗證）',
    category: '運算放大器',
    description: '以高開迴路增益受控源 E1 (Aol=100k) 模擬真實負回授 OPA，驗證 V- ≈ V+ = 0V 與 Vout = -(R2/R1)·Vin。',
    analysisSummary: '.OP + .DC (Vin -1V..1V) + .AC',
    defaultProbeNodes: ['out', 'vn'],
    netlist: `* CH 02 - Inverting Op-Amp (Av = -R2/R1 = -10)
Vin in 0 DC 0.2 AC 1
R1 in vn 10k
R2 vn out 100k
Rin vn 0 10Meg
Eop op_int 0 0 vn 100k
Rout op_int out 50
Rload out 0 10k
.OP
.DC Vin -1 1 0.05
.AC DEC 20 10 100k
.END`,
  },
  {
    id: 'thevenin-loading',
    chapterId: 'thevenin',
    name: 'CH 03 · 戴維寧等效與負載效應（Loading Effect）',
    category: '電路分析',
    description: '12V 經 R1=10kΩ / R2=10kΩ 分壓（Vth=6V, Rth=5kΩ），外接 RL=10kΩ 時實測 Vout 壓降至 4.00V。',
    analysisSummary: '.OP + .DC (Vs 0..24V)',
    defaultProbeNodes: ['out', 'vsrc'],
    netlist: `* CH 03 - Voltage Divider & Thevenin Loading Effect
Vs vsrc 0 DC 12
R1 vsrc out 10k
R2 out 0 10k
RL out 0 10k
.OP
.DC Vs 0 24 0.5
.END`,
  },
  {
    id: 'mosfet-switch',
    chapterId: 'mosfet',
    name: 'CH 04 · N-MOSFET 導通損耗與輸出特性掃描',
    category: '功率半導體',
    description: 'Power N-MOSFET (Vth=2V, Ron=20mΩ) 驅動低側負載，同時觀察 DC 靜態工作點與 Vds 掃描曲線。',
    analysisSummary: '.OP + .DC (Vdd 0..24V)',
    defaultProbeNodes: ['drain', 'gate'],
    netlist: `* CH 04 - Power N-MOSFET Low-Side Switch & Loss Analysis
Vdd vdd 0 DC 12
Vgs gate 0 DC 10
Rload vdd drain 2.4
M1 drain gate 0 0 NMOS_PWR
.MODEL NMOS_PWR NMOS(VTO=2.0 KP=12.5 LAMBDA=0.01)
.OP
.DC Vdd 0 24 0.5
.END`,
  },
  {
    id: 'mosfet-bms-b2b',
    chapterId: 'mosfet',
    name: 'CH 04 · BMS 背對背 MOSFET 雙向保護模擬（OVP 禁充）',
    category: '功率半導體',
    description: '背對背共汲極 CHG / DSG Power MOSFET 雙向充放電保護驗證：OVP 禁充時充電電流（負半週）被完全阻斷，放電電流（正半週）仍可經 CHG 體二極體單向通過（含約 0.8V 壓降）。',
    analysisSummary: '.OP + .DC (-48V..+48V) + .TRAN (放電/充電雙向脈衝)',
    defaultProbeNodes: ['pack', 'I(VSENSE)'],
    netlist: `* CH 04 - BMS Back-to-Back MOSFET Protection (OVP: CHG=OFF, DSG=ON, Req=2.5mOhm)
Vbus src 0 DC 48 PULSE(48 -48 2m 10u 10u 2m 4m)
Rsys src pack_in 1.600
Vsense pack_in pack DC 0
Vchg g_chg 0 DC 0
Vdsg g_dsg 0 DC 10
Schg pack mid g_chg 0 SW_BMS
Dchg pack mid D_BODY
Sdsg mid 0 g_dsg 0 SW_BMS
Ddsg 0 mid D_BODY
Rmid mid 0 10Meg
.MODEL SW_BMS SW(VT=5 VH=0.5 RON=0.0025 ROFF=10Meg)
.MODEL D_BODY D(IS=1e-9 N=1.15 RS=0.01)
.OP
.DC Vbus -48 48 2
.TRAN 40u 8m
.END`,
  },
  {
    id: 'buck-converter',
    chapterId: 'buck',
    name: 'CH 05 · Buck 降壓轉換器 PWM 暫態漣波模擬',
    category: '電源轉換',
    description: '12V → 5V (D=42%, fsw=100kHz) 同步降壓開關轉換器，真實重現 SW 節點方波、電感三角電流漣波與輸出電壓建立過程。',
    analysisSummary: '.TRAN (0–250µs, L=47µH, Cout=47µF)',
    defaultProbeNodes: ['vout', 'sw'],
    netlist: `* CH 05 - Buck Converter Switching Transient (12V -> 5V @ 100kHz)
Vin vin 0 DC 12
Vpwm pwm 0 PULSE(0 10 0 50n 50n 4.2u 10u)
S1 vin sw pwm 0 SW_MOS
D1 0 sw D_SCHOTTKY
L1 sw vout_l 47u
Rdc vout_l vout 0.08
Cout vout esr_n 47u IC=4.6
Resr esr_n 0 0.03
Rload vout 0 5
.MODEL SW_MOS SW(VT=5 VH=0.5 RON=0.05 ROFF=10Meg)
.MODEL D_SCHOTTKY D(IS=1e-7 N=1.05 RS=0.05)
.TRAN 0.5u 250u UIC
.END`,
  },
  {
    id: 'ldo-psrr',
    chapterId: 'ldo',
    name: 'CH 06 · LDO 穩壓器靜態壓差與高頻 PSRR 模擬',
    category: '電源轉換',
    description: '模擬 5V → 3.3V LDO 回授穩壓迴路（含主極點補償與輸出電容 ESR 零點），量測直流效率與 10Hz–1MHz PSRR 衰減。',
    analysisSummary: '.OP + .AC (10Hz–1MHz PSRR)',
    defaultProbeNodes: ['vout', 'fb'],
    netlist: `* CH 06 - LDO Regulator DC Operating Point & AC PSRR
Vin vin 0 DC 5 AC 1
Vref ref 0 DC 1.2
Rpass vin vout 3.2
Eerr drv 0 ref fb 2000
Rcomp drv comp 10k
Ccomp comp 0 1n
Gpass vin vout comp 0 0.5
Rf1 vout fb 17.5k
Rf2 fb 0 10k
Cout vout esr 10u
Resr esr 0 0.05
Rload vout 0 16.5
.OP
.AC DEC 25 10 1Meg
.END`,
  },
  {
    id: 'buck-dcm-design',
    chapterId: 'buck-design',
    name: 'CH 07 · 高壓非絕緣 DCM Buck 電感電流波形驗證',
    category: '電源轉換',
    description: '220V DC 匯流排轉 20V/0.2A (Rload=100Ω, L=680µH, fsw=50kHz)，驗證 DCM 不連續導通峰值電流與輸出漣波。',
    analysisSummary: '.TRAN (DCM Triangular I_L)',
    defaultProbeNodes: ['vout', 'sw'],
    netlist: `* CH 07 - High-Voltage Non-Isolated DCM Buck (220V -> 20V / 0.2A)
Vbus bus 0 DC 220
Vdrv gate 0 PULSE(0 12 0 100n 100n 1.9u 20u)
S1 bus sw gate 0 SW_HV
D1 0 sw D_FAST
L1 sw vout 680u
Cout vout esr_n 100u IC=19.8
Resr esr_n 0 0.15
Rload vout 0 100
.MODEL SW_HV SW(VT=6 VH=0.5 RON=1.2 ROFF=50Meg)
.MODEL D_FAST D(IS=1e-9 N=1.2 RS=0.2)
.TRAN 0.4u 240u UIC
.END`,
  },
  {
    id: 'rlc-bandpass',
    name: '經典範例 · 二階 RLC 帶通諧振濾波器',
    category: '類比濾波',
    description: '串聯 R-L-C 諧振網路（L=10mH, C=100nF, f0 ≈ 5.03 kHz），清楚呈現諧振峰與 -180° 相位翻轉。',
    analysisSummary: '.AC (100Hz–100kHz)',
    defaultProbeNodes: ['out', 'in'],
    netlist: `* Classic RLC Resonant Bandpass Filter (f0 = 5.03 kHz)
Vin in 0 DC 0 AC 1
L1 in n1 10m
C1 n1 out 100n
R1 out 0 100
.OP
.AC DEC 40 100 100k
.END`,
  },
  {
    id: 'diode-rectifier',
    name: '經典範例 · 半波整流與電容濾波漣波',
    category: '功率半導體',
    description: '60Hz AC 弦波經 1N4148 二極體與濾波電容整流，直觀量測峰值充電脈衝與輸出直流漣波。',
    analysisSummary: '.TRAN (0–50ms, 60Hz SIN)',
    defaultProbeNodes: ['vout', 'vac'],
    netlist: `* Half-Wave Rectifier with Smoothing Capacitor (60Hz)
Vac vac 0 SIN(0 12 60)
D1 vac vout D_RECT
C1 vout 0 220u
Rload vout 0 470
.MODEL D_RECT D(IS=2.5e-9 N=1.75 RS=0.5)
.TRAN 0.2m 50m UIC
.END`,
  },
];

function safeNum(val: unknown, fallback: number, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/**
 * Generates a live, runnable SPICE netlist directly from any GOGAN chapter's calculator parameters.
 */
export function buildChapterNetlist(
  chapterId: string,
  params: Record<string, unknown> = {},
): { title: string; netlist: string; probeNodes: string[]; primaryAnalysis: 'OP' | 'DC' | 'AC' | 'TRAN' } {
  switch (chapterId) {
    case 'rc': {
      const filterType = params.filterType === 'hpf' ? 'hpf' : 'lpf';
      const rKohm = safeNum(params.rKohm, 10, 0.01, 10000);
      const cUf = safeNum(params.cUf, 10, 0.0001, 100000);
      const freqHz = safeNum(params.freqHz, 60, 0.01, 1e7);
      const fc = 1 / (2 * Math.PI * (rKohm * 1e3) * (cUf * 1e-6));
      const fStart = Math.max(0.01, Math.pow(10, Math.floor(Math.log10(Math.min(fc, freqHz))) - 1));
      const fStop = Math.min(1e8, Math.pow(10, Math.ceil(Math.log10(Math.max(fc, freqHz))) + 1));
      const tau = rKohm * 1e3 * cUf * 1e-6;
      const tStop = Math.max(1e-6, Math.min(5, tau * 5));
      const tStep = tStop / 200;

      if (filterType === 'hpf') {
        return {
          title: `CH 01 RC HPF (C=${cUf}µF, R=${rKohm}kΩ, fc=${fc.toFixed(2)}Hz)`,
          probeNodes: ['out', 'in'],
          primaryAnalysis: 'AC',
          netlist: `* CH 01 - RC High-Pass Filter (C=${cUf}uF, R=${rKohm}k, fc=${fc.toFixed(2)}Hz)
Vin in 0 DC 0 AC 1 PULSE(0 5 0 ${(tStep * 0.2).toExponential(2)} ${(tStep * 0.2).toExponential(2)} ${(tStop * 0.8).toExponential(2)} ${(tStop * 2).toExponential(2)})
C1 in out ${cUf}u
R1 out 0 ${rKohm}k
.OP
.AC DEC 25 ${fStart.toExponential(2)} ${fStop.toExponential(2)}
.TRAN ${tStep.toExponential(2)} ${tStop.toExponential(2)}
.END`,
        };
      }

      return {
        title: `CH 01 RC LPF (R=${rKohm}kΩ, C=${cUf}µF, fc=${fc.toFixed(2)}Hz)`,
        probeNodes: ['out', 'in'],
        primaryAnalysis: 'AC',
        netlist: `* CH 01 - RC Low-Pass Filter (R=${rKohm}k, C=${cUf}uF, fc=${fc.toFixed(2)}Hz)
Vin in 0 DC 0 AC 1 PULSE(0 5 0 ${(tStep * 0.2).toExponential(2)} ${(tStep * 0.2).toExponential(2)} ${(tStop * 0.8).toExponential(2)} ${(tStop * 2).toExponential(2)})
R1 in out ${rKohm}k
C1 out 0 ${cUf}u
.OP
.AC DEC 25 ${fStart.toExponential(2)} ${fStop.toExponential(2)}
.TRAN ${tStep.toExponential(2)} ${tStop.toExponential(2)}
.END`,
      };
    }

    case 'opa': {
      const mode = typeof params.mode === 'string' ? params.mode : 'inv';
      const r1 = safeNum(params.r1, 10, 0.1, 10000);
      const r2 = safeNum(params.r2, 100, 0.1, 10000);
      const vin = safeNum(params.vin, 0.2, -10, 10);
      const v1 = safeNum(params.v1, 1.0, -10, 10);
      const v2 = safeNum(params.v2, 1.1, -10, 10);

      if (mode === 'noninv') {
        return {
          title: `CH 02 OPA 非反相放大器 (Gain = ${(1 + r2 / r1).toFixed(2)})`,
          probeNodes: ['out', 'vn'],
          primaryAnalysis: 'DC',
          netlist: `* CH 02 - Non-Inverting Op-Amp (R1=${r1}k, R2=${r2}k, Av=${(1 + r2 / r1).toFixed(2)})
Vin vp 0 DC ${vin} AC 1
R1 vn 0 ${r1}k
R2 out vn ${r2}k
Eop op_int 0 vp vn 100k
Rout op_int out 50
Rload out 0 10k
.OP
.DC Vin -1 1 0.05
.END`,
        };
      }
      if (mode === 'buf') {
        return {
          title: 'CH 02 OPA 電壓隨耦器 (Buffer, Av = 1.00)',
          probeNodes: ['out', 'vp'],
          primaryAnalysis: 'DC',
          netlist: `* CH 02 - Voltage Follower Buffer (Vin=${vin}V)
Vin vp 0 DC ${vin} AC 1
Rfb out vn 1
Eop op_int 0 vp vn 100k
Rout op_int out 50
Rload out 0 10k
.OP
.DC Vin -2 2 0.1
.END`,
        };
      }
      if (mode === 'diff') {
        return {
          title: `CH 02 BMS 差動電流採樣放大器 (Gain = ${(r2 / r1).toFixed(2)})`,
          probeNodes: ['out', 'vp', 'vn'],
          primaryAnalysis: 'OP',
          netlist: `* CH 02 - BMS Differential Current-Sense Amplifier (V2-V1=${(v2 - v1).toFixed(3)}V)
V1 in1 0 DC ${v1}
V2 in2 0 DC ${v2}
R1a in1 vn ${r1}k
R2a vn out ${r2}k
R1b in2 vp ${r1}k
R2b vp 0 ${r2}k
Eop op_int 0 vp vn 100k
Rout op_int out 50
Rload out 0 10k
.OP
.DC V2 ${(v1 - 0.5).toFixed(2)} ${(v1 + 0.5).toFixed(2)} 0.05
.END`,
        };
      }
      return {
        title: `CH 02 OPA 反相放大器 (Gain = -${(r2 / r1).toFixed(2)})`,
        probeNodes: ['out', 'vn'],
        primaryAnalysis: 'DC',
        netlist: `* CH 02 - Inverting Op-Amp (R1=${r1}k, R2=${r2}k, Av=-${(r2 / r1).toFixed(2)})
Vin in 0 DC ${vin} AC 1
R1 in vn ${r1}k
R2 vn out ${r2}k
Eop op_int 0 0 vn 100k
Rout op_int out 50
Rload out 0 10k
.OP
.DC Vin -1 1 0.05
.END`,
      };
    }

    case 'thevenin': {
      const vs = safeNum(params.vs, 12, 0.1, 200);
      const r1 = safeNum(params.r1, 10, 0.01, 10000);
      const r2 = safeNum(params.r2, 10, 0.01, 10000);
      const rl = safeNum(params.rl, 10, 0.01, 100000);
      return {
        title: `CH 03 戴維寧與負載效應 (Vs=${vs}V, RL=${rl}kΩ)`,
        probeNodes: ['out', 'vsrc'],
        primaryAnalysis: 'DC',
        netlist: `* CH 03 - Voltage Divider & Thevenin Loading Effect
Vs vsrc 0 DC ${vs}
R1 vsrc out ${r1}k
R2 out 0 ${r2}k
RL out 0 ${rl}k
.OP
.DC Vs 0 ${(vs * 1.5).toFixed(2)} ${(Math.max(0.1, vs / 20)).toFixed(2)}
.END`,
      };
    }

    case 'mosfet': {
      const simMode = params.simMode === 'switch' ? 'switch' : 'bms';
      const vin = safeNum(params.vin, 48, 1, 200);
      const iload = safeNum(params.iload, 30, 0.1, 200);
      const rdsMohm = safeNum(params.rdsMohm, 2.5, 0.5, 2000);

      if (simMode === 'switch') {
        const rLoad = Math.max(0.1, vin / iload);
        // Level-1 MOSFET triode Rds(on) ≈ 1 / (KP * (Vgs - Vto)) => KP = 1 / (Rds * 8) at Vgs=10V, Vto=2V
        const kp = 1 / (Math.max(0.001, rdsMohm / 1000) * 8);
        return {
          title: `CH 04 MOSFET 導通損耗驗證 (RDS=${rdsMohm.toFixed(2)}mΩ, I=${iload}A)`,
          probeNodes: ['drain', 'gate'],
          primaryAnalysis: 'DC',
          netlist: `* CH 04 - Power N-MOSFET Conduction Loss (RDS(on)=${rdsMohm.toFixed(2)}mOhm)
Vdd vdd 0 DC ${vin}
Vgs gate 0 DC 10
Rload vdd drain ${rLoad.toFixed(3)}
M1 drain gate 0 0 NMOS_PWR W=1 L=1
.MODEL NMOS_PWR NMOS(LEVEL=1 VTO=2.0 KP=${kp.toFixed(3)} LAMBDA=0.01)
.OP
.DC Vgs 0 12 0.25
.END`,
        };
      }

      const rawBmsMode = typeof params.bmsMode === 'string' ? params.bmsMode : 'normal';
      const bmsMode =
        rawBmsMode === 'ovp' || rawBmsMode === 'uvp' || rawBmsMode === 'scp'
          ? rawBmsMode
          : 'normal';
      const chgOn = bmsMode === 'normal' || bmsMode === 'uvp';
      const dsgOn = bmsMode === 'normal' || bmsMode === 'ovp';
      const vChg = chgOn ? 10 : 0;
      const vDsg = dsgOn ? 10 : 0;
      const rEqOhm = Math.max(0.0005, rdsMohm / 1000);
      const rSys = Math.max(0.1, vin / iload);
      const dcStep = Math.max(0.5, Number((vin / 24).toFixed(2)));
      const modeLabel = {
        normal: '正常充放',
        ovp: 'OVP 禁充',
        uvp: 'UVP 禁放',
        scp: 'SCP 全關',
      }[bmsMode];

      return {
        title: `CH 04 BMS 背對背 MOSFET 雙向保護（${modeLabel} · Req=${rdsMohm.toFixed(2)}mΩ）`,
        probeNodes: ['pack', 'I(VSENSE)'],
        primaryAnalysis: 'TRAN',
        netlist: `* CH 04 - BMS Back-to-Back MOSFET (${modeLabel}, CHG=${chgOn ? 'ON' : 'OFF'}, DSG=${dsgOn ? 'ON' : 'OFF'}, Req=${rdsMohm.toFixed(2)}mOhm)
Vbus src 0 DC ${vin} PULSE(${vin} ${-vin} 2m 10u 10u 2m 4m)
Rsys src pack_in ${rSys.toFixed(3)}
Vsense pack_in pack DC 0
Vchg g_chg 0 DC ${vChg}
Vdsg g_dsg 0 DC ${vDsg}
Schg pack mid g_chg 0 SW_BMS
Dchg pack mid D_BODY
Sdsg mid 0 g_dsg 0 SW_BMS
Ddsg 0 mid D_BODY
Rmid mid 0 10Meg
.MODEL SW_BMS SW(VT=5 VH=0.5 RON=${rEqOhm.toFixed(4)} ROFF=10Meg)
.MODEL D_BODY D(IS=1e-9 N=1.15 RS=0.01)
.OP
.DC Vbus ${(-vin).toFixed(2)} ${vin.toFixed(2)} ${dcStep}
.TRAN 40u 8m
.END`,
      };
    }

    case 'buck': {
      const vin = safeNum(params.vin, 12, 3, 100);
      const vout = safeNum(params.vout, 5, 0.8, vin * 0.95);
      const fswKhz = safeNum(params.fswKhz, 100, 10, 1000);
      const lUh = safeNum(params.lUh, 47, 1, 2000);
      const cUf = safeNum(params.cUf, 47, 1, 2000);
      const iload = safeNum(params.iload, 1.0, 0.05, 20);
      const duty = Math.min(0.92, Math.max(0.08, vout / vin));
      const periodUs = 1000 / fswKhz;
      const tonUs = periodUs * duty;
      const rLoad = vout / iload;
      const tStopUs = periodUs * 20;
      const tStepUs = periodUs / 25;

      return {
        title: `CH 05 Buck 轉換器 (${vin}V → ${vout}V @ ${fswKhz}kHz)`,
        probeNodes: ['vout', 'sw'],
        primaryAnalysis: 'TRAN',
        netlist: `* CH 05 - Buck Converter (${vin}V -> ${vout}V, D=${(duty * 100).toFixed(1)}%, fsw=${fswKhz}kHz)
Vin vin 0 DC ${vin}
Vpwm pwm 0 PULSE(0 10 0 50n 50n ${tonUs.toFixed(3)}u ${periodUs.toFixed(3)}u)
S1 vin sw pwm 0 SW_MOS
D1 0 sw D_SCHOTTKY
L1 sw vout_l ${lUh}u
Rdc vout_l vout 0.05
Cout vout esr_n ${cUf}u IC=${(vout * 0.96).toFixed(2)}
Resr esr_n 0 0.03
Rload vout 0 ${rLoad.toFixed(2)}
.MODEL SW_MOS SW(VT=5 VH=0.5 RON=0.05 ROFF=10Meg)
.MODEL D_SCHOTTKY D(IS=1e-7 N=1.05 RS=0.05)
.TRAN ${tStepUs.toFixed(3)}u ${tStopUs.toFixed(2)}u UIC
.END`,
      };
    }

    case 'ldo': {
      const vin = safeNum(params.vin, 5, 1.5, 48);
      const vout = safeNum(params.vout, 3.3, 0.8, vin - 0.1);
      const iloadMa = safeNum(params.iloadMa, 200, 1, 5000);
      const rLoad = vout / (iloadMa / 1000);
      const rf2 = 10;
      const rf1 = Math.max(0.1, rf2 * (vout / 1.2 - 1));
      return {
        title: `CH 06 LDO 穩壓器 (${vin}V → ${vout}V @ ${iloadMa}mA)`,
        probeNodes: ['vout', 'fb'],
        primaryAnalysis: 'AC',
        netlist: `* CH 06 - LDO Regulator (${vin}V -> ${vout}V @ ${iloadMa}mA, PSRR Sweep)
Vin vin 0 DC ${vin} AC 1
Vref ref 0 DC 1.2
Rpass vin vout 4
Eerr drv 0 ref fb 2000
Rcomp drv comp 10k
Ccomp comp 0 1n
Gpass vin vout comp 0 0.6
Rf1 vout fb ${rf1.toFixed(2)}k
Rf2 fb 0 ${rf2}k
Cout vout esr 10u
Resr esr 0 0.05
Rload vout 0 ${rLoad.toFixed(2)}
.OP
.AC DEC 25 10 1Meg
.END`,
      };
    }

    case 'buck-design': {
      const vbus = safeNum(params.vbus, 220, 40, 400);
      const vout = safeNum(params.vout, 20, 3.3, 60);
      const iload = safeNum(params.iload, 0.2, 0.02, 5);
      const lUh = safeNum(params.lUh, 680, 10, 10000);
      const fswKhz = safeNum(params.fswKhz, 50, 10, 300);
      const periodUs = 1000 / fswKhz;
      const duty = Math.min(0.45, Math.max(0.04, (vout / vbus) * 1.05));
      const tonUs = periodUs * duty;
      const rLoad = vout / iload;
      const tStopUs = periodUs * 12;
      const tStepUs = periodUs / 40;
      return {
        title: `CH 07 高壓 DCM Buck (${vbus}V → ${vout}V / ${iload}A, L=${lUh}µH)`,
        probeNodes: ['vout', 'sw'],
        primaryAnalysis: 'TRAN',
        netlist: `* CH 07 - High-Voltage DCM Buck (${vbus}V -> ${vout}V / ${iload}A, L=${lUh}uH)
Vbus bus 0 DC ${vbus}
Vdrv gate 0 PULSE(0 12 0 100n 100n ${tonUs.toFixed(3)}u ${periodUs.toFixed(3)}u)
S1 bus sw gate 0 SW_HV
D1 0 sw D_FAST
L1 sw vout ${lUh}u
Cout vout esr_n 100u IC=${(vout * 0.99).toFixed(2)}
Resr esr_n 0 0.15
Rload vout 0 ${rLoad.toFixed(2)}
.MODEL SW_HV SW(VT=6 VH=0.5 RON=1.2 ROFF=50Meg)
.MODEL D_FAST D(IS=1e-9 N=1.2 RS=0.2)
.TRAN ${tStepUs.toFixed(3)}u ${tStopUs.toFixed(2)}u UIC
.END`,
      };
    }

    default: {
      const preset = SPICE_PRESETS[0];
      return {
        title: preset.name,
        netlist: preset.netlist,
        probeNodes: preset.defaultProbeNodes,
        primaryAnalysis: 'AC',
      };
    }
  }
}
