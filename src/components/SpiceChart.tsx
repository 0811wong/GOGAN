import React, { useMemo, useState } from 'react';
import type { AcSweepResult, DcSweepResult, TranResult } from '../spice/types';

const TRACE_COLORS = [
  'var(--trace-accent)',
  'var(--trace-on)',
  'var(--trace-off)',
  'var(--trace-err)',
  '#7c3aed',
  '#0891b2',
];

function fmtClean(n: number): string {
  const fixed = n.toFixed(Math.abs(n) >= 100 ? 1 : 2);
  return fixed.replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
}

export function formatEng(val: number, unit = ''): string {
  if (!Number.isFinite(val)) return '—';
  const abs = Math.abs(val);
  if (abs === 0) return `0${unit ? ' ' + unit : ''}`;
  if (abs >= 1e6) return `${fmtClean(val / 1e6)} M${unit}`;
  if (abs >= 1e3) return `${fmtClean(val / 1e3)} k${unit}`;
  if (abs >= 1) return `${fmtClean(val)}${unit ? ' ' + unit : ''}`;
  if (abs >= 1e-3) return `${fmtClean(val * 1e3)} m${unit}`;
  if (abs >= 1e-6) return `${fmtClean(val * 1e6)} µ${unit}`;
  if (abs >= 1e-9) return `${fmtClean(val * 1e9)} n${unit}`;
  return `${val.toExponential(2)}${unit ? ' ' + unit : ''}`;
}

interface AcChartProps {
  ac: AcSweepResult;
  selectedNodes: string[];
  highlightFreqHz?: number;
}

