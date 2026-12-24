import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  MessageSquare,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  Square,
  Trash2,
  X,
} from 'lucide-react';

export interface AssistantContextInfo {
  viewId: string;
  viewName: string;
  chapterTitle?: string;
  chapterSummary?: string;
  activeNetlist?: string;
}

interface CircuitAssistantProps {
  context: AssistantContextInfo;
  onLoadNetlistInLab: (netlist: string, title: string) => void;
  onNotify: (msg: string) => void;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  error?: boolean;
}

const API_KEY_STORAGE = 'gogan_gemini_api_key_v1';
const MODEL_STORAGE = 'gogan_gemini_model_v1';
const DEFAULT_MODEL = 'gemini-3.8-flash';
const CUSTOM_MODEL_SENTINEL = '__custom__';

const MODEL_OPTIONS = [
  { id: 'gemini-3.8-flash', label: 'gemini-3.8-flash（推薦・工程高推理・免費可用）' },
  { id: 'gemini-helium', label: 'gemini-helium（最新 Gemini 4 主力・高速免費可用）' },
  { id: 'gemini-3.5-flash-lite', label: 'gemini-3.5-flash-lite（極速輕量・省額度免費可用）' },
  { id: 'gemini-4-hydrogen', label: 'gemini-4-hydrogen（Gemini 4 通用推理・免費可用）' },
  { id: 'gemini-3.6-flash', label: 'gemini-3.6-flash（穩定版通用模型・免費可用）' },
  { id: 'gemini-4-neon', label: 'gemini-4-neon（進階工程深度推理・需付費金鑰）' },
  { id: 'gemini-4-carbon', label: 'gemini-4-carbon（旗艦最高深度推理・需付費金鑰）' },
] as const;

const LEGACY_MODEL_MIGRATIONS: Record<string, string> = {
  'gemini-2.5-pro': 'gemini-3.8-flash',
  'gemini-2.5-flash': 'gemini-3.8-flash',
  'gemini-2.5-flash-lite': 'gemini-3.5-flash-lite',
  'gemini-4-argon': 'gemini-4-carbon',
  'gemini-3.1-flash-lite': 'gemini-3.5-flash-lite',
  'gemini-3.7-flash': 'gemini-3.8-flash',
};

function normalizeAndMigrateModel(raw: string): string {
  const cleaned = raw.trim().replace(/^models\//i, '');
  if (!cleaned) return DEFAULT_MODEL;
  return LEGACY_MODEL_MIGRATIONS[cleaned.toLowerCase()] ?? cleaned;
}

const FREE_FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-4-hydrogen',
  'gemini-helium',
  'gemini-3.6-flash',
] as const;
const FIRST_TOKEN_TIMEOUT_MS = 10_000;

function isTransientOverloadError(rawMsg: string): boolean {
  return /\b(502|503|504)\b|UNAVAILABLE|service_unavailable|high demand|overloaded|temporarily unavailable|try again later|timed out|timeout|stalled/i.test(
    rawMsg,
  );
}

function isRateLimitError(rawMsg: string): boolean {
  return /\b429\b|RESOURCE_EXHAUSTED|rate limit|quota/i.test(rawMsg);
}

function getFallbackChain(primaryModel: string): string[] {
  const seen = new Set<string>([primaryModel.toLowerCase()]);
  const chain: string[] = [primaryModel];
  for (const candidate of FREE_FALLBACK_MODELS) {
    const key = candidate.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      chain.push(candidate);
    }
  }
  return chain;
}

const CIRCUIT_ASSISTANT_SYSTEM_INSTRUCTION = `你是「GOGAN 的電路設計」專屬的電子電路與 SPICE 模擬助教，專門協助使用者解決類比電路、電源轉換（Buck / LDO）、運算放大器（OPA）、功率半導體（MOSFET / BMS）、戴維寧等效、RC 濾波器與 Ngspice 電路模擬問題。

回覆規範：
1. 一律使用**繁體中文**與台灣電子工程常用術語（如電阻、電容、電感、波德圖、虛短虛斷、導通損耗、漣波、暫態模擬）。
2. 先給清晰結論，再分點補充關鍵公式、直覺物理意義與實務選型注意事項；避免冗長空話，單次回覆控制在容易閱讀的篇幅。
3. 數學公式使用易讀的純文字／Unicode 格式（例如 fc = 1 / (2πRC)、ΔI_L = (Vin − Vout)·D / (L·fsw)），不要輸出難以閱讀的原始 LaTeX 語法。
4. 當使用者要求電路範例、參數驗算或 SPICE Netlist 時，請提供一段完整可直接在 **Ngspice 46** 執行的標準 Netlist，並用 \`\`\`spice ... \`\`\` 程式碼區塊包起來（必須含第一行 \`* 標題\`、接地節點 \`0\`、至少一個分析指令 \`.OP\` / \`.DC\` / \`.AC\` / \`.TRAN\`、以及結尾 \`.END\`；支援 R, C, L, V, I, E, G, F, H, B, D, M, S, W, Q, J, K, X 與 \`.SUBCKT / .ENDS\`，不使用 \`.include\` / \`.lib\` / \`.control\`）。
5. 若使用者目前正在檢視特定章節或 Netlist（會附在脈絡資訊中），優先結合該章節內容與元件數值作答。`;

