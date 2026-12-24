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

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({ apiKey });
}

function buildGeminiContents(
  message: string,
  history: ChatHistoryItem[],
  context?: AssistantContext,
): Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> {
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

  const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];

  for (const item of safeHistory) {
    contents.push({
      role: item.role === 'user' ? 'user' : 'model',
      parts: [{ text: item.content.slice(0, MAX_MESSAGE_CHARS) }],
    });
  }

  contents.push({
    role: 'user',
    parts: [{ text: `${contextBlock}${message}` }],
  });

  return contents;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/assistant/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      model: process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash',
    });
  });

  app.post('/api/assistant/chat', async (req: Request, res: Response) => {
    const body = req.body as {
      message?: unknown;
      history?: unknown;
      context?: AssistantContext;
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
    const contents = buildGeminiContents(message, history, body.context);
    const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';

    // Stream incremental text deltas via Server-Sent Events
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const writeEvent = (payload: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    try {
      const stream = await ai.models.generateContentStream({
        model,
        contents,
        config: {
          systemInstruction: CIRCUIT_ASSISTANT_SYSTEM_INSTRUCTION,
          temperature: 0.35,
        },
      });

      let emittedText = false;
      for await (const chunk of stream) {
        const text = chunk.text;
        if (text) {
          emittedText = true;
          writeEvent({ type: 'delta', text });
        }
      }

      if (!emittedText) {
        writeEvent({ type: 'error', error: '小助手未回傳文字內容，請稍後再試。' });
      } else {
        writeEvent({ type: 'done' });
      }
      res.end();
    } catch (err: unknown) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      let friendly = '電路小助手暫時無法回應，請稍後再試。';
      if (/API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(rawMsg)) {
        friendly = 'API 金鑰驗證失敗，請確認伺服器端 GEMINI_API_KEY 是否正確。';
      } else if (/RESOURCE_EXHAUSTED|429/i.test(rawMsg)) {
        friendly = '目前請求頻率已達上限，請稍候片刻再試，或確認 API 額度設定。';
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
