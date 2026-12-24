export type SpiceElementType =
  | 'R'
  | 'C'
  | 'L'
  | 'V'
  | 'I'
  | 'E'
  | 'G'
  | 'F'
  | 'H'
  | 'B'
  | 'D'
  | 'M'
  | 'S'
  | 'W'
  | 'Q'
  | 'J'
  | 'K'
  | 'X';

export type WaveformSpec =
  | { type: 'DC'; value: number }
  | { type: 'SIN'; vo: number; va: number; freq: number; td: number; theta: number }
  | { type: 'PULSE'; v1: number; v2: number; td: number; tr: number; tf: number; pw: number; per: number }
  | { type: 'PWL'; points: Array<{ t: number; v: number }> }
  | { type: 'EXP'; params: number[] };

export interface SpiceElement {
  name: string;
  type: SpiceElementType;
  nodes: string[];
  value?: number;
  dc?: number;
  acMag?: number;
  acPhaseDeg?: number;
  waveform?: WaveformSpec;
  ic?: number;
  modelName?: string;
  params: Record<string, number>;
  line: number;
  raw: string;
}

export interface SpiceModel {
  name: string;
  kind: 'D' | 'NMOS' | 'PMOS' | 'SW' | 'CSW' | 'NPN' | 'PNP' | 'NJF' | 'PJF' | string;
  params: Record<string, number>;
}

export type SpiceAnalysis =
  | { type: 'OP'; line: number }
  | { type: 'DC'; source: string; start: number; stop: number; step: number; line: number }
  | { type: 'AC'; scale: 'DEC' | 'LIN' | 'OCT'; points: number; fStart: number; fStop: number; line: number }
  | { type: 'TRAN'; tStep: number; tStop: number; tStart: number; uic: boolean; line: number };

export interface ParseIssue {
  line: number;
  message: string;
}

export interface ParsedNetlist {
  title: string;
  elements: SpiceElement[];
  models: Record<string, SpiceModel>;
  params: Record<string, number>;
  analyses: SpiceAnalysis[];
  nodes: string[];
  warnings: ParseIssue[];
  errors: ParseIssue[];
  normalizedLines: string[];
}

export interface OpResult {
  converged: boolean;
  iterations: number;
  nodeVoltages: Record<string, number>;
  branchCurrents: Record<string, number>;
  elementPower: Record<string, number>;
}

export interface DcSweepResult {
  source: string;
  sweepValues: number[];
  nodeVoltages: Record<string, number[]>;
  branchCurrents: Record<string, number[]>;
}

export interface AcNodeTrace {
  mag: number[];
  db: number[];
  phaseDeg: number[];
  dcGainDb?: number;
  cutoff3dBHz?: number | null;
}

export interface AcSweepResult {
  scale: 'DEC' | 'LIN' | 'OCT';
  frequencies: number[];
  nodes: Record<string, AcNodeTrace>;
  branchCurrents: Record<string, { mag: number[]; phaseDeg: number[] }>;
}

export interface WaveformMetrics {
  min: number;
  max: number;
  avg: number;
  rms: number;
  pkPk: number;
  steadyAvg: number;
  steadyPkPk: number;
}

export interface TranResult {
  time: number[];
  nodeVoltages: Record<string, number[]>;
  branchCurrents: Record<string, number[]>;
  metrics: Record<string, WaveformMetrics>;
}

export interface SpiceSimulationResponse {
  ok: boolean;
  title: string;
  elapsedMs: number;
  engine: string;
  nodes: string[];
  elements: Array<{ name: string; type: SpiceElementType; nodes: string[]; summary: string }>;
  analysesRun: Array<'OP' | 'DC' | 'AC' | 'TRAN'>;
  warnings: ParseIssue[];
  op?: OpResult;
  dc?: DcSweepResult;
  ac?: AcSweepResult;
  tran?: TranResult;
  normalizedNetlist: string;
}

export interface SpicePreset {
  id: string;
  chapterId?: string;
  name: string;
  category: string;
  description: string;
  analysisSummary: string;
  defaultProbeNodes: string[];
  netlist: string;
}
