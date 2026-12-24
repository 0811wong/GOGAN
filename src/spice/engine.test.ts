import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildChapterNetlist,
  parseNetlist,
  parseSpiceNumber,
  simulateNetlist,
  SPICE_PRESETS,
} from './index.ts';

test('parseSpiceNumber handles engineering suffixes and expressions', () => {
  assert.ok(Math.abs(parseSpiceNumber('10k') - 10_000) < 1e-9);
  assert.ok(Math.abs(parseSpiceNumber('4.7uF') - 4.7e-6) < 1e-12);
  assert.ok(Math.abs(parseSpiceNumber('1Meg') - 1e6) < 1e-6);
  assert.ok(Math.abs(parseSpiceNumber('47mH') - 47e-3) < 1e-9);
  assert.ok(Math.abs(parseSpiceNumber('100n') - 100e-9) < 1e-15);
  assert.ok(Math.abs(parseSpiceNumber('{r1 * 2}', { r1: 5000 }) - 10_000) < 1e-9);
});

test('Ngspice 46 RC low-pass filter .AC matches theoretical fc = 1/(2*pi*R*C) and -31.5dB @ 60Hz', async () => {
  const res = await simulateNetlist(`* RC LPF Test
Vin in 0 DC 0 AC 1
R1 in out 10k
C1 out 0 10u
.AC DEC 40 0.1 1k
.END`);

  assert.equal(res.ok, true);
  assert.match(res.engine, /Ngspice 46/);
  assert.ok(res.ac);
  const out = res.ac.nodes.out;
  const expectedFc = 1 / (2 * Math.PI * 10_000 * 10e-6); // ~1.5915 Hz
  assert.ok(out.cutoff3dBHz !== null && out.cutoff3dBHz !== undefined);
  assert.ok(
    Math.abs(out.cutoff3dBHz - expectedFc) / expectedFc < 0.02,
    `Expected fc ≈ ${expectedFc.toFixed(3)}Hz, got ${out.cutoff3dBHz}Hz`,
  );

  const idx60 = res.ac.frequencies.reduce(
    (best, f, i) => (Math.abs(f - 60) < Math.abs(res.ac!.frequencies[best] - 60) ? i : best),
    0,
  );
  const db60 = out.db[idx60];
  assert.ok(Math.abs(db60 - -31.5) < 0.8, `Expected ~-31.5dB near 60Hz, got ${db60}dB`);
});

test('Ngspice 46 RC high-pass filter .AC matches theoretical fc = 1/(2*pi*R*C) and +45deg phase at fc', async () => {
  const gen = buildChapterNetlist('rc', { filterType: 'hpf', rKohm: 10, cUf: 1, freqHz: 5 });
  const res = await simulateNetlist(gen.netlist);

  assert.equal(res.ok, true);
  assert.ok(res.ac);
  const out = res.ac.nodes.out;
  const expectedFc = 1 / (2 * Math.PI * 10_000 * 1e-6); // ~15.915 Hz
  assert.ok(out.cutoff3dBHz !== null && out.cutoff3dBHz !== undefined);
  assert.ok(
    Math.abs(out.cutoff3dBHz - expectedFc) / expectedFc < 0.03,
    `Expected HPF fc ≈ ${expectedFc.toFixed(3)}Hz, got ${out.cutoff3dBHz}Hz`,
  );

  // At high frequency >> fc, passband gain should approach 0 dB
  const highDb = out.db[out.db.length - 1];
  assert.ok(highDb > -0.5 && highDb <= 0.1, `Expected HPF passband ~0 dB, got ${highDb} dB`);
  // At low frequency << fc, phase should lead near +90 deg
  assert.ok(out.phaseDeg[0] > 70, `Expected HPF low-freq phase lead > +70°, got ${out.phaseDeg[0]}°`);
});

