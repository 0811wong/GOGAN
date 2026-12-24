import type {
  ParseIssue,
  ParsedNetlist,
  SpiceAnalysis,
  SpiceElement,
  SpiceModel,
  WaveformSpec,
} from './types.ts';

export const SPICE_LIMITS = {
  maxNetlistBytes: 32_768,
  maxElements: 200,
  maxNodes: 120,
  maxPoints: 2000,
  maxIterations: 80,
  maxSolveMs: 2500,
} as const;

const SUFFIX_MULTIPLIERS: Record<string, number> = {
  t: 1e12,
  g: 1e9,
  meg: 1e6,
  k: 1e3,
  m: 1e-3,
  u: 1e-6,
  'µ': 1e-6,
  'μ': 1e-6,
  n: 1e-9,
  p: 1e-12,
  f: 1e-15,
};

export function normalizeNode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '0';
  const lower = trimmed.toLowerCase();
  if (lower === '0' || lower === 'gnd' || lower === 'gnd!' || lower === 'vss_gnd') {
    return '0';
  }
  return trimmed;
}

/**
 * Parses a SPICE numeric token with optional engineering suffix (e.g. 10k, 4.7uF, 1Meg, 2.5mV, 1e-3).
 */
export function parseSpiceNumber(token: string, params: Record<string, number> = {}): number {
  const clean = token.trim();
  if (!clean) return NaN;

  // Handle braced expression {R1 * 2}
  if (clean.startsWith('{') && clean.endsWith('}')) {
    return evalSafeExpression(clean.slice(1, -1), params);
  }

  // Exact param lookup (case-insensitive)
  const lowerKey = clean.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(params, lowerKey)) {
    return params[lowerKey];
  }

  const match = clean.match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(.*)$/i);
  if (!match) {
    return NaN;
  }

  const base = Number(match[1]);
  if (!Number.isFinite(base)) return NaN;

  const tail = match[2].trim().toLowerCase();
  if (!tail) return base;

  // Check "meg" before "m"
  if (tail.startsWith('meg')) {
    return base * 1e6;
  }
  // Ignore plain unit strings like "hz", "v", "a", "s", "ohm", "r"
  if (
    tail === 'hz' ||
    tail === 'v' ||
    tail === 'a' ||
    tail === 's' ||
    tail === 'ohm' ||
    tail === 'ohms' ||
    tail === 'r' ||
    tail === 'h' ||
    tail === 'f' && false // 'f' alone is femto unless unit? In SPICE 10f = 10 femtofarads!
  ) {
    return base;
  }

  // Note: "ms" -> milli, "us" -> micro, "ns" -> nano, "kohm" -> kilo, "uF" -> micro, "mH" -> milli, "mhz" -> milli in SPICE3, but users often write MHz!
  // Let's handle "mhz" carefully: standard SPICE uses MEG for mega, but if user writes "1MHz" with capital M + Hz, handle MHz as 1e6 if exact match /^[0-9.]+MHz$/
  if (/^MHz$/.test(match[2].trim())) {
    return base * 1e6;
  }

  const firstChar = tail[0];
  if (Object.prototype.hasOwnProperty.call(SUFFIX_MULTIPLIERS, firstChar)) {
    // Disambiguate "10F" (Farad) vs "10f" (femto): if exact single capital 'F' or "Farad", treat as Farad; 'f' or 'fF' as femto
    if (firstChar === 'f' && match[2].trim() === 'F') {
      return base;
    }
    return base * SUFFIX_MULTIPLIERS[firstChar];
  }

  // Trailing unrecognized letters like "Ohm" -> ignore unit suffix in SPICE tradition
  if (/^[a-zΩω]+$/i.test(tail)) {
    return base;
  }

  return NaN;
}

/**
 * Safe recursive-descent arithmetic expression evaluator for .PARAM and {expr}.
 * Never uses eval or new Function.
 */
