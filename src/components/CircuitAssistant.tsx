import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  MessageSquare,
  Play,
  RotateCcw,
  Send,
  Square,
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

  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const starters = STARTER_PROMPTS[context.viewId] || STARTER_PROMPTS.default;

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, streaming, open]);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [open]);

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

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: question,
    };
    const assistantId = `a-${Date.now() + 1}`;
    const historySnapshot = messages
      .filter((m) => !m.error && m.content.trim().length > 0)
      .slice(-10)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [
      ...prev,
      userMsg,
      { id: assistantId, role: 'assistant', content: '' },
    ]);
    if (!rawText) setInput('');
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const resp = await fetch('/api/assistant/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          message: question,
          history: historySnapshot,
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
        let errText = '小助手暫時無法連線（請確認後端服務狀態）。';
        try {
          const errJson = await resp.json();
          if (errJson?.error) errText = String(errJson.error);
        } catch {
          // ignore json parse error
        }
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, content: errText, error: true } : m)),
        );
        return;
      }

      const reader = resp.body?.getReader();
      if (!reader) {
        throw new Error('瀏覽器不支援串流讀取');
      }

      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const chunks = buffer.split('\n\n');
        buffer = chunks.pop() || '';

        for (const chunk of chunks) {
          const line = chunk
            .split('\n')
            .find((l) => l.startsWith('data: '));
          if (!line) continue;
          try {
            const payload = JSON.parse(line.slice(6)) as {
              type?: string;
              text?: string;
              error?: string;
            };
            if (payload.type === 'delta' && payload.text) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, content: m.content + payload.text } : m,
                ),
              );
            } else if (payload.type === 'error' && payload.error) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, content: m.content || payload.error || '發生錯誤', error: !m.content }
                    : m,
                ),
              );
            }
          } catch {
            // ignore malformed chunk
          }
        }
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId && !m.content ? { ...m, content: '（已停止回應）' } : m,
          ),
        );
      } else {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  content: '無法連線至電路小助手服務，請稍後再試。',
                  error: true,
                }
              : m,
          ),
        );
      }
    } finally {
      abortRef.current = null;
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
          className="fixed right-3 bottom-3 z-50 flex h-[min(620px,calc(100vh-24px))] w-[min(430px,calc(100vw-24px))] flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl sm:right-5 sm:bottom-5"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--accent-ink)]">
                <Bot className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-bold text-[var(--ink-primary)]">
                  電路設計小助手
                </div>
                <div className="truncate font-mono-num text-[11px] text-[var(--ink-muted)]">
                  目前脈絡：{context.chapterTitle || context.viewName}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1">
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
                        思考推導中...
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
