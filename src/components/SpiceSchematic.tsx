import React, { useMemo } from 'react';
import { parseNetlist } from '../spice/parser';
import type { ParsedNetlist, SpiceElement, SpiceSimulationResponse } from '../spice/types';
import { formatEng } from './SpiceChart';

const TRACE_COLORS = ['#0057e7', '#0a7f45', '#d97706', '#b91c1c', '#7c3aed', '#0891b2'];

interface SpiceSchematicProps {
  netlist: string;
  sim?: SpiceSimulationResponse | null;
  selectedChannels?: string[];
  onToggleChannel?: (channel: string) => void;
  compact?: boolean;
}

type TopologyKind =
  | 'rc-lpf'
  | 'rc-hpf'
  | 'opa-inv'
  | 'opa-noninv'
  | 'opa-buf'
  | 'opa-diff'
  | 'thevenin'
  | 'mosfet'
  | 'bms-b2b'
  | 'buck'
  | 'ldo'
  | 'rlc-bandpass'
  | 'diode-rectifier'
  | 'generic';

function detectTopology(parsed: ParsedNetlist): TopologyKind {
  const byName = new Map(parsed.elements.map((e) => [e.name.toUpperCase(), e]));
  const has = (name: string) => byName.has(name.toUpperCase());
  const nodes = new Set(parsed.nodes.map((n) => n.toLowerCase()));

  if (has('S1') && has('D1') && has('L1') && has('COUT') && nodes.has('sw')) return 'buck';
  if (has('EERR') && has('GPASS') && has('RF1') && has('RF2')) return 'ldo';
  if (has('SCHG') && has('SDSG') && has('DCHG') && has('DDSG') && nodes.has('pack') && nodes.has('mid')) {
    return 'bms-b2b';
  }
  if (has('M1') && nodes.has('drain') && nodes.has('gate')) return 'mosfet';
  if (has('EOP') && has('R1A') && has('R2A') && has('R1B') && has('R2B')) return 'opa-diff';
  if (has('EOP') && has('RFB') && !has('R1')) return 'opa-buf';
  if (has('EOP') && has('R1') && has('R2')) {
    const r1 = byName.get('R1');
    if (r1 && (r1.nodes[0] === '0' || r1.nodes[1] === '0')) return 'opa-noninv';
    return 'opa-inv';
  }
  if (has('VS') && has('R1') && has('R2') && has('RL') && nodes.has('vsrc')) return 'thevenin';
  if (has('VAC') && has('D1') && has('C1') && nodes.has('vac')) return 'diode-rectifier';
  if (has('L1') && has('C1') && has('R1') && !has('S1') && !has('D1') && nodes.has('n1')) {
    return 'rlc-bandpass';
  }
  if (has('R1') && has('C1') && !has('L1') && !has('D1') && !has('EOP') && nodes.has('out')) {
    const c1 = byName.get('C1');
    if (c1 && c1.nodes[0] !== '0' && c1.nodes[1] !== '0') {
      return 'rc-hpf';
    }
    return 'rc-lpf';
  }
  return 'generic';
}

function elVal(parsed: ParsedNetlist, name: string, unit: string, fallback: string): string {
  const found = parsed.elements.find((e) => e.name.toUpperCase() === name.toUpperCase());
  if (!found) return fallback;
  if (found.value !== undefined) return formatEng(found.value, unit);
  if (found.dc !== undefined) return formatEng(found.dc, unit);
  return fallback;
}

function getChannelColor(channel: string, selectedChannels: string[]): string | null {
  const idx = selectedChannels.findIndex((c) => c.toLowerCase() === channel.toLowerCase());
  if (idx === -1) return null;
  return TRACE_COLORS[idx % TRACE_COLORS.length];
}

function getNodeReadout(node: string, sim?: SpiceSimulationResponse | null): string | null {
  if (!sim) return null;
  const key = sim.nodes.find((n) => n.toLowerCase() === node.toLowerCase());
  if (!key) return null;
  if (sim.tran?.metrics[`V(${key})`]) {
    return formatEng(sim.tran.metrics[`V(${key})`].steadyAvg, 'V');
  }
  if (sim.op?.nodeVoltages[key] !== undefined) {
    return formatEng(sim.op.nodeVoltages[key], 'V');
  }
  return null;
}

function GroundSymbol({ x, y }: { x: number; y: number }) {
  return (
    <g stroke="var(--ink-secondary)" strokeWidth="1.8" strokeLinecap="round">
      <line x1={x} y1={y} x2={x} y2={y + 10} />
      <line x1={x - 10} y1={y + 10} x2={x + 10} y2={y + 10} />
      <line x1={x - 6} y1={y + 14} x2={x + 6} y2={y + 14} />
      <line x1={x - 2.5} y1={y + 18} x2={x + 2.5} y2={y + 18} />
    </g>
  );
}

function NodeProbe({
  x,
  y,
  node,
  labelOffset = { dx: 0, dy: -12 },
  sim,
  selectedChannels,
  onToggleChannel,
}: {
  x: number;
  y: number;
  node: string;
  labelOffset?: { dx: number; dy: number };
  sim?: SpiceSimulationResponse | null;
  selectedChannels: string[];
  onToggleChannel?: (ch: string) => void;
}) {
  const channel = `V(${node})`;
  const color = getChannelColor(channel, selectedChannels);
  const readout = getNodeReadout(node, sim);
  const active = Boolean(color);
  const strokeCol = color || 'var(--ink-primary)';
  const labelText = readout ? `${node} (${readout})` : node;
  const approxWidth = Math.max(30, labelText.length * 6.5 + 10);
  const lx = x + labelOffset.dx;
  const ly = y + labelOffset.dy;

  return (
    <g
      onClick={() => onToggleChannel?.(channel)}
      style={{ cursor: onToggleChannel ? 'pointer' : 'default' }}
      role={onToggleChannel ? 'button' : undefined}
      aria-label={`節點 ${channel}${readout ? ` ${readout}` : ''}`}
    >
      <circle cx={x} cy={y} r={active ? 4.5 : 3.5} fill={active ? strokeCol : 'var(--bg-surface)'} stroke={strokeCol} strokeWidth="2" />
      <rect
        x={lx - approxWidth / 2}
        y={ly - 9}
        width={approxWidth}
        height={17}
        rx={4}
        fill={active ? strokeCol : 'var(--bg-subtle)'}
        stroke={active ? strokeCol : 'var(--border-strong)'}
        strokeWidth="1"
      />
      <text
        x={lx}
        y={ly + 3}
        textAnchor="middle"
        fontSize="10"
        fontWeight="700"
        fontFamily="var(--font-mono)"
        fill={active ? '#ffffff' : 'var(--ink-primary)'}
      >
        {labelText}
      </text>
    </g>
  );
}

