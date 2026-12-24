import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, Code2, ExternalLink, Eye, EyeOff, Play, RefreshCw } from 'lucide-react';
import { spiceClient } from '../spice/client';
import type { SpiceSimulationResponse } from '../spice/types';
import { AcBodeChart, DcChartWrapper, formatEng, TranChartWrapper } from './SpiceChart';
import { SpiceSchematic } from './SpiceSchematic';

interface ChapterSpicePanelProps {
  chapterId: string;
  params: Record<string, unknown>;
  highlightFreqHz?: number;
  onOpenInLab: (netlist: string, title: string, preferredChannels?: string[]) => void;
}

function toChannelName(token: string): string {
  return token.startsWith('V(') || token.startsWith('I(') ? token : `V(${token})`;
}

export const ChapterSpicePanel: React.FC<ChapterSpicePanelProps> = ({
  chapterId,
  params,
  highlightFreqHz,
  onOpenInLab,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [netlist, setNetlist] = useState<string>('');
  const [title, setTitle] = useState<string>('');
  const [probeNodes, setProbeNodes] = useState<string[]>(['out']);
  const [primaryAnalysis, setPrimaryAnalysis] = useState<'OP' | 'DC' | 'AC' | 'TRAN'>('AC');
  const [sim, setSim] = useState<SpiceSimulationResponse | null>(null);
  const [showNetlist, setShowNetlist] = useState(false);
  const [showSchematic, setShowSchematic] = useState(true);
  const [activeChart, setActiveChart] = useState<'AC' | 'TRAN' | 'DC' | 'OP'>('AC');

  const paramsKey = JSON.stringify(params);
  const reqIdRef = useRef(0);
  const prevChapterRef = useRef(chapterId);
  const prevPrimaryRef = useRef<string>('');

  const runSimulation = useCallback(
    async (preserveActiveTab: boolean) => {
      const reqId = ++reqIdRef.current;
      setLoading(true);
      setError(null);
      try {
        const parsedParams = JSON.parse(paramsKey) as Record<string, unknown>;
        const data = await spiceClient.chapterNetlist(chapterId, parsedParams, true);
        if (reqId !== reqIdRef.current) return;

        setNetlist(data.netlist);
        setTitle(data.title);
        setProbeNodes(data.probeNodes || ['out']);
        setPrimaryAnalysis(data.primaryAnalysis || 'OP');
        if (data.simulation) {
          const result = data.simulation;
          const primaryChanged = prevPrimaryRef.current !== '' && prevPrimaryRef.current !== data.primaryAnalysis;
          prevPrimaryRef.current = data.primaryAnalysis || 'OP';
          setSim(result);
          const pickInitialTab = (): 'AC' | 'TRAN' | 'DC' | 'OP' => {
            if (data.primaryAnalysis === 'AC' && result.ac) return 'AC';
            if (data.primaryAnalysis === 'TRAN' && result.tran) return 'TRAN';
            if (data.primaryAnalysis === 'DC' && result.dc) return 'DC';
            if (result.ac) return 'AC';
            if (result.tran) return 'TRAN';
            if (result.dc) return 'DC';
            return 'OP';
          };
          setActiveChart((prev) => {
            if (preserveActiveTab && !primaryChanged) {
              const hasPrev =
                (prev === 'AC' && Boolean(result.ac)) ||
                (prev === 'TRAN' && Boolean(result.tran)) ||
                (prev === 'DC' && Boolean(result.dc)) ||
                (prev === 'OP' && Boolean(result.op));
              if (hasPrev) return prev;
            }
            return pickInitialTab();
          });
        }
      } catch (err) {
        if (reqId !== reqIdRef.current) return;
        setError(err instanceof Error ? err.message : 'Ngspice WASM 模擬失敗');
      } finally {
        if (reqId === reqIdRef.current) {
          setLoading(false);
        }
      }
    },
    [chapterId, paramsKey],
  );

  // Instant browser Web Worker simulation on mount, chapter change, and debounced slider/input updates
  useEffect(() => {
    const isChapterChange = prevChapterRef.current !== chapterId;
    prevChapterRef.current = chapterId;

    if (isChapterChange || !sim) {
      void runSimulation(false);
      return;
    }

    const timer = setTimeout(() => {
      void runSimulation(true);
    }, 180);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapterId, paramsKey]);

  const availableViews: Array<{ id: 'AC' | 'TRAN' | 'DC' | 'OP'; label: string }> = [];
  if (sim?.ac) availableViews.push({ id: 'AC', label: 'AC 波德圖' });
  if (sim?.tran) availableViews.push({ id: 'TRAN', label: 'TRAN 暫態波形' });
  if (sim?.dc) availableViews.push({ id: 'DC', label: 'DC 掃描' });
  if (sim?.op) availableViews.push({ id: 'OP', label: 'OP 直流工作點' });

  const primaryNode =
    probeNodes.find((n) => !n.startsWith('I('))?.replace(/^V\((.*)\)$/, '$1') ||
    sim?.nodes[0] ||
    'out';
  const defaultChannels = probeNodes.slice(0, 2).map(toChannelName);
  const preferredChannels =
    sim?.tran && sim.tran.branchCurrents['I(L1)']
      ? [toChannelName(primaryNode), 'I(L1)']
      : defaultChannels;

  return (
    <section
      aria-label="Ngspice 46 瀏覽器即時電路模擬驗證"
      className="mt-5 rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[1.05rem] font-bold tracking-tight text-[var(--ink-primary)]">
              Ngspice 46 即時電路模擬驗證
            </h2>
            <span className="font-mono-num text-xs text-[var(--ink-muted)]">
              Web Worker · Ngspice-46 WASM · 零後端
              {sim ? ` · ${sim.elapsedMs} ms` : ''}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
            直接於瀏覽器 Web Worker 內執行真實開源 Ngspice 46（與 PySpice 同核心）；調整上方參數時即時自動重算波形。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void runSimulation(true)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60 whitespace-nowrap"
          >
            {loading ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            立即重算
          </button>
          <button
            type="button"
            onClick={() => setShowSchematic((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] whitespace-nowrap"
          >
            {showSchematic ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {showSchematic ? '隱藏電路圖' : '顯示電路圖'}
          </button>
          <button
            type="button"
            onClick={() => setShowNetlist((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] whitespace-nowrap"
          >
            <Code2 className="h-3.5 w-3.5" />
            {showNetlist ? '隱藏 Netlist' : '檢視 Netlist'}
          </button>
          <button
            type="button"
            onClick={() =>
              onOpenInLab(
                netlist,
                title,
                activeChart === 'TRAN' ? preferredChannels : defaultChannels,
              )
            }
            disabled={!netlist}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-50 whitespace-nowrap"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            在 SPICE 實驗室開啟
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-[var(--trace-err)] bg-[var(--trace-err-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--trace-err)]"
        >
          模擬錯誤：{error}
        </div>
      )}

      {showNetlist && netlist && (
        <pre className="mb-4 overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5 font-mono-num text-xs leading-relaxed text-[var(--ink-primary)]">
          {netlist}
        </pre>
      )}

      {showSchematic && netlist && (
        <div className="mb-4">
          <SpiceSchematic
            netlist={netlist}
            sim={sim}
            selectedChannels={activeChart === 'TRAN' ? preferredChannels : defaultChannels}
            compact
          />
        </div>
      )}

      {sim && (
        <>
          {/* Mode Tabs + Key Telemetry Strip */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] p-1 border border-[var(--border-subtle)]">
              {availableViews.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveChart(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    activeChart === tab.id
                      ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3 font-mono-num text-xs text-[var(--ink-secondary)]">
              <span className="inline-flex items-center gap-1">
                <Activity className="h-3.5 w-3.5 text-[var(--accent)]" />
                {sim.nodes.length} 節點 · {sim.elements.length} 元件
              </span>
              {sim.op?.nodeVoltages[primaryNode] !== undefined && (
                <span>
                  DC V({primaryNode}) ={' '}
                  <strong className="text-[var(--ink-primary)]">
                    {formatEng(sim.op.nodeVoltages[primaryNode], 'V')}
                  </strong>
                </span>
              )}
              {sim.ac?.nodes[primaryNode]?.cutoff3dBHz && (
                <span>
                  SPICE fc ={' '}
                  <strong className="text-[var(--trace-accent)]">
                    {formatEng(sim.ac.nodes[primaryNode].cutoff3dBHz!, 'Hz')}
                  </strong>
                </span>
              )}
              {sim.tran?.metrics[`V(${primaryNode})`] && !sim.tran?.metrics['I(VSENSE)'] && (
                <span>
                  穩態 V({primaryNode}) ={' '}
                  <strong className="text-[var(--trace-on)]">
                    {formatEng(sim.tran.metrics[`V(${primaryNode})`].steadyAvg, 'V')}
                  </strong>{' '}
                  (ΔV {formatEng(sim.tran.metrics[`V(${primaryNode})`].steadyPkPk, 'V')})
                </span>
              )}
              {sim.tran?.metrics['I(VSENSE)'] && (
                <span>
                  放電峰值{' '}
                  <strong className="text-[var(--trace-on)]">
                    {formatEng(sim.tran.metrics['I(VSENSE)'].max, 'A')}
                  </strong>{' '}
                  / 充電峰值{' '}
                  <strong className="text-[var(--trace-accent)]">
                    {formatEng(sim.tran.metrics['I(VSENSE)'].min, 'A')}
                  </strong>
                </span>
              )}
            </div>
          </div>

          {activeChart === 'AC' && sim.ac && (
            <AcBodeChart
              ac={sim.ac}
              selectedNodes={[primaryNode]}
              highlightFreqHz={highlightFreqHz}
            />
          )}

          {activeChart === 'TRAN' && sim.tran && (
            <TranChartWrapper tran={sim.tran} selectedChannels={preferredChannels} />
          )}

          {activeChart === 'DC' && sim.dc && (
            <DcChartWrapper dc={sim.dc} selectedChannels={defaultChannels} />
          )}

          {activeChart === 'OP' && sim.op && (
            <div className="grid gap-3 md:grid-cols-2">
              <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3">
                <div className="mb-2 text-xs font-semibold text-[var(--ink-secondary)]">節點直流電壓 (.OP)</div>
                <table className="w-full text-left font-mono-num text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-[var(--ink-muted)]">
                      <th className="py-1">節點</th>
                      <th className="py-1 text-right">電壓</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(sim.op.nodeVoltages).map(([node, v]) => (
                      <tr key={node} className="border-b border-[var(--border-subtle)]/50 last:border-0">
                        <td className="py-1 text-[var(--ink-primary)]">V({node})</td>
                        <td className="py-1 text-right font-semibold text-[var(--trace-accent)]">
                          {formatEng(v, 'V')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3">
                <div className="mb-2 text-xs font-semibold text-[var(--ink-secondary)]">支路電流與元件功耗</div>
                <table className="w-full text-left font-mono-num text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-[var(--ink-muted)]">
                      <th className="py-1">量測項</th>
                      <th className="py-1 text-right">數值</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(sim.op.branchCurrents).map(([k, i]) => (
                      <tr key={k} className="border-b border-[var(--border-subtle)]/50">
                        <td className="py-1 text-[var(--ink-primary)]">{k}</td>
                        <td className="py-1 text-right text-[var(--trace-on)]">{formatEng(i, 'A')}</td>
                      </tr>
                    ))}
                    {Object.entries(sim.op.elementPower)
                      .slice(0, 6)
                      .map(([el, p]) => (
                        <tr key={el} className="border-b border-[var(--border-subtle)]/50 last:border-0">
                          <td className="py-1 text-[var(--ink-secondary)]">P({el})</td>
                          <td className="py-1 text-right text-[var(--trace-off)]">{formatEng(p, 'W')}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Subtle parameter sync hint */}
          <div className="mt-2.5 flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
            <span>
              主分析模式：<span className="font-mono-num">{primaryAnalysis}</span> · 調整上方章節滑桿或數值後，將自動透過本地 Ngspice WASM Web Worker 重算
            </span>
            <span className="sr-only">{paramsKey}</span>
          </div>
        </>
      )}
    </section>
  );
};
