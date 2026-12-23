import React, { useState } from 'react';
import { ChapterSpicePanel } from '../components/ChapterSpicePanel';

interface ChapterProps {
  onOpenInLab: (netlist: string, title: string) => void;
}

const E12 = [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82];

function pickLowerE12(valUh: number): number {
  if (!Number.isFinite(valUh) || valUh <= 0) return 100;
  const exp = Math.floor(Math.log10(valUh)) - 1;
  const base = Math.pow(10, exp);
  const norm = valUh / base;
  let chosen = E12[0];
  for (const v of E12) {
    if (v <= norm) chosen = v;
  }
  return Math.round(chosen * base);
}

export const ChapterBuckDesign: React.FC<ChapterProps> = ({ onOpenInLab }) => {
  const [vacMin, setVacMin] = useState(90);
  const [vacMax, setVacMax] = useState(264);
  const [vo, setVo] = useState(20);
  const [io, setIo] = useState(0.2);
  const [fswKhz, setFswKhz] = useState(60);
  const [tonMinUs, setTonMinUs] = useState(1.0);
  const [dvppMv, setDvppMv] = useState(100);
  const [vcs, setVcs] = useState(0.4);

  const vdcMin = vacMin * 1.2;
  const vdcMax = vacMax * 1.414;
  const pOut = vo * io;
  const cinUf = Math.ceil(pOut * 2.2); // rule of thumb 2~3 uF/W

  // DCM critical inductance L_crit = (Vo * (1 - Vo/Vdc_min)) / (2 * Io * fsw)
  const fsw = Math.max(10, fswKhz) * 1e3;
  const lCritH = (vo * (1 - vo / Math.max(vo + 5, vdcMin))) / (2 * Math.max(0.01, io) * fsw);
  const lCritUh = lCritH * 1e6;
  const lSelectedUh = pickLowerE12(lCritUh * 0.85);
  const lSelectedH = lSelectedUh * 1e-6;

  // Peak current in DCM at Vac_min vs minimum on-time check at Vac_max
  const ipDcm = Math.sqrt((2 * io * vo * (1 - vo / Math.max(vo + 5, vdcMin))) / (lSelectedH * fsw));
  const ipTonMin = ((vdcMax - vo) * (tonMinUs * 1e-6)) / lSelectedH;
  const ipWorst = Math.max(ipDcm, ipTonMin);
  const rcsOhm = vcs / Math.max(0.05, ipWorst);
  const maxEsrOhm = (dvppMv / 1000) / Math.max(0.05, ipWorst);

  return (
    <div className="space-y-5">
      <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[1.02rem] font-bold text-[var(--ink-primary)]">
            7 大關鍵元件一步步選型驗算器（DCM 臨界＋高壓飽和檢核）
          </h2>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => { setVacMin(90); setVacMax(264); setVo(20); setIo(0.2); setFswKhz(60); }}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--accent)]"
            >
              標準案例 (20V/0.2A)
            </button>
            <button
              type="button"
              onClick={() => { setVacMin(90); setVacMax(264); setVo(12); setIo(0.3); setFswKhz(65); }}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--accent)]"
            >
              家電輔助 (12V/0.3A)
            </button>
            <button
              type="button"
              onClick={() => { setVacMin(185); setVacMax(264); setVo(15); setIo(0.25); setFswKhz(50); }}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--accent)]"
            >
              220V 單段 (15V/0.25A)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <label className="block">
            <span className="mb-1 block text-xs text-[var(--ink-secondary)]">Vac_min (Vrms)</span>
            <input type="number" value={vacMin} onChange={(e) => setVacMin(Number(e.target.value) || 90)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 font-mono-num text-sm" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-[var(--ink-secondary)]">Vac_max (Vrms)</span>
            <input type="number" value={vacMax} onChange={(e) => setVacMax(Number(e.target.value) || 264)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 font-mono-num text-sm" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-[var(--ink-secondary)]">輸出 Vo (V)</span>
            <input type="number" step="0.5" value={vo} onChange={(e) => setVo(Number(e.target.value) || 12)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 font-mono-num text-sm" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-[var(--ink-secondary)]">輸出電流 Io (A)</span>
            <input type="number" step="0.05" value={io} onChange={(e) => setIo(Number(e.target.value) || 0.2)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 font-mono-num text-sm" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-[var(--ink-secondary)]">頻率 fsw (kHz)</span>
            <input type="number" value={fswKhz} onChange={(e) => setFswKhz(Number(e.target.value) || 60)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 font-mono-num text-sm" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-[var(--ink-secondary)]">最小 ON ton_min (µs)</span>
            <input type="number" step="0.1" value={tonMinUs} onChange={(e) => setTonMinUs(Number(e.target.value) || 0.8)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 font-mono-num text-sm" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-[var(--ink-secondary)]">容許漣波 ΔVpp (mV)</span>
            <input type="number" value={dvppMv} onChange={(e) => setDvppMv(Number(e.target.value) || 100)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 font-mono-num text-sm" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-[var(--ink-secondary)]">CS 限流閥值 Vcs (V)</span>
            <input type="number" step="0.05" value={vcs} onChange={(e) => setVcs(Number(e.target.value) || 0.4)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 font-mono-num text-sm" />
          </label>
        </div>

        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4 font-mono-num text-xs">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5 space-y-1">
            <div className="font-sans font-bold text-[var(--ink-primary)]">1. 輸入整流與 Cin</div>
            <div>Vdc_min ≈ <strong>{vdcMin.toFixed(0)} V</strong></div>
            <div>Vdc_max ≈ <strong>{vdcMax.toFixed(0)} V</strong></div>
            <div>建議 Cin ≥ <strong className="text-[var(--trace-accent)]">{cinUf} µF / 400V</strong></div>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5 space-y-1">
            <div className="font-sans font-bold text-[var(--ink-primary)]">2. DCM 臨界電感</div>
            <div>L_crit = <strong>{lCritUh.toFixed(0)} µH</strong></div>
            <div>建議取下靠 E12：<strong className="text-[var(--trace-accent)]">{lSelectedUh} µH</strong></div>
            <div className="text-[var(--ink-muted)] font-sans">確保全電壓範圍落於 DCM</div>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5 space-y-1">
            <div className="font-sans font-bold text-[var(--ink-primary)]">3. 峰值電流與飽和檢核</div>
            <div>DCM 峰值 Ip = <strong>{ipDcm.toFixed(2)} A</strong></div>
            <div>高壓 ton_min 峰值 = <strong>{ipTonMin.toFixed(2)} A</strong></div>
            <div>電感 Isat ≥ <strong className="text-[var(--trace-err)]">{(ipWorst * 1.3).toFixed(2)} A</strong></div>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5 space-y-1">
            <div className="font-sans font-bold text-[var(--ink-primary)]">4. Rcs 與輸出電容 ESR</div>
            <div>檢流電阻 Rcs ≈ <strong className="text-[var(--trace-on)]">{rcsOhm.toFixed(2)} Ω</strong></div>
            <div>輸出電容 ESR ≤ <strong>{(maxEsrOhm * 1000).toFixed(0)} mΩ</strong></div>
            <div className="text-[var(--ink-muted)] font-sans">續流管須選 trr &lt; 50ns 快恢復</div>
          </div>
        </div>
      </div>

      <ChapterSpicePanel
        chapterId="buck-design"
        params={{ vbus: Math.round((vdcMin + vdcMax) / 2), vout: vo, iload: io, lUh: lSelectedUh, fswKhz }}
        onOpenInLab={onOpenInLab}
      />
    </div>
  );
};