function HResistor({ x, y, w = 52, label, value }: { x: number; y: number; w?: number; label: string; value: string }) {
  const rx = x + (w - 38) / 2;
  return (
    <g>
      <line x1={x} y1={y} x2={rx} y2={y} stroke="var(--ink-primary)" strokeWidth="2" />
      <rect x={rx} y={y - 7} width={38} height={14} rx={2.5} fill="var(--bg-surface)" stroke="var(--ink-primary)" strokeWidth="1.9" />
      <line x1={rx + 38} y1={y} x2={x + w} y2={y} stroke="var(--ink-primary)" strokeWidth="2" />
      <text x={x + w / 2} y={y - 12} textAnchor="middle" fontSize="10.5" fontWeight="700" fill="var(--ink-primary)" fontFamily="var(--font-mono)">
        {label}
      </text>
      <text x={x + w / 2} y={y + 20} textAnchor="middle" fontSize="10" fill="var(--ink-secondary)" fontFamily="var(--font-mono)">
        {value}
      </text>
    </g>
  );
}

function VResistor({ x, y, h = 58, label, value, labelSide = 'right' }: { x: number; y: number; h?: number; label: string; value: string; labelSide?: 'left' | 'right' }) {
  const ry = y + (h - 34) / 2;
  const tx = labelSide === 'right' ? x + 13 : x - 13;
  const anchor = labelSide === 'right' ? 'start' : 'end';
  return (
    <g>
      <line x1={x} y1={y} x2={x} y2={ry} stroke="var(--ink-primary)" strokeWidth="2" />
      <rect x={x - 7} y={ry} width={14} height={34} rx={2.5} fill="var(--bg-surface)" stroke="var(--ink-primary)" strokeWidth="1.9" />
      <line x1={x} y1={ry + 34} x2={x} y2={y + h} stroke="var(--ink-primary)" strokeWidth="2" />
      <text x={tx} y={y + h / 2 - 2} textAnchor={anchor} fontSize="10.5" fontWeight="700" fill="var(--ink-primary)" fontFamily="var(--font-mono)">
        {label}
      </text>
      <text x={tx} y={y + h / 2 + 11} textAnchor={anchor} fontSize="10" fill="var(--ink-secondary)" fontFamily="var(--font-mono)">
        {value}
      </text>
    </g>
  );
}

function VCapacitor({ x, y, h = 58, label, value, labelSide = 'right' }: { x: number; y: number; h?: number; label: string; value: string; labelSide?: 'left' | 'right' }) {
  const mid = y + h / 2;
  const tx = labelSide === 'right' ? x + 16 : x - 16;
  const anchor = labelSide === 'right' ? 'start' : 'end';
  return (
    <g>
      <line x1={x} y1={y} x2={x} y2={mid - 4} stroke="var(--ink-primary)" strokeWidth="2" />
      <line x1={x - 12} y1={mid - 4} x2={x + 12} y2={mid - 4} stroke="var(--ink-primary)" strokeWidth="2.3" />
      <line x1={x - 12} y1={mid + 4} x2={x + 12} y2={mid + 4} stroke="var(--ink-primary)" strokeWidth="2.3" />
      <line x1={x} y1={mid + 4} x2={x} y2={y + h} stroke="var(--ink-primary)" strokeWidth="2" />
      <text x={tx} y={mid - 2} textAnchor={anchor} fontSize="10.5" fontWeight="700" fill="var(--ink-primary)" fontFamily="var(--font-mono)">
        {label}
      </text>
      <text x={tx} y={mid + 11} textAnchor={anchor} fontSize="10" fill="var(--ink-secondary)" fontFamily="var(--font-mono)">
        {value}
      </text>
    </g>
  );
}

function HCapacitor({ x, y, w = 52, label, value }: { x: number; y: number; w?: number; label: string; value: string }) {
  const mid = x + w / 2;
  return (
    <g>
      <line x1={x} y1={y} x2={mid - 4} y2={y} stroke="var(--ink-primary)" strokeWidth="2" />
      <line x1={mid - 4} y1={y - 11} x2={mid - 4} y2={y + 11} stroke="var(--ink-primary)" strokeWidth="2.3" />
      <line x1={mid + 4} y1={y - 11} x2={mid + 4} y2={y + 11} stroke="var(--ink-primary)" strokeWidth="2.3" />
      <line x1={mid + 4} y1={y} x2={x + w} y2={y} stroke="var(--ink-primary)" strokeWidth="2" />
      <text x={mid} y={y - 15} textAnchor="middle" fontSize="10.5" fontWeight="700" fill="var(--ink-primary)" fontFamily="var(--font-mono)">
        {label}
      </text>
      <text x={mid} y={y + 23} textAnchor="middle" fontSize="10" fill="var(--ink-secondary)" fontFamily="var(--font-mono)">
        {value}
      </text>
    </g>
  );
}

function HInductor({
  x,
  y,
  w = 66,
  label,
  value,
  currentHighlighted,
  onToggleCurrent,
}: {
  x: number;
  y: number;
  w?: number;
  label: string;
  value: string;
  currentHighlighted?: string | null;
  onToggleCurrent?: () => void;
}) {
  const start = x + (w - 48) / 2;
  const stroke = currentHighlighted || 'var(--ink-primary)';
  return (
    <g
      onClick={onToggleCurrent}
      style={{ cursor: onToggleCurrent ? 'pointer' : 'default' }}
    >
      <line x1={x} y1={y} x2={start} y2={y} stroke={stroke} strokeWidth="2" />
      <path
        d={`M ${start} ${y} A 6 6 0 0 1 ${start + 12} ${y} A 6 6 0 0 1 ${start + 24} ${y} A 6 6 0 0 1 ${start + 36} ${y} A 6 6 0 0 1 ${start + 48} ${y}`}
        fill="none"
        stroke={stroke}
        strokeWidth="2.1"
      />
      <line x1={start + 48} y1={y} x2={x + w} y2={y} stroke={stroke} strokeWidth="2" />
      <text x={x + w / 2} y={y - 12} textAnchor="middle" fontSize="10.5" fontWeight="700" fill={stroke} fontFamily="var(--font-mono)">
        {label} {currentHighlighted ? '· I(L1)' : ''}
      </text>
      <text x={x + w / 2} y={y + 18} textAnchor="middle" fontSize="10" fill="var(--ink-secondary)" fontFamily="var(--font-mono)">
        {value}
      </text>
    </g>
  );
}

