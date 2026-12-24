import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const CIRCUIT_ASSISTANT_SYSTEM_INSTRUCTION = `你是「GOGAN 的電路設計」專屬的電子電路與 SPICE 模擬助教，專門協助使用者解決類比電路、電源轉換（Buck / LDO）、運算放大器（OPA）、功率半導體（MOSFET / BMS）、戴維寧等效、RC 濾波器與 Ngspice 電路模擬問題。

回覆規範：
1. 一律使用**繁體中文**與台灣電子工程常用術語（如電阻、電容、電感、波德圖、虛短虛斷、導通損耗、漣波、暫態模擬）。
2. 先給清晰結論，再分點補充關鍵公式、直覺物理意義與實務選型注意事項；避免冗長空話，單次回覆控制在容易閱讀的篇幅。
3. 數學公式使用易讀的純文字／Unicode 格式（例如 fc = 1 / (2πRC)、ΔI_L = (Vin − Vout)·D / (L·fsw)），不要輸出難以閱讀的原始 LaTeX 語法。
4. 當使用者要求電路範例、參數驗算或 SPICE Netlist 時，請提供一段完整可直接在 **Ngspice 46** 執行的標準 Netlist，並用 \`\`\`spice ... \`\`\` 程式碼區塊包起來（必須含第一行 \`* 標題\`、接地節點 \`0\`、至少一個分析指令 \`.OP\` / \`.DC\` / \`.AC\` / \`.TRAN\`、以及結尾 \`.END\`；支援 R, C, L, V, I, E, G, F, H, B, D, M, S, W, Q, J, K, X 與 \`.SUBCKT / .ENDS\`，不使用 \`.include\` / \`.lib\` / \`.control\`）。
5. 若使用者目前正在檢視特定章節或 Netlist（會附在脈絡資訊中），優先結合該章節內容與元件數值作答。`;

interface ChatHistoryItem {
  role: 'user' | 'assistant';
  content: string;
}

interface AssistantContext {
  viewName?: string;
  chapterTitle?: string;
  chapterSummary?: string;
  activeNetlist?: string;
}

const MAX_HISTORY_TURNS = 12;
const MAX_MESSAGE_CHARS = 3000;
const MAX_CONTEXT_CHARS = 4000;

const DEFAULT_MODEL = 'gemini-3.8-flash';
const LEGACY_MODEL_MIGRATIONS: Record<string, string> = {
  'gemini-2.5-pro': 'gemini-3.8-flash',
  'gemini-2.5-flash': 'gemini-3.8-flash',
  'gemini-2.5-flash-lite': 'gemini-3.5-flash-lite',
  'gemini-4-argon': 'gemini-4-carbon',
  'gemini-3.1-flash-lite': 'gemini-3.5-flash-lite',
  'gemini-3.7-flash': 'gemini-3.8-flash',
};