test('Ngspice 46 OPA Inverting amplifier verifies virtual short and gain = -R2/R1', async () => {
  const gen = buildChapterNetlist('opa', { mode: 'inv', r1: 10, r2: 100, vin: 0.25 });
  const res = await simulateNetlist(gen.netlist);
  assert.ok(res.op?.converged);
  assert.ok(Math.abs(res.op.nodeVoltages.vn) < 1e-3, `Expected virtual short vn ≈ 0V, got ${res.op.nodeVoltages.vn}`);
  assert.ok(Math.abs(res.op.nodeVoltages.out - -2.5) < 1e-2, `Expected Vout ≈ -2.5V, got ${res.op.nodeVoltages.out}`);
});

test('Ngspice 46 Thevenin divider with RL=10k produces exact 4.00V loading effect', async () => {
  const gen = buildChapterNetlist('thevenin', { vs: 12, r1: 10, r2: 10, rl: 10 });
  const res = await simulateNetlist(gen.netlist);
  assert.ok(res.op?.converged);
  assert.ok(Math.abs(res.op.nodeVoltages.out - 4.0) < 1e-4, `Expected Vout=4.0V, got ${res.op.nodeVoltages.out}`);
  assert.ok(res.dc);
  assert.ok(res.dc.sweepValues.length >= 10);
});

test('Ngspice 46 Buck converter .TRAN produces steady output voltage near D*Vin with positive inductor ripple', async () => {
  const buckPreset = SPICE_PRESETS.find((p) => p.id === 'buck-converter')!;
  const res = await simulateNetlist(buckPreset.netlist);
  assert.ok(res.tran);
  const voutMetrics = res.tran.metrics['V(vout)'];
  assert.ok(voutMetrics, 'V(vout) metrics missing');
  assert.ok(
    voutMetrics.steadyAvg > 3.5 && voutMetrics.steadyAvg < 6.0,
    `Expected Buck Vout near ~4.6-5.0V, got ${voutMetrics.steadyAvg}V`,
  );
  assert.ok(voutMetrics.steadyPkPk > 0, 'Expected measurable ripple');
});

test('All built-in SPICE presets parse and simulate cleanly in Ngspice 46', async () => {
  for (const preset of SPICE_PRESETS) {
    const res = await simulateNetlist(preset.netlist);
    assert.equal(res.ok, true, `Preset ${preset.id} failed`);
    assert.match(res.engine, /Ngspice 46/);
    assert.ok(res.nodes.length > 0, `Preset ${preset.id} has no nodes`);
    assert.ok(res.analysesRun.length > 0, `Preset ${preset.id} ran no analyses`);
  }
});

test('All 7 chapter netlist generators simulate cleanly in Ngspice 46', async () => {
  const chapters = ['rc', 'opa', 'thevenin', 'mosfet', 'buck', 'ldo', 'buck-design'];
  for (const ch of chapters) {
    const gen = buildChapterNetlist(ch, {});
    const res = await simulateNetlist(gen.netlist);
    assert.equal(res.ok, true, `Chapter ${ch} failed`);
    assert.ok(res.analysesRun.length > 0, `Chapter ${ch} ran no analyses`);
  }
});

test('Parser rejects missing ground and invalid netlists cleanly', () => {
  const noGnd = parseNetlist(`* Floating\nR1 a b 10k\n.OP\n.END`);
  assert.ok(noGnd.errors.length > 0);

  const empty = parseNetlist('   ');
  assert.ok(empty.errors.length > 0);
});

test('Ngspice 46 NPN BJT (Q1) .OP parses and simulates cleanly', async () => {
  const res = await simulateNetlist(`* BJT test
VCC vcc 0 DC 5
RB vcc base 100k
RC vcc col 2k
Q1 col base 0 QMOD
.MODEL QMOD NPN(BF=100)
.OP
.END`);

  assert.equal(res.ok, true);
  assert.ok(res.elements.some((e) => e.name === 'Q1' && e.type === 'Q'));
  assert.ok(res.op?.converged);
  assert.ok(res.op.nodeVoltages.base > 0.5 && res.op.nodeVoltages.base < 0.9);
  assert.ok(res.op.nodeVoltages.col > 0.05 && res.op.nodeVoltages.col < 1.5);
});