function readStorage(key: string): string {
  try {
    return (window.localStorage.getItem(key) || '').trim();
  } catch {
    return '';
  }
}

function writeStorage(key: string, value: string): void {
  try {
    if (value) window.localStorage.setItem(key, value);
    else window.localStorage.removeItem(key);
  } catch {
    // ignore storage errors
  }
}

function buildInteractionInput(
  question: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
  context: AssistantContextInfo,
) {
  const contextLines: string[] = [];
  if (context.chapterTitle) {
    contextLines.push(`使用者目前瀏覽頁面：${context.chapterTitle.slice(0, 140)}`);
  } else if (context.viewName) {
    contextLines.push(`使用者目前瀏覽頁面：${context.viewName.slice(0, 140)}`);
  }
  if (context.chapterSummary) {
    contextLines.push(`章節摘要：${context.chapterSummary.slice(0, 300)}`);
  }
  if (context.activeNetlist) {
    contextLines.push(`目前 SPICE 編輯器 Netlist：\n${context.activeNetlist.slice(0, 2200)}`);
  }
  const contextBlock =
    contextLines.length > 0
      ? `[當前網站學習脈絡]\n${contextLines.join('\n').slice(0, 4000)}\n\n`
      : '';

  const safeHistory = history.slice(-10);
  if (safeHistory.length === 0) {
    return `${contextBlock}${question}`;
  }

  const steps: Array<{
    type: 'user_input' | 'model_output';
    content: Array<{ type: 'text'; text: string }>;
  }> = safeHistory.map((m) => ({
    type: m.role === 'user' ? 'user_input' : 'model_output',
    content: [{ type: 'text', text: m.content.slice(0, 3000) }],
  }));

  steps.push({
    type: 'user_input',
    content: [{ type: 'text', text: `${contextBlock}${question}` }],
  });

  return steps;
}

const STARTER_PROMPTS: Record<string, string[]> = {
  rc: [
    '為什麼截止頻率 fc 處振幅是 -3 dB 且相移 -45°？',
    '幫我設計一個 fc ≈ 1kHz 的 RC 低通濾波器，附 Ngspice Netlist',
    '一階低通跟二階濾波器在衰減斜率上差多少？',
  ],
  opa: [
    '什麼情況下 OPA 的「虛短虛斷」會失效？',
    '反相與非反相放大器的輸入阻抗差異與選型建議',
    '寫一個增益為 +5 倍的非反相 OPA Ngspice Netlist',
  ],
  thevenin: [
    '分壓電路後面直接接 ADC 為什麼會量不準（負載效應）？',
    '怎麼實務計算多級電路的戴維寧等效電阻 Rth？',
  ],
  mosfet: [
    'MOSFET 導通損耗與開關損耗哪個比較容易讓元件發燙？',
    '為什麼驅動閘極常常要串一顆幾歐姆的閘極電阻 Rg？',
  ],
  buck: [
    'Buck 轉換器在 CCM 與 DCM 模式下電感電流波形差在哪？',
    '為什麼 Buck 的 SW 節點會產生振鈴（Ringing）？怎麼抑制？',
    '給我一個 24V 轉 5V 的 Buck Ngspice 暫態模擬 Netlist',
  ],
  ldo: [
    'Buck + LDO 兩級架構為什麼比單顆 LDO 更省電又低雜訊？',
    'LDO 的輸出電容 ESR 太小或太大會造成什麼問題？',
  ],
  'buck-design': [
    '高壓非絕緣 DCM Buck 選電感時，飽和電流 Isat 要抓多少餘量？',
    '快恢復二極體 trr 太慢對高壓 Buck 有什麼危害？',
  ],
  spice: [
    '幫我檢查目前的 Netlist 拓撲與參數是否合理',
    '寫一個 fc = 1kHz 的二階 RLC 低通濾波器 Ngspice Netlist',
    'Ngspice 做 .TRAN 模擬時什麼時候需要加 UIC？',
  ],
  default: [
    'RC 低通濾波器要怎麼挑選 R 和 C 才不會受負載影響？',
    'Buck 降壓與 LDO 線性穩壓器在專案中該怎麼取捨？',
    '幫我寫一個簡單的 RLC 諧振濾波器 Ngspice Netlist',
  ],
};

function isSpiceBlock(lang: string, code: string): boolean {
  const l = lang.trim().toLowerCase();
  if (l === 'spice' || l === 'cir' || l === 'sp' || l === 'netlist' || l === 'ngspice') {
    return true;
  }
  return /^\s*\.(end|op|ac|dc|tran)\b/im.test(code) && /\n\s*\.end\b/i.test(code);
}

function extractNetlistTitle(code: string): string {
  const firstLine = code
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  if (!firstLine) return '小助手範例電路';
  return firstLine.replace(/^\*+\s*/, '').slice(0, 60) || '小助手範例電路';
}

