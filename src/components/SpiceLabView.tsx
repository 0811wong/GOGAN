import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Cpu,
  Eye,
  EyeOff,
  Play,
  RefreshCw,
  Terminal,
  Wrench,
} from 'lucide-react';
import { spiceClient, type SpiceHealthInfo } from '../spice/client';
import type { SpicePreset, SpiceSimulationResponse } from '../spice/types';
import { AcBodeChart, DcChartWrapper, formatEng, TranChartWrapper } from './SpiceChart';
import { SpiceSchematic } from './SpiceSchematic';

interface SpiceLabViewProps {
  initialNetlist?: string;
  initialTitle?: string;
  initialChannels?: string[];
  onNetlistChange?: (netlist: string) => void;
  onNotify: (msg: string) => void;
}

const PRIORITY_PROBE_NODES = [
  'vout',
  'out',
  'col',
  'drain',
  'sw',
  'fb',
  'n1',
  'vin',
  'in',
  'base',
  'gate',
];

function selectDefaultChannels(
  result: SpiceSimulationResponse,
  preferredNodes?: string[],
  explicitChannels?: string[],
): string[] {
  const findNode = (rawName: string) =>
    result.nodes.find((n) => n.toLowerCase() === rawName.toLowerCase());

  if (explicitChannels && explicitChannels.length > 0) {
    const validExplicit: string[] = [];
    for (const ch of explicitChannels) {
      if (ch.startsWith('V(') && ch.endsWith(')')) {
        const matched = findNode(ch.slice(2, -1));
        if (matched && !validExplicit.includes(`V(${matched})`)) {
          validExplicit.push(`V(${matched})`);
        }
      } else if (ch.startsWith('I(') && ch.endsWith(')')) {
        const hasCurrent =
          Boolean(result.tran?.branchCurrents[ch]) ||
          Boolean(result.dc?.branchCurrents[ch]);
        if (hasCurrent && !validExplicit.includes(ch)) {
          validExplicit.push(ch);
        }
      }
    }
    if (validExplicit.length > 0) return validExplicit;
  }

  const validPreferred: string[] = [];
  for (const raw of preferredNodes || []) {
    if (raw.startsWith('I(') && raw.endsWith(')')) {
      const hasCurrent =
        Boolean(result.tran?.branchCurrents[raw]) ||
        Boolean(result.dc?.branchCurrents[raw]);
      if (hasCurrent && !validPreferred.includes(raw)) {
        validPreferred.push(raw);
      }
      continue;
    }
    const nodeName = raw.startsWith('V(') && raw.endsWith(')') ? raw.slice(2, -1) : raw;
    const matched = findNode(nodeName);
    if (matched && !validPreferred.includes(`V(${matched})`)) {
      validPreferred.push(`V(${matched})`);
    }
  }

  if (validPreferred.length > 0) {
    const nextCh = validPreferred.slice(0, 2);
    if (result.tran?.branchCurrents['I(L1)'] && nextCh.length < 2 && !nextCh.includes('I(L1)')) {
      nextCh.push('I(L1)');
    }
    return nextCh;
  }

  const sortedByPriority = [...result.nodes].sort((a, b) => {
    const ia = PRIORITY_PROBE_NODES.indexOf(a.toLowerCase());
    const ib = PRIORITY_PROBE_NODES.indexOf(b.toLowerCase());
    const pa = ia === -1 ? PRIORITY_PROBE_NODES.length : ia;
    const pb = ib === -1 ? PRIORITY_PROBE_NODES.length : ib;
    if (pa !== pb) return pa - pb;
    return a.localeCompare(b, undefined, { numeric: true });
  });

  const nextCh: string[] = [];
  if (sortedByPriority[0]) {
    nextCh.push(`V(${sortedByPriority[0]})`);
  }
  if (result.tran?.branchCurrents['I(L1)']) {
    nextCh.push('I(L1)');
  } else if (sortedByPriority[1]) {
    nextCh.push(`V(${sortedByPriority[1]})`);
  }
  return nextCh.length > 0 ? nextCh : result.nodes.slice(0, 2).map((n) => `V(${n})`);
}

