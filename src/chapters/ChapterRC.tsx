import React, { useState } from 'react';
import { ChapterSpicePanel } from '../components/ChapterSpicePanel';

interface ChapterProps {
  onOpenInLab: (netlist: string, title: string) => void;
}

export const ChapterRC: React.FC<ChapterProps> = ({ onOpenInLab }) => {
  const [rKohm, setRKohm] = useState(10);
  const [cUf, setCUf] = useState(10);
  const [freqHz, setFreqHz] = useState(60);

  const rOhm = Math.max(1e-3, rKohm) * 1e3;
  const cF = Math.max(1e-9, cUf) * 1e-6;
  const tauMs = rOhm * cF * 1e3;
  const fc = 1 / (2 * Math.PI * rOhm * cF);
  const ratio = Math.max(1e-6, freqHz) / fc;
  const gain = 1 / Math.sqrt(1 + ratio * ratio);
  const db = 20 * Math.log10(gain);
  const rejectPct = (1 - gain) * 100;
  const phaseDeg = -(Math.atan(ratio) * 180) / Math.PI;

  // Dynamic Bode plot coordinate for operating point (x spans log10(f/fc) from -1.4 to +1.6)
  const logRel = Math.max(-1.35, Math.min(1.55, Math.log10(ratio)));
  const xOp = 60 + ((logRel + 1.4) / 3.0) * 380;
  const yOp = 36 + Math.min(126, Math.max(0, (-db / 36) * 126));

  // Smooth theoretical curve polyline
  const curvePts = Array.from({ length: 61 }, (_, i) => {
    const lr = -1.4 + (i / 60) * 3.0;
    const fRel = Math.pow(10, lr);
    const dbPt = -10 * Math.log10(1 + fRel * fRel);
    const x = 60 + (i / 60) * 380;
    const y = 36 + Math.min(126, (-dbPt / 36) * 126);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');

  const xFc = 60 + (1.4 / 3.0) * 380;
  const y3dB = 36 + (3.01 / 36) * 126;

  return (
    <div className="space-y-5">
      {/* Row 1: Standard Schematic & Interactive Bode Plot */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[1.02rem] font-bold text-[var(--ink-primary)]">
              標準畫法：低通（LPF）vs 高通（HPF）
            </h2>
            <span className="font-mono-num text-xs text-[var(--ink-muted)]">口訣：電容通高阻低</span>
          </div>

          <svg viewBox="0 0 460 195" className="h-auto w-full" role="img" aria-label="低通與高通 RC 濾波器標準電路圖">
            {/* Divider */}
            <line x1="230" y1="14" x2="230" y2="182" stroke="var(--border-subtle)" strokeDasharray="4 4" />

            {/* LPF Left */}
            <text x="115" y="24" textAnchor="middle" fill="var(--trace-accent)" fontSize="12" fontWeight="700">
              一階低通濾波器 (LPF)
            </text>
            <text x="20" y="70" fill="var(--ink-primary)" fontSize="12" fontWeight="600" fontFamily="var(--font-mono)">Vin</text>
            <circle cx="46" cy="66" r="3.5" fill="none" stroke="var(--ink-primary)" strokeWidth="1.8" />
            <line x1="50" y1="66" x2="78" y2="66" stroke="var(--ink-primary)" strokeWidth="2" />
            <rect x="78" y="57" width="48" height="18" rx="2" fill="var(--bg-surface)" stroke="var(--ink-primary)" strokeWidth="2" />
            <text x="102" y="49" textAnchor="middle" fill="var(--ink-primary)" fontSize="12" fontWeight="700" fontFamily="var(--font-mono)">R</text>
            <line x1="126" y1="66" x2="186" y2="66" stroke="var(--ink-primary)" strokeWidth="2" />
            <circle cx="154" cy="66" r="3" fill="var(--ink-primary)" />
            <circle cx="190" cy="66" r="3.5" fill="none" stroke="var(--ink-primary)" strokeWidth="1.8" />
            <text x="197" y="70" fill="var(--ink-primary)" fontSize="12" fontWeight="600" fontFamily="var(--font-mono)">Vout</text>
            {/* Cap to ground */}
            <line x1="154" y1="66" x2="154" y2="102" stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1="140" y1="102" x2="168" y2="102" stroke="var(--ink-primary)" strokeWidth="2.4" />
            <line x1="140" y1="112" x2="168" y2="112" stroke="var(--ink-primary)" strokeWidth="2.4" />
            <text x="176" y="111" fill="var(--ink-primary)" fontSize="12" fontWeight="700" fontFamily="var(--font-mono)">C</text>
            <line x1="154" y1="112" x2="154" y2="140" stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1="142" y1="140" x2="166" y2="140" stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1="146" y1="145" x2="162" y2="145" stroke="var(--ink-primary)" strokeWidth="1.6" />
            <line x1="150" y1="150" x2="158" y2="150" stroke="var(--ink-primary)" strokeWidth="1.4" />
            <text x="115" y="176" textAnchor="middle" fill="var(--ink-muted)" fontSize="11">
              高頻被 C 旁路到地 → 保留低頻
            </text>

            {/* HPF Right */}
            <text x="345" y="24" textAnchor="middle" fill="var(--trace-off)" fontSize="12" fontWeight="700">
              一階高通濾波器 (HPF)
            </text>
            <text x="248" y="70" fill="var(--ink-primary)" fontSize="12" fontWeight="600" fontFamily="var(--font-mono)">Vin</text>
            <circle cx="274" cy="66" r="3.5" fill="none" stroke="var(--ink-primary)" strokeWidth="1.8" />
            <line x1="278" y1="66" x2="314" y2="66" stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1="314" y1="53" x2="314" y2="79" stroke="var(--ink-primary)" strokeWidth="2.4" />
            <line x1="324" y1="53" x2="324" y2="79" stroke="var(--ink-primary)" strokeWidth="2.4" />
            <text x="319" y="45" textAnchor="middle" fill="var(--ink-primary)" fontSize="12" fontWeight="700" fontFamily="var(--font-mono)">C</text>
            <line x1="324" y1="66" x2="412" y2="66" stroke="var(--ink-primary)" strokeWidth="2" />
            <circle cx="378" cy="66" r="3" fill="var(--ink-primary)" />
            <circle cx="416" cy="66" r="3.5" fill="none" stroke="var(--ink-primary)" strokeWidth="1.8" />
            <text x="423" y="70" fill="var(--ink-primary)" fontSize="12" fontWeight="600" fontFamily="var(--font-mono)">Vout</text>
            {/* Res to ground */}
            <line x1="378" y1="66" x2="378" y2="86" stroke="var(--ink-primary)" strokeWidth="2" />
            <rect x="369" y="86" width="18" height="44" rx="2" fill="var(--bg-surface)" stroke="var(--ink-primary)" strokeWidth="2" />
            <text x="396" y="112" fill="var(--ink-primary)" fontSize="12" fontWeight="700" fontFamily="var(--font-mono)">R</text>
            <line x1="378" y1="130" x2="378" y2="144" stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1="366" y1="144" x2="390" y2="144" stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1="370" y1="149" x2="386" y2="149" stroke="var(--ink-primary)" strokeWidth="1.6" />
            <line x1="374" y1="154" x2="382" y2="154" stroke="var(--ink-primary)" strokeWidth="1.4" />
            <text x="345" y="176" textAnchor="middle" fill="var(--ink-muted)" fontSize="11">
              直流被 C 阻隔 → 保留高頻（AC 耦合）
            </text>
          </svg>
        </div>

        <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[1.02rem] font-bold text-[var(--ink-primary)]">
              低通波德圖（Bode Plot）與即時工作點
            </h2>
            <span className="font-mono-num text-xs text-[var(--ink-muted)]">-3 dB = 0.707 倍振幅</span>
          </div>

          <svg viewBox="0 0 470 195" className="h-auto w-full" role="img" aria-label="一階低通濾波器波德圖與即時工作點">
            {/* Axes */}
            <line x1="60" y1="22" x2="60" y2="164" stroke="var(--ink-primary)" strokeWidth="1.5" />
            <line x1="60" y1="164" x2="452" y2="164" stroke="var(--ink-primary)" strokeWidth="1.5" />
            {/* 0 dB & -20 dB guides */}
            <line x1="60" y1="36" x2="440" y2="36" stroke="var(--border-subtle)" strokeDasharray="3 3" />
            <text x="54" y="39" textAnchor="end" fill="var(--ink-muted)" fontSize="10" fontFamily="var(--font-mono)">0 dB</text>
            <text x="54" y={y3dB + 4} textAnchor="end" fill="var(--trace-accent)" fontSize="10" fontWeight="700" fontFamily="var(--font-mono)">-3 dB</text>
            <line x1="60" y1={36 + (20 / 36) * 126} x2="440" y2={36 + (20 / 36) * 126} stroke="var(--border-subtle)" strokeDasharray="3 3" />
            <text x="54" y={36 + (20 / 36) * 126 + 4} textAnchor="end" fill="var(--ink-muted)" fontSize="10" fontFamily="var(--font-mono)">-20 dB</text>

            {/* Asymptotes */}
            <line x1="60" y1="36" x2={xFc} y2="36" stroke="var(--border-strong)" strokeWidth="1.4" strokeDasharray="4 4" />
            <line x1={xFc} y1="36" x2={xFc + (1.6 / 3.0) * 380} y2={36 + (32 / 36) * 126} stroke="var(--border-strong)" strokeWidth="1.4" strokeDasharray="4 4" />
            <line x1={xFc} y1={y3dB} x2={xFc} y2="164" stroke="var(--trace-accent)" strokeDasharray="3 3" />

            {/* Smooth gain curve */}
            <polyline fill="none" stroke="var(--trace-accent)" strokeWidth="2.4" points={curvePts} />

            {/* Cutoff dot */}
            <circle cx={xFc} cy={y3dB} r="4.5" fill="var(--trace-accent)" />
            <text x={xFc + 8} y={y3dB - 6} fill="var(--trace-accent)" fontSize="10.5" fontWeight="700" fontFamily="var(--font-mono)">
              (-3 dB, -45°)
            </text>

            {/* Passband & Roll-off annotations */}
            <text x="122" y="28" textAnchor="middle" fill="var(--trace-on)" fontSize="11" fontWeight="700">通帶 Passband</text>
            <text x="394" y="68" textAnchor="middle" fill="var(--trace-off)" fontSize="11" fontWeight="700">-20 dB/dec</text>
            <text x="394" y="82" textAnchor="middle" fill="var(--ink-muted)" fontSize="10">頻率 ×10，振幅 ÷10</text>

            {/* Operating point dot */}
            <circle cx={xOp} cy={yOp} r="5.5" fill="var(--trace-on)" stroke="var(--bg-surface)" strokeWidth="2" />
            <text
              x={Math.min(395, Math.max(105, xOp - 10))}
              y={Math.max(48, yOp - 10)}
              textAnchor="end"
              fill="var(--trace-on)"
              fontSize="11"
              fontWeight="700"
              fontFamily="var(--font-mono)"
            >
              工作點 {db.toFixed(1)} dB
            </text>

            {/* X-axis ticks */}
            <text x={60 + (0.4 / 3.0) * 380} y="182" textAnchor="middle" fill="var(--ink-muted)" fontSize="10" fontFamily="var(--font-mono)">0.1 fc</text>
            <text x={xFc} y="182" textAnchor="middle" fill="var(--trace-accent)" fontSize="11" fontWeight="700" fontFamily="var(--font-mono)">fc</text>
            <text x={60 + (2.4 / 3.0) * 380} y="182" textAnchor="middle" fill="var(--ink-muted)" fontSize="10" fontFamily="var(--font-mono)">10 fc</text>
            <text x="444" y="182" textAnchor="end" fill="var(--ink-muted)" fontSize="10" fontFamily="var(--font-mono)">log f</text>
          </svg>
        </div>
      </div>

      {/* Row 2: Derivation & Interactive Calculator */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs space-y-3 text-sm text-[var(--ink-primary)]">
          <h2 className="text-[1.02rem] font-bold">推導步驟（複數分壓 4 行完整版）</h2>
          <p className="text-[var(--ink-secondary)]">
            <strong className="text-[var(--ink-primary)]">Step 1 寫複數分壓：</strong>電容阻抗{' '}
            <code className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono-num text-xs border border-[var(--border-subtle)]">
              Z<sub>C</sub> = 1 / (jωC)
            </code>
            ，轉移函數為：
          </p>
          <div className="formula-block">
            <span>H(jω) =</span>
            <span className="frac">
              <span>V<sub>out</sub></span>
              <span>V<sub>in</sub></span>
            </span>
            <span>=</span>
            <span className="frac">
              <span>1 / (jωC)</span>
              <span>R + 1 / (jωC)</span>
            </span>
            <span>=</span>
            <span className="frac">
              <span>1</span>
              <span>1 + jωRC</span>
            </span>
          </div>
          <p className="text-[var(--ink-secondary)]">
            <strong className="text-[var(--ink-primary)]">Step 2 取振幅比：</strong>{' '}
            <code className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono-num text-xs border border-[var(--border-subtle)]">
              |H(f)| = 1 / √(1 + (2πfRC)²)
            </code>
          </p>
          <p className="text-[var(--ink-secondary)]">
            <strong className="text-[var(--ink-primary)]">Step 3 令截止點振幅降為 1/√2（功率減半 = -3 dB）：</strong>
          </p>
          <div className="formula-block">
            <span>2π f<sub>c</sub> R C = 1 ⇒</span>
            <strong className="text-[var(--trace-accent)]">
              f<sub>c</sub> ={' '}
              <span className="frac">
                <span>1</span>
                <span>2π R C</span>
              </span>
            </strong>
            <span className="text-xs text-[var(--ink-secondary)]">(心算：1 / 2π ≈ <strong>0.159</strong>)</span>
          </div>
          <p className="text-[var(--ink-secondary)]">
            <strong className="text-[var(--ink-primary)]">相位角：</strong>{' '}
            <code className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono-num text-xs border border-[var(--border-subtle)]">
              φ = −tan⁻¹(f / f<sub>c</sub>)
            </code>
            ，在 f = f<sub>c</sub> 處相移 <strong>−45°</strong>，遠高於 f<sub>c</sub> 趨近 −90°。
          </p>
        </div>

        <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[1.02rem] font-bold text-[var(--ink-primary)]">RC 濾波互動驗算器</h2>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => { setRKohm(10); setCUf(10); setFreqHz(60); }}
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
              >
                論文 60Hz
              </button>
              <button
                type="button"
                onClick={() => { setRKohm(1); setCUf(0.1); setFreqHz(10000); }}
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
              >
                1k + 0.1µF
              </button>
              <button
                type="button"
                onClick={() => { setRKohm(10); setCUf(0.1); setFreqHz(1000); }}
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
              >
                10k + 0.1µF
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 mb-4">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">電阻 R (kΩ)</span>
              <input
                type="number"
                step="any"
                min="0.01"
                value={rKohm}
                onChange={(e) => setRKohm(Number(e.target.value) || 0.01)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 font-mono-num text-sm text-[var(--ink-primary)] focus:border-[var(--accent)] focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">電容 C (µF)</span>
              <input
                type="number"
                step="any"
                min="0.0001"
                value={cUf}
                onChange={(e) => setCUf(Number(e.target.value) || 0.001)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 font-mono-num text-sm text-[var(--ink-primary)] focus:border-[var(--accent)] focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">干擾頻率 f (Hz)</span>
              <input
                type="number"
                step="any"
                min="0.01"
                value={freqHz}
                onChange={(e) => setFreqHz(Number(e.target.value) || 1)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 font-mono-num text-sm text-[var(--ink-primary)] focus:border-[var(--accent)] focus:outline-none"
              />
            </label>
          </div>

          <div className="space-y-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5 font-mono-num text-sm text-[var(--ink-primary)]">
            <div>
              時間常數 τ = R·C = <strong>{tauMs >= 1 ? `${tauMs.toFixed(2)} ms` : `${(tauMs * 1000).toFixed(1)} µs`}</strong>
            </div>
            <div>
              截止頻率 f<sub>c</sub> = 1/(2πRC) ={' '}
              <strong className="text-[var(--trace-accent)]">
                {fc >= 1000 ? `${(fc / 1000).toFixed(2)} kHz` : `${fc.toFixed(2)} Hz`}
              </strong>
            </div>
            <div>
              在 f = {freqHz} Hz 處：剩餘振幅 <strong>{(gain * 100).toFixed(2)}%</strong>（{db.toFixed(1)} dB），抑噪率{' '}
              <strong className="text-[var(--trace-on)]">{rejectPct.toFixed(2)}%</strong>
            </div>
            <div>
              相位角 φ = <strong>{phaseDeg.toFixed(1)}°</strong>
            </div>
          </div>
        </div>
      </div>

      {/* Live SPICE API Verification */}
      <ChapterSpicePanel
        chapterId="rc"
        params={{ rKohm, cUf, freqHz }}
        highlightFreqHz={freqHz}
        onOpenInLab={onOpenInLab}
      />
    </div>
  );
};
