import { simulateNetlist, SpiceSimulationError } from './index.ts';
import type { SpiceSimulationResponse } from './types.ts';

export interface SpiceWorkerRequest {
  id: number;
  type: 'simulate';
  netlist: string;
}

export interface SpiceWorkerResponse {
  id: number;
  ok: boolean;
  result?: SpiceSimulationResponse;
  error?: string;
  issues?: Array<{ line: number; message: string }>;
}

// Serialize worker execution so WASM MEMFS & Emscripten runtime never race
let queue: Promise<void> = Promise.resolve();

self.addEventListener('message', (event: MessageEvent<SpiceWorkerRequest>) => {
  const req = event.data;
  if (!req || req.type !== 'simulate') return;

  queue = queue.then(async () => {
    try {
      const result = await simulateNetlist(req.netlist);
      const response: SpiceWorkerResponse = {
        id: req.id,
        ok: true,
        result,
      };
      self.postMessage(response);
    } catch (err) {
      const issues = err instanceof SpiceSimulationError ? err.issues : undefined;
      const error = err instanceof Error ? err.message : 'Ngspice WASM 模擬失敗';
      const response: SpiceWorkerResponse = {
        id: req.id,
        ok: false,
        error,
        issues,
      };
      self.postMessage(response);
    }
  });
});