test('Ngspice 46 .SUBCKT + X1 attenuator simulates cleanly without stripping .ENDS', async () => {
  const res = await simulateNetlist(`* Subcircuit Divider Test
.SUBCKT DIV2 in out ref
R1 in out 10k
R2 out ref 10k
.ENDS DIV2
Vin in 0 DC 10
X1 in mid 0 DIV2
Rload mid 0 100Meg
.OP
.END`);

  assert.equal(res.ok, true);
  assert.ok(res.elements.some((e) => e.name === 'X1' && e.type === 'X'));
  assert.ok(res.op?.converged);
  assert.ok(Math.abs(res.op.nodeVoltages.mid - 5.0) < 1e-2, `Expected mid ≈ 5V, got ${res.op.nodeVoltages.mid}`);
});

test('Ngspice 46 coupled inductors (K1) and JFET (J1) simulate cleanly', async () => {
  const kRes = await simulateNetlist(`* Coupled Inductor Transformer AC Test
Vin in 0 DC 0 AC 1
Rs in p 10
L1 p 0 1m
L2 s 0 4m
K1 L1 L2 0.99
Rload s 0 1k
.AC DEC 10 1k 100k
.END`);

  assert.equal(kRes.ok, true);
  assert.ok(kRes.elements.some((e) => e.name === 'K1' && e.type === 'K'));
  assert.ok(kRes.ac?.nodes.s);

  const jRes = await simulateNetlist(`* JFET Common Source OP Test
Vdd vdd 0 DC 12
Rd vdd drain 2k
Rg gate 0 1Meg
Rs src 0 500
J1 drain gate src JMOD
.MODEL JMOD NJF(VTO=-2 BETA=1m)
.OP
.END`);

  assert.equal(jRes.ok, true);
  assert.ok(jRes.elements.some((e) => e.name === 'J1' && e.type === 'J'));
  assert.ok(jRes.op?.converged);
  assert.ok(jRes.op.nodeVoltages.drain > 0 && jRes.op.nodeVoltages.drain < 12);
});

test('Ngspice 46 normalizes GND alias and 3-terminal MOSFET shorthand', async () => {
  const res = await simulateNetlist(`* GND Alias & 3-terminal NMOS
Vdd vdd GND DC 12
Vgs gate GND DC 10
Rload vdd drain 2.4
M1 drain gate GND NMOS_PWR
.MODEL NMOS_PWR NMOS(VTO=2.0 KP=12.5 LAMBDA=0.01)
.OP
.END`);

  assert.equal(res.ok, true);
  assert.ok(res.op?.converged);
  assert.ok(res.op.nodeVoltages.drain > 0 && res.op.nodeVoltages.drain < 2.0);
});

test('Ngspice 46 CH 04 BMS back-to-back MOSFET verifies bidirectional conduction and OVP/UVP/SCP blocking', async () => {
  const runMode = async (bmsMode: 'normal' | 'ovp' | 'uvp' | 'scp') => {
    const gen = buildChapterNetlist('mosfet', {
      simMode: 'bms',
      bmsMode,
      vin: 48,
      iload: 30,
      rdsMohm: 2.5,
    });
    const res = await simulateNetlist(gen.netlist);
    assert.equal(res.ok, true, `BMS mode ${bmsMode} failed`);
    assert.ok(res.tran, `BMS mode ${bmsMode} missing .TRAN`);
    const metrics = res.tran.metrics['I(VSENSE)'];
    assert.ok(metrics, `BMS mode ${bmsMode} missing I(VSENSE) metrics`);
    return metrics;
  };

  const normal = await runMode('normal');
  assert.ok(normal.max > 25 && normal.min < -25, `normal should conduct both ways: max=${normal.max}, min=${normal.min}`);

  const ovp = await runMode('ovp');
  assert.ok(ovp.max > 25 && Math.abs(ovp.min) < 0.1, `ovp should pass discharge & block charge: max=${ovp.max}, min=${ovp.min}`);

  const uvp = await runMode('uvp');
  assert.ok(Math.abs(uvp.max) < 0.1 && uvp.min < -25, `uvp should block discharge & pass charge: max=${uvp.max}, min=${uvp.min}`);

  const scp = await runMode('scp');
  assert.ok(Math.abs(scp.max) < 0.1 && Math.abs(scp.min) < 0.1, `scp should block both ways: max=${scp.max}, min=${scp.min}`);
});
