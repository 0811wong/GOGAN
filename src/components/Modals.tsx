import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { CircuitTopic } from '../data/topics';

interface TopicModalProps {
  open: boolean;
  editingTopic: CircuitTopic | null;
  onClose: () => void;
  onSave: (topic: Omit<CircuitTopic, 'id' | 'num' | 'interactive' | 'updatedAt' | 'keywords'> & { id?: string }) => void;
}

export const TopicModal: React.FC<TopicModalProps> = ({ open, editingTopic, onClose, onSave }) => {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('電源轉換');
  const [tags, setTags] = useState('');
  const [summary, setSummary] = useState('');
  const [formulas, setFormulas] = useState('');
  const [notes, setNotes] = useState('');
  const [pitfalls, setPitfalls] = useState('');
  const [spiceNetlist, setSpiceNetlist] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingTopic) {
      setTitle(editingTopic.title);
      setCategory(editingTopic.category);
      setTags(editingTopic.tags.join(', '));
      setSummary(editingTopic.summary);
      setFormulas((editingTopic.formulas || []).join('\n'));
      setNotes((editingTopic.notes || []).join('\n'));
      setPitfalls((editingTopic.pitfalls || []).join('\n'));
      setSpiceNetlist(editingTopic.spiceNetlist || '');
    } else {
      setTitle('');
      setCategory('電源轉換');
      setTags('');
      setSummary('');
      setFormulas('');
      setNotes('');
      setPitfalls('');
      setSpiceNetlist('');
    }
  }, [open, editingTopic]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    onSave({
      id: editingTopic?.id,
      title: cleanTitle,
      shortTitle: cleanTitle.length > 16 ? `${cleanTitle.slice(0, 16)}…` : cleanTitle,
      category,
      tags: tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      summary: summary.trim() || '自訂學習電路主題與公式筆記。',
      formulas: formulas
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      notes: notes
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      pitfalls: pitfalls
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      spiceNetlist: spiceNetlist.trim() || undefined,
      isCustom: true,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-topic-title"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="modal-topic-title" className="text-lg font-bold text-[var(--ink-primary)]">
            {editingTopic ? '編輯學習電路主題' : '新增學習電路主題'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉"
            className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="topic-title" className="mb-1 block text-xs font-semibold text-[var(--ink-secondary)]">
              主題名稱 *
            </label>
            <input
              id="topic-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：Boost 升壓轉換器、Flyback 反馳式電源"
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="topic-category" className="mb-1 block text-xs font-semibold text-[var(--ink-secondary)]">
                分類
              </label>
              <select
                id="topic-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--ink-primary)]"
              >
                <option value="電源轉換">電源轉換</option>
                <option value="類比濾波">類比濾波</option>
                <option value="運算放大器">運算放大器</option>
                <option value="電路分析">電路分析</option>
                <option value="功率半導體">功率半導體</option>
                <option value="PCB 與量測">PCB 與量測</option>
                <option value="自訂筆記">自訂筆記</option>
              </select>
            </div>
            <div>
              <label htmlFor="topic-tags" className="mb-1 block text-xs font-semibold text-[var(--ink-secondary)]">
                標籤（逗號分隔）
              </label>
              <input
                id="topic-tags"
                type="text"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="DC-DC, 電感, RHPZ"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--ink-primary)]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="topic-summary" className="mb-1 block text-xs font-semibold text-[var(--ink-secondary)]">
              一句話摘要
            </label>
            <input
              id="topic-summary"
              type="text"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="核心概念或這篇筆記解決什麼問題"
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            />
          </div>

          <div>
            <label htmlFor="topic-formulas" className="mb-1 block text-xs font-semibold text-[var(--ink-secondary)]">
              核心公式（每行一條）
            </label>
            <textarea
              id="topic-formulas"
              rows={2}
              value={formulas}
              onChange={(e) => setFormulas(e.target.value)}
              placeholder="Vout = Vin / (1 - D)"
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 font-mono-num text-xs text-[var(--ink-primary)]"
            />
          </div>

          <div>
            <label htmlFor="topic-notes" className="mb-1 block text-xs font-semibold text-[var(--ink-secondary)]">
              原理推導與學習筆記（每行一點）
            </label>
            <textarea
              id="topic-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            />
          </div>

          <div>
            <label htmlFor="topic-spice" className="mb-1 block text-xs font-semibold text-[var(--ink-secondary)]">
              專屬 SPICE Netlist（選填，可一鍵送進 SPICE API 模擬）
            </label>
            <textarea
              id="topic-spice"
              rows={3}
              value={spiceNetlist}
              onChange={(e) => setSpiceNetlist(e.target.value)}
              placeholder="* Custom Netlist&#10;Vin in 0 DC 5&#10;R1 in out 1k&#10;R2 out 0 1k&#10;.OP&#10;.END"
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 font-mono-num text-xs text-[var(--ink-primary)]"
            />
          </div>

          <div>
            <label htmlFor="topic-pitfalls" className="mb-1 block text-xs font-semibold text-[var(--ink-secondary)]">
              必防陷阱 / Debug 備忘（每行一點）
            </label>
            <textarea
              id="topic-pitfalls"
              rows={2}
              value={pitfalls}
              onChange={(e) => setPitfalls(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-2 text-xs font-medium text-[var(--ink-secondary)]"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
            >
              儲存到知識庫
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface BackupModalProps {
  open: boolean;
  notesMap: Record<string, string>;
  customTopics: CircuitTopic[];
  onClose: () => void;
  onImport: (payload: { notes?: Record<string, string>; customTopics?: CircuitTopic[] }) => void;
  onNotify: (msg: string) => void;
}

export const BackupModal: React.FC<BackupModalProps> = ({
  open,
  notesMap,
  customTopics,
  onClose,
  onImport,
  onNotify,
}) => {
  if (!open) return null;

  const payload = {
    exportedAt: new Date().toISOString(),
    notes: notesMap,
    customTopics,
  };
  const jsonText = JSON.stringify(payload, null, 2);

  const handleDownload = () => {
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gogan-circuit-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('已下載 JSON 備份檔');
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        onImport(parsed);
        onNotify('已成功匯入知識庫備份');
        onClose();
      } catch {
        onNotify('JSON 格式錯誤，無法匯入');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-backup-title"
    >
      <div className="w-full max-w-xl rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xl space-y-4">
        <div className="flex items-center justify-between">
          <h2 id="modal-backup-title" className="text-lg font-bold text-[var(--ink-primary)]">
            知識庫資料備份與同步
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉"
            className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-[var(--ink-secondary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
          自訂電路主題與各章節個人筆記自動儲存在本機 <code>localStorage</code>，可隨時匯出或還原 JSON 備份。
        </p>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleDownload}
            className="rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
          >
            下載 JSON 備份
          </button>
          <label className="cursor-pointer rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-2 text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)]">
            匯入 JSON 備份
            <input type="file" accept="application/json" onChange={handleFile} className="hidden" />
          </label>
        </div>

        <textarea
          readOnly
          rows={8}
          value={jsonText}
          aria-label="備份資料預覽"
          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] p-3 font-mono-num text-xs text-[var(--ink-secondary)]"
        />
      </div>
    </div>
  );
};
