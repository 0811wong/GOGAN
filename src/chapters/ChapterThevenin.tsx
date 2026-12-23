import React, { useState } from 'react';
import { ChapterSpicePanel } from '../components/ChapterSpicePanel';

interface ChapterProps {
  onOpenInLab: (netlist: string, title: string) => void;
}

export const ChapterThevenin: React.FC<ChapterProps> = ({ onOpenInLab }) => {
  const [vs, setVs] = useState(12);
  const [r1, setR1] = useState(10);
  const [r2, setR2] = useState(10);
  const [rl, setRl] = useState(10);

  const safeR1 = Math.max(0.01, r1);
  const safeR2 = Math.max(0.01, r2);
  const safeRl = Math.max(0.01, rl);

  const vth = vs * (safeR2 / (safeR1 + safeR2));
  const rth = (safeR1 * safeR2) / (safeR1 + safeR2);
  const vout = vth * (safeRl / (rth + safeRl));
  const dropPct = vth > 0 ? ((vth - vout) / vth) * 100 : 0;
  const iLoadMa = vout / safeRl; // V / kOhm = mA
  const pLoadMw = vout * iLoadMa;
  const pMaxMw = (vth * vth) / (4 * rth);

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[1.02rem] font-bold text-[var(--ink-primary)]">
              戴維寧等效（Thevenin Equivalent）三步驟圖解
            </h2>
            <span className="font-mono-num text-xs text-[var(--ink-muted)]">電壓源短路・電流源開路</span>
          </div>

          <svg viewBox="0 0 460 175" className="h-auto w-full" role="img" aria-label="分壓電路轉換為戴維寧等效電路圖">
            {/* Left original divider */}
            <text x="95" y="20" textAnchor="middle" fill="var(--ink-secondary)" fontSize="11.5" fontWeight="700">原始分壓 + 負載</text>
            <circle cx="44" cy="94" r="15" fill="var(--bg-subtle)" stroke="var(--ink-primary)" strokeWidth="2" />
            <text x="44" y="98" textAnchor="middle" fill="var(--ink-primary)" fontSize="11" fontWeight="700" fontFamily="var(--font-mono)">Vs</text>
            <polyline points="44,79 44,44 74,44" fill="none" stroke="var(--ink-primary)" strokeWidth="2" />
            <rect x="74" y="36" width="42" height="16" rx="2" fill="var(--bg-surface)" stroke="var(--ink-primary)" strokeWidth="2" />
            <text x="95" y="31" textAnchor="middle" fill="var(--ink-primary)" fontSize="10.5" fontFamily="var(--font-mono)">R1</text>
            <line x1="116" y1="44" x2="180" y2="44" stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1="138" y1="44" x2="138" y2="72" stroke="var(--ink-primary)" strokeWidth="2" />
            <rect x="130" y="72" width="16" height="44" rx="2" fill="var(--bg-surface)" stroke="var(--ink-primary)" strokeWidth="2" />
            <text x="122" y="98" textAnchor="end" fill="var(--ink-primary)" fontSize="10.5" fontFamily="var(--font-mono)">R2</text>
            <line x1="138" y1="116" x2="138" y2="144" stroke="var(--ink-primary)" strokeWidth="2" />
            {/* RL */}
            <line x1="180" y1="44" x2="180" y2="72" stroke="var(--trace-off)" strokeWidth="2" />
            <rect x="172" y="72" width="16" height="44" rx="2" fill="var(--bg-surface)" stroke="var(--trace-off)" strokeWidth="2" />
            <text x="195" y="98" fill="var(--trace-off)" fontSize="10.5" fontWeight="700" fontFamily="var(--font-mono)">RL</text>
            <line x1="180" y1="116" x2="180" y2="144" stroke="var(--trace-off)" strokeWidth="2" />
            <polyline points="44,109 44,144 180,144" fill="none" stroke="var(--ink-primary)" strokeWidth="2" />

            {/* Arrow */}
            <text x="235" y="98" textAnchor="middle" fill="var(--trace-accent)" fontSize="22" fontWeight="700">⇒</text>

            {/* Right Thevenin */}
            <text x="358" y="20" textAnchor="middle" fill="var(--trace-accent)" fontSize="11.5" fontWeight="700">戴維寧等效模型</text>
            <circle cx="294" cy="94" r="16" fill="var(--accent-soft)" stroke="var(--trace-accent)" strokeWidth="2" />
            <text x="294" y="98" textAnchor="middle" fill="var(--trace-accent)" fontSize="10.5" fontWeight="700" fontFamily="var(--font-mono)">Vth</text>
            <polyline points="294,78 294,44 330,44" fill="none" stroke="var(--ink-primary)" strokeWidth="2" />
            <rect x="330" y="36" width="46" height="16" rx="2" fill="var(--bg-surface)" stroke="var(--trace-accent)" strokeWidth="2" />
            <text x="353" y="31" textAnchor="middle" fill="var(--trace-accent)" fontSize="10.5" fontWeight="700" fontFamily="var(--font-mono)">Rth</text>
            <line x1="376" y1="44" x2="416" y2="44" stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1="416" y1="44" x2="416" y2="72" stroke="var(--trace-off)" strokeWidth="2" />
            <rect x="408" y="72" width="16" height="44" rx="2" fill="var(--bg-surface)" stroke="var(--trace-off)" strokeWidth="2" />
            <text x="431" y="98" fill="var(--trace-off)" fontSize="10.5" fontWeight="700" fontFamily="var(--font-mono)">RL</text>
            <line x1="416" y1="116" x2="416" y2="144" stroke="var(--trace-off)" strokeWidth="2" />
            <polyline points="294,110 294,144 416,144" fill="none" stroke="var(--ink-primary)" strokeWidth="2" />
          </svg>

          <div className="formula-block text-xs">
            <span>V<sub>th</sub> = V<sub>s</sub> · R<sub>2</sub> / (R<sub>1</sub> + R<sub>2</sub>)</span>
            <span>·</span>
            <span>R<sub>th</sub> = R<sub>1</sub> ∥ R<sub>2</sub></span>
            <span>·</span>
            <strong className="text-[var(--trace-accent)]">V<sub>out</sub> = V<sub>th</sub> · R<sub>L</sub> / (R<sub>th</sub> + R<sub>L</sub>)</strong>
          </div>
        </div>

        <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[1.02rem] font-bold text-[var(--ink-primary)]">
              戴維寧＆負載效應（Loading Effect）計算器
            </h2>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => { setVs(12); setR1(10); setR2(10); setRl(10); }}
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--accent)]"
              >
                12V 嚴重拉降
              </button>
              <button
                type="button"
                onClick={() => { setVs(3.3); setR1(100); setR2(100); setRl(50); }}
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--accent)]"
              >
                ADC 取樣陷阱
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 mb-4">
            <label className="block">
              <span className="mb-1 block text-xs text-[var(--ink-secondary)]">電源 Vs (V)</span>
              <input
                type="number"
                step="any"
                value={vs}
                onChange={(e) => setVs(Number(e.target.value) || 0)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 font-mono-num text-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-[var(--ink-secondary)]">R1 (kΩ)</span>
              <input
                type="number"
                step="any"
                min="0.01"
                value={r1}
                onChange={(e) => setR1(Number(e.target.value) || 0.01)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 font-mono-num text-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-[var(--ink-secondary)]">R2 (kΩ)</span>
              <input
                type="number"
                step="any"
                min="0.01"
                value={r2}
                onChange={(e) => setR2(Number(e.target.value) || 0.01)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 font-mono-num text-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-[var(--ink-secondary)]">負載 RL (kΩ)</span>
              <input
                type="number"
                step="any"
                min="0.01"
                value={rl}
                onChange={(e) => setRl(Number(e.target.value) || 0.01)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 font-mono-num text-sm"
              />
            </label>
          </div>

          <div className="space-y-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5 font-mono-num text-sm">
            <div>
              空載開路電壓 V<sub>th</sub> = <strong>{vth.toFixed(3)} V</strong> · 等效內阻 R<sub>th</sub> ={' '}
              <strong>{rth.toFixed(2)} kΩ</strong>
            </div>
            <div>
              接上 R<sub>L</sub> 後實測電壓 V<sub>out</sub> ={' '}
              <strong className="text-[var(--trace-accent)]">{vout.toFixed(3)} V</strong>（壓降{' '}
              <strong className={dropPct > 10 ? 'text-[var(--trace-err)]' : 'text-[var(--trace-on)]'}>
                −{dropPct.toFixed(1)}%
              </strong>
              ）
            </div>
            <div className="text-xs text-[var(--ink-secondary)]">
              負載電流 {iLoadMa.toFixed(3)} mA · 負載功率 {pLoadMw.toFixed(3)} mW（最大功率轉移上限 {pMaxMw.toFixed(3)} mW @ RL = Rth）
            </div>
          </div>

          <p className="mt-3 text-xs text-[var(--ink-secondary)]">
            實務準則：若欲使分壓誤差小於 1%，須確保 <strong>R<sub>L</sub> ≥ 100 · R<sub>th</sub></strong>，或在 ADC 前級加入 OPA 電壓隨耦器隔離。
          </p>
        </div>
      </div>

      <ChapterSpicePanel
        chapterId="thevenin"
        params={{ vs, r1, r2, rl }}
        onOpenInLab={onOpenInLab}
      />
    </div>
  );
};