function normalizeAndMigrateModel(raw?: string): string {
  const cleaned = (raw || '').trim().replace(/^models\//i, '');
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

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({ apiKey });
}

function buildInputSteps(
  message: string,
  history: ChatHistoryItem[],
  context?: AssistantContext,
) {
  const safeHistory = history
    .filter(
      (item): item is ChatHistoryItem =>
        Boolean(item) &&
        (item.role === 'user' || item.role === 'assistant') &&
        typeof item.content === 'string' &&
        item.content.trim().length > 0,
    )
    .slice(-MAX_HISTORY_TURNS);

  const contextLines: string[] = [];
  if (context?.chapterTitle) {
    contextLines.push(`使用者目前瀏覽頁面：${String(context.chapterTitle).slice(0, 140)}`);
  } else if (context?.viewName) {
    contextLines.push(`使用者目前瀏覽頁面：${String(context.viewName).slice(0, 140)}`);
  }
  if (context?.chapterSummary) {
    contextLines.push(`章節摘要：${String(context.chapterSummary).slice(0, 300)}`);
  }
  if (context?.activeNetlist) {
    contextLines.push(`目前 SPICE 編輯器 Netlist：\n${String(context.activeNetlist).slice(0, 2200)}`);
  }

  const contextBlock = contextLines.length > 0
    ? `[當前網站學習脈絡]\n${contextLines.join('\n').slice(0, MAX_CONTEXT_CHARS)}\n\n`
    : '';

  if (safeHistory.length === 0) {
    return `${contextBlock}${message}`;
  }

  const steps: Array<{
    type: 'user_input' | 'model_output';
    content: Array<{ type: 'text'; text: string }>;
  }> = [];

  for (const item of safeHistory) {
    steps.push({
      type: item.role === 'user' ? 'user_input' : 'model_output',
      content: [{ type: 'text', text: item.content.slice(0, MAX_MESSAGE_CHARS) }],
    });
  }

  steps.push({
    type: 'user_input',
    content: [{ type: 'text', text: `${contextBlock}${message}` }],
  });

  return steps;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/assistant/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      model: normalizeAndMigrateModel(process.env.GEMINI_MODEL),
    });
  });

  app.post('/api/assistant/chat', async (req: Request, res: Response) => {
    const body = req.body as {
      message?: unknown;
      history?: unknown;
      context?: AssistantContext;
      model?: unknown;
    };

    if (typeof body?.message !== 'string' || !body.message.trim()) {
      res.status(400).json({ ok: false, error: '請輸入你想詢問的電路問題。' });
      return;
    }

    const message = body.message.trim();
    if (message.length > MAX_MESSAGE_CHARS) {
      res.status(400).json({
        ok: false,
        error: `問題字數過長（上限 ${MAX_MESSAGE_CHARS} 字元），請精簡後再試。`,
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        ok: false,
        error: '尚未偵測到伺服器端 GEMINI_API_KEY，請確認 .env 設定，或改在小助手設定中填入自己的金鑰。',
      });
      return;
    }

    const history = Array.isArray(body.history) ? (body.history as ChatHistoryItem[]) : [];
    const input = buildInputSteps(message, history, body.context);
    const requestedModel =
      typeof body.model === 'string' && /^[a-z0-9._/-]+$/i.test(body.model.trim())
        ? body.model
        : process.env.GEMINI_MODEL;
    const model = normalizeAndMigrateModel(requestedModel);

    // Stream incremental text deltas via Server-Sent Events
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let clientClosed = false;
    let activeAttemptController: AbortController | null = null;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientClosed = true;
        activeAttemptController?.abort();
      }
    });

    const writeEvent = (payload: Record<string, unknown>) => {
      if (!res.writableEnded && !clientClosed) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    try {
      const candidates = getFallbackChain(model);
      let emittedText = false;
      let usedModel = model;
      let fallbackReason: 'rate_limit' | 'overload' = 'overload';
      let primaryOverloadErr: unknown = null;
      let lastErr: unknown = null;

      for (let idx = 0; idx < candidates.length && !emittedText && !clientClosed; idx++) {
        const currentModel = candidates[idx];
        if (idx > 0) {
          writeEvent({
            type: 'status',
            message:
              fallbackReason === 'rate_limit'
                ? `${model} 免費額度已達上限（429），切換備援模型 ${currentModel} 中...`
                : `${model} 暫時忙碌或逾時，切換備援模型 ${currentModel} 中...`,
          });
        }

        const attemptController = new AbortController();
        activeAttemptController = attemptController;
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
              input,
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
            if (clientClosed) break;
            if (
              event.event_type === 'step.delta' &&
              event.delta &&
              event.delta.type === 'text' &&
              event.delta.text
            ) {
              if (!emittedText) {
                clearTimeout(firstTokenTimer);
              }
              emittedText = true;
              usedModel = currentModel;
              writeEvent({ type: 'delta', text: event.delta.text });
            }
          }
          break;
        } catch (attemptErr: unknown) {
          if (clientClosed) {
            throw attemptErr;
          }
          if (timedOut && !emittedText) {
            const timeoutErr = new Error(
              `模型「${currentModel}」回應逾時（超過 ${FIRST_TOKEN_TIMEOUT_MS / 1000} 秒未開始輸出）`,
            );
            if (idx === 0) {
              primaryOverloadErr = primaryOverloadErr ?? timeoutErr;
            }
            lastErr = primaryOverloadErr ?? timeoutErr;
            continue;
          }
          if (emittedText) {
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
          if (activeAttemptController === attemptController) {
            activeAttemptController = null;
          }
        }
      }

      if (clientClosed) {
        if (!res.writableEnded) res.end();
        return;
      }

      if (!emittedText && lastErr !== null) {
        throw primaryOverloadErr ?? lastErr;
      }

      if (!emittedText) {
        writeEvent({ type: 'error', error: '小助手未回傳文字內容，請稍後再試。' });
      } else {
        if (usedModel !== model) {
          writeEvent({ type: 'fallback', model: usedModel, reason: fallbackReason });
        }
        writeEvent({ type: 'done' });
      }
      res.end();
    } catch (err: unknown) {
      if (clientClosed) {
        if (!res.writableEnded) res.end();
        return;
      }
      const rawMsg = err instanceof Error ? err.message : String(err);
      let friendly = '電路小助手暫時無法回應，請稍後再試。';
      if (/API_KEY_INVALID|API key not valid|UNAUTHENTICATED|401/i.test(rawMsg)) {
        friendly = 'API 金鑰驗證失敗，請確認伺服器端 GEMINI_API_KEY 是否正確。';
      } else if (isRateLimitError(rawMsg)) {
        friendly = `模型「${model}」與備援模型目前皆達 API 請求頻率或每日額度上限（HTTP 429），請稍候再試，或改設 GEMINI_MODEL=gemini-3.5-flash-lite。`;
      } else if (/no longer available|not found|404|not supported|deprecated/i.test(rawMsg)) {
        friendly = `模型「${model}」無法使用（${rawMsg}）。建議改設 GEMINI_MODEL=gemini-3.5-flash-lite 或 gemini-helium。`;
      } else if (/paid|billing|free tier|PERMISSION_DENIED|403/i.test(rawMsg)) {
        friendly = `此模型（${model}）可能需要付費級 API Key 或無存取權限（${rawMsg}）。建議改設 gemini-3.5-flash-lite 或 gemini-helium。`;
      } else if (isTransientOverloadError(rawMsg)) {
        friendly = `模型「${model}」與備援模型目前因伺服器高負載或回應逾時暫時無法回覆（HTTP 503 / Timeout），請稍候再試，或於設定中直接選用 gemini-3.5-flash-lite。`;
      }
      writeEvent({ type: 'error', error: friendly });
      res.end();
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ ok: false, error: 'API endpoint not found' });
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GOGAN Circuit Design server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
