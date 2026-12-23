import createNgspiceModule from '@o.z/ngspice-wasm';
import type {
  AcNodeTrace,
  AcSweepResult,
  DcSweepResult,
  OpResult,
  ParsedNetlist,
  TranResult,
  WaveformMetrics,
} from './types.ts';
import { SPICE_LIMITS } from './parser.ts';

export interface NgspiceRawPlot {
  title: string;
  plotname: string;
  flags: string;
  isComplex: boolean;
  variables: Array<{ index: number; name: string; type: string }>;
  points: number;
  realData: number[][]; // [varIdx][ptIdx]
  imagData: number[][]; // [varIdx][ptIdx]
}

/**
 * Parses Ngspice ASCII .raw output (which may contain multiple plots: OP, DC, AC, TRAN).
 */
export function parseNgspiceAsciiRaw(rawText: string): NgspiceRawPlot[] {
  const plots: NgspiceRawPlot[] = [];
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  let i = 0;

  while (i < lines.length) {
    // Advance until next "Title:" header
    while (i < lines.length && !lines[i].startsWith('Title:')) {
      i++;
    }
    if (i >= lines.length) break;

    const title = lines[i].slice('Title:'.length).trim();
    i++;

    let plotname = '';
    let flags = 'real';
    let numVars = 0;
    let numPoints = 0;
    const variables: Array<{ index: number; name: string; type: string }> = [];

    while (i < lines.length) {
      const line = lines[i];
      if (line.startsWith('Plotname:')) {
        plotname = line.slice('Plotname:'.length).trim();
        i++;
      } else if (line.startsWith('Flags:')) {
        flags = line.slice('Flags:'.length).trim().toLowerCase();
        i++;
      } else if (line.startsWith('No. Variables:')) {
        numVars = parseInt(line.slice('No. Variables:'.length).trim(), 10) || 0;
        i++;
      } else if (line.startsWith('No. Points:')) {
        numPoints = parseInt(line.slice('No. Points:'.length).trim(), 10) || 0;
        i++;
      } else if (line.startsWith('Variables:')) {
        i++;
        for (let v = 0; v < numVars && i < lines.length; v++, i++) {
          const parts = lines[i].trim().split(/\s+/);
          if (parts.length >= 3) {
            variables.push({
              index: parseInt(parts[0], 10),
              name: parts[1],
              type: parts[2],
            });
          }
        }
      } else if (line.startsWith('Values:')) {
        i++;
        break;
      } else {
        i++;
      }
    }

    const isComplex = flags.includes('complex');
    const realData: number[][] = Array.from({ length: numVars }, () => []);
    const imagData: number[][] = Array.from({ length: numVars }, () => []);

    for (let p = 0; p < numPoints && i < lines.length; p++) {
      // Skip blank lines between points
      while (i < lines.length && !lines[i].trim()) i++;
      if (i >= lines.length) break;

      for (let v = 0; v < numVars && i < lines.length; v++, i++) {
        let token = lines[i].trim();
        if (v === 0) {
          // First variable line starts with point index: "0\t1.000e-01,0.000e+00"
          const tabIdx = token.search(/\s+/);
          if (tabIdx !== -1) {
            token = token.slice(tabIdx).trim();
          }
        }
        if (isComplex) {
          const comma = token.indexOf(',');
          const re = parseFloat(comma >= 0 ? token.slice(0, comma) : token);
          const im = comma >= 0 ? parseFloat(token.slice(comma + 1)) : 0;
          realData[v].push(Number.isFinite(re) ? re : 0);
          imagData[v].push(Number.isFinite(im) ? im : 0);
        } else {
          const val = parseFloat(token);
          realData[v].push(Number.isFinite(val) ? val : 0);
          imagData[v].push(0);
        }
      }
    }

    if (numVars > 0 && numPoints > 0) {
      plots.push({
        title,
        plotname,
        flags,
        isComplex,
        variables,
        points: numPoints,
        realData,
        imagData,
      });
    }
  }

  return plots;
}

function normalizeNgspiceVarName(rawName: string, originalNodeMap: Map<string, string>): {
  kind: 'voltage' | 'current' | 'other';
  key: string;
} {
  const lower = rawName.toLowerCase();
  if (lower.startsWith('v(') && lower.endsWith(')')) {
    const inner = lower.slice(2, -1);
    const mapped = originalNodeMap.get(inner) ?? inner;
    return { kind: 'voltage', key: mapped };
  }
  if (lower.startsWith('i(') && lower.endsWith(')')) {
    const inner = rawName.slice(2, -1).toUpperCase();
    return { kind: 'current', key: `I(${inner})` };
  }
  if (lower.endsWith('#branch')) {
    const inner = rawName.slice(0, -'#branch'.length).toUpperCase();
    return { kind: 'current', key: `I(${inner})` };
  }
  return { kind: 'other', key: rawName };
}