export function evalSafeExpression(expr: string, params: Record<string, number> = {}): number {
  const tokens: string[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if ('+-*/()^,'.includes(ch)) {
      tokens.push(ch);
      i++;
      continue;
    }
    let j = i;
    while (j < expr.length && !/[\s+\-*/()^,]/.test(expr[j])) {
      // keep scientific notation exponent sign glued, e.g. 1e-6
      if ((expr[j] === 'e' || expr[j] === 'E') && j > i && /[0-9.]/.test(expr[j - 1])) {
        if (expr[j + 1] === '+' || expr[j + 1] === '-') {
          j += 2;
          continue;
        }
      }
      j++;
    }
    tokens.push(expr.slice(i, j));
    i = j;
  }

  let pos = 0;

  function parseAddSub(): number {
    let left = parseMulDiv();
    while (pos < tokens.length && (tokens[pos] === '+' || tokens[pos] === '-')) {
      const op = tokens[pos++];
      const right = parseMulDiv();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseMulDiv(): number {
    let left = parsePower();
    while (pos < tokens.length && (tokens[pos] === '*' || tokens[pos] === '/')) {
      const op = tokens[pos++];
      const right = parsePower();
      left = op === '*' ? left * right : left / right;
    }
    return left;
  }

  function parsePower(): number {
    let left = parseUnary();
    if (pos < tokens.length && tokens[pos] === '^') {
      pos++;
      const right = parsePower();
      left = Math.pow(left, right);
    }
    return left;
  }

  function parseUnary(): number {
    if (tokens[pos] === '+') {
      pos++;
      return parseUnary();
    }
    if (tokens[pos] === '-') {
      pos++;
      return -parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    const tok = tokens[pos];
    if (tok === undefined) return NaN;
    if (tok === '(') {
      pos++;
      const val = parseAddSub();
      if (tokens[pos] === ')') pos++;
      return val;
    }
    pos++;
    const lower = tok.toLowerCase();
    if (lower === 'pi') return Math.PI;
    if (tokens[pos] === '(') {
      pos++;
      const args: number[] = [];
      if (tokens[pos] !== ')') {
        args.push(parseAddSub());
        while (tokens[pos] === ',') {
          pos++;
          args.push(parseAddSub());
        }
      }
      if (tokens[pos] === ')') pos++;
      switch (lower) {
        case 'sqrt':
          return Math.sqrt(args[0]);
        case 'abs':
          return Math.abs(args[0]);
        case 'log':
        case 'ln':
          return Math.log(args[0]);
        case 'log10':
          return Math.log10(args[0]);
        case 'exp':
          return Math.exp(args[0]);
        case 'sin':
          return Math.sin(args[0]);
        case 'cos':
          return Math.cos(args[0]);
        case 'min':
          return Math.min(...args);
        case 'max':
          return Math.max(...args);
        default:
          return NaN;
      }
    }
    return parseSpiceNumber(tok, params);
  }

  const result = parseAddSub();
  return Number.isFinite(result) ? result : NaN;
}

/**
 * Splits a SPICE line into tokens while keeping parenthesized groups and braced expressions intact.
 */
function tokenizeLine(line: string): string[] {
  const tokens: string[] = [];
  let cur = '';
  let depthParen = 0;
  let depthBrace = 0;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === ';' && depthParen === 0 && depthBrace === 0) {
      break; // inline comment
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

function parseKeyValParams(tokens: string[], params: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const tok of tokens) {
    const cleaned = tok.replace(/^[(),]+|[(),]+$/g, '');
    const eq = cleaned.indexOf('=');
    if (eq > 0) {
      const k = cleaned.slice(0, eq).trim().toLowerCase();
      const vStr = cleaned.slice(eq + 1).trim();
      const v = parseSpiceNumber(vStr, params);
      if (Number.isFinite(v)) {
        out[k] = v;
      }
    }
  }
  return out;
}

function parseSourceSpec(
  tokens: string[],
  params: Record<string, number>,
): { dc: number; acMag: number; acPhaseDeg: number; waveform?: WaveformSpec; error?: string } {
  let dc = 0;
  let acMag = 0;
  let acPhaseDeg = 0;
  let waveform: WaveformSpec | undefined;

  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i];
    const upper = tok.toUpperCase();

    if (upper === 'DC') {
      const v = parseSpiceNumber(tokens[i + 1] ?? '', params);
      if (!Number.isFinite(v)) return { dc, acMag, acPhaseDeg, error: `無效的 DC 數值：${tokens[i + 1] ?? ''}` };
      dc = v;
      i += 2;
      continue;
    }

    if (upper === 'AC') {
      const mag = parseSpiceNumber(tokens[i + 1] ?? '1', params);
      if (!Number.isFinite(mag)) return { dc, acMag, acPhaseDeg, error: `無效的 AC 振幅：${tokens[i + 1] ?? ''}` };
      acMag = mag;
      // Optional phase if next token is numeric
      const nextNum = parseSpiceNumber(tokens[i + 2] ?? '', params);
      if (tokens[i + 2] && Number.isFinite(nextNum)) {
        acPhaseDeg = nextNum;
        i += 3;
      } else {
        i += 2;
      }
      continue;
    }

    if (upper.startsWith('SIN')) {
      let inner = '';
      if (tok.includes('(')) {
        inner = tok.slice(tok.indexOf('(') + 1, tok.lastIndexOf(')'));
        i += 1;
      } else if (tokens[i + 1]?.startsWith('(')) {
        inner = tokens[i + 1].slice(1, -1);
        i += 2;
      } else {
        return { dc, acMag, acPhaseDeg, error: 'SIN 語法需為 SIN(vo va freq [td [theta]])' };
      }
      const args = inner
        .split(/[\s,]+/)
        .filter(Boolean)
        .map((a) => parseSpiceNumber(a, params));
      if (args.length < 3 || args.some((n) => !Number.isFinite(n))) {
        return { dc, acMag, acPhaseDeg, error: 'SIN 至少需要 3 個有效數值參數：SIN(vo va freq)' };
      }
      waveform = {
        type: 'SIN',
        vo: args[0],
        va: args[1],
        freq: args[2],
        td: args[3] ?? 0,
        theta: args[4] ?? 0,
      };
      if (dc === 0) dc = args[0];
      continue;
    }

    if (upper.startsWith('PULSE')) {
      let inner = '';
      if (tok.includes('(')) {
        inner = tok.slice(tok.indexOf('(') + 1, tok.lastIndexOf(')'));
        i += 1;
      } else if (tokens[i + 1]?.startsWith('(')) {
        inner = tokens[i + 1].slice(1, -1);
        i += 2;
      } else {
        return { dc, acMag, acPhaseDeg, error: 'PULSE 語法需為 PULSE(v1 v2 td tr tf pw per)' };
      }
      const args = inner
        .split(/[\s,]+/)
        .filter(Boolean)
        .map((a) => parseSpiceNumber(a, params));
      if (args.length < 7 || args.some((n) => !Number.isFinite(n))) {
        return { dc, acMag, acPhaseDeg, error: 'PULSE 需要 7 個參數：PULSE(v1 v2 td tr tf pw per)' };
      }
      waveform = {
        type: 'PULSE',
        v1: args[0],
        v2: args[1],
        td: Math.max(0, args[2]),
        tr: Math.max(1e-12, args[3]),
        tf: Math.max(1e-12, args[4]),
        pw: Math.max(0, args[5]),
        per: Math.max(1e-12, args[6]),
      };
      if (dc === 0) dc = args[0];
      continue;
    }

    if (upper.startsWith('PWL')) {
      let inner = '';
      if (tok.includes('(')) {
        inner = tok.slice(tok.indexOf('(') + 1, tok.lastIndexOf(')'));
        i += 1;
      } else if (tokens[i + 1]?.startsWith('(')) {
        inner = tokens[i + 1].slice(1, -1);
        i += 2;
      }
      const nums = inner
        .split(/[\s,]+/)
        .filter(Boolean)
        .map((a) => parseSpiceNumber(a, params));
      if (nums.length < 4 || nums.length % 2 !== 0 || nums.some((n) => !Number.isFinite(n))) {
        return { dc, acMag, acPhaseDeg, error: 'PWL 需要成對的 (t v) 座標點' };
      }
      const points: Array<{ t: number; v: number }> = [];
      for (let k = 0; k < nums.length; k += 2) {
        points.push({ t: nums[k], v: nums[k + 1] });
      }
      waveform = { type: 'PWL', points };
      if (dc === 0) dc = points[0].v;
      continue;
    }

    if (upper.startsWith('EXP')) {
      let inner = '';
      if (tok.includes('(')) {
        inner = tok.slice(tok.indexOf('(') + 1, tok.lastIndexOf(')'));
        i += 1;
      } else if (tokens[i + 1]?.startsWith('(')) {
        inner = tokens[i + 1].slice(1, -1);
        i += 2;
      } else {
        return { dc, acMag, acPhaseDeg, error: 'EXP 語法需為 EXP(v1 v2 [td1 [tau1 [td2 [tau2]]]])' };
      }
      const args = inner
        .split(/[\s,]+/)
        .filter(Boolean)
        .map((a) => parseSpiceNumber(a, params));
      if (args.length < 2 || args.some((n) => !Number.isFinite(n))) {
        return { dc, acMag, acPhaseDeg, error: 'EXP 至少需要 2 個有效數值參數：EXP(v1 v2 ...)' };
      }
      waveform = { type: 'EXP', params: args };
      if (dc === 0) dc = args[0];
      continue;
    }

    // Bare numeric value -> shorthand DC value
    const num = parseSpiceNumber(tok, params);
    if (Number.isFinite(num)) {
      dc = num;
      i += 1;
      continue;
    }

    i += 1;
  }

  return { dc, acMag, acPhaseDeg, waveform };
}

export function parseNetlist(rawNetlist: string): ParsedNetlist {
  const errors: ParseIssue[] = [];
  const warnings: ParseIssue[] = [];
  const elements: SpiceElement[] = [];
  const models: Record<string, SpiceModel> = {};
  const params: Record<string, number> = {};
  const analyses: SpiceAnalysis[] = [];
  const nodeSet = new Set<string>();

  if (typeof rawNetlist !== 'string' || rawNetlist.trim().length === 0) {
    return {
      title: 'Untitled Circuit',
      elements,
      models,
      params,
      analyses,
      nodes: [],
      warnings,
      errors: [{ line: 1, message: 'SPICE Netlist 不可為空。' }],
      normalizedLines: [],
    };
  }

  if (rawNetlist.length > SPICE_LIMITS.maxNetlistBytes) {
    return {
      title: 'Untitled Circuit',
      elements,
      models,
      params,
      analyses,
      nodes: [],
      warnings,
      errors: [{ line: 1, message: `Netlist 長度超出上限 (${SPICE_LIMITS.maxNetlistBytes} bytes)。` }],
      normalizedLines: [],
    };
  }

  const rawLines = rawNetlist.replace(/\r\n/g, '\n').split('\n');
  let title = 'GOGAN SPICE Circuit';
  const joinedLines: Array<{ lineNum: number; text: string }> = [];

  // Extract title (if first non-empty line is comment or plain title before directives/elements)
  let firstNonEmptySeen = false;
  for (let idx = 0; idx < rawLines.length; idx++) {
    const trimmed = rawLines[idx].trim();
    if (!trimmed) continue;

    if (!firstNonEmptySeen) {
      firstNonEmptySeen = true;
      if (trimmed.startsWith('*')) {
        title = trimmed.replace(/^\*+\s*/, '').trim() || title;
        continue;
      }
      // If first line doesn't look like a SPICE directive or valid element with >=3 tokens, treat as title
      const firstToks = tokenizeLine(trimmed);
      const lead = trimmed[0].toUpperCase();
      const looksLikeElement = 'RCLVIEGFHBDMSWQJKX'.includes(lead) && firstToks.length >= 3;
      if (!trimmed.startsWith('.') && !looksLikeElement) {
        title = trimmed;
        continue;
      }
    }

    if (trimmed.startsWith('*') || trimmed.startsWith(';')) continue;

    if (trimmed.startsWith('+') && joinedLines.length > 0) {
      joinedLines[joinedLines.length - 1].text += ' ' + trimmed.slice(1).trim();
    } else {
      joinedLines.push({ lineNum: idx + 1, text: trimmed });
    }
  }

  // Pass 1: .PARAM and .MODEL (outside .SUBCKT blocks) so elements can reference them in any order
  const deferredLines: Array<{ lineNum: number; text: string }> = [];
  let pass1SubcktDepth = 0;
  for (const entry of joinedLines) {
    const tokens = tokenizeLine(entry.text);
    if (tokens.length === 0) continue;
    const cmd = tokens[0].toUpperCase();

    if (cmd === '.END') break;

    if (cmd === '.SUBCKT') {
      if (tokens.length < 3) {
        errors.push({ line: entry.lineNum, message: '.SUBCKT 語法：.SUBCKT <name> <node1> [node2 ...]' });
      }
      pass1SubcktDepth++;
      deferredLines.push(entry);
      continue;
    }

    if (cmd === '.ENDS') {
      if (pass1SubcktDepth > 0) {
        pass1SubcktDepth--;
        deferredLines.push(entry);
      } else {
        warnings.push({ line: entry.lineNum, message: '忽略多餘的 .ENDS 指令（找不到對應的 .SUBCKT）。' });
      }
      continue;
    }

    if (pass1SubcktDepth > 0) {
      deferredLines.push(entry);
      continue;
    }

    if (cmd === '.PARAM') {
      const kv = parseKeyValParams(tokens.slice(1), params);
      Object.assign(params, kv);
      continue;
    }

    if (cmd === '.MODEL') {
      if (tokens.length < 3) {
        errors.push({
          line: entry.lineNum,
          message: '.MODEL 語法錯誤，格式：.MODEL <name> <D|NMOS|PMOS|SW|CSW|NPN|PNP|NJF|PJF>(params...)',
        });
        continue;
      }
      const modelName = tokens[1].toUpperCase();
      const rest = tokens.slice(2).join(' ');
      const kindMatch = rest.match(/^(D|NMOS|PMOS|SW|VSWITCH|CSW|ISWITCH|NPN|PNP|NJF|PJF|R|C|L)\s*(?:\((.*)\))?/i);
      if (!kindMatch) {
        warnings.push({ line: entry.lineNum, message: `忽略不支援的 .MODEL 類型：${tokens[2]}` });
        continue;
      }
      let kind = kindMatch[1].toUpperCase();
      if (kind === 'VSWITCH') kind = 'SW';
      if (kind === 'ISWITCH') kind = 'CSW';
      const innerTokens = kindMatch[2] ? kindMatch[2].split(/[\s,]+/).filter(Boolean) : tokens.slice(3);
      models[modelName] = {
        name: modelName,
        kind: kind as SpiceModel['kind'],
        params: parseKeyValParams(innerTokens, params),
      };
      continue;
    }

    deferredLines.push(entry);
  }

  // Pass 2: Elements and Analyses
  const seenNames = new Set<string>();
  const normalizedLines: string[] = [`* ${title}`];
  let subcktDepth = 0;

  for (const entry of deferredLines) {
    const tokens = tokenizeLine(entry.text);
    if (tokens.length === 0) continue;
    const head = tokens[0];
    const upperHead = head.toUpperCase();

    if (upperHead === '.SUBCKT') {
      subcktDepth++;
      normalizedLines.push(entry.text);
      continue;
    }
    if (upperHead === '.ENDS') {
      if (subcktDepth > 0) {
        subcktDepth--;
        normalizedLines.push(entry.text);
      }
      continue;
    }
    if (subcktDepth > 0) {
      normalizedLines.push(entry.text);
      continue;
    }

    if (head.startsWith('.')) {
      if (upperHead === '.OP') {
        analyses.push({ type: 'OP', line: entry.lineNum });
        normalizedLines.push('.OP');
      } else if (upperHead === '.DC') {
        if (tokens.length < 5) {
          errors.push({ line: entry.lineNum, message: '.DC 語法：.DC <source> <start> <stop> <step>' });
        } else {
          const source = tokens[1].toUpperCase();
          const start = parseSpiceNumber(tokens[2], params);
          const stop = parseSpiceNumber(tokens[3], params);
          const step = parseSpiceNumber(tokens[4], params);
          if (![start, stop, step].every(Number.isFinite) || step === 0) {
            errors.push({ line: entry.lineNum, message: '.DC 掃描起點、終點與步進值須為有效數字且步進不為 0。' });
          } else {
            analyses.push({ type: 'DC', source, start, stop, step, line: entry.lineNum });
            normalizedLines.push(`.DC ${source} ${start} ${stop} ${step}`);
          }
        }
      } else if (upperHead === '.AC') {
        if (tokens.length < 5) {
          errors.push({ line: entry.lineNum, message: '.AC 語法：.AC <DEC|LIN|OCT> <points> <fstart> <fstop>' });
        } else {
          const scale = tokens[1].toUpperCase();
          const points = Math.round(parseSpiceNumber(tokens[2], params));
          const fStart = parseSpiceNumber(tokens[3], params);
          const fStop = parseSpiceNumber(tokens[4], params);
          if (!['DEC', 'LIN', 'OCT'].includes(scale)) {
            errors.push({ line: entry.lineNum, message: `.AC 掃描刻度必須為 DEC、LIN 或 OCT（收到 ${scale}）。` });
          } else if (!Number.isFinite(points) || points < 1 || !Number.isFinite(fStart) || !Number.isFinite(fStop) || fStart <= 0 || fStop <= fStart) {
            errors.push({ line: entry.lineNum, message: '.AC 頻率參數錯誤（需滿足 0 < fstart < fstop 且 points >= 1）。' });
          } else {
            analyses.push({
              type: 'AC',
              scale: scale as 'DEC' | 'LIN' | 'OCT',
              points,
              fStart,
              fStop,
              line: entry.lineNum,
            });
            normalizedLines.push(`.AC ${scale} ${points} ${fStart} ${fStop}`);
          }
        }
      } else if (upperHead === '.TRAN') {
        if (tokens.length < 3) {
          errors.push({ line: entry.lineNum, message: '.TRAN 語法：.TRAN <tstep> <tstop> [tstart] [UIC]' });
        } else {
          const tStep = parseSpiceNumber(tokens[1], params);
          const tStop = parseSpiceNumber(tokens[2], params);
          let tStart = 0;
          let uic = false;
          for (const extra of tokens.slice(3)) {
            if (extra.toUpperCase() === 'UIC') {
              uic = true;
            } else {
              const parsed = parseSpiceNumber(extra, params);
              if (Number.isFinite(parsed) && parsed >= 0) tStart = parsed;
            }
          }
          if (!Number.isFinite(tStep) || !Number.isFinite(tStop) || tStep <= 0 || tStop <= 0) {
            errors.push({ line: entry.lineNum, message: '.TRAN 時間步長與終止時間須為正數。' });
          } else {
            analyses.push({ type: 'TRAN', tStep, tStop, tStart, uic, line: entry.lineNum });
            normalizedLines.push(`.TRAN ${tStep} ${tStop}${tStart > 0 ? ` ${tStart}` : ''}${uic ? ' UIC' : ''}`);
          }
        }
      } else if (upperHead === '.IC' || upperHead === '.NODESET' || upperHead === '.TEMP') {
        normalizedLines.push(entry.text);
      } else if (
        upperHead === '.GLOBAL' ||
        upperHead === '.PROBE' ||
        upperHead === '.PRINT' ||
        upperHead === '.PLOT' ||
        upperHead === '.OPTIONS' ||
        upperHead === '.OPTION'
      ) {
        // Accepted metadata directive
      } else {
        warnings.push({ line: entry.lineNum, message: `忽略未使用的指令：${head}` });
      }
      continue;
    }

    const type = upperHead[0];
    if (!'RCLVIEGFHBDMSWQJKX'.includes(type)) {
      errors.push({
        line: entry.lineNum,
        message: `不支援的元件類型「${head}」（支援 R, C, L, V, I, E, G, F, H, B, D, M, S, W, Q, J, K, X）。`,
      });
      continue;
    }

    if (seenNames.has(upperHead)) {
      errors.push({ line: entry.lineNum, message: `元件名稱重複：${head}` });
      continue;
    }
    seenNames.add(upperHead);

    if (elements.length >= SPICE_LIMITS.maxElements) {
      errors.push({ line: entry.lineNum, message: `元件數量超過上限 (${SPICE_LIMITS.maxElements})。` });
      break;
    }

    const addNodes = (ns: string[]) => ns.map((n) => {
      const norm = normalizeNode(n);
      nodeSet.add(norm);
      return norm;
    });

    if (type === 'R' || type === 'C' || type === 'L') {
      if (tokens.length < 4) {
        errors.push({ line: entry.lineNum, message: `${head} 需要 2 個節點與數值（例如 ${head} in out 10k）。` });
        continue;
      }
      const nodes = addNodes([tokens[1], tokens[2]]);
      const value = parseSpiceNumber(tokens[3], params);
      const extraParams = parseKeyValParams(tokens.slice(4), params);
      if (!Number.isFinite(value) || value <= 0) {
        errors.push({ line: entry.lineNum, message: `${head} 數值必須為正數（收到 ${tokens[3]}）。` });
        continue;
      }
      elements.push({
        name: upperHead,
        type,
        nodes,
        value,
        ic: extraParams.ic,
        params: extraParams,
        line: entry.lineNum,
        raw: entry.text,
      });
      normalizedLines.push(entry.text);
    } else if (type === 'V' || type === 'I') {
      if (tokens.length < 4) {
        errors.push({ line: entry.lineNum, message: `${head} 需要正負節點與電源規格（例如 ${head} in 0 DC 5 AC 1）。` });
        continue;
      }
      const nodes = addNodes([tokens[1], tokens[2]]);
      const spec = parseSourceSpec(tokens.slice(3), params);
      if (spec.error) {
        errors.push({ line: entry.lineNum, message: `${head}: ${spec.error}` });
        continue;
      }
      elements.push({
        name: upperHead,
        type,
        nodes,
        dc: spec.dc,
        acMag: spec.acMag,
        acPhaseDeg: spec.acPhaseDeg,
        waveform: spec.waveform,
        params: {},
        line: entry.lineNum,
        raw: entry.text,
      });
      normalizedLines.push(entry.text);
    } else if (type === 'E' || type === 'G') {
      if (tokens.length < 6) {
        errors.push({ line: entry.lineNum, message: `${head} 需要 4 個節點與增益（格式：${head} out+ out- ctrl+ ctrl- gain）。` });
        continue;
      }
      const nodes = addNodes([tokens[1], tokens[2], tokens[3], tokens[4]]);
      const value = parseSpiceNumber(tokens[5], params);
      if (!Number.isFinite(value)) {
        errors.push({ line: entry.lineNum, message: `${head} 增益無效：${tokens[5]}` });
        continue;
      }
      elements.push({
        name: upperHead,
        type,
        nodes,
        value,
        params: parseKeyValParams(tokens.slice(6), params),
        line: entry.lineNum,
        raw: entry.text,
      });
      normalizedLines.push(entry.text);
    } else if (type === 'F' || type === 'H') {
      if (tokens.length < 5) {
        errors.push({ line: entry.lineNum, message: `${head} 格式：${head} out+ out- Vctrl gain` });
        continue;
      }
      const nodes = addNodes([tokens[1], tokens[2]]);
      const modelName = tokens[3].toUpperCase();
      const value = parseSpiceNumber(tokens[4], params);
      if (!Number.isFinite(value)) {
        errors.push({ line: entry.lineNum, message: `${head} 增益無效：${tokens[4]}` });
        continue;
      }
      elements.push({
        name: upperHead,
        type,
        nodes,
        modelName,
        value,
        params: parseKeyValParams(tokens.slice(5), params),
        line: entry.lineNum,
        raw: entry.text,
      });
      normalizedLines.push(entry.text);
    } else if (type === 'B') {
      if (tokens.length < 4) {
        errors.push({ line: entry.lineNum, message: `${head} 格式：B1 n+ n- V=<expr> 或 I=<expr>` });
        continue;
      }
      const nodes = addNodes([tokens[1], tokens[2]]);
      elements.push({
        name: upperHead,
        type: 'B',
        nodes,
        params: {},
        line: entry.lineNum,
        raw: entry.text,
      });
      normalizedLines.push(entry.text);
    } else if (type === 'D') {
      if (tokens.length < 3) {
        errors.push({ line: entry.lineNum, message: `${head} 需要陽極與陰極節點（格式：D1 anode cathode [MODEL]）。` });
        continue;
      }
      const nodes = addNodes([tokens[1], tokens[2]]);
      const modelName = tokens[3] && !tokens[3].includes('=') ? tokens[3].toUpperCase() : 'D_DEFAULT';
      const extraParams = parseKeyValParams(tokens.slice(3), params);
      elements.push({
        name: upperHead,
        type: 'D',
        nodes,
        modelName,
        params: extraParams,
        line: entry.lineNum,
        raw: entry.text,
      });
      normalizedLines.push(entry.text);
    } else if (type === 'M') {
      // M1 drain gate source [bulk] model [W=... L=... VTO=... KP=... RON=...]
      if (tokens.length < 5) {
        errors.push({ line: entry.lineNum, message: `${head} 格式：M1 drain gate source [bulk] model [W=.. L=..]` });
        continue;
      }
      let nodes: string[];
      let modelIdx = 4;
      // Support 3-terminal shorthand (M1 d g s NMOS) or 4-terminal standard (M1 d g s b NMOS)
      const tok4Upper = tokens[4].toUpperCase();
      if (models[tok4Upper] || tok4Upper === 'NMOS' || tok4Upper === 'PMOS' || tok4Upper.includes('=')) {
        nodes = addNodes([tokens[1], tokens[2], tokens[3], tokens[3]]);
        modelIdx = 4;
      } else {
        nodes = addNodes([tokens[1], tokens[2], tokens[3], tokens[4]]);
        modelIdx = 5;
      }
      const modelToken = tokens[modelIdx] && !tokens[modelIdx].includes('=') ? tokens[modelIdx].toUpperCase() : 'NMOS';
      const extraParams = parseKeyValParams(tokens.slice(modelIdx), params);
      elements.push({
        name: upperHead,
        type: 'M',
        nodes,
        modelName: modelToken,
        params: extraParams,
        line: entry.lineNum,
        raw: entry.text,
      });
      normalizedLines.push(entry.text);
    } else if (type === 'Q') {
      // Qname nc nb ne [ns] model [area] [params...]
      if (tokens.length < 5) {
        errors.push({ line: entry.lineNum, message: `${head} 格式：Q1 collector base emitter [substrate] model` });
        continue;
      }
      let nodes: string[];
      let modelIdx = 4;
      if (tokens.length === 5) {
        nodes = addNodes([tokens[1], tokens[2], tokens[3]]);
        modelIdx = 4;
      } else {
        const tok4Upper = tokens[4].toUpperCase();
        const tok5Upper = tokens[5].toUpperCase();
        const isThreeNode =
          Boolean(models[tok4Upper]) ||
          tok4Upper === 'NPN' ||
          tok4Upper === 'PNP' ||
          tokens[5].includes('=') ||
          tok5Upper === 'OFF' ||
          Number.isFinite(parseSpiceNumber(tokens[5], params));
        if (isThreeNode) {
          nodes = addNodes([tokens[1], tokens[2], tokens[3]]);
          modelIdx = 4;
        } else {
          nodes = addNodes([tokens[1], tokens[2], tokens[3], tokens[4]]);
          modelIdx = 5;
        }
      }
      const modelName = tokens[modelIdx] && !tokens[modelIdx].includes('=') ? tokens[modelIdx].toUpperCase() : 'NPN';
      const extraParams = parseKeyValParams(tokens.slice(modelIdx + 1), params);
      elements.push({
        name: upperHead,
        type: 'Q',
        nodes,
        modelName,
        params: extraParams,
        line: entry.lineNum,
        raw: entry.text,
      });
      normalizedLines.push(entry.text);
    } else if (type === 'J') {
      // Jname nd ng ns model [area] [params...]
      if (tokens.length < 5) {
        errors.push({ line: entry.lineNum, message: `${head} 格式：J1 drain gate source model` });
        continue;
      }
      const nodes = addNodes([tokens[1], tokens[2], tokens[3]]);
      const modelName = tokens[4].toUpperCase();
      const extraParams = parseKeyValParams(tokens.slice(5), params);
      elements.push({
        name: upperHead,
        type: 'J',
        nodes,
        modelName,
        params: extraParams,
        line: entry.lineNum,
        raw: entry.text,
      });
      normalizedLines.push(entry.text);
    } else if (type === 'K') {
      // Kname L1 L2 coupling
      if (tokens.length < 4) {
        errors.push({ line: entry.lineNum, message: `${head} 格式：K1 L1 L2 coupling` });
        continue;
      }
      const k = parseSpiceNumber(tokens[3], params);
      if (!Number.isFinite(k) || k <= 0 || k > 1) {
        errors.push({ line: entry.lineNum, message: `${head} 耦合係數必須介於 (0, 1]（收到 ${tokens[3]}）。` });
        continue;
      }
      elements.push({
        name: upperHead,
        type: 'K',
        nodes: [],
        value: k,
        modelName: `${tokens[1].toUpperCase()}:${tokens[2].toUpperCase()}`,
        params: {},
        line: entry.lineNum,
        raw: entry.text,
      });
      normalizedLines.push(entry.text);
    } else if (type === 'X') {
      // Xname n1 [n2 ...] subcktName [PARAMS:] [k=v ...]
      if (tokens.length < 3) {
        errors.push({ line: entry.lineNum, message: `${head} 格式：X1 n1 [n2 ...] subcktName [PARAMS: k=v]` });
        continue;
      }
      let endIdx = tokens.length;
      while (endIdx > 2 && tokens[endIdx - 1].includes('=')) {
        endIdx--;
      }
      if (endIdx > 2 && (tokens[endIdx - 1].toUpperCase() === 'PARAMS:' || tokens[endIdx - 1].toUpperCase() === 'PARAMS')) {
        endIdx--;
      }
      const subcktIdx = endIdx - 1;
      if (subcktIdx < 2) {
        errors.push({ line: entry.lineNum, message: `${head} 至少需要 1 個連接節點與子電路名稱。` });
        continue;
      }
      const nodes = addNodes(tokens.slice(1, subcktIdx));
      const modelName = tokens[subcktIdx].toUpperCase();
      const extraParams = parseKeyValParams(tokens.slice(subcktIdx + 1), params);
      elements.push({
        name: upperHead,
        type: 'X',
        nodes,
        modelName,
        params: extraParams,
        line: entry.lineNum,
        raw: entry.text,
      });
      normalizedLines.push(entry.text);
    } else if (type === 'S') {
      // S1 out+ out- ctrl+ ctrl- [MODEL] [RON=... ROFF=... VT=...]
      if (tokens.length < 5) {
        errors.push({ line: entry.lineNum, message: `${head} 格式：S1 n+ n- nc+ nc- [MODEL]` });
        continue;
      }
      const nodes = addNodes([tokens[1], tokens[2], tokens[3], tokens[4]]);
      const modelName = tokens[5] && !tokens[5].includes('=') ? tokens[5].toUpperCase() : 'SW_DEFAULT';
      const extraParams = parseKeyValParams(tokens.slice(5), params);
      elements.push({
        name: upperHead,
        type: 'S',
        nodes,
        modelName,
        params: extraParams,
        line: entry.lineNum,
        raw: entry.text,
      });
      normalizedLines.push(entry.text);
    } else if (type === 'W') {
      // W1 n+ n- Vctrl model
      if (tokens.length < 5) {
        errors.push({ line: entry.lineNum, message: `${head} 格式：W1 n+ n- Vctrl model` });
        continue;
      }
      const nodes = addNodes([tokens[1], tokens[2]]);
      const modelName = tokens[4].toUpperCase();
      const extraParams = parseKeyValParams(tokens.slice(5), params);
      elements.push({
        name: upperHead,
        type: 'W',
        nodes,
        modelName,
        params: extraParams,
        line: entry.lineNum,
        raw: entry.text,
      });
      normalizedLines.push(entry.text);
    }
  }

  if (subcktDepth > 0) {
    errors.push({ line: 1, message: '.SUBCKT 區塊缺少結尾 .ENDS。' });
  }

  normalizedLines.push('.END');

  if (elements.length === 0 && errors.length === 0) {
    errors.push({ line: 1, message: '找不到任何有效的電路元件。' });
  }

  if (!nodeSet.has('0') && elements.length > 0) {
    errors.push({ line: 1, message: '電路缺少參考地節點（請將接地端標示為 0 或 GND）。' });
  }

  const nonGroundNodes = Array.from(nodeSet)
    .filter((n) => n !== '0')
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  if (nonGroundNodes.length > SPICE_LIMITS.maxNodes) {
    errors.push({ line: 1, message: `節點數 (${nonGroundNodes.length}) 超過上限 (${SPICE_LIMITS.maxNodes})。` });
  }

  return {
    title,
    elements,
    models,
    params,
    analyses,
    nodes: nonGroundNodes,
    warnings,
    errors,
    normalizedLines,
  };
}
