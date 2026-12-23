import React, { useState } from 'react';
import { ChapterSpicePanel } from '../components/ChapterSpicePanel';

interface ChapterProps {
  onOpenInLab: (netlist: string, title: string) => void;
}

export const ChapterBuck: React.FC<ChapterProps> = ({ onOpenInLab }) => {
  const [topology, setTopology] = useState<'async' | 'sync'>('sync');
  const [phase, setPhase] = useState<'on' | 'off' | 'hotloop'>('on');
  const [vin, setVin] = useState(48);
  const [dutyPct, setDutyPct] = useState(25);
  const [lUh, setLUh] = useState(22);
  const [fswKhz, setFswKhz] = useState(200);
  const [iout, setIout] = useState(2.0);

  const d = Math.min(0.95, Math.max(0.05, dutyPct / 100));
  const vout = vin * d;
  const fsw = Math.max(10, fswKhz) * 1e3;
  const lH = Math.max(1, lUh) * 1e-6;
  const deltaIl = ((vin - vout) * d) / (lH * fsw);
  const iPeak = iout + deltaIl / 2;
  const iValley = iout - deltaIl / 2;
  const isDcm = iValley < 0;

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Interactive Buck Schematic + Hot Loop */}
        <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[1.02rem] font-bold text-[var(--ink-primary)]">
              Buck 拓撲與電流路徑（含 PCB 高 di/dt 熱迴路）
            </h2>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setTopology('async')}
                className={`rounded-md border px-2 py-1 text-xs font-semibold ${topology === 'async' ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]' : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)]'}`}
              >
                非同步 (二極體)
              </button>
              <button
                type="button"
                onClick={() => setTopology('sync')}
                className={`rounded-md border px-2 py-1 text-xs font-semibold ${topology === 'sync' ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]' : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)]'}`}
              >
                同步整流 (雙 MOS)
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'on', label: 'Switch ON（儲能）' },
                { id: 'off', label: 'Switch OFF（續流）' },
                { id: 'hotloop', label: 'PCB 熱迴路 ΔI' },
              ] as Array<{ id: 'on' | 'off' | 'hotloop'; label: string }>
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPhase(p.id)}
                className={`rounded-md border px-2.5 py-1 text-xs font-medium ${phase === p.id ? 'border-[var(--trace-on)] bg-[var(--trace-on-soft)] text-[var(--trace-on)]' : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)]'}`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <svg viewBox="0 0 460 185" className="h-auto w-full" role="img" aria-label="Buck 降壓轉換器電流路徑與熱迴路圖">
            {/* Hot loop highlight */}
            {phase === 'hotloop' && (
              <rect
                x="44"
                y="34"
                width="174"
                height="122"
                rx="10"
                fill="var(--trace-err-soft)"
                stroke="var(--trace-err)"
                strokeWidth="2"
                strokeDasharray="6 4"
              />
            )}

            {/* Input cap / Vin */}
            <rect x="26" y="64" width="38" height="60" rx="6" fill="var(--bg-subtle)" stroke="var(--ink-primary)" strokeWidth="2" />
            <text x="45" y="92" textAnchor="middle" fill="var(--ink-primary)" fontSize="11" fontWeight="700" fontFamily="var(--font-mono)">Vin</text>
            <text x="45" y="108" textAnchor="middle" fill="var(--ink-muted)" fontSize="9.5">Cin</text>

            {/* High-side Switch Q1 */}
            <line x1="64" y1="68" x2="112" y2="68" stroke={phase === 'on' ? 'var(--trace-on)' : 'var(--ink-primary)'} strokeWidth={phase === 'on' ? 3 : 2} />
            <rect
              x="112"
              y="52"
              width="66"
              height="32"
              rx="6"
              fill={phase === 'on' ? 'var(--trace-on-soft)' : 'var(--bg-subtle)'}
              stroke={phase === 'on' ? 'var(--trace-on)' : 'var(--ink-primary)'}
              strokeWidth="2"
            />
            <text x="145" y="72" textAnchor="middle" fill="var(--ink-primary)" fontSize="11" fontWeight="700">HS Q1</text>

            {/* SW node */}
            <line x1="178" y1="68" x2="242" y2="68" stroke={phase !== 'hotloop' ? 'var(--trace-accent)' : 'var(--ink-primary)'} strokeWidth="2.4" />
            <circle cx="204" cy="68" r="3.5" fill="var(--trace-accent)" />
            <text x="204" y="54" textAnchor="middle" fill="var(--trace-accent)" fontSize="10.5" fontWeight="700" fontFamily="var(--font-mono)">SW</text>

            {/* Low-side Diode / Sync Q2 */}
            <line x1="204" y1="68" x2="204" y2="92" stroke={phase === 'off' ? 'var(--trace-off)' : 'var(--ink-primary)'} strokeWidth={phase === 'off' ? 3 : 2} />
            <rect
              x="174"
              y="92"
              width="60"
              height="36"
              rx="6"
              fill={phase === 'off' ? 'var(--trace-off-soft)' : 'var(--bg-subtle)'}
              stroke={phase === 'off' ? 'var(--trace-off)' : 'var(--ink-primary)'}
              strokeWidth="2"
            />
            <text x="204" y="114" textAnchor="middle" fill="var(--ink-primary)" fontSize="10.5" fontWeight="700">
              {topology === 'sync' ? 'LS Q2' : 'Diode D'}
            </text>
            <line x1="204" y1="128" x2="204" y2="148" stroke={phase === 'off' ? 'var(--trace-off)' : 'var(--ink-primary)'} strokeWidth={phase === 'off' ? 3 : 2} />

            {/* Inductor L */}
            <rect x="242" y="54" width="64" height="28" rx="6" fill="var(--accent-soft)" stroke="var(--trace-accent)" strokeWidth="2" />
            <text x="274" y="72" textAnchor="middle" fill="var(--trace-accent)" fontSize="11.5" fontWeight="700" fontFamily="var(--font-mono)">L ({lUh}µH)</text>
            <line x1="306" y1="68" x2="412" y2="68" stroke="var(--trace-accent)" strokeWidth="2.4" />

            {/* Cout + Rload */}
            <line x1="344" y1="68" x2="344" y2="96" stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1="330" y1="96" x2="358" y2="96" stroke="var(--ink-primary)" strokeWidth="2.5" />
            <line x1="330" y1="106" x2="358" y2="106" stroke="var(--ink-primary)" strokeWidth="2.5" />
            <line x1="344" y1="106" x2="344" y2="148" stroke="var(--ink-primary)" strokeWidth="2" />
            <text x="344" y="124" textAnchor="middle" fill="var(--ink-muted)" fontSize="9.5" fontFamily="var(--font-mono)">Cout</text>

            <rect x="388" y="84" width="48" height="44" rx="6" fill="var(--bg-subtle)" stroke="var(--ink-primary)" strokeWidth="2" />
            <text x="412" y="109" textAnchor="middle" fill="var(--ink-primary)" fontSize="10.5" fontWeight="700">Load</text>
            <line x1="412" y1="68" x2="412" y2="84" stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1="412" y1="128" x2="412" y2="148" stroke="var(--ink-primary)" strokeWidth="2" />

            {/* Ground rail */}
            <line x1="45" y1="124" x2="45" y2="148" stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1="45" y1="148" x2="412" y2="148" stroke="var(--ink-primary)" strokeWidth="2" />

            <text x="230" y="174" textAnchor="middle" fill="var(--ink-secondary)" fontSize="11">
              {phase === 'on'
                ? 'TON 儲能：電流由 Vin → Q1 → L → Load，電感電流線性斜率上升 (Vin−Vout)/L。'
                : phase === 'off'
                  ? `TOFF 續流：Q1 截止，${topology === 'sync' ? 'LS Q2 同步導通降低壓降損耗（須保留 Dead Time 防直通）' : '續流二極體導通，產生 VF·Iout 損耗'}。`
                  : 'PCB 熱迴路：Cin → Q1 → LS(Q2/D) 承受最劇烈 di/dt 脈衝，佈線面積必須極小化！'}
            </text>
          </svg>
        </div>

        {/* CCM / DCM Interactive Calculator */}
        <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[1.02rem] font-bold text-[var(--ink-primary)]">
              電感伏秒平衡與 CCM / DCM 狀態驗算
            </h2>
            <span className={`font-mono-num text-xs font-bold ${isDcm ? 'text-[var(--trace-off)]' : 'text-[var(--trace-on)]'}`}>
              {isDcm ? 'DCM 輕載不連續模式' : 'CCM 連續導通模式'}
            </span>
          </div>

          <div className="formula-block text-xs">
            <span>(V<sub>in</sub> − V<sub>out</sub>)·D = V<sub>out</sub>·(1 − D) ⇒</span>
            <strong className="text-[var(--trace-accent)]">V<sub>out</sub> = D · V<sub>in</sub></strong>
            <span>·</span>
            <span>ΔI<sub>L</sub> = (V<sub>in</sub> − V<sub>out</sub>)·D / (L·f<sub>sw</sub>)</span>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <label className="block">
              <span className="mb-1 block text-xs text-[var(--ink-secondary)]">Vin (V)</span>
              <input type="number" step="any" min="3" value={vin} onChange={(e) => setVin(Number(e.target.value) || 5)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 font-mono-num text-sm" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-[var(--ink-secondary)]">Duty D (%)</span>
              <input type="number" step="1" min="5" max="95" value={dutyPct} onChange={(e) => setDutyPct(Number(e.target.value) || 10)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 font-mono-num text-sm" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-[var(--ink-secondary)]">電感 L (µH)</span>
              <input type="number" step="any" min="1" value={lUh} onChange={(e) => setLUh(Number(e.target.value) || 1)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 font-mono-num text-sm" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-[var(--ink-secondary)]">頻率 fsw (kHz)</span>
              <input type="number" step="10" min="10" value={fswKhz} onChange={(e) => setFswKhz(Number(e.target.value) || 50)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 font-mono-num text-sm" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-[var(--ink-secondary)]">負載 Iout (A)</span>
              <input type="number" step="0.1" min="0.05" value={iout} onChange={(e) => setIout(Number(e.target.value) || 0.1)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 font-mono-num text-sm" />
            </label>
          </div>

          <div className="space-y-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5 font-mono-num text-sm">
            <div>
              理想輸出 V<sub>out</sub> = <strong className="text-[var(--trace-accent)]">{vout.toFixed(2)} V</strong> · 峰對峰電感漣波 ΔI<sub>L</sub> ={' '}
              <strong>{deltaIl.toFixed(2)} A</strong>
            </div>
            <div>
              峰值 I<sub>L,pk</sub> = <strong>{iPeak.toFixed(2)} A</strong> · 谷值 I<sub>L,val</sub> ={' '}
              <strong className={isDcm ? 'text-[var(--trace-off)]' : 'text-[var(--trace-on)]'}>
                {Math.max(0, iValley).toFixed(2)} A
              </strong>
              （臨界電流 I<sub>crit</sub> = {(deltaIl / 2).toFixed(2)} A）
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-xs text-[var(--ink-secondary)]">
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-2.5">
              <strong className="block text-[var(--ink-primary)]">電壓模式 (VM)</strong>
              抗雜訊強，但需 Type-III 補償應對雙極點。
            </div>
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-2.5">
              <strong className="block text-[var(--ink-primary)]">電流模式 (CM)</strong>
              逐週期限流、動態快，D&gt;50% 須加斜率補償。
            </div>
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-2.5">
              <strong className="block text-[var(--ink-primary)]">滯回 / COT</strong>
              無補償迴路、暫態極速，需足夠輸出電容 ESR。
            </div>
          </div>
        </div>
      </div>

      <ChapterSpicePanel
        chapterId="buck"
        params={{ vin, vout, fswKhz, lUh, cUf: 47, iload: iout }}
        onOpenInLab={onOpenInLab}
      />
    </div>
  );
};