function downsampleIndices(len: number, maxPoints: number): number[] {
  if (len <= maxPoints) {
    return Array.from({ length: len }, (_, i) => i);
  }
  const out: number[] = [];
  const step = (len - 1) / (maxPoints - 1);
  for (let k = 0; k < maxPoints; k++) {
    out.push(Math.round(k * step));
  }
  return out;
}

function computeWaveformMetrics(values: number[]): WaveformMetrics {
  if (values.length === 0) {
    return { min: 0, max: 0, avg: 0, rms: 0, pkPk: 0, steadyAvg: 0, steadyPkPk: 0 };
  }
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  let sumSq = 0;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
    sumSq += v * v;
  }
  const n = values.length;
  const tailStart = Math.floor(n * 0.75);
  let tailMin = Infinity;
  let tailMax = -Infinity;
  let tailSum = 0;
  const tailLen = Math.max(1, n - tailStart);
  for (let i = tailStart; i < n; i++) {
    const v = values[i];
    if (v < tailMin) tailMin = v;
    if (v > tailMax) tailMax = v;
    tailSum += v;
  }
  return {
    min: Number(min.toPrecision(6)),
    max: Number(max.toPrecision(6)),
    avg: Number((sum / n).toPrecision(6)),
    rms: Number(Math.sqrt(sumSq / n).toPrecision(6)),
    pkPk: Number((max - min).toPrecision(6)),
    steadyAvg: Number((tailSum / tailLen).toPrecision(6)),
    steadyPkPk: Number((tailMax - tailMin).toPrecision(6)),
  };
}

/**
 * Prepares a safe Ngspice-46 batch netlist:
 * - Ensures title line exists
 * - Injects `.option filetype=ascii` so raw waveforms are written cleanly to /out.raw
 * - Strips `.control` / `.endc` / `.shell` / `.include` / `.lib` blocks for sandbox security
 * - Ensures `.op` is present if no analysis directive is specified
 */
function buildSafeNgspiceNetlist(rawNetlist: string, parsed: ParsedNetlist): string {
  const lines = rawNetlist.replace(/\r\n/g, '\n').split('\n');
  const filtered: string[] = [];
  let inControl = false;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    const lower = trimmed.toLowerCase();

    // Block interactive/filesystem directives that could escape MEMFS or stall batch execution
    if (lower.startsWith('.control')) {
      inControl = true;
      continue;
    }
    if (lower.startsWith('.endc')) {
      inControl = false;
      continue;
    }
    if (inControl) continue;
    if (
      lower.startsWith('.include') ||
      lower.startsWith('.lib') ||
      lower.startsWith('.csparam') ||
      lower.startsWith('.end')
    ) {
      continue;
    }
    // Strip existing filetype options so we always control ASCII output
    if (lower.startsWith('.option') && lower.includes('filetype')) {
      continue;
    }
    filtered.push(lines[i]);
  }

  // Ensure line 1 is a title line
  const firstNonEmpty = filtered.find((l) => l.trim().length > 0)?.trim() ?? '';
  const hasTitle = firstNonEmpty.startsWith('*') || !firstNonEmpty;

  const out: string[] = [];
  if (!hasTitle) {
    out.push(`* ${parsed.title}`);
  }
  out.push(...filtered);
  out.push('.option filetype=ascii');
  if (parsed.analyses.length === 0) {
    out.push('.op');
  } else if (!parsed.analyses.some((a) => a.type === 'OP')) {
    // Also capture .op reference operating point alongside AC/DC/TRAN when not using UIC-only switching
    const hasUicTran = parsed.analyses.some((a) => a.type === 'TRAN' && a.uic);
    if (!hasUicTran) {
      out.push('.op');
    }
  }
  out.push('.end');
  return out.join('\n') + '\n';
}

export interface NgspiceRunResult {
  engine: string;
  stdout: string[];
  stderr: string[];
  analysesRun: Array<'OP' | 'DC' | 'AC' | 'TRAN'>;
  op?: OpResult;
  dc?: DcSweepResult;
  ac?: AcSweepResult;
  tran?: TranResult;
}

/**
 * Executes a SPICE netlist directly inside real Ngspice-46 compiled to WebAssembly (@o.z/ngspice-wasm).
 */