export const AcBodeChart: React.FC<AcChartProps> = ({ ac, selectedNodes, highlightFreqHz }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [showPhase, setShowPhase] = useState(true);

  const activeNodes = useMemo(
    () => selectedNodes.filter((n) => Boolean(ac.nodes[n])),
    [ac, selectedNodes],
  );

  const W = 680;
  const H = showPhase ? 290 : 210;
  const padL = 58;
  const padR = 42;
  const padT = 18;
  const padB = 34;
  const magH = showPhase ? 132 : H - padT - padB;
  const phaseTop = padT + magH + 22;
  const phaseH = showPhase ? H - phaseTop - padB : 0;

  const freqs = ac.frequencies;
  if (freqs.length < 2 || activeNodes.length === 0) {
    return (
      <div className="p-6 text-center text-sm text-[var(--ink-muted)]">
        請選擇至少一個節點以繪製 AC 波德圖。
      </div>
    );
  }

  const logMin = Math.log10(freqs[0]);
  const logMax = Math.log10(freqs[freqs.length - 1]);
  const logSpan = Math.max(1e-6, logMax - logMin);

  const allDb = activeNodes.flatMap((n) => ac.nodes[n].db).filter((v) => Number.isFinite(v));
  const rawMaxDb = Math.max(...allDb, 0);
  const rawMinDb = Math.min(...allDb, -40);
  const maxDb = Math.ceil(rawMaxDb / 10) * 10 + 5;
  const minDb = Math.max(-100, Math.floor(rawMinDb / 10) * 10 - 5);
  const dbSpan = Math.max(10, maxDb - minDb);

  const xOfF = (f: number) => padL + ((Math.log10(f) - logMin) / logSpan) * (W - padL - padR);
  const yOfDb = (db: number) => padT + ((maxDb - Math.max(minDb, Math.min(maxDb, db))) / dbSpan) * magH;
  const yOfPh = (ph: number) => phaseTop + ((180 - Math.max(-180, Math.min(180, ph))) / 360) * phaseH;

  // Decade grid lines
  const decTicks: number[] = [];
  for (let exp = Math.ceil(logMin); exp <= Math.floor(logMax); exp++) {
    decTicks.push(Math.pow(10, exp));
  }

  const dbTicks: number[] = [];
  const dbStep = dbSpan > 60 ? 20 : 10;
  for (let d = Math.ceil(minDb / dbStep) * dbStep; d <= maxDb; d += dbStep) {
    dbTicks.push(d);
  }

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    if (relX < padL || relX > W - padR) {
      setHoverIdx(null);
      return;
    }
    const targetLogF = logMin + ((relX - padL) / (W - padL - padR)) * logSpan;
    const targetF = Math.pow(10, targetLogF);
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < freqs.length; i++) {
      const dist = Math.abs(freqs[i] - targetF);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
    setHoverIdx(best);
  };

  const primaryNode = activeNodes[0];
  const primaryCutoff = ac.nodes[primaryNode]?.cutoff3dBHz;

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          {activeNodes.map((n, idx) => (
            <span key={n} className="inline-flex items-center gap-1.5 font-mono-num text-[var(--ink-primary)]">
              <span
                className="inline-block h-2.5 w-2.5 rounded-xs"
                style={{ backgroundColor: TRACE_COLORS[idx % TRACE_COLORS.length] }}
              />
              V({n})
              {ac.nodes[n].cutoff3dBHz ? (
                <span className="text-[var(--ink-muted)]">
                  fc ≈ {formatEng(ac.nodes[n].cutoff3dBHz!, 'Hz')}
                </span>
              ) : null}
            </span>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setShowPhase((v) => !v)}
          className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
        >
          {showPhase ? '隱藏相位角' : '顯示相位角'}
        </button>
      </div>

      <div className="relative rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-2">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full cursor-crosshair select-none"
          role="img"
          aria-label="SPICE AC 頻率響應波德圖"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* Vertical frequency decade grid */}
          {decTicks.map((f) => {
            const x = xOfF(f);
            return (
              <g key={f}>
                <line
                  x1={x}
                  y1={padT}
                  x2={x}
                  y2={H - padB}
                  stroke="var(--border-subtle)"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                <text
                  x={x}
                  y={H - 10}
                  textAnchor="middle"
                  fill="var(--ink-muted)"
                  fontSize="10"
                  fontFamily="var(--font-mono)"
                >
                  {formatEng(f, 'Hz')}
                </text>
              </g>
            );
          })}

          {/* Magnitude horizontal grid */}
          {dbTicks.map((d) => {
            const y = yOfDb(d);
            return (
              <g key={d}>
                <line
                  x1={padL}
                  y1={y}
                  x2={W - padR}
                  y2={y}
                  stroke={d === 0 ? 'var(--border-strong)' : 'var(--border-subtle)'}
                  strokeWidth={d === 0 ? 1.2 : 1}
                />
                <text
                  x={padL - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fill="var(--ink-muted)"
                  fontSize="10"
                  fontFamily="var(--font-mono)"
                >
                  {d} dB
                </text>
              </g>
            );
          })}

          {/* Primary -3dB cutoff guide */}
          {primaryCutoff && primaryCutoff >= freqs[0] && primaryCutoff <= freqs[freqs.length - 1] && (
            <g>
              <line
                x1={xOfF(primaryCutoff)}
                y1={padT}
                x2={xOfF(primaryCutoff)}
                y2={padT + magH}
                stroke="var(--trace-off)"
                strokeWidth="1.2"
                strokeDasharray="4 3"
              />
              <text
                x={Math.min(W - padR - 4, xOfF(primaryCutoff) + 5)}
                y={padT + 12}
                fill="var(--trace-off)"
                fontSize="10"
                fontWeight="600"
                fontFamily="var(--font-mono)"
              >
                -3dB: {formatEng(primaryCutoff, 'Hz')}
              </text>
            </g>
          )}

          {/* Optional operating frequency marker */}
          {highlightFreqHz && highlightFreqHz >= freqs[0] && highlightFreqHz <= freqs[freqs.length - 1] && (
            <line
              x1={xOfF(highlightFreqHz)}
              y1={padT}
              x2={xOfF(highlightFreqHz)}
              y2={padT + magH}
              stroke="var(--trace-on)"
              strokeWidth="1.4"
              strokeDasharray="2 2"
            />
          )}

          {/* Magnitude curves */}
          {activeNodes.map((n, idx) => {
            const pts = freqs.map((f, i) => `${xOfF(f).toFixed(1)},${yOfDb(ac.nodes[n].db[i]).toFixed(1)}`).join(' ');
            return (
              <polyline
                key={`mag-${n}`}
                fill="none"
                stroke={TRACE_COLORS[idx % TRACE_COLORS.length]}
                strokeWidth="2.2"
                strokeLinejoin="round"
                points={pts}
              />
            );
          })}

          {/* Phase subplot */}
          {showPhase && (
            <g>
              {[-180, -90, 0, 90, 180].map((deg) => {
                const y = yOfPh(deg);
                return (
                  <g key={deg}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={W - padR}
                      y2={y}
                      stroke="var(--border-subtle)"
                      strokeWidth="1"
                    />
                    <text
                      x={padL - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      fill="var(--ink-muted)"
                      fontSize="9.5"
                      fontFamily="var(--font-mono)"
                    >
                      {deg}°
                    </text>
                  </g>
                );
              })}
              {activeNodes.map((n, idx) => {
                const pts = freqs
                  .map((f, i) => `${xOfF(f).toFixed(1)},${yOfPh(ac.nodes[n].phaseDeg[i]).toFixed(1)}`)
                  .join(' ');
                return (
                  <polyline
                    key={`ph-${n}`}
                    fill="none"
                    stroke={TRACE_COLORS[idx % TRACE_COLORS.length]}
                    strokeWidth="1.6"
                    strokeDasharray="4 2"
                    points={pts}
                  />
                );
              })}
            </g>
          )}

          {/* Hover crosshair */}
          {hoverIdx !== null && (
            <g>
              <line
                x1={xOfF(freqs[hoverIdx])}
                y1={padT}
                x2={xOfF(freqs[hoverIdx])}
                y2={H - padB}
                stroke="var(--ink-secondary)"
                strokeWidth="1"
              />
              {activeNodes.map((n, idx) => (
                <circle
                  key={`dot-${n}`}
                  cx={xOfF(freqs[hoverIdx])}
                  cy={yOfDb(ac.nodes[n].db[hoverIdx])}
                  r="4"
                  fill={TRACE_COLORS[idx % TRACE_COLORS.length]}
                  stroke="var(--bg-surface)"
                  strokeWidth="1.5"
                />
              ))}
            </g>
          )}
        </svg>

        {hoverIdx !== null && (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[var(--border-subtle)] pt-1.5 font-mono-num text-xs text-[var(--ink-secondary)]">
            <span className="font-semibold text-[var(--ink-primary)]">
              f = {formatEng(freqs[hoverIdx], 'Hz')}
            </span>
            {activeNodes.map((n, idx) => (
              <span key={n} style={{ color: TRACE_COLORS[idx % TRACE_COLORS.length] }}>
                V({n}): {ac.nodes[n].db[hoverIdx].toFixed(2)} dB ({ac.nodes[n].phaseDeg[hoverIdx].toFixed(1)}°)
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

interface SeriesChartProps {
  title: string;
  xValues: number[];
  xUnit: string;
  xLabel: string;
  series: Array<{ label: string; values: number[]; unit: string }>;
}

export const LinearXYChart: React.FC<SeriesChartProps> = ({
  title,
  xValues,
  xUnit,
  xLabel,
  series,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (xValues.length < 2 || series.length === 0) {
    return (
      <div className="p-6 text-center text-sm text-[var(--ink-muted)]">
        請選擇至少一個通道以繪製波形圖。
      </div>
    );
  }

  const primaryUnit = series[0]?.unit ?? '';
  const primarySeries = series.filter((s) => s.unit === primaryUnit);
  const secondarySeries = series.filter((s) => s.unit !== primaryUnit);
  const hasDualAxis = primarySeries.length > 0 && secondarySeries.length > 0;
  const secondaryUnit = hasDualAxis ? secondarySeries[0].unit : '';

  const W = 680;
  const H = 240;
  const padL = 64;
  const padR = hasDualAxis ? 68 : 42;
  const padT = 18;
  const padB = 34;

  const xMin = xValues[0];
  const xMax = xValues[xValues.length - 1];
  const xSpan = Math.max(1e-15, xMax - xMin);

  const computeBounds = (list: typeof series) => {
    const vals = list.flatMap((s) => s.values).filter(Number.isFinite);
    let min = vals.length > 0 ? Math.min(...vals) : 0;
    let max = vals.length > 0 ? Math.max(...vals) : 1;
    if (Math.abs(max - min) < 1e-9) {
      min -= 1;
      max += 1;
    } else {
      const pad = (max - min) * 0.1;
      min -= pad;
      max += pad;
    }
    return { min, max, span: max - min };
  };

  const b1 = computeBounds(primarySeries);
  const b2 = hasDualAxis ? computeBounds(secondarySeries) : b1;

  const xOf = (x: number) => padL + ((x - xMin) / xSpan) * (W - padL - padR);
  const yOf1 = (y: number) => padT + ((b1.max - y) / b1.span) * (H - padT - padB);
  const yOf2 = (y: number) => padT + ((b2.max - y) / b2.span) * (H - padT - padB);
  const yOfSeries = (unit: string, y: number) =>
    hasDualAxis && unit !== primaryUnit ? yOf2(y) : yOf1(y);

  const tickFracs = [0, 0.25, 0.5, 0.75, 1];
  const yTicks1 = tickFracs.map((f) => b1.min + f * b1.span);
  const yTicks2 = hasDualAxis ? tickFracs.map((f) => b2.min + f * b2.span) : [];
  const xTicks = tickFracs.map((f) => xMin + f * xSpan);

  const primaryAxisColor = hasDualAxis
    ? TRACE_COLORS[series.findIndex((s) => s.unit === primaryUnit) % TRACE_COLORS.length]
    : 'var(--ink-muted)';
  const secondaryAxisColor = hasDualAxis
    ? TRACE_COLORS[series.findIndex((s) => s.unit !== primaryUnit) % TRACE_COLORS.length]
    : 'var(--ink-muted)';

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    if (relX < padL || relX > W - padR) {
      setHoverIdx(null);
      return;
    }
    const targetX = xMin + ((relX - padL) / (W - padL - padR)) * xSpan;
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < xValues.length; i++) {
      const dist = Math.abs(xValues[i] - targetX);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
    setHoverIdx(best);
  };

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          {series.map((s, idx) => (
            <span key={s.label} className="inline-flex items-center gap-1.5 font-mono-num text-[var(--ink-primary)]">
              <span
                className="inline-block h-2.5 w-2.5 rounded-xs"
                style={{ backgroundColor: TRACE_COLORS[idx % TRACE_COLORS.length] }}
              />
              {s.label}
              {hasDualAxis && (
                <span className="text-[10.5px] text-[var(--ink-muted)]">
                  {s.unit === primaryUnit ? '(左軸)' : '(右軸)'}
                </span>
              )}
            </span>
          ))}
        </div>
        <span className="font-mono-num text-[var(--ink-muted)]">{xLabel}</span>
      </div>

      <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-2">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full cursor-crosshair select-none"
          role="img"
          aria-label={title}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverIdx(null)}
        >
          {xTicks.map((x, idx) => (
            <g key={idx}>
              <line
                x1={xOf(x)}
                y1={padT}
                x2={xOf(x)}
                y2={H - padB}
                stroke="var(--border-subtle)"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <text
                x={xOf(x)}
                y={H - 10}
                textAnchor="middle"
                fill="var(--ink-muted)"
                fontSize="10"
                fontFamily="var(--font-mono)"
              >
                {formatEng(x, xUnit)}
              </text>
            </g>
          ))}

          {yTicks1.map((y, idx) => (
            <g key={`l-${idx}`}>
              <line
                x1={padL}
                y1={yOf1(y)}
                x2={W - padR}
                y2={yOf1(y)}
                stroke="var(--border-subtle)"
                strokeWidth="1"
              />
              <text
                x={padL - 8}
                y={yOf1(y) + 3.5}
                textAnchor="end"
                fill={primaryAxisColor}
                fontSize="10"
                fontFamily="var(--font-mono)"
              >
                {formatEng(y, primaryUnit)}
              </text>
            </g>
          ))}

          {hasDualAxis &&
            yTicks2.map((y2, idx) => (
              <text
                key={`r-${idx}`}
                x={W - padR + 8}
                y={yOf2(y2) + 3.5}
                textAnchor="start"
                fill={secondaryAxisColor}
                fontSize="10"
                fontFamily="var(--font-mono)"
              >
                {formatEng(y2, secondaryUnit)}
              </text>
            ))}

          {b1.min < 0 && b1.max > 0 && (
            <line
              x1={padL}
              y1={yOf1(0)}
              x2={W - padR}
              y2={yOf1(0)}
              stroke="var(--border-strong)"
              strokeWidth="1.2"
            />
          )}

          {series.map((s, idx) => {
            const pts = xValues
              .map((x, i) => `${xOf(x).toFixed(1)},${yOfSeries(s.unit, s.values[i]).toFixed(1)}`)
              .join(' ');
            return (
              <polyline
                key={s.label}
                fill="none"
                stroke={TRACE_COLORS[idx % TRACE_COLORS.length]}
                strokeWidth="2.1"
                strokeLinejoin="round"
                points={pts}
              />
            );
          })}

          {hoverIdx !== null && (
            <g>
              <line
                x1={xOf(xValues[hoverIdx])}
                y1={padT}
                x2={xOf(xValues[hoverIdx])}
                y2={H - padB}
                stroke="var(--ink-secondary)"
                strokeWidth="1"
              />
              {series.map((s, idx) => (
                <circle
                  key={s.label}
                  cx={xOf(xValues[hoverIdx])}
                  cy={yOfSeries(s.unit, s.values[hoverIdx])}
                  r="4"
                  fill={TRACE_COLORS[idx % TRACE_COLORS.length]}
                  stroke="var(--bg-surface)"
                  strokeWidth="1.5"
                />
              ))}
            </g>
          )}
        </svg>

        {hoverIdx !== null && (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[var(--border-subtle)] pt-1.5 font-mono-num text-xs text-[var(--ink-secondary)]">
            <span className="font-semibold text-[var(--ink-primary)]">
              {xLabel} = {formatEng(xValues[hoverIdx], xUnit)}
            </span>
            {series.map((s, idx) => (
              <span key={s.label} style={{ color: TRACE_COLORS[idx % TRACE_COLORS.length] }}>
                {s.label}: {formatEng(s.values[hoverIdx], s.unit)}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const TranChartWrapper: React.FC<{
  tran: TranResult;
  selectedChannels: string[];
}> = ({ tran, selectedChannels }) => {
  const series = selectedChannels
    .map((ch) => {
      if (ch.startsWith('I(') && tran.branchCurrents[ch]) {
        return { label: ch, values: tran.branchCurrents[ch], unit: 'A' };
      }
      const node = ch.startsWith('V(') ? ch.slice(2, -1) : ch;
      if (tran.nodeVoltages[node]) {
        return { label: `V(${node})`, values: tran.nodeVoltages[node], unit: 'V' };
      }
      return null;
    })
    .filter((s): s is { label: string; values: number[]; unit: string } => s !== null);

  return (
    <LinearXYChart
      title="SPICE 暫態示波器波形"
      xValues={tran.time}
      xUnit="s"
      xLabel="時間 t"
      series={series}
    />
  );
};

export const DcChartWrapper: React.FC<{
  dc: DcSweepResult;
  selectedChannels: string[];
}> = ({ dc, selectedChannels }) => {
  const series = selectedChannels
    .map((ch) => {
      if (ch.startsWith('I(') && dc.branchCurrents[ch]) {
        return { label: ch, values: dc.branchCurrents[ch], unit: 'A' };
      }
      const node = ch.startsWith('V(') ? ch.slice(2, -1) : ch;
      if (dc.nodeVoltages[node]) {
        return { label: `V(${node})`, values: dc.nodeVoltages[node], unit: 'V' };
      }
      return null;
    })
    .filter((s): s is { label: string; values: number[]; unit: string } => s !== null);

  return (
    <LinearXYChart
      title={`SPICE DC 掃描 (${dc.source})`}
      xValues={dc.sweepValues}
      xUnit={dc.source.startsWith('I') ? 'A' : 'V'}
      xLabel={`掃描源 ${dc.source}`}
      series={series}
    />
  );
};