export const SpiceLabView: React.FC<SpiceLabViewProps> = ({
  initialNetlist,
  initialTitle,
  initialChannels,
  onNetlistChange,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<'lab' | 'api'>('lab');
  const presets = useMemo<SpicePreset[]>(() => spiceClient.presets().presets, []);
  const health = useMemo<SpiceHealthInfo>(() => spiceClient.health(), []);

  const [selectedPresetId, setSelectedPresetId] = useState<string>(() =>
    initialNetlist ? 'custom' : presets[0]?.id || 'rc-lpf',
  );
  const [netlist, setNetlist] = useState<string>(() => initialNetlist || presets[0]?.netlist || '');
  const [simLoading, setSimLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parseFeedback, setParseFeedback] = useState<string | null>(null);
  const [sim, setSim] = useState<SpiceSimulationResponse | null>(null);
  const [resultTab, setResultTab] = useState<'AC' | 'TRAN' | 'DC' | 'OP' | 'JSON'>('AC');
  const [selectedChannels, setSelectedChannels] = useState<string[]>(['V(out)']);
  const [showSchematic, setShowSchematic] = useState(true);

  // Browser WASM API Playground state
  const [selectedMethodId, setSelectedMethodId] = useState<string>('simulate');
  const [apiLang, setApiLang] = useState<'browser' | 'worker' | 'pyspice'>('browser');
  const [apiResponseText, setApiResponseText] = useState<string>('');
  const [apiStatus, setApiStatus] = useState<{ ok: boolean; ms: number } | null>(null);
  const [apiTesting, setApiTesting] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  const executeSimulation = async (
    codeToRun: string,
    preferredNodes?: string[],
    explicitChannels?: string[],
  ) => {
    setSimLoading(true);
    setError(null);
    setParseFeedback(null);
    try {
      const result = await spiceClient.simulate(codeToRun);
      setSim(result);

      setSelectedChannels(selectDefaultChannels(result, preferredNodes, explicitChannels));

      if (result.ac) setResultTab('AC');
      else if (result.tran) setResultTab('TRAN');
      else if (result.dc) setResultTab('DC');
      else setResultTab('OP');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ngspice WASM 求解失敗，請檢查 Netlist 語法。');
      setSim(null);
    } finally {
      setSimLoading(false);
    }
  };

  // Run initial preset on mount
  useEffect(() => {
    if (!initialNetlist && presets.length > 0) {
      void executeSimulation(presets[0].netlist, presets[0].defaultProbeNodes);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Notify parent of active netlist for context-aware Circuit Assistant
  useEffect(() => {
    onNetlistChange?.(netlist);
  }, [netlist, onNetlistChange]);

  // React to incoming netlist from a chapter ("在 SPICE 實驗室開啟")
  useEffect(() => {
    if (initialNetlist) {
      setNetlist(initialNetlist);
      setSelectedPresetId('custom');
      setActiveTab('lab');
      void executeSimulation(initialNetlist, undefined, initialChannels);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialNetlist, initialTitle, initialChannels]);

  const handleValidateSyntax = () => {
    setError(null);
    setParseFeedback(null);
    const data = spiceClient.parse(netlist);
    if (!data.ok) {
      const msg =
        data.errors.length > 0
          ? `第 ${data.errors[0].line} 行：${data.errors[0].message}`
          : 'Netlist 語法驗證失敗';
      setError(msg);
    } else {
      setParseFeedback(
        `語法正確：共解析 ${data.elementCount} 個元件、${data.nodes.length} 個節點，分析指令 ${data.analyses.map((a) => `.${a.type}`).join(', ') || '.OP'}`,
      );
    }
  };

  const handlePresetChange = (id: string) => {
    setSelectedPresetId(id);
    const found = presets.find((p) => p.id === id);
    if (found) {
      setNetlist(found.netlist);
      void executeSimulation(found.netlist, found.defaultProbeNodes);
    }
  };

  const toggleChannel = (ch: string) => {
    setSelectedChannels((prev) => {
      if (prev.includes(ch)) {
        return prev.length > 1 ? prev.filter((c) => c !== ch) : prev;
      }
      return [...prev, ch];
    });
  };

  const getApiSnippet = (): string => {
    const safeNetlist = netlist.trim().replace(/`/g, '\\`');

    if (apiLang === 'pyspice') {
      return `# 本機 Python 搭配 Ngspice + PySpice（同核心標準 Netlist 100% 互通）
from PySpice.Spice.NgSpice.Shared import NgSpiceShared

ngspice = NgSpiceShared.new_instance()
netlist = """${netlist.trim()}"""
ngspice.load_circuit(netlist)
ngspice.run()
plot = ngspice.plot(simulation=None, plot_name=ngspice.last_plot)
print(plot.nodes)`;
    }

    if (apiLang === 'worker') {
      return `// 純靜態 GitHub Pages 專案內直接呼叫 Ngspice 46 Web Worker
import { spiceClient } from './spice/client';

const netlist = \`${safeNetlist}\`;
const res = await spiceClient.simulate(netlist);
console.log(res.engine, res.elapsedMs, res.ac ?? res.tran ?? res.op);`;
    }

    // Browser global window.GOGAN_SPICE snippets
    switch (selectedMethodId) {
      case 'health':
        return `// 查詢瀏覽器本地 Ngspice 46 WASM 引擎資訊（零後端）\nconst info = window.GOGAN_SPICE.health();\nconsole.log(info);`;
      case 'presets':
        return `// 取得全部 7 章與經典範例 Netlist\nconst { presets } = window.GOGAN_SPICE.presets();\nconsole.log(presets.map(p => p.id));`;
      case 'parse':
        return `// 前端即時解析並驗證 SPICE Netlist 語法\nconst parsed = window.GOGAN_SPICE.parse(\`${safeNetlist}\`);\nconsole.log(parsed);`;
      case 'chapterNetlist':
        return `// 依章節參數組裝 Netlist 並於 Web Worker 即時求解\nconst result = await window.GOGAN_SPICE.chapterNetlist("rc", {\n  rKohm: 10,\n  cUf: 10,\n  freqHz: 60,\n}, true);\nconsole.log(result.simulation);`;
      default:
        return `// 直接於瀏覽器 DevTools 或網頁腳本執行真實 Ngspice 46 WASM\nconst res = await window.GOGAN_SPICE.simulate(\`${safeNetlist}\`);\nconsole.log(res.engine, res.analysesRun, res.ac ?? res.tran ?? res.op);`;
    }
  };

  const handleRunApiPlayground = async () => {
    setApiTesting(true);
    const t0 = performance.now();
    try {
      let result: unknown;
      switch (selectedMethodId) {
        case 'health':
          result = spiceClient.health();
          break;
        case 'presets':
          result = spiceClient.presets();
          break;
        case 'parse':
          result = spiceClient.parse(netlist);
          break;
        case 'chapterNetlist':
          result = await spiceClient.chapterNetlist('rc', { rKohm: 10, cUf: 10, freqHz: 60 }, true);
          break;
        default:
          result = await spiceClient.simulate(netlist);
          break;
      }
      setApiStatus({ ok: true, ms: Number((performance.now() - t0).toFixed(1)) });
      setApiResponseText(JSON.stringify(result, null, 2));
    } catch (err) {
      setApiStatus({ ok: false, ms: Number((performance.now() - t0).toFixed(1)) });
      setApiResponseText(
        JSON.stringify(
          { ok: false, error: err instanceof Error ? err.message : 'Ngspice WASM 執行失敗' },
          null,
          2,
        ),
      );
    } finally {
      setApiTesting(false);
    }
  };

  const handleCopySnippet = async () => {
    try {
      await navigator.clipboard.writeText(getApiSnippet());
      setCopiedSnippet(true);
      onNotify('已複製程式碼範例');
      setTimeout(() => setCopiedSnippet(false), 1800);
    } catch {
      onNotify('瀏覽器不支援自動複製，請手動選取');
    }
  };

  const availableChannels: string[] = [];
  if (sim) {
    sim.nodes.forEach((n) => availableChannels.push(`V(${n})`));
    if (sim.tran) {
      Object.keys(sim.tran.branchCurrents).forEach((k) => availableChannels.push(k));
    } else if (sim.dc) {
      Object.keys(sim.dc.branchCurrents).forEach((k) => availableChannels.push(k));
    }
  }

  const activeMethodDoc = health.methods.find((m) => m.id === selectedMethodId) || health.methods[0];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
        <div>
          <div className="mb-1.5 flex flex-wrap items-center gap-2 font-mono-num text-xs text-[var(--ink-muted)]">
            <span className="font-bold text-[var(--accent)]">NGSPICE 46 WASM</span>
            <span aria-hidden="true">·</span>
            <span>純前端 Web Worker · 零後端</span>
            <span aria-hidden="true">·</span>
            <span>.OP / .DC / .AC / .TRAN</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--ink-primary)] sm:text-[1.75rem]">
            Ngspice 46 純前端模擬實驗室與 WASM API
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--ink-secondary)]">
            於瀏覽器 Web Worker 內直接執行開源 Ngspice 46 WebAssembly（與 PySpice 相同核心），零伺服器成本、免 CORS、可直接靜態部署於 GitHub Pages。
          </p>
        </div>

        {/* Workspace Mode Switcher */}
        <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1">
          <button
            type="button"
            onClick={() => setActiveTab('lab')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              activeTab === 'lab'
                ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs'
                : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <Wrench className="h-3.5 w-3.5" />
            互動模擬實驗室
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('api')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              activeTab === 'api'
                ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs'
                : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <Cpu className="h-3.5 w-3.5" />
            前端 WASM API 文件與測試
          </button>
        </div>
      </div>

      {activeTab === 'lab' ? (
        <div className="grid gap-5 xl:grid-cols-12">
          {/* Left: Netlist Editor & Presets */}
          <div className="space-y-4 xl:col-span-5">
            <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="spice-preset-select" className="text-xs font-bold text-[var(--ink-primary)]">
                  載入範例電路（內建標準 SPICE Netlist）
                </label>
                <span className="font-mono-num text-[11px] text-[var(--ink-muted)]">
                  {presets.length} 組內建範例
                </span>
              </div>

              <select
                id="spice-preset-select"
                value={selectedPresetId}
                onChange={(e) => handlePresetChange(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--ink-primary)] focus:border-[var(--accent)] focus:outline-none"
              >
                {selectedPresetId === 'custom' && (
                  <option value="custom">自訂 / 章節帶入：{initialTitle || 'Custom Circuit'}</option>
                )}
                {presets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>

              {selectedPresetId !== 'custom' && presets.find((p) => p.id === selectedPresetId) && (
                <p className="text-xs text-[var(--ink-secondary)]">
                  {presets.find((p) => p.id === selectedPresetId)?.description}
                </p>
              )}

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="spice-netlist-editor" className="text-xs font-bold text-[var(--ink-primary)]">
                    SPICE Netlist 編輯器
                  </label>
                  <span className="font-mono-num text-[11px] text-[var(--ink-muted)]">
                    支援 R C L V I E G D M S Q J K X
                  </span>
                </div>
                <textarea
                  id="spice-netlist-editor"
                  value={netlist}
                  onChange={(e) => setNetlist(e.target.value)}
                  rows={14}
                  spellCheck={false}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] p-3 font-mono-num text-xs leading-relaxed text-[var(--ink-primary)] focus:border-[var(--accent)] focus:outline-none"
                  placeholder="* 輸入標準 SPICE Netlist..."
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void executeSimulation(netlist)}
                  disabled={simLoading}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60 whitespace-nowrap"
                >
                  {simLoading ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                  執行 Ngspice WASM 模擬
                </button>
                <button
                  type="button"
                  onClick={handleValidateSyntax}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] whitespace-nowrap"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  語法檢查
                </button>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-[var(--trace-err)] bg-[var(--trace-err-soft)] px-3 py-2 text-xs font-medium text-[var(--trace-err)]"
                >
                  {error}
                </div>
              )}

              {parseFeedback && (
                <div className="rounded-lg border border-[var(--trace-on)] bg-[var(--trace-on-soft)] px-3 py-2 text-xs font-medium text-[var(--trace-on)]">
                  {parseFeedback}
                </div>
              )}
            </div>
          </div>

          {/* Right: Always-visible Reference Schematic + Live Waveforms */}
          <div className="space-y-4 xl:col-span-7">
            <div
              className={`rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs space-y-4 transition-opacity duration-150 ${
                simLoading && sim ? 'opacity-70' : 'opacity-100'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-num text-[11px] font-semibold text-[var(--ink-muted)]">
                  SCHEMATIC REFERENCE · LIVE SYNC
                </span>
                <button
                  type="button"
                  onClick={() => setShowSchematic((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                >
                  {showSchematic ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  {showSchematic ? '隱藏電路圖' : '顯示電路圖'}
                </button>
              </div>

              {showSchematic && netlist && (
                <SpiceSchematic
                  netlist={netlist}
                  sim={sim}
                  selectedChannels={selectedChannels}
                  onToggleChannel={toggleChannel}
                />
              )}

              {!sim ? (
                <div className="py-12 text-center text-sm text-[var(--ink-muted)]">
                  {simLoading
                    ? '正在瀏覽器 Web Worker 內啟動 Ngspice 46 WASM 求解...'
                    : '點擊「執行 Ngspice WASM 模擬」查看分析結果。'}
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                    <div>
                      <h2 className="text-[1.02rem] font-bold text-[var(--ink-primary)]">{sim.title}</h2>
                      <div className="font-mono-num text-xs text-[var(--ink-muted)]">
                        {simLoading
                          ? '正在瀏覽器 Web Worker 重新求解...'
                          : `${sim.nodes.length} 節點 · ${sim.elements.length} 元件 · 本地 WASM 耗時 ${sim.elapsedMs} ms`}
                      </div>
                    </div>

                    <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1">
                      {sim.ac && (
                        <button
                          type="button"
                          onClick={() => setResultTab('AC')}
                          className={`rounded-md px-2.5 py-1 text-xs font-semibold ${resultTab === 'AC' ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs' : 'text-[var(--ink-secondary)]'}`}
                        >
                          AC 波德圖
                        </button>
                      )}
                      {sim.tran && (
                        <button
                          type="button"
                          onClick={() => setResultTab('TRAN')}
                          className={`rounded-md px-2.5 py-1 text-xs font-semibold ${resultTab === 'TRAN' ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs' : 'text-[var(--ink-secondary)]'}`}
                        >
                          TRAN 暫態
                        </button>
                      )}
                      {sim.dc && (
                        <button
                          type="button"
                          onClick={() => setResultTab('DC')}
                          className={`rounded-md px-2.5 py-1 text-xs font-semibold ${resultTab === 'DC' ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs' : 'text-[var(--ink-secondary)]'}`}
                        >
                          DC 掃描
                        </button>
                      )}
                      {sim.op && (
                        <button
                          type="button"
                          onClick={() => setResultTab('OP')}
                          className={`rounded-md px-2.5 py-1 text-xs font-semibold ${resultTab === 'OP' ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs' : 'text-[var(--ink-secondary)]'}`}
                        >
                          OP 工作點
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setResultTab('JSON')}
                        className={`rounded-md px-2.5 py-1 text-xs font-semibold ${resultTab === 'JSON' ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs' : 'text-[var(--ink-secondary)]'}`}
                      >
                        JSON
                      </button>
                    </div>
                  </div>

                  {/* Probe Channel Selector */}
                  {(resultTab === 'AC' || resultTab === 'TRAN' || resultTab === 'DC') && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="mr-1 text-xs font-medium text-[var(--ink-secondary)]">探棒通道：</span>
                      {(resultTab === 'AC' ? sim.nodes.map((n) => `V(${n})`) : availableChannels).map((ch) => {
                        const active = selectedChannels.includes(ch);
                        return (
                          <button
                            key={ch}
                            type="button"
                            onClick={() => toggleChannel(ch)}
                            className={`rounded-md border px-2 py-1 font-mono-num text-xs transition-colors ${
                              active
                                ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-semibold text-[var(--trace-accent)]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                            }`}
                          >
                            {ch}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {resultTab === 'AC' && sim.ac && (
                    <AcBodeChart
                      ac={sim.ac}
                      selectedNodes={selectedChannels
                        .map((c) => (c.startsWith('V(') ? c.slice(2, -1) : c))
                        .filter((n) => Boolean(sim.ac?.nodes[n]))}
                    />
                  )}

                  {resultTab === 'TRAN' && sim.tran && (
                    <div className="space-y-3">
                      <TranChartWrapper tran={sim.tran} selectedChannels={selectedChannels} />
                      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 font-mono-num text-xs">
                        {selectedChannels
                          .filter((ch) => Boolean(sim.tran?.metrics[ch]))
                          .map((ch) => {
                            const m = sim.tran!.metrics[ch];
                            const unit = ch.startsWith('I(') ? 'A' : 'V';
                            return (
                              <div
                                key={ch}
                                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-2.5"
                              >
                                <div className="font-bold text-[var(--ink-primary)]">{ch}</div>
                                <div className="text-[var(--ink-secondary)]">
                                  穩態均值：{formatEng(m.steadyAvg, unit)}
                                </div>
                                <div className="text-[var(--ink-secondary)]">
                                  穩態漣波：{formatEng(m.steadyPkPk, unit)} · RMS：{formatEng(m.rms, unit)}
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    </div>
                  )}

                  {resultTab === 'DC' && sim.dc && (
                    <DcChartWrapper dc={sim.dc} selectedChannels={selectedChannels} />
                  )}

                  {resultTab === 'OP' && sim.op && (
                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5">
                        <div className="mb-2 text-xs font-bold text-[var(--ink-primary)]">直流節點電壓 (.OP)</div>
                        <table className="w-full font-mono-num text-xs">
                          <tbody>
                            {Object.entries(sim.op.nodeVoltages).map(([n, v]) => (
                              <tr key={n} className="border-b border-[var(--border-subtle)]/50 last:border-0">
                                <td className="py-1.5 text-[var(--ink-secondary)]">V({n})</td>
                                <td className="py-1.5 text-right font-semibold text-[var(--trace-accent)]">
                                  {formatEng(v, 'V')}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5">
                        <div className="mb-2 text-xs font-bold text-[var(--ink-primary)]">支路電流與功耗</div>
                        <table className="w-full font-mono-num text-xs">
                          <tbody>
                            {Object.entries(sim.op.branchCurrents).map(([k, i]) => (
                              <tr key={k} className="border-b border-[var(--border-subtle)]/50">
                                <td className="py-1.5 text-[var(--ink-secondary)]">{k}</td>
                                <td className="py-1.5 text-right text-[var(--trace-on)]">{formatEng(i, 'A')}</td>
                              </tr>
                            ))}
                            {Object.entries(sim.op.elementPower).map(([el, p]) => (
                              <tr key={el} className="border-b border-[var(--border-subtle)]/50 last:border-0">
                                <td className="py-1.5 text-[var(--ink-muted)]">P({el})</td>
                                <td className="py-1.5 text-right text-[var(--trace-off)]">{formatEng(p, 'W')}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {resultTab === 'JSON' && (
                    <pre className="max-h-96 overflow-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5 font-mono-num text-xs text-[var(--ink-primary)]">
                      {JSON.stringify(sim, null, 2)}
                    </pre>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* Tab 2: Pure-Frontend Browser WASM API Documentation & Live Playground */
        <div className="grid gap-5 xl:grid-cols-12">
          <div className="space-y-4 xl:col-span-5">
            <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs space-y-3">
              <h2 className="text-[1.02rem] font-bold text-[var(--ink-primary)]">
                瀏覽器 Ngspice WASM API 清單
              </h2>
              <div className="space-y-2">
                {health.methods.map((m) => {
                  const selected = selectedMethodId === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedMethodId(m.id)}
                      className={`w-full rounded-lg border p-3 text-left transition-colors ${
                        selected
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-center gap-2 font-mono-num text-xs">
                        <span
                          className={`font-bold ${
                            m.kind === 'SYNC' ? 'text-[var(--trace-on)]' : 'text-[var(--trace-accent)]'
                          }`}
                        >
                          {m.kind}
                        </span>
                        <span className="font-semibold text-[var(--ink-primary)]">{m.call}</span>
                      </div>
                      <div className="mt-1 text-xs text-[var(--ink-secondary)]">{m.description}</div>
                    </button>
                  );
                })}
              </div>

              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5 font-mono-num text-xs space-y-1 text-[var(--ink-secondary)]">
                <div className="font-sans font-bold text-[var(--ink-primary)]">
                  純前端靜態部署架構（GitHub Pages Ready）
                </div>
                <div>執行環境：Browser Web Worker (零後端 / 零 CORS)</div>
                <div>元件：{health.supportedElements.join(', ')}</div>
                <div>分析：{health.supportedAnalyses.join(' · ')}</div>
                <div>電源波形：{health.supportedSources.join(', ')}</div>
                <div>
                  安全上限：{health.limits.maxElements} 元件 / {health.limits.maxNodes} 節點 / {health.limits.maxPoints} 點
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-4 xl:col-span-7">
            <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Terminal className="h-4 w-4 text-[var(--accent)]" />
                  <h2 className="text-[1.02rem] font-bold text-[var(--ink-primary)]">
                    互動呼叫範例 · <span className="font-mono-num text-sm">{activeMethodDoc.call}</span>
                  </h2>
                </div>

                <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5">
                  {(['browser', 'worker', 'pyspice'] as const).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => setApiLang(lang)}
                      className={`rounded-md px-2.5 py-1 font-mono-num text-xs font-medium whitespace-nowrap ${
                        apiLang === lang
                          ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs'
                          : 'text-[var(--ink-secondary)]'
                      }`}
                    >
                      {lang === 'browser'
                        ? 'Browser JS'
                        : lang === 'worker'
                          ? 'ESM Worker'
                          : 'PySpice'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="relative">
                <pre className="overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5 font-mono-num text-xs leading-relaxed text-[var(--ink-primary)]">
                  {getApiSnippet()}
                </pre>
                <button
                  type="button"
                  onClick={() => void handleCopySnippet()}
                  className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                >
                  {copiedSnippet ? <Check className="h-3.5 w-3.5 text-[var(--trace-on)]" /> : <Copy className="h-3.5 w-3.5" />}
                  複製
                </button>
              </div>

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => void handleRunApiPlayground()}
                  disabled={apiTesting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-60"
                >
                  {apiTesting ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Code2 className="h-3.5 w-3.5" />}
                  執行本地 WASM API
                </button>

                {apiStatus && (
                  <span
                    className={`font-mono-num text-xs font-semibold ${
                      apiStatus.ok ? 'text-[var(--trace-on)]' : 'text-[var(--trace-err)]'
                    }`}
                  >
                    {apiStatus.ok ? 'WASM OK' : 'WASM ERROR'} · {apiStatus.ms} ms
                  </span>
                )}
              </div>

              {apiResponseText && (
                <div>
                  <div className="mb-1 text-xs font-semibold text-[var(--ink-secondary)]">本地 WASM 回傳 JSON</div>
                  <pre className="max-h-80 overflow-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5 font-mono-num text-xs leading-relaxed text-[var(--ink-primary)]">
                    {apiResponseText}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