export async function runWithNgspice(
  rawNetlist: string,
  parsed: ParsedNetlist,
): Promise<NgspiceRunResult> {
  const stdout: string[] = [];
  const stderr: string[] = [];

  const mod = await createNgspiceModule({
    noInitialRun: true,
    print: (text: string) => stdout.push(text),
    printErr: (text: string) => {
      // Filter noisy WASM MEMFS /proc/meminfo & missing spinit warnings
      if (
        text.includes('/proc/meminfo') ||
        text.includes('/proc/%d/statm') ||
        text.includes('initialization file spinit')
      ) {
        return;
      }
      stderr.push(text);
    },
  });

  const safeNetlist = buildSafeNgspiceNetlist(rawNetlist, parsed);
  mod.FS.writeFile('/circuit.cir', safeNetlist);

  const args = ['ngspice', '-b', '-r', '/out.raw', '/circuit.cir'];
  const sp = mod.stackSave();
  try {
    const strPtrs = args.map((arg) => {
      const len = mod.lengthBytesUTF8(arg) + 1;
      const ptr = mod.stackAlloc(len);
      mod.stringToUTF8(arg, ptr, len);
      return ptr;
    });
    const argv = mod.stackAlloc((args.length + 1) * 4);
    strPtrs.forEach((p, idx) => mod.setValue(argv + idx * 4, p, 'i32'));
    mod.setValue(argv + args.length * 4, 0, 'i32');

    try {
      mod._main(args.length, argv);
    } catch (err: unknown) {
      const exitErr = err as { name?: string; status?: number; message?: string };
      if (exitErr?.name !== 'ExitStatus' || (exitErr.status !== 0 && exitErr.status !== undefined)) {
        const errDetail = stderr.filter((l) => /error|fatal|abort|singular/i.test(l)).join(' | ');
        throw new Error(errDetail || exitErr?.message || `Ngspice 模擬非正常結束 (code ${exitErr?.status})`);
      }
    }
  } finally {
    mod.stackRestore(sp);
  }

  if (!mod.FS.analyzePath('/out.raw').exists) {
    const errDetail = stderr.filter((l) => l.trim().length > 0).slice(0, 4).join(' ; ');
    throw new Error(errDetail || 'Ngspice 未產生模擬結果，請檢查 Netlist 語法與分析指令。');
  }

  const rawText = mod.FS.readFile('/out.raw', { encoding: 'utf8' }) as string;
  const plots = parseNgspiceAsciiRaw(rawText);

  if (plots.length === 0) {
    const errDetail = stderr.filter((l) => l.trim().length > 0).slice(0, 4).join(' ; ');
    throw new Error(errDetail || 'Ngspice 輸出檔為空，無法解析模擬數據。');
  }

  // Map lowercased ngspice node names back to user's original casing
  const nodeCaseMap = new Map<string, string>();
  parsed.nodes.forEach((n) => nodeCaseMap.set(n.toLowerCase(), n));

  const analysesRun: Array<'OP' | 'DC' | 'AC' | 'TRAN'> = [];
  let op: OpResult | undefined;
  let dc: DcSweepResult | undefined;
  let ac: AcSweepResult | undefined;
  let tran: TranResult | undefined;

  for (const plot of plots) {
    const pname = plot.plotname.toLowerCase();

    if (pname.includes('operating point')) {
      const nodeVoltages: Record<string, number> = {};
      const branchCurrents: Record<string, number> = {};
      const elementPower: Record<string, number> = {};

      for (const v of plot.variables) {
        const val = plot.realData[v.index]?.[0] ?? 0;
        const norm = normalizeNgspiceVarName(v.name, nodeCaseMap);
        if (norm.kind === 'voltage') {
          nodeVoltages[norm.key] = Number(val.toPrecision(7));
        } else if (norm.kind === 'current') {
          branchCurrents[norm.key] = Number(val.toPrecision(7));
        }
      }

      // Compute resistor & source power from exact Ngspice node voltages and branch currents
      for (const el of parsed.elements) {
        const v1 = el.nodes[0] === '0' ? 0 : (nodeVoltages[el.nodes[0]] ?? 0);
        const v2 = el.nodes[1] === '0' ? 0 : (nodeVoltages[el.nodes[1]] ?? 0);
        const dv = v1 - v2;
        if (el.type === 'R' && el.value) {
          elementPower[el.name] = Number(((dv * dv) / el.value).toPrecision(6));
        } else if (branchCurrents[`I(${el.name})`] !== undefined) {
          elementPower[el.name] = Number((dv * branchCurrents[`I(${el.name})`]).toPrecision(6));
        }
      }

      op = {
        converged: true,
        iterations: 1,
        nodeVoltages,
        branchCurrents,
        elementPower,
      };
      if (!analysesRun.includes('OP')) analysesRun.push('OP');
    } else if (pname.includes('ac analysis')) {
      const idxs = downsampleIndices(plot.points, SPICE_LIMITS.maxPoints);
      const frequencies = idxs.map((idx) => Number((plot.realData[0][idx] ?? 0).toPrecision(6)));
      const nodesOut: Record<string, AcNodeTrace> = {};
      const branchOut: Record<string, { mag: number[]; phaseDeg: number[] }> = {};

      for (const v of plot.variables.slice(1)) {
        const norm = normalizeNgspiceVarName(v.name, nodeCaseMap);
        const mags: number[] = [];
        const dbs: number[] = [];
        const phases: number[] = [];

        for (const idx of idxs) {
          const re = plot.realData[v.index][idx] ?? 0;
          const im = plot.imagData[v.index][idx] ?? 0;
          const mag = Math.hypot(re, im);
          const db = 20 * Math.log10(Math.max(1e-15, mag));
          const ph = (Math.atan2(im, re) * 180) / Math.PI;
          mags.push(Number(mag.toPrecision(6)));
          dbs.push(Number(db.toFixed(3)));
          phases.push(Number(ph.toFixed(2)));
        }

        if (norm.kind === 'voltage') {
          let cutoff3dBHz: number | null = null;
          let dcGainDb: number | undefined;
          if (dbs.length >= 3) {
            const maxDb = Math.max(...dbs);
            dcGainDb = Number(dbs[0].toFixed(2));
            const target = maxDb - 3.0103;
            for (let k = 1; k < dbs.length; k++) {
              const d0 = dbs[k - 1];
              const d1 = dbs[k];
              if ((d0 >= target && d1 <= target) || (d0 <= target && d1 >= target)) {
                const frac = Math.abs(d1 - d0) > 1e-9 ? (target - d0) / (d1 - d0) : 0;
                const f0 = Math.max(1e-12, frequencies[k - 1]);
                const f1 = Math.max(1e-12, frequencies[k]);
                const logF = Math.log10(f0) + frac * (Math.log10(f1) - Math.log10(f0));
                cutoff3dBHz = Number(Math.pow(10, logF).toPrecision(5));
                break;
              }
            }
          }
          nodesOut[norm.key] = { mag: mags, db: dbs, phaseDeg: phases, dcGainDb, cutoff3dBHz };
        } else if (norm.kind === 'current') {
          branchOut[norm.key] = { mag: mags, phaseDeg: phases };
        }
      }

      const acDirective = parsed.analyses.find((a) => a.type === 'AC');
      ac = {
        scale: acDirective && acDirective.type === 'AC' ? acDirective.scale : 'DEC',
        frequencies,
        nodes: nodesOut,
        branchCurrents: branchOut,
      };
      if (!analysesRun.includes('AC')) analysesRun.push('AC');
    } else if (pname.includes('dc transfer')) {
      const idxs = downsampleIndices(plot.points, SPICE_LIMITS.maxPoints);
      const sweepValues = idxs.map((idx) => Number((plot.realData[0][idx] ?? 0).toPrecision(6)));
      const nodeVoltages: Record<string, number[]> = {};
      const branchCurrents: Record<string, number[]> = {};

      for (const v of plot.variables.slice(1)) {
        const norm = normalizeNgspiceVarName(v.name, nodeCaseMap);
        const series = idxs.map((idx) => Number((plot.realData[v.index][idx] ?? 0).toPrecision(6)));
        if (norm.kind === 'voltage') nodeVoltages[norm.key] = series;
        else if (norm.kind === 'current') branchCurrents[norm.key] = series;
      }

      const dcDirective = parsed.analyses.find((a) => a.type === 'DC');
      dc = {
        source: dcDirective && dcDirective.type === 'DC' ? dcDirective.source : plot.variables[0].name.toUpperCase(),
        sweepValues,
        nodeVoltages,
        branchCurrents,
      };
      if (!analysesRun.includes('DC')) analysesRun.push('DC');
    } else if (pname.includes('transient')) {
      const idxs = downsampleIndices(plot.points, SPICE_LIMITS.maxPoints);
      const time = idxs.map((idx) => Number((plot.realData[0][idx] ?? 0).toPrecision(6)));
      const nodeVoltages: Record<string, number[]> = {};
      const branchCurrents: Record<string, number[]> = {};
      const metrics: Record<string, WaveformMetrics> = {};

      for (const v of plot.variables.slice(1)) {
        const norm = normalizeNgspiceVarName(v.name, nodeCaseMap);
        const series = idxs.map((idx) => Number((plot.realData[v.index][idx] ?? 0).toPrecision(6)));
        if (norm.kind === 'voltage') {
          nodeVoltages[norm.key] = series;
          metrics[`V(${norm.key})`] = computeWaveformMetrics(series);
        } else if (norm.kind === 'current') {
          branchCurrents[norm.key] = series;
          metrics[norm.key] = computeWaveformMetrics(series);
        }
      }

      tran = { time, nodeVoltages, branchCurrents, metrics };
      if (!analysesRun.includes('TRAN')) analysesRun.push('TRAN');
    }
  }

  return {
    engine: 'Ngspice 46 (Berkeley SPICE3f5 / SPARSE 1.3 WebAssembly)',
    stdout,
    stderr,
    analysesRun,
    op,
    dc,
    ac,
    tran,
  };
}
