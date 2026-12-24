import React, { useState } from 'react';
import { ChapterSpicePanel } from '../components/ChapterSpicePanel';

interface ChapterProps {
  onOpenInLab: (netlist: string, title: string, preferredChannels?: string[]) => void;
}

type BmsMode = 'normal' | 'ovp' | 'uvp' | 'scp';
type MosfetSimMode = 'bms' | 'switch';

export const ChapterMosfet: React.FC<ChapterProps> = ({ onOpenInLab }) => {
  const [bmsMode, setBmsMode] = useState<BmsMode>('normal');
  const [simMode, setSimMode] = useState<MosfetSimMode>('bms');
  const [iload, setIload] = useState(30);
  const [rdsMohm, setRdsMohm] = useState(5);
  const [nPar, setNPar] = useState(2);
  const [vds, setVds] = useState(48);
  const [tSwNs, setTSwNs] = useState(60);
  const [fswKhz, setFswKhz] = useState(100);

  const safeN = Math.max(1, Math.round(nPar));
  const rEqOhm = (rdsMohm / 1000) / safeN;
  const pCondTotal = iload * iload * rEqOhm;
  const pCondEach = pCondTotal / safeN;
  const pSwTotal = 0.5 * vds * iload * (tSwNs * 1e-9) * (fswKhz * 1e3) * 2;
  const pTotal = pCondTotal + pSwTotal;

  const chgOn = bmsMode === 'normal' || bmsMode === 'uvp';
  const dsgOn = bmsMode === 'normal' || bmsMode === 'ovp';

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-2">
        {/* BMS Back-to-Back Interactive Simulator */}
        <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[1.02rem] font-bold text-[var(--ink-primary)]">
              BMS 背對背 MOSFET 雙向保護模擬
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'normal', label: '正常充放' },
                  { id: 'ovp', label: 'OVP 禁充' },
                  { id: 'uvp', label: 'UVP 禁放' },
                  { id: 'scp', label: 'SCP 全關' },
                ] as Array<{ id: BmsMode; label: string }>
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setBmsMode(m.id);
                    setSimMode('bms');
                  }}
                  className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors ${
                    bmsMode === m.id
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <svg viewBox="0 0 460 185" className="h-auto w-full" role="img" aria-label="BMS 背對背充電與放電 N-MOSFET 保護原理圖">
            {/* Left & Right terminals */}
            <rect x="10" y="54" width="62" height="44" rx="8" fill="var(--bg-subtle)" stroke="var(--ink-primary)" strokeWidth="2" />
            <text x="41" y="73" textAnchor="middle" fill="var(--ink-primary)" fontSize="11" fontWeight="700">PACK−</text>
            <text x="41" y="88" textAnchor="middle" fill="var(--ink-muted)" fontSize="9.5">電池負端</text>

            <rect x="388" y="54" width="62" height="44" rx="8" fill="var(--bg-subtle)" stroke="var(--ink-primary)" strokeWidth="2" />
            <text x="419" y="73" textAnchor="middle" fill="var(--ink-primary)" fontSize="11" fontWeight="700">B−</text>
            <text x="419" y="88" textAnchor="middle" fill="var(--ink-muted)" fontSize="9.5">系統負載</text>

            {/* Main horizontal bus */}
            <line x1="72" y1="76" x2="106" y2="76" stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1="194" y1="76" x2="266" y2="76" stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1="354" y1="76" x2="388" y2="76" stroke="var(--ink-primary)" strokeWidth="2" />

            {/* Common-drain mid node dot */}
            <circle cx="230" cy="76" r="3.5" fill="var(--accent)" />
            <text x="230" y="64" textAnchor="middle" fill="var(--accent)" fontSize="10" fontWeight="700" fontFamily="var(--font-mono)">mid</text>

            {/* CHG N-MOSFET (S left, D right, body diode ->) */}
            <rect
              x="98"
              y="26"
              width="104"
              height="92"
              rx="8"
              fill={chgOn ? 'var(--trace-on-soft)' : 'var(--trace-err-soft)'}
              stroke={chgOn ? 'var(--trace-on)' : 'var(--trace-err)'}
              strokeWidth="1.5"
              strokeDasharray="4 3"
            />
            <text x="150" y="18" textAnchor="middle" fill="var(--ink-primary)" fontSize="10.5" fontWeight="700" fontFamily="var(--font-mono)">CHG FET</text>
            {/* Body diode D_CHG -> */}
            <line x1="106" y1="76" x2="106" y2="48" stroke="var(--ink-primary)" strokeWidth="1.7" />
            <line x1="106" y1="48" x2="142" y2="48" stroke="var(--ink-primary)" strokeWidth="1.7" />
            <polygon points="142,41 142,55 158,48" fill="var(--bg-surface)" stroke="var(--ink-primary)" strokeWidth="1.7" />
            <line x1="158" y1="41" x2="158" y2="55" stroke="var(--ink-primary)" strokeWidth="2.1" />
            <line x1="158" y1="48" x2="194" y2="48" stroke="var(--ink-primary)" strokeWidth="1.7" />
            <line x1="194" y1="48" x2="194" y2="76" stroke="var(--ink-primary)" strokeWidth="1.7" />
            <circle cx="106" cy="76" r="2.5" fill="var(--ink-primary)" />
            <circle cx="194" cy="76" r="2.5" fill="var(--ink-primary)" />
            {/* N-MOSFET symbol */}
            <line x1="106" y1="76" x2="122" y2="76" stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1="178" y1="76" x2="194" y2="76" stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1="122" y1="76" x2="122" y2="100" stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1="178" y1="76" x2="178" y2="100" stroke="var(--ink-primary)" strokeWidth="2" />
            <path d="M 122 84 L 150 84 L 150 99" fill="none" stroke="var(--ink-primary)" strokeWidth="1.6" />
            <polygon points="146,93 154,93 150,100" fill="var(--ink-primary)" />
            <line x1="118" y1="100" x2="135" y2="100" stroke={chgOn ? 'var(--trace-on)' : 'var(--trace-err)'} strokeWidth="2.6" />
            <line x1="142" y1="100" x2="158" y2="100" stroke={chgOn ? 'var(--trace-on)' : 'var(--trace-err)'} strokeWidth="2.6" />
            <line x1="165" y1="100" x2="182" y2="100" stroke={chgOn ? 'var(--trace-on)' : 'var(--trace-err)'} strokeWidth="2.6" />
            <line x1="122" y1="108" x2="178" y2="108" stroke="var(--ink-primary)" strokeWidth="2.1" />
            <line x1="150" y1="108" x2="150" y2="129" stroke={chgOn ? 'var(--trace-on)' : 'var(--trace-err)'} strokeWidth="1.9" />
            <text x="115" y="94" textAnchor="end" fill="var(--ink-muted)" fontSize="9" fontWeight="700" fontFamily="var(--font-mono)">S</text>
            <text x="185" y="94" textAnchor="start" fill="var(--ink-muted)" fontSize="9" fontWeight="700" fontFamily="var(--font-mono)">D</text>
            <text x="157" y="126" textAnchor="start" fill="var(--ink-muted)" fontSize="9" fontWeight="700" fontFamily="var(--font-mono)">G</text>
            <rect x="98" y="129" width="104" height="20" rx="4" fill={chgOn ? 'var(--trace-on-soft)' : 'var(--trace-err-soft)'} stroke={chgOn ? 'var(--trace-on)' : 'var(--trace-err)'} strokeWidth="1.2" />
            <text x="150" y="142.5" textAnchor="middle" fill={chgOn ? 'var(--trace-on)' : 'var(--trace-err)'} fontSize="9.5" fontWeight="700" fontFamily="var(--font-mono)">
              {chgOn ? 'ON · Vg=10V' : 'OFF · Vg=0V'}
            </text>

            {/* DSG N-MOSFET (D left, S right, body diode <-) */}
            <rect
              x="258"
              y="26"
              width="104"
              height="92"
              rx="8"
              fill={dsgOn ? 'var(--trace-on-soft)' : 'var(--trace-err-soft)'}
              stroke={dsgOn ? 'var(--trace-on)' : 'var(--trace-err)'}
              strokeWidth="1.5"
              strokeDasharray="4 3"
            />
            <text x="310" y="18" textAnchor="middle" fill="var(--ink-primary)" fontSize="10.5" fontWeight="700" fontFamily="var(--font-mono)">DSG FET</text>
            {/* Body diode D_DSG <- */}
            <line x1="266" y1="76" x2="266" y2="48" stroke="var(--ink-primary)" strokeWidth="1.7" />
            <line x1="266" y1="48" x2="302" y2="48" stroke="var(--ink-primary)" strokeWidth="1.7" />
            <line x1="302" y1="41" x2="302" y2="55" stroke="var(--ink-primary)" strokeWidth="2.1" />
            <polygon points="318,41 318,55 302,48" fill="var(--bg-surface)" stroke="var(--ink-primary)" strokeWidth="1.7" />
            <line x1="318" y1="48" x2="354" y2="48" stroke="var(--ink-primary)" strokeWidth="1.7" />
            <line x1="354" y1="48" x2="354" y2="76" stroke="var(--ink-primary)" strokeWidth="1.7" />
            <circle cx="266" cy="76" r="2.5" fill="var(--ink-primary)" />
            <circle cx="354" cy="76" r="2.5" fill="var(--ink-primary)" />
            {/* N-MOSFET symbol */}
            <line x1="266" y1="76" x2="282" y2="76" stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1="338" y1="76" x2="354" y2="76" stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1="282" y1="76" x2="282" y2="100" stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1="338" y1="76" x2="338" y2="100" stroke="var(--ink-primary)" strokeWidth="2" />
            <path d="M 338 84 L 310 84 L 310 99" fill="none" stroke="var(--ink-primary)" strokeWidth="1.6" />
            <polygon points="306,93 314,93 310,100" fill="var(--ink-primary)" />
            <line x1="278" y1="100" x2="295" y2="100" stroke={dsgOn ? 'var(--trace-on)' : 'var(--trace-err)'} strokeWidth="2.6" />
            <line x1="302" y1="100" x2="318" y2="100" stroke={dsgOn ? 'var(--trace-on)' : 'var(--trace-err)'} strokeWidth="2.6" />
            <line x1="325" y1="100" x2="342" y2="100" stroke={dsgOn ? 'var(--trace-on)' : 'var(--trace-err)'} strokeWidth="2.6" />
            <line x1="282" y1="108" x2="338" y2="108" stroke="var(--ink-primary)" strokeWidth="2.1" />
            <line x1="310" y1="108" x2="310" y2="129" stroke={dsgOn ? 'var(--trace-on)' : 'var(--trace-err)'} strokeWidth="1.9" />
            <text x="275" y="94" textAnchor="end" fill="var(--ink-muted)" fontSize="9" fontWeight="700" fontFamily="var(--font-mono)">D</text>
            <text x="345" y="94" textAnchor="start" fill="var(--ink-muted)" fontSize="9" fontWeight="700" fontFamily="var(--font-mono)">S</text>
            <text x="317" y="126" textAnchor="start" fill="var(--ink-muted)" fontSize="9" fontWeight="700" fontFamily="var(--font-mono)">G</text>
            <rect x="258" y="129" width="104" height="20" rx="4" fill={dsgOn ? 'var(--trace-on-soft)' : 'var(--trace-err-soft)'} stroke={dsgOn ? 'var(--trace-on)' : 'var(--trace-err)'} strokeWidth="1.2" />
            <text x="310" y="142.5" textAnchor="middle" fill={dsgOn ? 'var(--trace-on)' : 'var(--trace-err)'} fontSize="9.5" fontWeight="700" fontFamily="var(--font-mono)">
              {dsgOn ? 'ON · Vg=10V' : 'OFF · Vg=0V'}
            </text>

            <text x="230" y="170" textAnchor="middle" fill="var(--ink-secondary)" fontSize="10.5">
              {bmsMode === 'normal'
                ? '雙顆導通：充電與放電皆走低阻溝道 RDS(on)，無體二極體壓降。'
                : bmsMode === 'ovp'
                  ? 'OVP 保護：CHG 關斷阻擋充電電流，但放電可經 CHG 體二極體單向釋放。'
                  : bmsMode === 'uvp'
                    ? 'UVP 保護：DSG 關斷阻擋放電電流，但充電器仍可經 DSG 體二極體回充喚醒。'
                    : 'SCP 全關斷：CHG 與 DSG 同時關斷，雙向體二極體互相對抗，充電與放電電流皆完全阻斷。'}
            </text>
          </svg>

          <div className="grid grid-cols-2 gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-2.5 font-mono-num text-xs">
            <div>
              <span className="text-[var(--ink-muted)]">放電方向 (+I, 0–2ms)：</span>
              <strong className={dsgOn ? 'text-[var(--trace-on)]' : 'text-[var(--trace-err)]'}>
                {bmsMode === 'normal'
                  ? `導通（雙向低阻 ${(rEqOhm * 2 * 1000).toFixed(2)} mΩ）`
                  : bmsMode === 'ovp'
                    ? '可放電（經 CHG 體二極體）'
                    : '阻斷（DSG OFF）'}
              </strong>
            </div>
            <div>
              <span className="text-[var(--ink-muted)]">充電方向 (-I, 2–4ms)：</span>
              <strong className={chgOn ? 'text-[var(--trace-accent)]' : 'text-[var(--trace-err)]'}>
                {bmsMode === 'normal'
                  ? `導通（雙向低阻 ${(rEqOhm * 2 * 1000).toFixed(2)} mΩ）`
                  : bmsMode === 'uvp'
                    ? '可回充（經 DSG 體二極體）'
                    : '阻斷（CHG OFF）'}
              </strong>
            </div>
          </div>
        </div>

        {/* Conduction & Switching Loss Calculator */}
        <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs space-y-3">
          <h2 className="text-[1.02rem] font-bold text-[var(--ink-primary)]">
            導通損耗 P<sub>cond</sub> = I²·R<sub>DS(on)</sub> 與切換損耗 P<sub>sw</sub> 計算器
          </h2>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <label className="block">
              <span className="mb-1 block text-xs text-[var(--ink-secondary)]">負載電流 I (A)</span>
              <input type="number" step="any" min="0.1" value={iload} onChange={(e) => setIload(Number(e.target.value) || 0.1)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 font-mono-num text-sm" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-[var(--ink-secondary)]">單顆 RDS(on) (mΩ)</span>
              <input type="number" step="any" min="0.5" value={rdsMohm} onChange={(e) => setRdsMohm(Number(e.target.value) || 1)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 font-mono-num text-sm" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-[var(--ink-secondary)]">並聯顆數 N</span>
              <input type="number" step="1" min="1" max="16" value={nPar} onChange={(e) => setNPar(Number(e.target.value) || 1)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 font-mono-num text-sm" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-[var(--ink-secondary)]">匯流排 Vds (V)</span>
              <input type="number" step="any" min="1" value={vds} onChange={(e) => setVds(Number(e.target.value) || 1)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 font-mono-num text-sm" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-[var(--ink-secondary)]">切換時間 tr+tf (ns)</span>
              <input type="number" step="any" min="1" value={tSwNs} onChange={(e) => setTSwNs(Number(e.target.value) || 1)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 font-mono-num text-sm" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-[var(--ink-secondary)]">開關頻率 fsw (kHz)</span>
              <input type="number" step="any" min="0" value={fswKhz} onChange={(e) => setFswKhz(Number(e.target.value) || 0)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 font-mono-num text-sm" />
            </label>
          </div>

          <div className="space-y-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5 font-mono-num text-sm">
            <div>
              等效導通電阻 R<sub>eq</sub> = <strong>{(rEqOhm * 1000).toFixed(2)} mΩ</strong> · 總導通損耗 P<sub>cond</sub> ={' '}
              <strong className="text-[var(--trace-accent)]">{pCondTotal.toFixed(2)} W</strong>（單顆 {pCondEach.toFixed(2)} W）
            </div>
            <div>
              切換損耗 P<sub>sw</sub> = <strong className="text-[var(--trace-off)]">{pSwTotal.toFixed(2)} W</strong> · 合計總功耗 ={' '}
              <strong className="text-[var(--trace-err)]">{pTotal.toFixed(2)} W</strong>
            </div>
            <div className="text-xs text-[var(--ink-secondary)]">
              觀念提醒：MOSFET 當開關用時工作在<strong>線性區（歐姆區）</strong>，放大器才工作在飽和區！
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
            {(
              [
                { id: 'bms', label: 'BMS 背對背 MOSFET 雙向保護模擬' },
                { id: 'switch', label: '單顆 N-MOSFET 導通損耗掃描' },
              ] as Array<{ id: MosfetSimMode; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSimMode(opt.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  simMode === opt.id
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {simMode === 'bms' && (
            <span className="font-mono-num text-xs text-[var(--ink-muted)]">
              +I(VSENSE) = 放電方向（0–2ms） · -I(VSENSE) = 充電方向（2–4ms）
            </span>
          )}
        </div>

        <ChapterSpicePanel
          chapterId="mosfet"
          params={{ simMode, bmsMode, vin: vds, iload, rdsMohm: rdsMohm / safeN }}
          onOpenInLab={onOpenInLab}
        />
      </div>
    </div>
  );
};
