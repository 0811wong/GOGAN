import React, { useState } from 'react';
import { ChapterSpicePanel } from '../components/ChapterSpicePanel';

interface ChapterProps {
  onOpenInLab: (netlist: string, title: string) => void;
}

export const ChapterLDO: React.FC<ChapterProps> = ({ onOpenInLab }) => {
  const [vin, setVin] = useState(12);
  const [vout, setVout] = useState(3.3);
  const [iout, setIout] = useState(0.5);
  const [vmid, setVmid] = useState(3.8);
  const [buckEff, setBuckEff] = useState(90);
  const [buckRipMv, setBuckRipMv] = useState(30);
  const [psrrDb, setPsrrDb] = useState(55);
  const [thetaJa, setThetaJa] = useState(50);
  const [ta, setTa] = useState(40);

  const pOut = vout * iout;
  // 1) Single-stage LDO
  const ldoLoss = Math.max(0, (vin - vout) * iout);
  const ldoEff = vin > 0 ? (vout / vin) * 100 : 0;
  const ldoTj = ta + ldoLoss * thetaJa;

  // 2) Single-stage Buck
  const buckPin = pOut / Math.max(0.1, buckEff / 100);
  const buckLoss = buckPin - pOut;

  // 3) Buck + LDO two-stage hybrid
  const stage2In = Math.max(vout + 0.3, vmid);
  const stage2Loss = (stage2In - vout) * iout;
  const stage2Tj = ta + stage2Loss * thetaJa;
  const stage1Out = stage2In * iout;
  const stage1Pin = stage1Out / Math.max(0.1, buckEff / 100);
  const hybridTotalLoss = stage1Pin - pOut;
  const hybridEff = (pOut / stage1Pin) * 100;
  const postRippleMv = buckRipMv / Math.pow(10, psrrDb / 20);

  return (
    <div className="space-y-5">
      <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[1.02rem] font-bold text-[var(--ink-primary)]">
            電源樹模擬器：單級 LDO vs 單級 Buck vs Buck + LDO 兩級供電
          </h2>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => { setVin(12); setVout(3.3); setIout(0.5); setVmid(3.8); }}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--accent)]"
            >
              12V→3.3V / 0.5A (ADC)
            </button>
            <button
              type="button"
              onClick={() => { setVin(24); setVout(5.0); setIout(0.8); setVmid(5.6); }}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--accent)]"
            >
              24V→5V / 0.8A (工業)
            </button>
            <button
              type="button"
              onClick={() => { setVin(5.0); setVout(3.3); setIout(0.12); setVmid(3.8); }}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--accent)]"
            >
              5V→3.3V / 0.12A (MCU)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <label className="block">
            <span className="mb-1 block text-xs text-[var(--ink-secondary)]">Vin (V)</span>
            <input type="number" step="any" min="1.5" value={vin} onChange={(e) => setVin(Number(e.target.value) || 5)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 font-mono-num text-sm" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-[var(--ink-secondary)]">Vout (V)</span>
            <input type="number" step="any" min="0.8" value={vout} onChange={(e) => setVout(Number(e.target.value) || 3.3)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 font-mono-num text-sm" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-[var(--ink-secondary)]">Iout (A)</span>
            <input type="number" step="0.05" min="0.01" value={iout} onChange={(e) => setIout(Number(e.target.value) || 0.1)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 font-mono-num text-sm" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-[var(--ink-secondary)]">中繼 Vmid (V)</span>
            <input type="number" step="0.1" min="1.2" value={vmid} onChange={(e) => setVmid(Number(e.target.value) || 3.8)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 font-mono-num text-sm" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-[var(--ink-secondary)]">LDO PSRR (dB)</span>
            <input type="number" step="5" min="10" max="90" value={psrrDb} onChange={(e) => setPsrrDb(Number(e.target.value) || 40)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 font-mono-num text-sm" />
          </label>
        </div>

        <div className="grid gap-4 md:grid-cols-3 font-mono-num text-sm">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 space-y-1.5">
            <div className="text-xs font-sans font-bold text-[var(--ink-primary)]">方案 A · 單級 LDO</div>
            <div>效率：<strong>{ldoEff.toFixed(1)}%</strong></div>
            <div>熱損耗：<strong className="text-[var(--trace-err)]">{ldoLoss.toFixed(2)} W</strong></div>
            <div>
              推估 Tj (θJA={thetaJa}°C/W)：
              <strong className={ldoTj > 125 ? 'text-[var(--trace-err)]' : 'text-[var(--trace-on)]'}>
                {ldoTj.toFixed(1)} °C {ldoTj > 125 ? '(過熱!)' : ''}
              </strong>
            </div>
            <div className="text-xs font-sans text-[var(--ink-muted)]">雜訊最低，但高壓差大電流會嚴重發燙。</div>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 space-y-1.5">
            <div className="text-xs font-sans font-bold text-[var(--ink-primary)]">方案 B · 單級 Buck</div>
            <div>效率：<strong className="text-[var(--trace-on)]">{buckEff.toFixed(1)}%</strong></div>
            <div>熱損耗：<strong>{buckLoss.toFixed(2)} W</strong></div>
            <div>輸出漣波：<strong className="text-[var(--trace-off)]">{buckRipMv.toFixed(1)} mVpp</strong></div>
            <div className="text-xs font-sans text-[var(--ink-muted)]">高效率低溫升，但開關漣波易干擾精密 ADC / RF。</div>
          </div>

          <div className="rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] p-4 space-y-1.5">
            <div className="text-xs font-sans font-bold text-[var(--trace-accent)]">方案 C · Buck + LDO 兩級混合</div>
            <div>系統總效率：<strong className="text-[var(--trace-accent)]">{hybridEff.toFixed(1)}%</strong></div>
            <div>總損耗：<strong>{hybridTotalLoss.toFixed(2)} W</strong>（LDO Tj ≈ {stage2Tj.toFixed(1)} °C）</div>
            <div>
              濾波後漣波：<strong className="text-[var(--trace-on)]">{postRippleMv.toFixed(3)} mVpp</strong>
            </div>
            <div className="text-xs font-sans text-[var(--ink-secondary)]">兼具高效率與超低雜訊（透過 LDO PSRR 衰減開關漣波）。</div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 text-xs text-[var(--ink-secondary)]">
          <label className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1.5">
            <span>Buck 效率 (%)</span>
            <input type="number" value={buckEff} onChange={(e) => setBuckEff(Number(e.target.value) || 85)} className="w-16 bg-transparent text-right font-mono-num text-[var(--ink-primary)]" />
          </label>
          <label className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1.5">
            <span>Buck 漣波 (mV)</span>
            <input type="number" value={buckRipMv} onChange={(e) => setBuckRipMv(Number(e.target.value) || 20)} className="w-16 bg-transparent text-right font-mono-num text-[var(--ink-primary)]" />
          </label>
          <label className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1.5">
            <span>環境 Ta / θJA</span>
            <div className="flex gap-1 font-mono-num text-[var(--ink-primary)]">
              <input type="number" aria-label="環境溫度" value={ta} onChange={(e) => setTa(Number(e.target.value) || 25)} className="w-10 bg-transparent text-right" />°C /
              <input type="number" aria-label="熱阻" value={thetaJa} onChange={(e) => setThetaJa(Number(e.target.value) || 50)} className="w-10 bg-transparent text-right" />
            </div>
          </label>
        </div>
      </div>

      <ChapterSpicePanel
        chapterId="ldo"
        params={{ vin: Math.max(vout + 0.5, vmid), vout, iloadMa: Math.round(iout * 1000) }}
        onOpenInLab={onOpenInLab}
      />
    </div>
  );
};
