import {
  buildChapterNetlist,
  parseNetlist,
  simulateNetlist,
  SPICE_LIMITS,
  SPICE_PRESETS,
  SpiceSimulationError,
} from './index.ts';
import type { SpicePreset, SpiceSimulationResponse } from './types.ts';
import type { SpiceWorkerRequest, SpiceWorkerResponse } from './spiceWorker.ts';

export interface SpiceApiMethodDoc {
  id: string;
  call: string;
  kind: 'SYNC' | 'WASM';
  description: string;
}

export interface SpiceHealthInfo {
  ok: boolean;
  mode: 'browser-wasm-worker';
  service: string;
  engine: string;
  zeroBackend: boolean;
  supportedElements: string[];
  supportedAnalyses: string[];
  supportedSources: string[];
  limits: typeof SPICE_LIMITS;
  methods: SpiceApiMethodDoc[];
}

export interface SpiceParseResult {
  ok: boolean;
  title: string;
  nodes: string[];
  elementCount: number;
  analyses: ReturnType<typeof parseNetlist>['analyses'];
  errors: Array<{ line: number; message: string }>;
  warnings: Array<{ line: number; message: string }>;
  normalizedNetlist: string;
}

export interface ChapterNetlistResult {
  ok: boolean;
  chapterId: string;
  title: string;
  netlist: string;
  primaryAnalysis: 'OP' | 'DC' | 'AC' | 'TRAN';
  probeNodes: string[];
  simulation?: SpiceSimulationResponse;
}

const WORKER_TIMEOUT_MS = 15000;

interface PendingJob {
  resolve: (res: SpiceSimulationResponse) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

class BrowserSpiceClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, PendingJob>();

  private getWorker(): Worker | null {
    if (typeof Worker === 'undefined') return null;
    if (!this.worker) {
      this.worker = new Worker(new URL('./spiceWorker.ts', import.meta.url), {
        type: 'module',
      });
      this.worker.addEventListener('message', (event: MessageEvent<SpiceWorkerResponse>) => {
        const msg = event.data;
        const job = this.pending.get(msg.id);
        if (!job) return;
        clearTimeout(job.timer);
        this.pending.delete(msg.id);
        if (msg.ok && msg.result) {
          job.resolve(msg.result);
        } else {
          job.reject(new SpiceSimulationError(msg.error || 'Ngspice WASM 模擬失敗', 422, msg.issues));
        }
      });
      this.worker.addEventListener('error', (err) => {
        const error = new Error(err.message || 'Ngspice Web Worker 執行發生異常');
        this.resetWorker(error);
      });
    }
    return this.worker;
  }

  private resetWorker(reason: Error) {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    for (const [id, job] of this.pending.entries()) {
      clearTimeout(job.timer);
      job.reject(reason);
      this.pending.delete(id);
    }
  }

  health(): SpiceHealthInfo {
    return {
      ok: true,
      mode: 'browser-wasm-worker',
      service: 'GOGAN Browser SPICE Engine (Ngspice 46 WASM · Pure Frontend)',
      engine: 'Ngspice 46 (Berkeley SPICE3f5 / SPARSE 1.3 WebAssembly · Web Worker)',
      zeroBackend: true,
      supportedElements: ['R', 'C', 'L', 'V', 'I', 'E', 'G', 'D', 'M', 'S', 'Q', 'J', 'K', 'X'],
      supportedAnalyses: ['.OP', '.DC', '.AC', '.TRAN'],
      supportedSources: ['DC', 'AC', 'SIN', 'PULSE', 'PWL', 'EXP'],
      limits: SPICE_LIMITS,
      methods: [
        {
          id: 'simulate',
          call: 'GOGAN_SPICE.simulate(netlist)',
          kind: 'WASM',
          description: '在瀏覽器 Web Worker 中執行真實 Ngspice 46（.OP / .DC / .AC / .TRAN），零後端、免 CORS',
        },
        {
          id: 'chapterNetlist',
          call: 'GOGAN_SPICE.chapterNetlist(chapterId, params)',
          kind: 'WASM',
          description: '依章節滑桿參數即時組裝標準 SPICE Netlist 並由 Ngspice WASM 求解波形',
        },
        {
          id: 'parse',
          call: 'GOGAN_SPICE.parse(netlist)',
          kind: 'SYNC',
          description: '在前端即時檢查 SPICE 語法、節點拓撲與安全上限（不執行求解）',
        },
        {
          id: 'presets',
          call: 'GOGAN_SPICE.presets()',
          kind: 'SYNC',
          description: '取得全部 7 章與經典範例標準 SPICE Netlist 清單',
        },
        {
          id: 'health',
          call: 'GOGAN_SPICE.health()',
          kind: 'SYNC',
          description: '查詢本地 Ngspice 46 WASM 引擎版本、支援元件與資源上限',
        },
      ],
    };
  }

  presets(): { ok: boolean; count: number; presets: SpicePreset[] } {
    return {
      ok: true,
      count: SPICE_PRESETS.length,
      presets: SPICE_PRESETS,
    };
  }

  parse(netlist: string): SpiceParseResult {
    const parsed = parseNetlist(netlist);
    return {
      ok: parsed.errors.length === 0,
      title: parsed.title,
      nodes: parsed.nodes,
      elementCount: parsed.elements.length,
      analyses: parsed.analyses,
      errors: parsed.errors,
      warnings: parsed.warnings,
      normalizedNetlist: parsed.normalizedLines.join('\n'),
    };
  }

  async simulate(netlist: string): Promise<SpiceSimulationResponse> {
    if (typeof netlist !== 'string' || !netlist.trim()) {
      throw new SpiceSimulationError('請輸入有效的 SPICE Netlist。', 400);
    }

    // Fast synchronous validation on main thread before queuing into worker
    const precheck = parseNetlist(netlist);
    if (precheck.errors.length > 0) {
      throw new SpiceSimulationError(precheck.errors[0].message, 400, precheck.errors);
    }

    const worker = this.getWorker();
    if (!worker) {
      // Fallback for non-Worker environments (e.g. Node unit tests)
      return simulateNetlist(netlist);
    }

    const id = this.nextId++;
    return new Promise<SpiceSimulationResponse>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        this.resetWorker(new Error('Ngspice WASM 模擬逾時（超過 15 秒），已自動重啟 Worker 沙盒。'));
      }, WORKER_TIMEOUT_MS);

      this.pending.set(id, { resolve, reject, timer });
      const payload: SpiceWorkerRequest = { id, type: 'simulate', netlist };
      worker.postMessage(payload);
    });
  }

  async chapterNetlist(
    chapterId: string,
    params: Record<string, unknown> = {},
    run = true,
  ): Promise<ChapterNetlistResult> {
    const built = buildChapterNetlist(chapterId, params);
    const result: ChapterNetlistResult = {
      ok: true,
      chapterId,
      ...built,
    };
    if (run) {
      result.simulation = await this.simulate(built.netlist);
    }
    return result;
  }
}

export const spiceClient = new BrowserSpiceClient();

// Expose global pure-frontend Browser SPICE API for DevTools / GitHub Pages scripting
declare global {
  interface Window {
    GOGAN_SPICE?: BrowserSpiceClient;
  }
}

if (typeof window !== 'undefined') {
  window.GOGAN_SPICE = spiceClient;
}
