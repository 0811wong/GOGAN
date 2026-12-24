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
import { parseSpiceNumber, SPICE_LIMITS } from './parser.ts';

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

const GROUND_ALIAS_RE = /^(gnd|gnd!|vss_gnd)$/i;

function normalizeGroundToken(tok: string): string {
  return GROUND_ALIAS_RE.test(tok) ? '0' : tok;
}

function tokenizeCard(line: string): string[] {
  const tokens: string[] = [];
  let cur = '';
  let depthParen = 0;
  let depthBrace = 0;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === ';' && depthParen === 0 && depthBrace === 0) {
      break;
    }
    if (ch === '(') depthParen++;
    else if (ch === ')' && depthParen > 0) depthParen--;
    else if (ch === '{') depthBrace++;
    else if (ch === '}' && depthBrace > 0) depthBrace--;

    if (/\s/.test(ch) && depthParen === 0 && depthBrace === 0) {
      if (cur) {
        tokens.push(cur);
        cur = '';
      }
    } else {
      cur += ch;
    }
  }
  if (cur) tokens.push(cur);
  return tokens;
}

function normalizeElementCard(
  line: string,
  knownModels: Set<string>,
  params: Record<string, number>,
): string {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('*') || trimmed.startsWith(';')) {
    return line;
  }

  // Strip inline comments only outside parens/braces for token analysis while preserving suffix comment
  let commentSuffix = '';
  let codePart = trimmed;
  let dp = 0;
  let db = 0;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === '(') dp++;
    else if (ch === ')' && dp > 0) dp--;
    else if (ch === '{') db++;
    else if (ch === '}' && db > 0) db--;
    else if (ch === ';' && dp === 0 && db === 0) {
      codePart = trimmed.slice(0, i).trim();
      commentSuffix = ' ' + trimmed.slice(i);
      break;
    }
  }

  // Normalize exact case-sensitive numeric MHz suffix (e.g. 1MHz -> 1Meg) so Ngspice doesn't read milliHertz
  codePart = codePart.replace(/\b(\d+(?:\.\d+)?)MHz\b/g, '$1Meg');

  const tokens = tokenizeCard(codePart);
  if (tokens.length === 0) return line;
  const upperHead = tokens[0].toUpperCase();

  // Normalize VSWITCH -> SW and ISWITCH -> CSW on .MODEL cards
  if (upperHead === '.MODEL' && tokens.length >= 3) {
    tokens[2] = tokens[2]
      .replace(/^VSWITCH(?=\s|\(|$)/i, 'SW')
      .replace(/^ISWITCH(?=\s|\(|$)/i, 'CSW');
    return tokens.join(' ') + commentSuffix;
  }

  // Normalize V(gnd) inside .IC / .NODESET directives
  if (upperHead === '.IC' || upperHead === '.NODESET') {
    const norm = codePart.replace(/\b([VI])\(\s*(gnd!|vss_gnd|gnd)\s*\)/gi, '$1(0)');
    return norm + commentSuffix;
  }

  if (tokens[0].startsWith('.')) {
    return codePart + commentSuffix;
  }

  const type = upperHead[0];
  if (type === 'K') {
    // Coupled inductors: K1 L1 L2 k — never rewrite inductor names as ground
    return tokens.join(' ') + commentSuffix;
  }

  if (['R', 'C', 'L', 'V', 'I', 'D', 'B', 'F', 'H', 'W'].includes(type)) {
    if (tokens.length >= 3) {
      tokens[1] = normalizeGroundToken(tokens[1]);
      tokens[2] = normalizeGroundToken(tokens[2]);
    }
    return tokens.join(' ') + commentSuffix;
  }

  if (['E', 'G', 'S'].includes(type)) {
    for (let idx = 1; idx <= 4 && idx < tokens.length; idx++) {
      tokens[idx] = normalizeGroundToken(tokens[idx]);
    }
    return tokens.join(' ') + commentSuffix;
  }

  if (type === 'J') {
    for (let idx = 1; idx <= 3 && idx < tokens.length; idx++) {
      tokens[idx] = normalizeGroundToken(tokens[idx]);
    }
    return tokens.join(' ') + commentSuffix;
  }

  if (type === 'Q' && tokens.length >= 5) {
    tokens[1] = normalizeGroundToken(tokens[1]);
    tokens[2] = normalizeGroundToken(tokens[2]);
    tokens[3] = normalizeGroundToken(tokens[3]);
    if (tokens.length >= 6) {
      const tok4Upper = tokens[4].toUpperCase();
      const tok5Upper = tokens[5].toUpperCase();
      const isThreeNode =
        knownModels.has(tok4Upper) ||
        tok4Upper === 'NPN' ||
        tok4Upper === 'PNP' ||
        tokens[5].includes('=') ||
        tok5Upper === 'OFF' ||
        Number.isFinite(parseSpiceNumber(tokens[5], params));
      if (!isThreeNode) {
        tokens[4] = normalizeGroundToken(tokens[4]);
      }
    }
    return tokens.join(' ') + commentSuffix;
  }

  if (type === 'M' && tokens.length >= 5) {
    tokens[1] = normalizeGroundToken(tokens[1]);
    tokens[2] = normalizeGroundToken(tokens[2]);
    tokens[3] = normalizeGroundToken(tokens[3]);
    const tok4Upper = tokens[4].toUpperCase();
    const isThreeTerminal =
      knownModels.has(tok4Upper) ||
      tok4Upper === 'NMOS' ||
      tok4Upper === 'PMOS' ||
      tok4Upper.includes('=');
    if (isThreeTerminal) {
      // Expand 3-terminal shorthand M1 d g s MODEL -> 4-terminal M1 d g s s MODEL
      tokens.splice(4, 0, tokens[3]);
    } else {
      tokens[4] = normalizeGroundToken(tokens[4]);
    }
    return tokens.join(' ') + commentSuffix;
  }

  if (type === 'X' && tokens.length >= 3) {
    let endIdx = tokens.length;
    while (endIdx > 2 && tokens[endIdx - 1].includes('=')) {
      endIdx--;
    }
    if (endIdx > 2 && (tokens[endIdx - 1].toUpperCase() === 'PARAMS:' || tokens[endIdx - 1].toUpperCase() === 'PARAMS')) {
      endIdx--;
    }
    const subcktIdx = endIdx - 1;
    for (let idx = 1; idx < subcktIdx; idx++) {
      tokens[idx] = normalizeGroundToken(tokens[idx]);
    }
    return tokens.join(' ') + commentSuffix;
  }

  return codePart + commentSuffix;
}

/**
 * Prepares a safe Ngspice-46 batch netlist:
 * - Joins `+` continuation lines and ensures title line exists
 * - Normalizes convenience syntax (GND -> 0, 3-terminal M -> 4-terminal, VSWITCH/ISWITCH, MHz -> Meg)
 * - Injects `.option filetype=ascii` so raw waveforms are written cleanly to /out.raw
 * - Strips `.control` / `.endc` / `.shell` / `.include` / `.lib` blocks for sandbox security (preserving `.ends`)
 * - Ensures `.op` is present if no analysis directive is specified
 */
function buildSafeNgspiceNetlist(rawNetlist: string, parsed: ParsedNetlist): string {
  const rawLines = rawNetlist.replace(/\r\n/g, '\n').split('\n');
  const joined: Array<{ text: string; isCommentOrTitle: boolean }> = [];
  let inControl = false;
  let firstNonEmptySeen = false;
  let lastCardIdx = -1;

  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i];
    const trimmed = raw.trim();
    const lower = trimmed.toLowerCase();

    if (!trimmed) continue;

    if (!firstNonEmptySeen) {
      firstNonEmptySeen = true;
      if (trimmed.startsWith('*')) {
        joined.push({ text: raw, isCommentOrTitle: true });
        continue;
      }
      const firstToks = tokenizeCard(trimmed);
      const lead = trimmed[0].toUpperCase();
      const looksLikeElement = 'RCLVIEGFHBDMSWQJKX'.includes(lead) && firstToks.length >= 3;
      if (!trimmed.startsWith('.') && !looksLikeElement) {
        joined.push({ text: `* ${trimmed}`, isCommentOrTitle: true });
        continue;
      }
    }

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

    if (trimmed.startsWith('*') || trimmed.startsWith(';')) {
      joined.push({ text: raw, isCommentOrTitle: true });
      continue;
    }

    if (trimmed.startsWith('+') && lastCardIdx >= 0) {
      joined[lastCardIdx].text += ' ' + trimmed.slice(1).trim();
      continue;
    }

    if (
      /^\.include(\s|$)/i.test(trimmed) ||
      /^\.lib(\s|$)/i.test(trimmed) ||
      /^\.csparam(\s|$)/i.test(trimmed) ||
      /^\.end(\s|$)/i.test(trimmed)
    ) {
      continue;
    }
    // Strip existing filetype options so we always control ASCII output
    if (/^\.options?(\s|$)/i.test(trimmed) && lower.includes('filetype')) {
      continue;
    }

    lastCardIdx = joined.length;
    joined.push({ text: trimmed, isCommentOrTitle: false });
  }

  // Gather known model names including any defined inside .SUBCKT blocks
  const knownModels = new Set<string>(Object.keys(parsed.models).map((m) => m.toUpperCase()));
  for (const entry of joined) {
    if (entry.isCommentOrTitle) continue;
    const toks = tokenizeCard(entry.text);
    if (toks.length >= 3 && toks[0].toUpperCase() === '.MODEL') {
      knownModels.add(toks[1].toUpperCase());
    }
  }

  const normalized = joined.map((entry) =>
    entry.isCommentOrTitle
      ? entry.text
      : normalizeElementCard(entry.text, knownModels, parsed.params),
  );

  // Ensure line 1 is a title line
  const firstLine = normalized.find((l) => l.trim().length > 0)?.trim() ?? '';
  const hasTitle = firstLine.startsWith('*') || !firstLine;

  const out: string[] = [];
  if (!hasTitle) {
    out.push(`* ${parsed.title}`);
  }
  out.push(...normalized);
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
