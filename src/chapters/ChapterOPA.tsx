import React, { useState } from 'react';
import { ChapterSpicePanel } from '../components/ChapterSpicePanel';

interface ChapterProps {
  onOpenInLab: (netlist: string, title: string) => void;
}

type OpaMode = 'inv' | 'noninv' | 'buf' | 'diff';

export const ChapterOPA: React.FC<ChapterProps> = ({ onOpenInLab }) => {
  const [mode, setMode] = useState<OpaMode>('inv');
  const [r1, setR1] = useState(10);
  const [r2, setR2] = useState(47);
  const [vin, setVin] = useState(0.5);
  const [v1, setV1] = useState(1.0);
  const [v2, setV2] = useState(1.03);

  const safeR1 = Math.max(0.01, r1);
  const safeR2 = Math.max(0.01, r2);

  let gain = 1;
  let vout = vin;
  if (mode === 'inv') {
    gain = -(safeR2 / safeR1);
    vout = gain * vin;
  } else if (mode === 'noninv') {
    gain = 1 + safeR2 / safeR1;
    vout = gain * vin;
  } else if (mode === 'buf') {
    gain = 1;
    vout = vin;
  } else {
    gain = safeR2 / safeR1;
    vout = gain * (v2 - v1);
  }

  const tabs: Array<{ id: OpaMode; label: string }> = [
    { id: 'inv', label: '反相放大器' },
    { id: 'noninv', label: '非反相放大器' },
    { id: 'buf', label: '電壓隨耦器 (MCP6002)' },
    { id: 'diff', label: '差動放大器 (BMS Shunt)' },
  ];

  return (
    <div className="space-y-5">
      {/* Mode selector bar */}
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setMode(t.id);
              if (t.id === 'diff') {
                setR1(1);
                setR2(50);
              } else if (t.id === 'inv' || t.id === 'noninv') {
                setR1(10);
                setR2(47);
              }
            }}
            className={`rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              mode === t.id
                ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Schematic + Derivation */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[1.02rem] font-bold text-[var(--ink-primary)]">
              {tabs.find((t) => t.id === mode)?.label}標準畫法
            </h2>
            <span className="font-mono-num text-xs text-[var(--ink-muted)]">負回授：V+ = V−、I+ = I− = 0</span>
          </div>

          <svg viewBox="0 0 440 200" className="h-auto w-full" role="img" aria-label="OPA 運算放大器電路拓撲圖">
            {/* Op-Amp Triangle */}
            <polygon
              points="210,60 210,145 295,102.5"
              fill="var(--bg-subtle)"
              stroke="var(--ink-primary)"
              strokeWidth="2.2"
            />
            <text x="220" y="88" fill="var(--trace-err)" fontSize="14" fontWeight="700">−</text>
            <text x="220" y="128" fill="var(--trace-on)" fontSize="14" fontWeight="700">+</text>
            {/* Output line */}
            <line x1="295" y1="102.5" x2="392" y2="102.5" stroke="var(--ink-primary)" strokeWidth="2" />
            <circle cx="396" cy="102.5" r="3.5" fill="none" stroke="var(--ink-primary)" strokeWidth="1.8" />
            <text x="404" y="106.5" fill="var(--ink-primary)" fontSize="12" fontWeight="700" fontFamily="var(--font-mono)">Vout</text>

            {mode === 'inv' && (
              <g>
                <text x="22" y="87" fill="var(--ink-primary)" fontSize="12" fontWeight="700" fontFamily="var(--font-mono)">Vin</text>
                <line x1="48" y1="83" x2="80" y2="83" stroke="var(--ink-primary)" strokeWidth="2" />
                <rect x="80" y="75" width="46" height="16" rx="2" fill="var(--bg-surface)" stroke="var(--ink-primary)" strokeWidth="2" />
                <text x="103" y="68" textAnchor="middle" fill="var(--ink-primary)" fontSize="11" fontWeight="700" fontFamily="var(--font-mono)">R1</text>
                <line x1="126" y1="83" x2="210" y2="83" stroke="var(--ink-primary)" strokeWidth="2" />
                <circle cx="165" cy="83" r="3.2" fill="var(--trace-accent)" />
                <text x="165" y="102" textAnchor="middle" fill="var(--trace-accent)" fontSize="10.5" fontWeight="700">虛地 V−=0</text>
                {/* Feedback R2 */}
                <polyline points="165,83 165,36 225,36" fill="none" stroke="var(--ink-primary)" strokeWidth="2" />
                <rect x="225" y="28" width="52" height="16" rx="2" fill="var(--bg-surface)" stroke="var(--trace-accent)" strokeWidth="2" />
                <text x="251" y="22" textAnchor="middle" fill="var(--trace-accent)" fontSize="11" fontWeight="700" fontFamily="var(--font-mono)">Rf (R2)</text>
                <polyline points="277,36 336,36 336,102.5" fill="none" stroke="var(--ink-primary)" strokeWidth="2" />
                <circle cx="336" cy="102.5" r="3" fill="var(--ink-primary)" />
                {/* V+ to GND */}
                <polyline points="210,122 175,122 175,155" fill="none" stroke="var(--ink-primary)" strokeWidth="2" />
                <line x1="163" y1="155" x2="187" y2="155" stroke="var(--ink-primary)" strokeWidth="2" />
                <line x1="168" y1="160" x2="182" y2="160" stroke="var(--ink-primary)" strokeWidth="1.5" />
              </g>
            )}

            {mode === 'noninv' && (
              <g>
                <text x="86" y="126" fill="var(--ink-primary)" fontSize="12" fontWeight="700" fontFamily="var(--font-mono)">Vin</text>
                <line x1="114" y1="122" x2="210" y2="122" stroke="var(--trace-on)" strokeWidth="2" />
                {/* Feedback divider */}
                <polyline points="210,83 165,83 165,36 225,36" fill="none" stroke="var(--ink-primary)" strokeWidth="2" />
                <rect x="225" y="28" width="52" height="16" rx="2" fill="var(--bg-surface)" stroke="var(--trace-accent)" strokeWidth="2" />
                <text x="251" y="22" textAnchor="middle" fill="var(--trace-accent)" fontSize="11" fontWeight="700" fontFamily="var(--font-mono)">Rf (R2)</text>
                <polyline points="277,36 336,36 336,102.5" fill="none" stroke="var(--ink-primary)" strokeWidth="2" />
                <circle cx="336" cy="102.5" r="3" fill="var(--ink-primary)" />
                <line x1="165" y1="83" x2="115" y2="83" stroke="var(--ink-primary)" strokeWidth="2" />
                <rect x="70" y="75" width="45" height="16" rx="2" fill="var(--bg-surface)" stroke="var(--ink-primary)" strokeWidth="2" />
                <text x="92" y="68" textAnchor="middle" fill="var(--ink-primary)" fontSize="11" fontWeight="700" fontFamily="var(--font-mono)">R1</text>
                <polyline points="70,83 45,83 45,150" fill="none" stroke="var(--ink-primary)" strokeWidth="2" />
                <line x1="34" y1="150" x2="56" y2="150" stroke="var(--ink-primary)" strokeWidth="2" />
                <line x1="39" y1="155" x2="51" y2="155" stroke="var(--ink-primary)" strokeWidth="1.5" />
              </g>
            )}

            {mode === 'buf' && (
              <g>
                <text x="86" y="126" fill="var(--ink-primary)" fontSize="12" fontWeight="700" fontFamily="var(--font-mono)">Vin</text>
                <line x1="114" y1="122" x2="210" y2="122" stroke="var(--trace-on)" strokeWidth="2" />
                <polyline points="210,83 170,83 170,36 336,36 336,102.5" fill="none" stroke="var(--trace-accent)" strokeWidth="2.2" />
                <circle cx="336" cy="102.5" r="3" fill="var(--trace-accent)" />
                <text x="252" y="28" textAnchor="middle" fill="var(--trace-accent)" fontSize="11" fontWeight="700">
                  100% 直接負回授 (Vout = Vin)
                </text>
                <text x="220" y="178" textAnchor="middle" fill="var(--ink-muted)" fontSize="11">
                  高輸入阻抗隔離前級分壓，低輸出阻抗驅動 ADC 取樣電容
                </text>
              </g>
            )}

            {mode === 'diff' && (
              <g>
                <text x="20" y="87" fill="var(--ink-primary)" fontSize="11.5" fontWeight="700" fontFamily="var(--font-mono)">V1</text>
                <line x1="42" y1="83" x2="72" y2="83" stroke="var(--ink-primary)" strokeWidth="2" />
                <rect x="72" y="75" width="42" height="16" rx="2" fill="var(--bg-surface)" stroke="var(--ink-primary)" strokeWidth="2" />
                <text x="93" y="69" textAnchor="middle" fill="var(--ink-primary)" fontSize="10.5" fontFamily="var(--font-mono)">R1</text>
                <line x1="114" y1="83" x2="210" y2="83" stroke="var(--ink-primary)" strokeWidth="2" />
                <polyline points="160,83 160,36 225,36" fill="none" stroke="var(--ink-primary)" strokeWidth="2" />
                <rect x="225" y="28" width="52" height="16" rx="2" fill="var(--bg-surface)" stroke="var(--trace-accent)" strokeWidth="2" />
                <text x="251" y="22" textAnchor="middle" fill="var(--trace-accent)" fontSize="10.5" fontFamily="var(--font-mono)">R2</text>
                <polyline points="277,36 336,36 336,102.5" fill="none" stroke="var(--ink-primary)" strokeWidth="2" />

                <text x="20" y="126" fill="var(--ink-primary)" fontSize="11.5" fontWeight="700" fontFamily="var(--font-mono)">V2</text>
                <line x1="42" y1="122" x2="72" y2="122" stroke="var(--ink-primary)" strokeWidth="2" />
                <rect x="72" y="114" width="42" height="16" rx="2" fill="var(--bg-surface)" stroke="var(--ink-primary)" strokeWidth="2" />
                <text x="93" y="143" textAnchor="middle" fill="var(--ink-primary)" fontSize="10.5" fontFamily="var(--font-mono)">R1</text>
                <line x1="114" y1="122" x2="210" y2="122" stroke="var(--ink-primary)" strokeWidth="2" />
                <line x1="158" y1="122" x2="158" y2="144" stroke="var(--ink-primary)" strokeWidth="2" />
                <rect x="150" y="144" width="16" height="30" rx="2" fill="var(--bg-surface)" stroke="var(--ink-primary)" strokeWidth="2" />
                <text x="176" y="163" fill="var(--ink-primary)" fontSize="10.5" fontFamily="var(--font-mono)">R2</text>
                <line x1="158" y1="174" x2="158" y2="184" stroke="var(--ink-primary)" strokeWidth="2" />
                <line x1="148" y1="184" x2="168" y2="184" stroke="var(--ink-primary)" strokeWidth="2" />
              </g>
            )}
          </svg>
        </div>

        <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs space-y-3 text-sm">
          <h2 className="text-[1.02rem] font-bold text-[var(--ink-primary)]">標準推導步驟與即時驗算</h2>

          {mode === 'inv' && (
            <div className="formula-block">
              <span>V<sub>−</sub> = V<sub>+</sub> = 0 ⇒</span>
              <span className="frac"><span>V<sub>in</sub> − 0</span><span>R<sub>1</sub></span></span>
              <span>=</span>
              <span className="frac"><span>0 − V<sub>out</sub></span><span>R<sub>f</sub></span></span>
              <span>⇒</span>
              <strong className="text-[var(--trace-accent)]">V<sub>out</sub> = −(R<sub>f</sub>/R<sub>1</sub>)·V<sub>in</sub></strong>
            </div>
          )}
          {mode === 'noninv' && (
            <div className="formula-block">
              <span>V<sub>−</sub> = V<sub>+</sub> = V<sub>in</sub> ⇒</span>
              <strong className="text-[var(--trace-accent)]">V<sub>out</sub> = (1 + R<sub>f</sub>/R<sub>1</sub>)·V<sub>in</sub></strong>
            </div>
          )}
          {mode === 'buf' && (
            <div className="formula-block">
              <span>V<sub>−</sub> = V<sub>out</sub>, V<sub>+</sub> = V<sub>in</sub> ⇒</span>
              <strong className="text-[var(--trace-accent)]">V<sub>out</sub> = V<sub>in</sub> (Av = 1, Z<sub>in</sub> → ∞)</strong>
            </div>
          )}
          {mode === 'diff' && (
            <div className="formula-block">
              <span>匹配電阻比 R<sub>2</sub>/R<sub>1</sub> ⇒</span>
              <strong className="text-[var(--trace-accent)]">V<sub>out</sub> = (R<sub>2</sub>/R<sub>1</sub>)·(V<sub>2</sub> − V<sub>1</sub>)</strong>
            </div>
          )}

          <div className="grid grid-cols-3 gap-3 pt-1">
            {mode !== 'buf' && (
              <>
                <label className="block">
                  <span className="mb-1 block text-xs text-[var(--ink-secondary)]">R1 (kΩ)</span>
                  <input
                    type="number"
                    step="any"
                    min="0.1"
                    value={r1}
                    onChange={(e) => setR1(Number(e.target.value) || 0.1)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 font-mono-num text-sm"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs text-[var(--ink-secondary)]">{mode === 'diff' ? 'R2 (kΩ)' : 'Rf (kΩ)'}</span>
                  <input
                    type="number"
                    step="any"
                    min="0.1"
                    value={r2}
                    onChange={(e) => setR2(Number(e.target.value) || 0.1)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 font-mono-num text-sm"
                  />
                </label>
              </>
            )}

            {mode !== 'diff' ? (
              <label className="block">
                <span className="mb-1 block text-xs text-[var(--ink-secondary)]">輸入 Vin (V)</span>
                <input
                  type="number"
                  step="0.05"
                  value={vin}
                  onChange={(e) => setVin(Number(e.target.value))}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 font-mono-num text-sm"
                />
              </label>
            ) : (
              <>
                <label className="block">
                  <span className="mb-1 block text-xs text-[var(--ink-secondary)]">V1 (V)</span>
                  <input
                    type="number"
                    step="0.01"
                    value={v1}
                    onChange={(e) => setV1(Number(e.target.value))}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 font-mono-num text-sm"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs text-[var(--ink-secondary)]">V2 (V)</span>
                  <input
                    type="number"
                    step="0.01"
                    value={v2}
                    onChange={(e) => setV2(Number(e.target.value))}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 font-mono-num text-sm"
                  />
                </label>
              </>
            )}
          </div>

          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5 font-mono-num text-sm space-y-1">
            <div>
              閉迴路增益 Av = <strong className="text-[var(--trace-accent)]">{gain.toFixed(2)} V/V</strong>{' '}
              ({(20 * Math.log10(Math.max(1e-6, Math.abs(gain)))).toFixed(1)} dB)
            </div>
            <div>
              理論輸出電壓 Vout = <strong className="text-[var(--trace-on)]">{vout.toFixed(3)} V</strong>
            </div>
            {mode === 'diff' && (
              <div className="text-xs text-[var(--ink-secondary)]">
                差模輸入 ΔV = {((v2 - v1) * 1000).toFixed(1)} mV（電阻 1% 誤差會直接劣化共模拒斥比 CMRR）
              </div>
            )}
          </div>
        </div>
      </div>

      <ChapterSpicePanel
        chapterId="opa"
        params={{ mode, r1, r2, vin, v1, v2 }}
        onOpenInLab={onOpenInLab}
      />
    </div>
  );
};