function VSource({ x, y, h = 58, label, value }: { x: number; y: number; h?: number; label: string; value: string }) {
  const cy = y + h / 2;
  return (
    <g>
      <line x1={x} y1={y} x2={x} y2={cy - 15} stroke="var(--ink-primary)" strokeWidth="2" />
      <circle cx={x} cy={cy} r={15} fill="var(--bg-surface)" stroke="var(--ink-primary)" strokeWidth="1.9" />
      <text x={x} y={cy - 3} textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--ink-primary)">+</text>
      <text x={x} y={cy + 10} textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--ink-secondary)">−</text>
      <line x1={x} y1={cy + 15} x2={x} y2={y + h} stroke="var(--ink-primary)" strokeWidth="2" />
      <text x={x - 20} y={cy - 2} textAnchor="end" fontSize="10.5" fontWeight="700" fill="var(--ink-primary)" fontFamily="var(--font-mono)">
        {label}
      </text>
      <text x={x - 20} y={cy + 11} textAnchor="end" fontSize="9.5" fill="var(--ink-secondary)" fontFamily="var(--font-mono)">
        {value}
      </text>
    </g>
  );
}

function GenericNetlistSchematic({
  parsed,
  sim,
  selectedChannels,
  onToggleChannel,
}: {
  parsed: ParsedNetlist;
  sim?: SpiceSimulationResponse | null;
  selectedChannels: string[];
  onToggleChannel?: (ch: string) => void;
}) {
  const visibleElements = parsed.elements.slice(0, 8);
  const cols = Math.min(4, Math.max(1, visibleElements.length));
  const spacing = 520 / Math.max(cols, 1);

  const summarizeVal = (el: SpiceElement) => {
    if (el.type === 'R' && el.value !== undefined) return formatEng(el.value, 'Ω');
    if (el.type === 'C' && el.value !== undefined) return formatEng(el.value, 'F');
    if (el.type === 'L' && el.value !== undefined) return formatEng(el.value, 'H');
    if (el.type === 'V') return el.waveform ? el.waveform.type : formatEng(el.dc ?? 0, 'V');
    if (el.type === 'I') return formatEng(el.dc ?? 0, 'A');
    if (el.modelName) return el.modelName;
    return el.value !== undefined ? String(el.value) : el.type;
  };

  return (
    <svg viewBox="0 0 600 185" className="w-full h-auto block" role="img" aria-label="自訂 SPICE Netlist 拓撲連接圖">
      {/* Node rail */}
      <text x="16" y="20" fontSize="10" fontWeight="700" fill="var(--ink-muted)" fontFamily="var(--font-mono)">
        AUTO TOPOLOGY · {parsed.nodes.length} NODES · {parsed.elements.length} ELEMENTS
      </text>

      {/* Node pills along top */}
      {parsed.nodes.slice(0, 6).map((node, i) => {
        const nx = 65 + i * 94;
        return (
          <NodeProbe
            key={node}
            x={nx}
            y={46}
            node={node}
            labelOffset={{ dx: 0, dy: -13 }}
            sim={sim}
            selectedChannels={selectedChannels}
            onToggleChannel={onToggleChannel}
          />
        );
      })}

      {/* Element blocks */}
      {visibleElements.map((el, idx) => {
        const row = Math.floor(idx / 4);
        const col = idx % 4;
        const bx = 34 + col * Math.min(138, spacing);
        const by = 74 + row * 52;
        return (
          <g key={el.name}>
            <rect
              x={bx}
              y={by}
              width={122}
              height={40}
              rx={7}
              fill="var(--bg-subtle)"
              stroke="var(--border-strong)"
              strokeWidth="1.2"
            />
            <text x={bx + 8} y={by + 16} fontSize="10.5" fontWeight="700" fill="var(--ink-primary)" fontFamily="var(--font-mono)">
              {el.name}
            </text>
            <text x={bx + 114} y={by + 16} textAnchor="end" fontSize="10" fill="var(--trace-accent)" fontFamily="var(--font-mono)">
              {summarizeVal(el)}
            </text>
            <text x={bx + 8} y={by + 31} fontSize="9.5" fill="var(--ink-secondary)" fontFamily="var(--font-mono)">
              {el.nodes.slice(0, 3).join(' → ')}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export const SpiceSchematic: React.FC<SpiceSchematicProps> = ({
  netlist,
  sim,
  selectedChannels = [],
  onToggleChannel,
  compact = false,
}) => {
  const parsed = useMemo(() => parseNetlist(netlist || '* Empty'), [netlist]);
  const topology = useMemo(() => detectTopology(parsed), [parsed]);

  const v = (name: string, unit: string, fallback: string) => elVal(parsed, name, unit, fallback);

  const renderSvg = () => {
    switch (topology) {
      case 'rc-lpf': {
        const vinEl = parsed.elements.find((e) => e.name.toUpperCase() === 'VIN');
        const vinLabel = vinEl?.waveform ? `${vinEl.waveform.type} / AC` : v('Vin', 'V', 'AC 1V');
        return (
          <svg viewBox="0 0 560 170" className="w-full h-auto block" role="img" aria-label="RC 低通濾波器 SPICE 對照電路圖">
            {/* Vin -> in -> R1 -> out -> C1 -> GND */}
            <VSource x={110} y={56} h={74} label="Vin" value={vinLabel} />
            <GroundSymbol x={110} y={130} />
            <line x1={110} y1={56} x2={190} y2={56} stroke="var(--ink-primary)" strokeWidth="2" />
            <HResistor x={190} y={56} w={130} label="R1" value={v('R1', 'Ω', '10kΩ')} />
            <line x1={320} y1={56} x2={440} y2={56} stroke="var(--ink-primary)" strokeWidth="2" />
            <VCapacitor x={380} y={56} h={74} label="C1" value={v('C1', 'F', '10µF')} />
            <GroundSymbol x={380} y={130} />
            <NodeProbe x={165} y={56} node="in" labelOffset={{ dx: 0, dy: -22 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />
            <NodeProbe x={380} y={56} node="out" labelOffset={{ dx: 42, dy: -22 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />
          </svg>
        );
      }

      case 'rc-hpf': {
        const vinEl = parsed.elements.find((e) => e.name.toUpperCase() === 'VIN');
        const vinLabel = vinEl?.waveform ? `${vinEl.waveform.type} / AC` : v('Vin', 'V', 'AC 1V');
        return (
          <svg viewBox="0 0 560 170" className="w-full h-auto block" role="img" aria-label="RC 高通濾波器 SPICE 對照電路圖">
            {/* Vin -> in -> C1 -> out -> R1 -> GND */}
            <VSource x={110} y={56} h={74} label="Vin" value={vinLabel} />
            <GroundSymbol x={110} y={130} />
            <line x1={110} y1={56} x2={190} y2={56} stroke="var(--ink-primary)" strokeWidth="2" />
            <HCapacitor x={190} y={56} w={130} label="C1" value={v('C1', 'F', '10µF')} />
            <line x1={320} y1={56} x2={440} y2={56} stroke="var(--ink-primary)" strokeWidth="2" />
            <VResistor x={380} y={56} h={74} label="R1" value={v('R1', 'Ω', '10kΩ')} />
            <GroundSymbol x={380} y={130} />
            <NodeProbe x={165} y={56} node="in" labelOffset={{ dx: 0, dy: -22 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />
            <NodeProbe x={380} y={56} node="out" labelOffset={{ dx: 42, dy: -22 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />
          </svg>
        );
      }

      case 'opa-inv':
      case 'opa-noninv':
      case 'opa-buf': {
        const isInv = topology === 'opa-inv';
        const isBuf = topology === 'opa-buf';
        return (
          <svg viewBox="0 0 600 185" className="w-full h-auto block" role="img" aria-label="OPA 運算放大器 SPICE 對照電路圖">
            {/* Op-amp triangle */}
            <polygon points="315,58 315,134 390,96" fill="var(--bg-surface)" stroke="var(--ink-primary)" strokeWidth="2" />
            <text x="326" y="83" fontSize="13" fontWeight="700" fill="var(--ink-primary)">−</text>
            <text x="326" y="121" fontSize="13" fontWeight="700" fill="var(--ink-primary)">+</text>
            <text x="348" y="100" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="var(--ink-muted)" fontFamily="var(--font-mono)">Eop</text>

            {/* Feedback path out -> R2/Rfb -> vn */}
            <line x1={390} y1={96} x2={480} y2={96} stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1={438} y1={96} x2={438} y2={30} stroke="var(--ink-primary)" strokeWidth="2" />
            {isBuf ? (
              <line x1={250} y1={30} x2={438} y2={30} stroke="var(--ink-primary)" strokeWidth="2" />
            ) : (
              <>
                <line x1={250} y1={30} x2={292} y2={30} stroke="var(--ink-primary)" strokeWidth="2" />
                <HResistor x={292} y={30} w={104} label="R2" value={v('R2', 'Ω', '100kΩ')} />
                <line x1={396} y1={30} x2={438} y2={30} stroke="var(--ink-primary)" strokeWidth="2" />
              </>
            )}
            <line x1={250} y1={30} x2={250} y2={78} stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1={250} y1={78} x2={315} y2={78} stroke="var(--ink-primary)" strokeWidth="2" />

            {/* Output load */}
            <VResistor x={480} y={96} h={56} label="Rload" value={v('Rload', 'Ω', '10kΩ')} />
            <GroundSymbol x={480} y={152} />

            {isInv ? (
              <>
                <VSource x={86} y={78} h={74} label="Vin" value={v('Vin', 'V', '0.2V')} />
                <GroundSymbol x={86} y={152} />
                <line x1={86} y1={78} x2={138} y2={78} stroke="var(--ink-primary)" strokeWidth="2" />
                <HResistor x={138} y={78} w={112} label="R1" value={v('R1', 'Ω', '10kΩ')} />
                <line x1={284} y1={114} x2={315} y2={114} stroke="var(--ink-primary)" strokeWidth="2" />
                <line x1={284} y1={114} x2={284} y2={152} stroke="var(--ink-primary)" strokeWidth="2" />
                <GroundSymbol x={284} y={152} />
                <NodeProbe x={118} y={78} node="in" labelOffset={{ dx: 0, dy: -22 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />
                <NodeProbe x={250} y={78} node="vn" labelOffset={{ dx: -16, dy: 24 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />
              </>
            ) : (
              <>
                <VSource x={125} y={114} h={42} label="Vin" value={v('Vin', 'V', '0.2V')} />
                <GroundSymbol x={125} y={156} />
                <line x1={125} y1={114} x2={315} y2={114} stroke="var(--ink-primary)" strokeWidth="2" />
                {!isBuf && (
                  <>
                    <line x1={198} y1={78} x2={250} y2={78} stroke="var(--ink-primary)" strokeWidth="2" />
                    <VResistor x={198} y={78} h={74} label="R1" value={v('R1', 'Ω', '10kΩ')} labelSide="left" />
                    <GroundSymbol x={198} y={152} />
                  </>
                )}
                <NodeProbe x={265} y={114} node="vp" labelOffset={{ dx: 0, dy: 22 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />
                <NodeProbe x={250} y={78} node="vn" labelOffset={{ dx: -8, dy: -20 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />
              </>
            )}

            <NodeProbe x={480} y={96} node="out" labelOffset={{ dx: 42, dy: -22 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />
          </svg>
        );
      }

      case 'opa-diff':
        return (
          <svg viewBox="0 0 600 185" className="w-full h-auto block" role="img" aria-label="BMS 差動放大器 SPICE 對照電路圖">
            <polygon points="325,58 325,134 400,96" fill="var(--bg-surface)" stroke="var(--ink-primary)" strokeWidth="2" />
            <text x="336" y="83" fontSize="13" fontWeight="700" fill="var(--ink-primary)">−</text>
            <text x="336" y="121" fontSize="13" fontWeight="700" fill="var(--ink-primary)">+</text>
            <text x="58" y="82" textAnchor="end" fontSize="10.5" fontWeight="700" fill="var(--ink-primary)" fontFamily="var(--font-mono)">V1 ({v('V1', 'V', '1V')})</text>
            <text x="58" y="118" textAnchor="end" fontSize="10.5" fontWeight="700" fill="var(--ink-primary)" fontFamily="var(--font-mono)">V2 ({v('V2', 'V', '1.1V')})</text>
            <line x1={65} y1={78} x2={125} y2={78} stroke="var(--ink-primary)" strokeWidth="2" />
            <HResistor x={125} y={78} w={110} label="R1a" value={v('R1a', 'Ω', '10kΩ')} />
            <line x1={235} y1={78} x2={325} y2={78} stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1={65} y1={114} x2={125} y2={114} stroke="var(--ink-primary)" strokeWidth="2" />
            <HResistor x={125} y={114} w={110} label="R1b" value={v('R1b', 'Ω', '10kΩ')} />
            <line x1={235} y1={114} x2={325} y2={114} stroke="var(--ink-primary)" strokeWidth="2" />
            <VResistor x={265} y={114} h={46} label="R2b" value={v('R2b', 'Ω', '100kΩ')} labelSide="left" />
            <GroundSymbol x={265} y={160} />
            <line x1={265} y1={78} x2={265} y2={30} stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1={265} y1={30} x2={300} y2={30} stroke="var(--ink-primary)" strokeWidth="2" />
            <HResistor x={300} y={30} w={106} label="R2a" value={v('R2a', 'Ω', '100kΩ')} />
            <line x1={406} y1={30} x2={446} y2={30} stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1={446} y1={30} x2={446} y2={96} stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1={400} y1={96} x2={495} y2={96} stroke="var(--ink-primary)" strokeWidth="2" />
            <VResistor x={495} y={96} h={60} label="Rload" value={v('Rload', 'Ω', '10kΩ')} />
            <GroundSymbol x={495} y={156} />
            <NodeProbe x={265} y={78} node="vn" labelOffset={{ dx: 24, dy: -16 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />
            <NodeProbe x={295} y={114} node="vp" labelOffset={{ dx: 2, dy: 24 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />
            <NodeProbe x={495} y={96} node="out" labelOffset={{ dx: 40, dy: -22 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />
          </svg>
        );

      case 'thevenin':
        return (
          <svg viewBox="0 0 560 175" className="w-full h-auto block" role="img" aria-label="分壓與戴維寧負載效應 SPICE 對照電路圖">
            <VSource x={110} y={56} h={76} label="Vs" value={v('Vs', 'V', '12V')} />
            <GroundSymbol x={110} y={132} />
            <line x1={110} y1={56} x2={175} y2={56} stroke="var(--ink-primary)" strokeWidth="2" />
            <HResistor x={175} y={56} w={120} label="R1" value={v('R1', 'Ω', '10kΩ')} />
            <line x1={295} y1={56} x2={440} y2={56} stroke="var(--ink-primary)" strokeWidth="2" />
            <VResistor x={335} y={56} h={76} label="R2" value={v('R2', 'Ω', '10kΩ')} labelSide="left" />
            <GroundSymbol x={335} y={132} />
            <VResistor x={440} y={56} h={76} label="RL" value={v('RL', 'Ω', '10kΩ')} labelSide="right" />
            <GroundSymbol x={440} y={132} />
            <NodeProbe x={145} y={56} node="vsrc" labelOffset={{ dx: 0, dy: -22 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />
            <NodeProbe x={388} y={56} node="out" labelOffset={{ dx: 0, dy: -22 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />
          </svg>
        );

      case 'bms-b2b': {
        const vBusStr = v('Vbus', 'V', '48V');
        const rSysStr = v('Rsys', 'Ω', '1.6Ω');
        const vChgVal = parsed.elements.find((e) => e.name.toUpperCase() === 'VCHG')?.dc ?? 0;
        const vDsgVal = parsed.elements.find((e) => e.name.toUpperCase() === 'VDSG')?.dc ?? 0;
        const chgOn = vChgVal >= 5;
        const dsgOn = vDsgVal >= 5;
        const ronVal = parsed.models['SW_BMS']?.params?.ron;
        const ronStr = ronVal !== undefined ? formatEng(ronVal, 'Ω') : '2.5mΩ';
        const iSenseColor = getChannelColor('I(VSENSE)', selectedChannels);
        const chgColor = chgOn ? 'var(--trace-on)' : 'var(--trace-err)';
        const chgFill = chgOn ? 'var(--trace-on-soft)' : 'var(--trace-err-soft)';
        const dsgColor = dsgOn ? 'var(--trace-on)' : 'var(--trace-err)';
        const dsgFill = dsgOn ? 'var(--trace-on-soft)' : 'var(--trace-err-soft)';
        const senseStroke = iSenseColor || 'var(--ink-primary)';

        return (
          <svg viewBox="0 0 640 216" className="w-full h-auto block" role="img" aria-label="BMS 背對背共汲極 N-MOSFET 雙向保護原理圖">
            {/* Vbus source & GND */}
            <VSource x={72} y={82} h={84} label="Vbus" value={`±${vBusStr}`} />
            <GroundSymbol x={72} y={166} />
            <line x1={72} y1={82} x2={114} y2={82} stroke="var(--ink-primary)" strokeWidth="2" />

            {/* Rsys */}
            <HResistor x={114} y={82} w={56} label="Rsys" value={rSysStr} />
            <line x1={170} y1={82} x2={194} y2={82} stroke="var(--ink-primary)" strokeWidth="2" />

            {/* Inline Vsense ammeter (clickable I(VSENSE) probe) */}
            <g
              onClick={() => onToggleChannel?.('I(VSENSE)')}
              style={{ cursor: onToggleChannel ? 'pointer' : 'default' }}
              role={onToggleChannel ? 'button' : undefined}
              aria-label="切換 I(VSENSE) 電流探棒"
            >
              <circle
                cx={206}
                cy={82}
                r={12}
                fill={iSenseColor ? 'var(--bg-surface)' : 'var(--bg-surface)'}
                stroke={senseStroke}
                strokeWidth="2"
              />
              <text
                x={206}
                y={85}
                textAnchor="middle"
                fontSize="10"
                fontWeight="700"
                fontFamily="var(--font-mono)"
                fill={senseStroke}
              >
                A
              </text>
              <text
                x={206}
                y={64}
                textAnchor="middle"
                fontSize="9.5"
                fontWeight="700"
                fontFamily="var(--font-mono)"
                fill={senseStroke}
              >
                Vsense
              </text>
              <rect
                x={175}
                y={102}
                width={62}
                height={17}
                rx={4}
                fill={iSenseColor || 'var(--bg-subtle)'}
                stroke={iSenseColor || 'var(--border-strong)'}
                strokeWidth="1"
              />
              <text
                x={206}
                y={114}
                textAnchor="middle"
                fontSize="9.5"
                fontWeight="700"
                fontFamily="var(--font-mono)"
                fill={iSenseColor ? '#ffffff' : 'var(--ink-primary)'}
              >
                I(VSENSE)
              </text>
            </g>
            <line x1={218} y1={82} x2={296} y2={82} stroke="var(--ink-primary)" strokeWidth="2" />

            {/* Stub lines for top node probes */}
            <line x1={94} y1={82} x2={94} y2={48} stroke="var(--border-strong)" strokeWidth="1" strokeDasharray="2 2" />
            <line x1={258} y1={82} x2={258} y2={26} stroke="var(--border-strong)" strokeWidth="1" strokeDasharray="2 2" />
            <line x1={412} y1={82} x2={412} y2={26} stroke="var(--border-strong)" strokeWidth="1" strokeDasharray="2 2" />

            {/* CHG N-MOSFET (pack = S, mid = D, body diode Dchg points RIGHT ->) */}
            <rect x={288} y={34} width={96} height={92} rx={8} fill={chgFill} stroke={chgColor} strokeWidth="1.4" strokeDasharray="4 3" />
            {/* Body diode Dchg */}
            <line x1={296} y1={82} x2={296} y2={54} stroke="var(--ink-primary)" strokeWidth="1.8" />
            <line x1={296} y1={54} x2={328} y2={54} stroke="var(--ink-primary)" strokeWidth="1.8" />
            <polygon points="328,47 328,61 344,54" fill="var(--bg-surface)" stroke="var(--ink-primary)" strokeWidth="1.8" />
            <line x1={344} y1={47} x2={344} y2={61} stroke="var(--ink-primary)" strokeWidth="2.2" />
            <line x1={344} y1={54} x2={376} y2={54} stroke="var(--ink-primary)" strokeWidth="1.8" />
            <line x1={376} y1={54} x2={376} y2={82} stroke="var(--ink-primary)" strokeWidth="1.8" />
            <circle cx={296} cy={82} r={2.5} fill="var(--ink-primary)" />
            <circle cx={376} cy={82} r={2.5} fill="var(--ink-primary)" />
            <text x={336} y={44} textAnchor="middle" fontSize="9.5" fontWeight="700" fontFamily="var(--font-mono)" fill="var(--ink-secondary)">Dchg</text>
            {/* CHG N-MOSFET channel (horizontal: S left, D right) */}
            <line x1={296} y1={82} x2={310} y2={82} stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1={362} y1={82} x2={376} y2={82} stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1={310} y1={82} x2={310} y2={106} stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1={362} y1={82} x2={362} y2={106} stroke="var(--ink-primary)" strokeWidth="2" />
            {/* Bulk arrow from S to channel */}
            <path d="M 310 90 L 336 90 L 336 105" fill="none" stroke="var(--ink-primary)" strokeWidth="1.6" />
            <polygon points="332,99 340,99 336,106" fill="var(--ink-primary)" />
            {/* 3-segment enhancement channel */}
            <line x1={306} y1={106} x2={322} y2={106} stroke={chgColor} strokeWidth="2.6" />
            <line x1={328} y1={106} x2={344} y2={106} stroke={chgColor} strokeWidth="2.6" />
            <line x1={350} y1={106} x2={366} y2={106} stroke={chgColor} strokeWidth="2.6" />
            {/* Insulated gate plate */}
            <line x1={310} y1={114} x2={362} y2={114} stroke="var(--ink-primary)" strokeWidth="2.2" />
            <line x1={336} y1={114} x2={336} y2={140} stroke={chgColor} strokeWidth="1.9" />
            <text x={302} y={99} textAnchor="end" fontSize="9" fontWeight="700" fontFamily="var(--font-mono)" fill="var(--ink-muted)">S</text>
            <text x={370} y={99} textAnchor="start" fontSize="9" fontWeight="700" fontFamily="var(--font-mono)" fill="var(--ink-muted)">D</text>
            <text x={343} y={135} textAnchor="start" fontSize="9" fontWeight="700" fontFamily="var(--font-mono)" fill="var(--ink-muted)">G</text>
            {/* CHG gate driver badge */}
            <rect x={288} y={140} width={96} height={22} rx={5} fill={chgFill} stroke={chgColor} strokeWidth="1.3" />
            <text x={336} y={154.5} textAnchor="middle" fontSize="9.5" fontWeight="700" fontFamily="var(--font-mono)" fill={chgColor}>
              {chgOn ? `CHG: ON (${vChgVal}V)` : `CHG: OFF (${vChgVal}V)`}
            </text>
            <text x={336} y={177} textAnchor="middle" fontSize="9.5" fontFamily="var(--font-mono)" fill="var(--ink-secondary)">
              RON = {ronStr}
            </text>

            {/* Common-drain mid bus */}
            <line x1={376} y1={82} x2={448} y2={82} stroke="var(--ink-primary)" strokeWidth="2" />

            {/* DSG N-MOSFET (mid = D, GND = S, body diode Ddsg points LEFT <-) */}
            <rect x={440} y={34} width={96} height={92} rx={8} fill={dsgFill} stroke={dsgColor} strokeWidth="1.4" strokeDasharray="4 3" />
            {/* Body diode Ddsg */}
            <line x1={448} y1={82} x2={448} y2={54} stroke="var(--ink-primary)" strokeWidth="1.8" />
            <line x1={448} y1={54} x2={480} y2={54} stroke="var(--ink-primary)" strokeWidth="1.8" />
            <line x1={480} y1={47} x2={480} y2={61} stroke="var(--ink-primary)" strokeWidth="2.2" />
            <polygon points="496,47 496,61 480,54" fill="var(--bg-surface)" stroke="var(--ink-primary)" strokeWidth="1.8" />
            <line x1={496} y1={54} x2={528} y2={54} stroke="var(--ink-primary)" strokeWidth="1.8" />
            <line x1={528} y1={54} x2={528} y2={82} stroke="var(--ink-primary)" strokeWidth="1.8" />
            <circle cx={448} cy={82} r={2.5} fill="var(--ink-primary)" />
            <circle cx={528} cy={82} r={2.5} fill="var(--ink-primary)" />
            <text x={488} y={44} textAnchor="middle" fontSize="9.5" fontWeight="700" fontFamily="var(--font-mono)" fill="var(--ink-secondary)">Ddsg</text>
            {/* DSG N-MOSFET channel (horizontal: D left, S right) */}
            <line x1={448} y1={82} x2={462} y2={82} stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1={514} y1={82} x2={528} y2={82} stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1={462} y1={82} x2={462} y2={106} stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1={514} y1={82} x2={514} y2={106} stroke="var(--ink-primary)" strokeWidth="2" />
            {/* Bulk arrow from S to channel */}
            <path d="M 514 90 L 488 90 L 488 105" fill="none" stroke="var(--ink-primary)" strokeWidth="1.6" />
            <polygon points="484,99 492,99 488,106" fill="var(--ink-primary)" />
            {/* 3-segment enhancement channel */}
            <line x1={458} y1={106} x2={474} y2={106} stroke={dsgColor} strokeWidth="2.6" />
            <line x1={480} y1={106} x2={496} y2={106} stroke={dsgColor} strokeWidth="2.6" />
            <line x1={502} y1={106} x2={518} y2={106} stroke={dsgColor} strokeWidth="2.6" />
            {/* Insulated gate plate */}
            <line x1={462} y1={114} x2={514} y2={114} stroke="var(--ink-primary)" strokeWidth="2.2" />
            <line x1={488} y1={114} x2={488} y2={140} stroke={dsgColor} strokeWidth="1.9" />
            <text x={454} y={99} textAnchor="end" fontSize="9" fontWeight="700" fontFamily="var(--font-mono)" fill="var(--ink-muted)">D</text>
            <text x={522} y={99} textAnchor="start" fontSize="9" fontWeight="700" fontFamily="var(--font-mono)" fill="var(--ink-muted)">S</text>
            <text x={495} y={135} textAnchor="start" fontSize="9" fontWeight="700" fontFamily="var(--font-mono)" fill="var(--ink-muted)">G</text>
            {/* DSG gate driver badge */}
            <rect x={440} y={140} width={96} height={22} rx={5} fill={dsgFill} stroke={dsgColor} strokeWidth="1.3" />
            <text x={488} y={154.5} textAnchor="middle" fontSize="9.5" fontWeight="700" fontFamily="var(--font-mono)" fill={dsgColor}>
              {dsgOn ? `DSG: ON (${vDsgVal}V)` : `DSG: OFF (${vDsgVal}V)`}
            </text>
            <text x={488} y={177} textAnchor="middle" fontSize="9.5" fontFamily="var(--font-mono)" fill="var(--ink-secondary)">
              RON = {ronStr}
            </text>

            {/* Right terminal B- (GND) */}
            <line x1={528} y1={82} x2={588} y2={82} stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1={588} y1={82} x2={588} y2={166} stroke="var(--ink-primary)" strokeWidth="2" />
            <GroundSymbol x={588} y={166} />
            <text x={588} y={68} textAnchor="middle" fontSize="10.5" fontWeight="700" fontFamily="var(--font-mono)" fill="var(--ink-primary)">
              B− (GND)
            </text>

            {/* Clickable voltage node probes */}
            <NodeProbe x={94} y={82} node="src" labelOffset={{ dx: 0, dy: -42 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />
            <NodeProbe x={258} y={82} node="pack" labelOffset={{ dx: 0, dy: -64 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />
            <NodeProbe x={412} y={82} node="mid" labelOffset={{ dx: 0, dy: -64 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />

            {/* Footer caption */}
            <text x={320} y={204} textAnchor="middle" fontSize="10.5" fill="var(--ink-secondary)">
              背對背共汲極 N-MOSFET（PACK− ↔ mid ↔ B−）· 體二極體反向串聯實現雙向保護
            </text>
          </svg>
        );
      }

      case 'mosfet':
        return (
          <svg viewBox="0 0 560 185" className="w-full h-auto block" role="img" aria-label="N-MOSFET 低側開關 SPICE 對照電路圖">
            {/* Vdd rail */}
            <VSource x={115} y={40} h={108} label="Vdd" value={v('Vdd', 'V', '12V')} />
            <GroundSymbol x={115} y={148} />
            <line x1={115} y1={40} x2={370} y2={40} stroke="var(--ink-primary)" strokeWidth="2" />
            <VResistor x={370} y={40} h={56} label="Rload" value={v('Rload', 'Ω', '2.4Ω')} />

            {/* N-MOSFET symbol */}
            <line x1={370} y1={96} x2={370} y2={112} stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1={352} y1={108} x2={352} y2={140} stroke="var(--ink-primary)" strokeWidth="2.5" />
            <line x1={345} y1={110} x2={345} y2={138} stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1={352} y1={112} x2={370} y2={112} stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1={352} y1={136} x2={370} y2={136} stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1={370} y1={136} x2={370} y2={148} stroke="var(--ink-primary)" strokeWidth="2" />
            <GroundSymbol x={370} y={148} />
            <text x="385" y="128" fontSize="10.5" fontWeight="700" fill="var(--ink-primary)" fontFamily="var(--font-mono)">M1 (NMOS)</text>

            {/* Gate drive Vgs */}
            <line x1={240} y1={124} x2={345} y2={124} stroke="var(--ink-primary)" strokeWidth="2" />
            <VSource x={240} y={124} h={36} label="Vgs" value={v('Vgs', 'V', '10V')} />
            <GroundSymbol x={240} y={160} />

            <NodeProbe x={210} y={40} node="vdd" labelOffset={{ dx: 0, dy: -20 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />
            <NodeProbe x={370} y={98} node="drain" labelOffset={{ dx: 54, dy: -2 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />
            <NodeProbe x={294} y={124} node="gate" labelOffset={{ dx: 0, dy: -20 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />
          </svg>
        );

      case 'buck': {
        const inNode = parsed.nodes.find((n) => n.toLowerCase() === 'bus') ? 'bus' : 'vin';
        const srcName = inNode === 'bus' ? 'Vbus' : 'Vin';
        const iLColor = getChannelColor('I(L1)', selectedChannels);
        return (
          <svg viewBox="0 0 620 185" className="w-full h-auto block" role="img" aria-label="Buck 降壓轉換器 SPICE 對照電路圖">
            {/* Vin / Vbus */}
            <VSource x={76} y={56} h={84} label={srcName} value={v(srcName, 'V', '12V')} />
            <GroundSymbol x={76} y={140} />
            <line x1={76} y1={56} x2={145} y2={56} stroke="var(--ink-primary)" strokeWidth="2" />

            {/* High-side switch S1 */}
            <rect x={145} y={42} width={64} height={28} rx={5} fill="var(--bg-subtle)" stroke="var(--accent)" strokeWidth="1.8" />
            <text x={177} y={60} textAnchor="middle" fontSize="10.5" fontWeight="700" fill="var(--accent)" fontFamily="var(--font-mono)">S1 PWM</text>
            <line x1={209} y1={56} x2={280} y2={56} stroke="var(--ink-primary)" strokeWidth="2" />

            {/* Freewheeling Schottky Diode D1 (GND -> SW) */}
            <line x1={250} y1={56} x2={250} y2={84} stroke="var(--ink-primary)" strokeWidth="2" />
            <line x1={240} y1={84} x2={260} y2={84} stroke="var(--ink-primary)" strokeWidth="2.3" />
            <polygon points="250,84 240,104 260,104" fill="var(--bg-surface)" stroke="var(--ink-primary)" strokeWidth="1.9" />
            <line x1={250} y1={104} x2={250} y2={140} stroke="var(--ink-primary)" strokeWidth="2" />
            <GroundSymbol x={250} y={140} />
            <text x="234" y="100" textAnchor="end" fontSize="10" fontWeight="700" fill="var(--ink-secondary)" fontFamily="var(--font-mono)">D1</text>

            {/* Inductor L1 */}
            <HInductor
              x={280}
              y={56}
              w={112}
              label="L1"
              value={v('L1', 'H', '47µH')}
              currentHighlighted={iLColor}
              onToggleCurrent={onToggleChannel ? () => onToggleChannel('I(L1)') : undefined}
            />
            <line x1={392} y1={56} x2={528} y2={56} stroke="var(--ink-primary)" strokeWidth="2" />

            {/* Cout + ESR */}
            <VCapacitor x={436} y={56} h={84} label="Cout" value={v('Cout', 'F', '47µF')} labelSide="left" />
            <GroundSymbol x={436} y={140} />

            {/* Rload */}
            <VResistor x={528} y={56} h={84} label="Rload" value={v('Rload', 'Ω', '5Ω')} labelSide="right" />
            <GroundSymbol x={528} y={140} />

            <NodeProbe x={112} y={56} node={inNode} labelOffset={{ dx: 0, dy: -22 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />
            <NodeProbe x={250} y={56} node="sw" labelOffset={{ dx: 0, dy: -22 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />
            <NodeProbe x={482} y={56} node="vout" labelOffset={{ dx: 0, dy: -22 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />
          </svg>
        );
      }

      case 'ldo':
        return (
          <svg viewBox="0 0 600 185" className="w-full h-auto block" role="img" aria-label="LDO 線性穩壓器 SPICE 對照電路圖">
            <VSource x={80} y={50} h={92} label="Vin" value={v('Vin', 'V', '5V')} />
            <GroundSymbol x={80} y={142} />
            <line x1={80} y1={50} x2={165} y2={50} stroke="var(--ink-primary)" strokeWidth="2" />

            {/* Pass Element Block */}
            <rect x={165} y={32} width={118} height={36} rx={6} fill="var(--bg-subtle)" stroke="var(--accent)" strokeWidth="1.8" />
            <text x={224} y={48} textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--accent)" fontFamily="var(--font-mono)">Pass FET (Gpass)</text>
            <text x={224} y={61} textAnchor="middle" fontSize="9.5" fill="var(--ink-secondary)" fontFamily="var(--font-mono)">Eerr + Ccomp</text>
            <line x1={283} y1={50} x2={520} y2={50} stroke="var(--ink-primary)" strokeWidth="2" />

            {/* Feedback divider Rf1 / Rf2 */}
            <VResistor x={346} y={50} h={46} label="Rf1" value={v('Rf1', 'Ω', '17.5kΩ')} labelSide="left" />
            <VResistor x={346} y={96} h={46} label="Rf2" value={v('Rf2', 'Ω', '10kΩ')} labelSide="left" />
            <GroundSymbol x={346} y={142} />
            {/* Feedback loop arrow back to Error Amp */}
            <path d="M 346 96 L 224 96 L 224 68" fill="none" stroke="var(--ink-muted)" strokeWidth="1.6" strokeDasharray="4 3" />
            <text x={224} y={114} textAnchor="middle" fontSize="9.5" fill="var(--ink-muted)" fontFamily="var(--font-mono)">Vref = {v('Vref', 'V', '1.2V')}</text>

            {/* Cout + Rload */}
            <VCapacitor x={432} y={50} h={92} label="Cout" value={v('Cout', 'F', '10µF')} labelSide="right" />
            <GroundSymbol x={432} y={142} />
            <VResistor x={520} y={50} h={92} label="Rload" value={v('Rload', 'Ω', '16.5Ω')} labelSide="right" />
            <GroundSymbol x={520} y={142} />

            <NodeProbe x={122} y={50} node="vin" labelOffset={{ dx: 0, dy: -22 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />
            <NodeProbe x={346} y={96} node="fb" labelOffset={{ dx: 36, dy: 2 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />
            <NodeProbe x={432} y={50} node="vout" labelOffset={{ dx: 0, dy: -22 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />
          </svg>
        );

      case 'rlc-bandpass':
        return (
          <svg viewBox="0 0 580 170" className="w-full h-auto block" role="img" aria-label="RLC 帶通諧振濾波器 SPICE 對照電路圖">
            <VSource x={90} y={56} h={74} label="Vin" value="AC 1V" />
            <GroundSymbol x={90} y={130} />
            <line x1={90} y1={56} x2={155} y2={56} stroke="var(--ink-primary)" strokeWidth="2" />
            <HInductor x={155} y={56} w={104} label="L1" value={v('L1', 'H', '10mH')} />
            <line x1={259} y1={56} x2={300} y2={56} stroke="var(--ink-primary)" strokeWidth="2" />
            <HCapacitor x={300} y={56} w={92} label="C1" value={v('C1', 'F', '100nF')} />
            <line x1={392} y1={56} x2={465} y2={56} stroke="var(--ink-primary)" strokeWidth="2" />
            <VResistor x={440} y={56} h={74} label="R1" value={v('R1', 'Ω', '100Ω')} />
            <GroundSymbol x={440} y={130} />
            <NodeProbe x={125} y={56} node="in" labelOffset={{ dx: 0, dy: -22 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />
            <NodeProbe x={280} y={56} node="n1" labelOffset={{ dx: 0, dy: -22 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />
            <NodeProbe x={440} y={56} node="out" labelOffset={{ dx: 0, dy: -22 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />
          </svg>
        );

      case 'diode-rectifier':
        return (
          <svg viewBox="0 0 560 170" className="w-full h-auto block" role="img" aria-label="半波整流與濾波電容 SPICE 對照電路圖">
            <VSource x={98} y={56} h={74} label="Vac" value="SIN 12V 60Hz" />
            <GroundSymbol x={98} y={130} />
            <line x1={98} y1={56} x2={212} y2={56} stroke="var(--ink-primary)" strokeWidth="2" />
            {/* Horizontal Diode D1 */}
            <polygon points="212,46 212,66 232,56" fill="var(--bg-surface)" stroke="var(--ink-primary)" strokeWidth="1.9" />
            <line x1={232} y1={46} x2={232} y2={66} stroke="var(--ink-primary)" strokeWidth="2.3" />
            <text x={222} y={39} textAnchor="middle" fontSize="10.5" fontWeight="700" fill="var(--ink-primary)" fontFamily="var(--font-mono)">D1</text>
            <line x1={232} y1={56} x2={445} y2={56} stroke="var(--ink-primary)" strokeWidth="2" />
            <VCapacitor x={342} y={56} h={74} label="C1" value={v('C1', 'F', '220µF')} labelSide="left" />
            <GroundSymbol x={342} y={130} />
            <VResistor x={445} y={56} h={74} label="Rload" value={v('Rload', 'Ω', '470Ω')} />
            <GroundSymbol x={445} y={130} />
            <NodeProbe x={156} y={56} node="vac" labelOffset={{ dx: 0, dy: -22 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />
            <NodeProbe x={394} y={56} node="vout" labelOffset={{ dx: 0, dy: -22 }} sim={sim} selectedChannels={selectedChannels} onToggleChannel={onToggleChannel} />
          </svg>
        );

      default:
        return (
          <GenericNetlistSchematic
            parsed={parsed}
            sim={sim}
            selectedChannels={selectedChannels}
            onToggleChannel={onToggleChannel}
          />
        );
    }
  };

  return (
    <div
      className={`rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 ${
        compact ? 'p-3' : 'p-3.5'
      }`}
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-[var(--ink-primary)]">
          <span>對照電路圖（即時同步 Netlist 參數與探棒節點）</span>
        </div>
        {onToggleChannel && (
          <span className="text-[11px] text-[var(--ink-muted)]">
            點擊節點標籤可切換波形探棒
          </span>
        )}
      </div>
      <div className="mx-auto max-w-[620px]">{renderSvg()}</div>
    </div>
  );
};