function renderInlineFormatted(text: string): React.ReactNode[] {
  // Parse **bold** and `inline code` safely into React nodes (no raw HTML)
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[var(--ink-primary)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-1 py-0.5 font-mono-num text-[11px] text-[var(--ink-primary)]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

interface ParsedSegment {
  type: 'text' | 'code';
  content: string;
  lang?: string;
}

function splitMarkdownSegments(raw: string): ParsedSegment[] {
  const segments: ParsedSegment[] = [];
  const regex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(raw)) !== null) {
    if (match.index > lastIdx) {
      segments.push({ type: 'text', content: raw.slice(lastIdx, match.index) });
    }
    segments.push({
      type: 'code',
      lang: match[1] || '',
      content: match[2].trim(),
    });
    lastIdx = regex.lastIndex;
  }

  if (lastIdx < raw.length) {
    segments.push({ type: 'text', content: raw.slice(lastIdx) });
  }
  return segments;
}

const MessageContent: React.FC<{
  text: string;
  onLoadNetlist: (code: string) => void;
  onCopyCode: (code: string) => void;
}> = ({ text, onLoadNetlist, onCopyCode }) => {
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const segments = useMemo(() => splitMarkdownSegments(text), [text]);

  return (
    <div className="space-y-2.5 text-[13px] leading-relaxed">
      {segments.map((seg, idx) => {
        if (seg.type === 'code') {
          const spice = isSpiceBlock(seg.lang || '', seg.content);
          return (
            <div
              key={idx}
              className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1.5">
                <span className="font-mono-num text-[10px] font-bold uppercase text-[var(--ink-muted)]">
                  {spice ? 'SPICE Netlist' : seg.lang || 'CODE'}
                </span>
                <div className="flex items-center gap-1.5">
                  {spice && (
                    <button
                      type="button"
                      onClick={() => onLoadNetlist(seg.content)}
                      className="inline-flex items-center gap-1 rounded bg-[var(--accent)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
                    >
                      <Play className="h-3 w-3" />
                      帶入 Ngspice 模擬
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onCopyCode(seg.content);
                      setCopiedIdx(idx);
                      setTimeout(() => setCopiedIdx((c) => (c === idx ? null : c)), 1500);
                    }}
                    className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  >
                    {copiedIdx === idx ? (
                      <Check className="h-3 w-3 text-[var(--trace-on)]" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    複製
                  </button>
                </div>
              </div>
              <pre className="overflow-x-auto p-2.5 font-mono-num text-[11.5px] leading-relaxed text-[var(--ink-primary)]">
                {seg.content}
              </pre>
            </div>
          );
        }

        const lines = seg.content.split('\n');
        return (
          <div key={idx} className="space-y-1">
            {lines.map((line, lIdx) => {
              const trimmed = line.trim();
              if (!trimmed) return <div key={lIdx} className="h-1" />;
              if (trimmed.startsWith('### ')) {
                return (
                  <div key={lIdx} className="pt-1 text-xs font-bold text-[var(--ink-primary)]">
                    {renderInlineFormatted(trimmed.slice(4))}
                  </div>
                );
              }
              if (trimmed.startsWith('## ')) {
                return (
                  <div key={lIdx} className="pt-1 text-[13px] font-bold text-[var(--ink-primary)]">
                    {renderInlineFormatted(trimmed.slice(3))}
                  </div>
                );
              }
              if (/^[-*•]\s+/.test(trimmed)) {
                return (
                  <div key={lIdx} className="flex gap-2 pl-1">
                    <span className="mt-0.5 text-[var(--accent)]">•</span>
                    <span className="flex-1">{renderInlineFormatted(trimmed.replace(/^[-*•]\s+/, ''))}</span>
                  </div>
                );
              }
              if (/^\d+\.\s+/.test(trimmed)) {
                const matchNum = trimmed.match(/^(\d+\.)\s+(.*)$/);
                return (
                  <div key={lIdx} className="flex gap-1.5 pl-0.5">
                    <span className="font-mono-num font-semibold text-[var(--accent)]">
                      {matchNum?.[1]}
                    </span>
                    <span className="flex-1">{renderInlineFormatted(matchNum?.[2] || trimmed)}</span>
                  </div>
                );
              }
              return <p key={lIdx}>{renderInlineFormatted(trimmed)}</p>;
            })}
          </div>
        );
      })}
    </div>
  );
};

export const CircuitAssistant: React.FC<CircuitAssistantProps> = ({
  context,
  onLoadNetlistInLab,
  onNotify,
}) => {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [statusHint, setStatusHint] = useState<string>('');

  // BYOK & dual-track backend detection
  const [apiKey, setApiKey] = useState<string>(() => readStorage(API_KEY_STORAGE));
  const [model, setModel] = useState<string>(() =>
    normalizeAndMigrateModel(readStorage(MODEL_STORAGE)),
  );
  const [detectedModels, setDetectedModels] = useState<Array<{ id: string; label: string }>>([]);
  const [detectingModels, setDetectingModels] = useState(false);
  const [useCustomModel, setUseCustomModel] = useState(false);
  const [customModelInput, setCustomModelInput] = useState('');
  const [serverReady, setServerReady] = useState<boolean | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [draftKey, setDraftKey] = useState<string>('');
  const [draftModel, setDraftModel] = useState<string>(DEFAULT_MODEL);
  const [showKey, setShowKey] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const keyInputRef = useRef<HTMLInputElement>(null);
  const probedRef = useRef(false);
  const autoOpenedSettingsRef = useRef(false);

  const starters = STARTER_PROMPTS[context.viewId] || STARTER_PROMPTS.default;

  // Persist migrated legacy model ID (e.g. gemini-2.5-pro -> gemini-3.8-flash) immediately
  useEffect(() => {
    const rawSaved = readStorage(MODEL_STORAGE);
    const migrated = normalizeAndMigrateModel(rawSaved);
    if (rawSaved && rawSaved !== migrated) {
      writeStorage(MODEL_STORAGE, migrated);
      setModel(migrated);
    }
  }, []);

  const syncDraftFromCurrent = (targetKey = apiKey, targetModel = model) => {
    const isKnown =
      MODEL_OPTIONS.some((o) => o.id === targetModel) ||
      detectedModels.some((o) => o.id === targetModel);
    setDraftKey(targetKey);
    if (isKnown) {
      setUseCustomModel(false);
      setDraftModel(targetModel);
      setCustomModelInput('');
    } else {
      setUseCustomModel(true);
      setDraftModel(CUSTOM_MODEL_SENTINEL);
      setCustomModelInput(targetModel);
    }
  };

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, streaming, open]);

  useEffect(() => {
    if (!open) return;
    if (!probedRef.current) {
      probedRef.current = true;
      const isStaticGithubPages =
        typeof window !== 'undefined' && /\.github\.io$/i.test(window.location.hostname);
      if (isStaticGithubPages) {
        setServerReady(false);
      } else {
        void (async () => {
          try {
            const resp = await fetch('./api/assistant/health', {
              method: 'GET',
              headers: { Accept: 'application/json' },
            });
            const ct = resp.headers.get('content-type') || '';
            if (resp.ok && ct.includes('application/json')) {
              const data = (await resp.json()) as { configured?: boolean };
              setServerReady(Boolean(data?.configured));
            } else {
              setServerReady(false);
            }
          } catch {
            setServerReady(false);
          }
        })();
      }
    }
    setTimeout(() => inputRef.current?.focus(), 60);
  }, [open]);

  // Auto-expand settings once when static host has no backend and user hasn't saved a key
  useEffect(() => {
    if (open && !apiKey && serverReady === false && !autoOpenedSettingsRef.current) {
      autoOpenedSettingsRef.current = true;
      syncDraftFromCurrent('', model);
      setSettingsOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, apiKey, serverReady, model]);

  const toggleSettings = () => {
    setSettingsOpen((prev) => {
      const next = !prev;
      if (next) {
        syncDraftFromCurrent(apiKey, model);
        setShowKey(false);
        setTimeout(() => keyInputRef.current?.focus(), 60);
      }
      return next;
    });
  };

  const handleDetectModels = async () => {
    const keyToTest = (draftKey.trim() || apiKey).trim();
    if (!keyToTest) {
      onNotify('請先貼上 Gemini API Key 再偵測模型');
      keyInputRef.current?.focus();
      return;
    }
    setDetectingModels(true);
    try {
      const resp = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100',
        {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            'x-goog-api-key': keyToTest,
          },
        },
      );
      if (!resp.ok) {
        onNotify(`無法讀取模型清單（HTTP ${resp.status}），請確認 API Key 是否有效`);
        return;
      }
      const data = (await resp.json()) as {
        models?: Array<{
          name?: string;
          displayName?: string;
          supportedGenerationMethods?: string[];
        }>;
      };
      const presetIds = new Set<string>(MODEL_OPTIONS.map((o) => o.id));
      const seen = new Set<string>();
      const extras: Array<{ id: string; label: string }> = [];

      for (const m of data.models || []) {
        const id = (m.name || '').trim().replace(/^models\//i, '');
        if (!id || presetIds.has(id) || seen.has(id)) continue;
        if (
          /(embedding|tts|imagen|image|lyria|genie|transcribe|live|robotics|decision|aqa|veo|audio|computer-use)/i.test(
            id,
          )
        ) {
          continue;
        }
        if (/^gemini-2\.0/i.test(id) || /^gemini-2\.5-(pro|flash)(-|$)/i.test(id)) {
          continue;
        }
        seen.add(id);
        const label =
          m.displayName && m.displayName !== id ? `${id}（${m.displayName}）` : id;
        extras.push({ id, label });
      }

      extras.sort((a, b) => a.id.localeCompare(b.id));
      setDetectedModels(extras);
      onNotify(
        extras.length > 0
          ? `已從金鑰讀取可用模型清單（額外偵測到 ${extras.length} 個）`
          : '已從金鑰讀取可用模型清單',
      );
    } catch {
      onNotify('無法讀取模型清單，請確認網路連線與 API Key 是否有效');
    } finally {
      setDetectingModels(false);
    }
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedKey = draftKey.trim();
    const rawChosen = useCustomModel ? customModelInput : draftModel;
    const chosenModel = normalizeAndMigrateModel(rawChosen);
    setApiKey(cleanedKey);
    setModel(chosenModel);
    writeStorage(API_KEY_STORAGE, cleanedKey);
    writeStorage(MODEL_STORAGE, chosenModel);
    setSettingsOpen(false);
    setShowKey(false);
    onNotify(`已儲存設定（模型：${chosenModel}）`);
  };

  const handleClearKey = () => {
    setApiKey('');
    setDraftKey('');
    setDetectedModels([]);
    setShowKey(false);
    writeStorage(API_KEY_STORAGE, '');
    onNotify('已清除本機儲存的 Gemini API Key');
  };

  const stopStreaming = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
  };

  const resetChat = () => {
    stopStreaming();
    setMessages([]);
  };

  const sendMessage = async (rawText?: string) => {
    const question = (rawText ?? input).trim();
    if (!question || streaming) return;

    const historySnapshot = messages
      .filter((m) => !m.error && m.content.trim().length > 0)
      .slice(-10)
      .map((m) => ({ role: m.role, content: m.content }));

    // Case C: Static host with neither local API key nor configured backend
    if (!apiKey && !serverReady) {
      syncDraftFromCurrent('', model);
      setSettingsOpen(true);
      setTimeout(() => keyInputRef.current?.focus(), 60);
      setMessages((prev) => [
        ...prev,
        {
          id: `g-${Date.now()}`,
          role: 'assistant',
          error: true,
          content:
            '目前為純靜態網頁模式（無後端伺服器）。請先在上方「Gemini API 金鑰設定」填入你自己的 API Key（僅保存在本機瀏覽器 localStorage），儲存後即可開始提問與生成 Ngspice Netlist。',
        },
      ]);
      return;
    }

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: question,
    };
    const assistantId = `a-${Date.now() + 1}`;

    setMessages((prev) => [
      ...prev,
      userMsg,
      { id: assistantId, role: 'assistant', content: '' },
    ]);
    if (!rawText) setInput('');
    setStatusHint('');
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;
    const targetModel = normalizeAndMigrateModel(model);

    const appendDelta = (text: string) => {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId ? { ...m, content: m.content + text } : m,
        ),
      );
    };

    const setAssistantError = (errText: string) => {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, content: m.content || errText, error: !m.content }
            : m,
        ),
      );
    };

    try {
      if (apiKey) {
        // Case A: Pure-frontend BYOK streaming via official @google/genai Interactions API
        const { GoogleGenAI } = await import('@google/genai');
        const ai = new GoogleGenAI({ apiKey });
        const interactionInput = buildInteractionInput(question, historySnapshot, context);
        const candidates = getFallbackChain(targetModel);

        let emitted = false;
        let usedModel = targetModel;
        let fallbackReason: 'rate_limit' | 'overload' = 'overload';
        let primaryOverloadErr: unknown = null;
        let lastErr: unknown = null;

        for (let idx = 0; idx < candidates.length && !emitted; idx++) {
          const currentModel = candidates[idx];
          if (idx > 0) {
            setStatusHint(
              fallbackReason === 'rate_limit'
                ? `${targetModel} 免費額度已達上限（429），切換備援模型 ${currentModel} 中...`
                : `${targetModel} 暫時忙碌或逾時，切換備援模型 ${currentModel} 中...`,
            );
          }

          const attemptController = new AbortController();
          const onParentAbort = () => attemptController.abort();
          if (controller.signal.aborted) {
            attemptController.abort();
          } else {
            controller.signal.addEventListener('abort', onParentAbort, { once: true });
          }

          let timedOut = false;
          const firstTokenTimer = setTimeout(() => {
            timedOut = true;
            attemptController.abort();
          }, FIRST_TOKEN_TIMEOUT_MS);

          lastErr = null;
          try {
            const stream = await ai.interactions.create(
              {
                model: currentModel,
                input: interactionInput,
                system_instruction: CIRCUIT_ASSISTANT_SYSTEM_INSTRUCTION,
                generation_config: { thinking_level: 'low' },
                stream: true,
                store: false,
              },
              {
                fetch_options: { signal: attemptController.signal },
              },
            );

            for await (const event of stream) {
              if (
                event.event_type === 'step.delta' &&
                event.delta &&
                event.delta.type === 'text' &&
                event.delta.text
              ) {
                if (!emitted) {
                  clearTimeout(firstTokenTimer);
                }
                emitted = true;
                usedModel = currentModel;
                appendDelta(event.delta.text);
              }
            }
            break;
          } catch (attemptErr: unknown) {
            if (controller.signal.aborted) {
              throw attemptErr;
            }
            if (timedOut && !emitted) {
              const timeoutErr = new Error(
                `模型「${currentModel}」回應逾時（超過 ${FIRST_TOKEN_TIMEOUT_MS / 1000} 秒未開始輸出）`,
              );
              if (idx === 0) {
                primaryOverloadErr = primaryOverloadErr ?? timeoutErr;
              }
              lastErr = primaryOverloadErr ?? timeoutErr;
              continue;
            }
            if (emitted) {
              throw attemptErr;
            }

            const attemptMsg =
              attemptErr instanceof Error ? attemptErr.message : String(attemptErr);
            const rateLimited = isRateLimitError(attemptMsg);
            const canFallback = isTransientOverloadError(attemptMsg) || rateLimited;

            if (idx === 0) {
              if (!canFallback) {
                throw attemptErr;
              }
              if (rateLimited) {
                fallbackReason = 'rate_limit';
              }
              primaryOverloadErr = attemptErr;
              lastErr = attemptErr;
              continue;
            }

            if (
              canFallback ||
              /not found|404|not supported|deprecated|PERMISSION_DENIED|403|INVALID_ARGUMENT|400/i.test(
                attemptMsg,
              )
            ) {
              lastErr = primaryOverloadErr ?? attemptErr;
              continue;
            }

            throw attemptErr;
          } finally {
            clearTimeout(firstTokenTimer);
            controller.signal.removeEventListener('abort', onParentAbort);
          }
        }

        if (!emitted && lastErr !== null) {
          throw primaryOverloadErr ?? lastErr;
        }
        if (emitted && usedModel !== targetModel) {
          onNotify(
            fallbackReason === 'rate_limit'
              ? `${targetModel} 今日免費額度已達上限，本次已自動改由 ${usedModel} 回覆`
              : `${targetModel} 暫時忙碌或逾時，本次已自動改由 ${usedModel} 回覆`,
          );
        } else if (!emitted) {
          setAssistantError('小助手未回傳文字內容，請確認模型或稍後再試。');
        }
      } else {
        // Case B: Local or hosted backend SSE endpoint
        const resp = await fetch('./api/assistant/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            message: question,
            history: historySnapshot,
            model: targetModel,
            context: {
              viewName: context.viewName,
              chapterTitle: context.chapterTitle,
              chapterSummary: context.chapterSummary,
              activeNetlist: context.activeNetlist,
            },
          }),
        });

        const contentType = resp.headers.get('content-type') || '';
        if (!resp.ok || !contentType.includes('text/event-stream')) {
          let errText = '小助手暫時無法連線（請確認後端服務狀態或改用本機 API Key）。';
          try {
            const errJson = await resp.json();
            if (errJson?.error) errText = String(errJson.error);
          } catch {
            // ignore json parse error
          }
          setAssistantError(errText);
          return;
        }

        const reader = resp.body?.getReader();
        if (!reader) {
          throw new Error('瀏覽器不支援串流讀取');
        }

        const decoder = new TextDecoder();
        let buffer = '';

        const processServerChunk = (chunk: string) => {
          const line = chunk
            .split('\n')
            .find((l) => l.startsWith('data:'));
          if (!line) return;
          try {
            const payload = JSON.parse(line.slice(5).trim()) as {
              type?: string;
              text?: string;
              error?: string;
              message?: string;
              model?: string;
              reason?: string;
            };
            if (payload.type === 'delta' && payload.text) {
              appendDelta(payload.text);
            } else if (payload.type === 'status' && payload.message) {
              setStatusHint(payload.message);
            } else if (payload.type === 'fallback' && payload.model) {
              onNotify(
                payload.reason === 'rate_limit'
                  ? `${targetModel} 今日免費額度已達上限，本次已自動改由 ${payload.model} 回覆`
                  : `${targetModel} 暫時忙碌或逾時，本次已自動改由 ${payload.model} 回覆`,
              );
            } else if (payload.type === 'error' && payload.error) {
              setAssistantError(payload.error);
            }
          } catch {
            // ignore malformed chunk
          }
        };

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');

          const chunks = buffer.split('\n\n');
          buffer = chunks.pop() || '';
          for (const chunk of chunks) {
            processServerChunk(chunk);
          }
        }
        if (buffer.trim()) {
          processServerChunk(buffer);
        }
      }
    } catch (err: unknown) {
      const errName = (err as { name?: string })?.name || '';
      if (controller.signal.aborted || errName === 'AbortError' || errName === 'APIUserAbortError') {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId && !m.content ? { ...m, content: '（已停止回應）' } : m,
          ),
        );
      } else {
        const rawMsg = err instanceof Error ? err.message : String(err);
        if (/API_KEY_INVALID|API key not valid|UNAUTHENTICATED|401/i.test(rawMsg)) {
          syncDraftFromCurrent(apiKey, targetModel);
          setSettingsOpen(true);
          setAssistantError(
            'Gemini API 金鑰驗證失敗，請檢查上方設定中的 API Key 是否正確。',
          );
        } else if (isRateLimitError(rawMsg)) {
          setAssistantError(
            `模型「${targetModel}」與備援模型目前皆達 API 請求頻率或每日免費額度上限（HTTP 429）。請稍候再試，或點擊上方鑰匙圖示切換至 gemini-3.5-flash-lite。`,
          );
        } else if (/no longer available|not found|404|not supported|deprecated/i.test(rawMsg)) {
          syncDraftFromCurrent(apiKey, targetModel);
          setSettingsOpen(true);
          setAssistantError(
            `模型「${targetModel}」無法使用（${rawMsg}）。請於上方設定改選 gemini-3.5-flash-lite 或 gemini-helium。`,
          );
        } else if (/paid|billing|free tier|PERMISSION_DENIED|403/i.test(rawMsg)) {
          syncDraftFromCurrent(apiKey, targetModel);
          setSettingsOpen(true);
          setAssistantError(
            `此模型（${targetModel}）可能需要付費級 API Key 或無存取權限（${rawMsg}）。建議改選免費可用的 gemini-3.5-flash-lite 或 gemini-helium。`,
          );
        } else if (isTransientOverloadError(rawMsg)) {
          setAssistantError(
            `模型「${targetModel}」與備援模型目前皆因伺服器高負載或回應逾時暫時無法回覆（HTTP 503 / Timeout）。請稍候再試，或點擊上方鑰匙圖示直接選用 gemini-3.5-flash-lite。`,
          );
        } else {
          setAssistantError(
            rawMsg
              ? `Gemini API 錯誤：${rawMsg}`
              : '無法連線至 Gemini API 或電路小助手服務，請檢查網路與金鑰設定。',
          );
        }
      }
    } finally {
      abortRef.current = null;
      setStatusHint('');
      setStreaming(false);
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      onNotify('已複製程式碼');
    } catch {
      onNotify('瀏覽器不支援自動複製');
    }
  };

  const handleLoadNetlist = (code: string) => {
    onLoadNetlistInLab(code, extractNetlistTitle(code));
    onNotify('已將 Netlist 帶入 Ngspice 46 模擬實驗室');
  };

  const modeBadgeText = apiKey
    ? `本機直連 · ${model}`
    : serverReady === true
      ? '伺服器已連線'
      : serverReady === false
        ? '需設定 API Key'
        : '偵測連線模式...';

  const modeBadgeClass = apiKey
    ? 'bg-[var(--trace-on-soft)] text-[var(--trace-on)]'
    : serverReady === true
      ? 'bg-[var(--accent-soft)] text-[var(--trace-accent)]'
      : 'bg-[var(--trace-off-soft)] text-[var(--trace-off)]';

  return (
    <>
      {/* Floating Launcher Button */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="開啟電路小助手"
          className="fixed right-5 bottom-5 z-50 inline-flex items-center gap-2 rounded-full bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-[var(--accent-ink)] shadow-lg transition-transform hover:scale-[1.02] hover:bg-[var(--accent-hover)]"
        >
          <MessageSquare className="h-4 w-4" />
          <span>電路小助手</span>
        </button>
      )}

      {/* Non-blocking Floating Circuit Assistant Panel */}
      {open && (
        <section
          aria-label="電路設計小助手"
          className="fixed right-3 bottom-3 z-50 flex h-[min(640px,calc(100vh-24px))] w-[min(430px,calc(100vw-24px))] flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl sm:right-5 sm:bottom-5"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--accent-ink)]">
                <Bot className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="shrink-0 text-sm font-bold text-[var(--ink-primary)]">
                    電路設計小助手
                  </span>
                  <span
                    className={`max-w-[165px] truncate rounded-full px-1.5 py-0.5 font-mono-num text-[10px] font-semibold ${modeBadgeClass}`}
                    title={modeBadgeText}
                  >
                    {modeBadgeText}
                  </span>
                </div>
                <div className="truncate font-mono-num text-[11px] text-[var(--ink-muted)]">
                  目前脈絡：{context.chapterTitle || context.viewName}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={toggleSettings}
                title="API 金鑰與模型設定"
                aria-label="API 金鑰與模型設定"
                className={`rounded-lg p-1.5 transition-colors ${
                  settingsOpen || (!apiKey && serverReady === false)
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--ink-primary)]'
                }`}
              >
                <KeyRound className="h-3.5 w-3.5" />
              </button>
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={resetChat}
                  title="清空對話"
                  aria-label="清空對話"
                  className="rounded-lg p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--ink-primary)]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                title="收合小助手"
                aria-label="收合電路小助手"
                className="rounded-lg p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--ink-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Collapsible BYOK Settings Drawer */}
          {settingsOpen && (
            <form
              onSubmit={handleSaveSettings}
              className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-3 text-xs space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[var(--ink-primary)]">Gemini API 金鑰設定（BYOK）</span>
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline whitespace-nowrap"
                >
                  取得免費 Gemini API Key
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>

              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <input
                    ref={keyInputRef}
                    type={showKey ? 'text' : 'password'}
                    value={draftKey}
                    onChange={(e) => setDraftKey(e.target.value)}
                    placeholder="貼上你的 Gemini API Key（AIza...）"
                    aria-label="Gemini API Key"
                    autoComplete="off"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] py-1.5 pr-8 pl-2.5 font-mono-num text-[11.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((s) => !s)}
                    aria-label={showKey ? '隱藏金鑰' : '顯示金鑰'}
                    className="absolute top-1/2 right-2 -translate-y-1/2 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  >
                    {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <select
                  value={useCustomModel ? CUSTOM_MODEL_SENTINEL : draftModel}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === CUSTOM_MODEL_SENTINEL) {
                      setUseCustomModel(true);
                      if (!customModelInput) setCustomModelInput(model);
                    } else {
                      setUseCustomModel(false);
                      setDraftModel(val);
                    }
                  }}
                  aria-label="選擇 Gemini 模型"
                  className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1.5 font-mono-num text-[11px] text-[var(--ink-primary)] focus:border-[var(--accent)] focus:outline-none"
                >
                  <optgroup label="推薦預設模型">
                    {MODEL_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </optgroup>
                  {detectedModels.length > 0 && (
                    <optgroup label="此金鑰偵測到的其他模型">
                      {detectedModels.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <option value={CUSTOM_MODEL_SENTINEL}>自訂模型 ID（手動輸入）...</option>
                </select>
                <button
                  type="button"
                  onClick={() => void handleDetectModels()}
                  disabled={detectingModels}
                  title="偵測此金鑰模型"
                  aria-label="偵測此金鑰模型"
                  className="inline-flex shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${detectingModels ? 'animate-spin' : ''}`} />
                </button>
              </div>

              {useCustomModel && (
                <div>
                  <input
                    type="text"
                    value={customModelInput}
                    onChange={(e) => setCustomModelInput(e.target.value)}
                    placeholder="輸入模型代碼，例如 gemini-3.8-flash 或 gemini-helium"
                    aria-label="自訂 Gemini 模型 ID"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1.5 font-mono-num text-[11px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                <button
                  type="submit"
                  className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-[11.5px] font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
                >
                  儲存金鑰
                </button>
                {(apiKey || draftKey) && (
                  <button
                    type="button"
                    onClick={handleClearKey}
                    aria-label="清除金鑰"
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1.5 text-[11.5px] font-medium text-[var(--trace-err)] hover:border-[var(--trace-err)]"
                  >
                    <Trash2 className="h-3 w-3" />
                    清除
                  </button>
                )}
              </div>

              <p className="text-[10.5px] leading-snug text-[var(--ink-muted)]">
                已啟用官方 Interactions API。金鑰僅保存在本機 <code>localStorage</code>，直接連線 Google Gemini API，不會上傳至 GitHub Repo。舊版 <code>gemini-2.5-*</code> 會自動遷移至最新模型。
              </p>
            </form>
          )}

          {/* Messages Area */}
          <div ref={scrollRef} className="flex-1 space-y-3.5 overflow-y-auto px-4 py-4">
            {messages.length === 0 ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                  <div className="mb-1 font-bold text-[var(--ink-primary)]">
                    直接問我任何類比、電源或 SPICE 電路問題
                  </div>
                  我已同步你目前正在看的章節與電路參數；如果回覆包含 SPICE Netlist，可以直接一鍵載入左側的{' '}
                  <strong className="text-[var(--ink-primary)]">Ngspice 46 實驗室</strong> 跑波形驗證。
                </div>

                <div className="space-y-2">
                  <div className="text-[11px] font-semibold text-[var(--ink-muted)]">
                    推薦提問（依目前章節）
                  </div>
                  {starters.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => void sendMessage(q)}
                      className="block w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 text-left text-xs font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]/40"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 ${
                      msg.role === 'user'
                        ? 'rounded-br-sm bg-[var(--accent)] text-[13px] leading-relaxed text-[var(--accent-ink)]'
                        : msg.error
                          ? 'rounded-bl-sm border border-[var(--trace-err)] bg-[var(--trace-err-soft)] text-xs font-medium text-[var(--trace-err)]'
                          : 'rounded-bl-sm border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--ink-primary)]'
                    }`}
                  >
                    {msg.role === 'user' ? (
                      <div className="whitespace-pre-wrap">{msg.content}</div>
                    ) : msg.content ? (
                      <MessageContent
                        text={msg.content}
                        onLoadNetlist={handleLoadNetlist}
                        onCopyCode={(code) => void handleCopyCode(code)}
                      />
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-muted)]">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--accent)]" />
                        {statusHint || '思考推導中...'}
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-3"
          >
            <div className="flex items-end gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 focus-within:border-[var(--accent)]">
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void sendMessage();
                  }
                }}
                rows={2}
                placeholder="輸入電路問題，例如：Buck 電感怎麼選？或請寫一個高通濾波器 Netlist..."
                aria-label="輸入電路問題"
                className="max-h-28 flex-1 resize-none bg-transparent text-xs leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
              />
              {streaming ? (
                <button
                  type="button"
                  onClick={stopStreaming}
                  aria-label="停止回應"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--trace-err)] text-white hover:opacity-90"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim()}
                  aria-label="送出問題"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-40"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <div className="mt-1.5 flex items-center justify-between px-0.5 text-[10.5px] text-[var(--ink-muted)]">
              <span>Enter 送出 · Shift+Enter 換行</span>
              <span>支援一鍵生成 Ngspice Netlist</span>
            </div>
          </form>
        </section>
      )}
    </>
  );
};
