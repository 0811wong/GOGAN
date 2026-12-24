import { runWithNgspice } from './ngspice.ts';
import { parseNetlist, SPICE_LIMITS } from './parser.ts';
import type { SpiceElement, SpiceSimulationResponse } from './types.ts';

export * from './types.ts';
export { parseNetlist, parseSpiceNumber, evalSafeExpression, SPICE_LIMITS } from './parser.ts';
export { SPICE_PRESETS, buildChapterNetlist } from './presets.ts';

function formatElementSummary(el: SpiceElement): string {
  switch (el.type) {
    case 'R':
      return `${el.value} Ω`;
    case 'C':
      return `${el.value} F`;
    case 'L':
      return `${el.value} H`;
    case 'V':
      return el.waveform
        ? `${el.waveform.type} (DC=${el.dc ?? 0}V${el.acMag ? `, AC=${el.acMag}` : ''})`
        : `DC=${el.dc ?? 0}V${el.acMag ? `, AC=${el.acMag}` : ''}`;
    case 'I':
      return `DC=${el.dc ?? 0}A${el.acMag ? `, AC=${el.acMag}` : ''}`;
    case 'E':
      return `VCVS Gain=${el.value}`;
    case 'G':
      return `VCCS gm=${el.value} S`;
    case 'F':
      return `CCCS (${el.modelName ?? 'V'}) Gain=${el.value}`;
    case 'H':
      return `CCVS (${el.modelName ?? 'V'}) Rm=${el.value}`;
    case 'B':
      return `Behavioral Source`;
    case 'D':
      return `Diode (${el.modelName ?? 'DEFAULT'})`;
    case 'M':
      return `MOSFET (${el.modelName ?? 'NMOS'})`;
    case 'S':
      return `Switch (${el.modelName ?? 'SW'})`;
    case 'W':
      return `CSwitch (${el.modelName ?? 'CSW'})`;
    case 'Q':
      return `BJT (${el.modelName ?? 'NPN'})`;
    case 'J':
      return `JFET (${el.modelName ?? 'NJF'})`;
    case 'K':
      return `Coupling (${el.modelName ?? 'L'}) k=${el.value}`;
    case 'X':
      return `Subckt (${el.modelName ?? 'SUBCKT'})`;
  }
}

export class SpiceSimulationError extends Error {
  status: number;
  issues: Array<{ line: number; message: string }>;

  constructor(message: string, status = 400, issues: Array<{ line: number; message: string }> = []) {
    super(message);
    this.name = 'SpiceSimulationError';
    this.status = status;
    this.issues = issues;
  }
}

/**
 * Validates and simulates any SPICE netlist using real Ngspice 46 (Berkeley SPICE3f5 WASM).
 */
export async function simulateNetlist(rawNetlist: string): Promise<SpiceSimulationResponse> {
  const tStart = performance.now();
  const parsed = parseNetlist(rawNetlist);

  if (parsed.errors.length > 0) {
    throw new SpiceSimulationError(parsed.errors[0].message, 400, parsed.errors);
  }

  let ngResult;
  try {
    ngResult = await runWithNgspice(rawNetlist, parsed);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Ngspice 模擬執行失敗。';
    throw new SpiceSimulationError(msg, 422, [{ line: 1, message: msg }]);
  }

  const warnings = [...parsed.warnings];
  for (const line of ngResult.stderr) {
    if (/warning/i.test(line)) {
      warnings.push({ line: 0, message: line.trim() });
    }
  }

  return {
    ok: true,
    title: parsed.title,
    elapsedMs: Number((performance.now() - tStart).toFixed(2)),
    engine: ngResult.engine,
    nodes: parsed.nodes,
    elements: parsed.elements.map((el) => ({
      name: el.name,
      type: el.type,
      nodes: el.nodes,
      summary: formatElementSummary(el),
    })),
    analysesRun: ngResult.analysesRun,
    warnings,
    op: ngResult.op,
    dc: ngResult.dc,
    ac: ngResult.ac,
    tran: ngResult.tran,
    normalizedNetlist: parsed.normalizedLines.join('\n'),
  };
}
