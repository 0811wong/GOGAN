import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Menu,
  Moon,
  Plus,
  Search,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { ChapterBuck } from './chapters/ChapterBuck';
import { ChapterBuckDesign } from './chapters/ChapterBuckDesign';
import { ChapterLDO } from './chapters/ChapterLDO';
import { ChapterMosfet } from './chapters/ChapterMosfet';
import { ChapterOPA } from './chapters/ChapterOPA';
import { ChapterRC } from './chapters/ChapterRC';
import { ChapterThevenin } from './chapters/ChapterThevenin';
import { BackupModal, TopicModal } from './components/Modals';
import { CircuitAssistant } from './components/CircuitAssistant';
import { SpiceLabView } from './components/SpiceLabView';
import {
  BUILT_IN_TOPICS,
  CircuitTopic,
  loadLocalJSON,
  saveLocalJSON,
  STORAGE_KEYS,
} from './data/topics';

type ViewId = 'overview' | 'spice' | string;

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = loadLocalJSON<string>(STORAGE_KEYS.theme, 'light');
    return saved === 'dark' ? 'dark' : 'light';
  });
  const [activeView, setActiveView] = useState<ViewId>('rc');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('全部');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [notesMap, setNotesMap] = useState<Record<string, string>>(() =>
    loadLocalJSON<Record<string, string>>(STORAGE_KEYS.notes, {}),
  );
  const [customTopics, setCustomTopics] = useState<CircuitTopic[]>(() =>
    loadLocalJSON<CircuitTopic[]>(STORAGE_KEYS.customTopics, []),
  );

  // SPICE Lab handoff state when launched from any chapter or assistant
  const [labPayload, setLabPayload] = useState<{
    netlist?: string;
    title?: string;
    channels?: string[];
    seq: number;
  }>({
    seq: 0,
  });
  const [liveLabNetlist, setLiveLabNetlist] = useState<string>('');

  // Modals & Toast
  const [topicModalOpen, setTopicModalOpen] = useState(false);
  const [editingTopic, setEditingTopic] = useState<CircuitTopic | null>(null);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const notesSectionRef = useRef<HTMLDivElement>(null);

  // Sync theme to documentElement
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    saveLocalJSON(STORAGE_KEYS.theme, theme);
  }, [theme]);

  // '/' shortcut focuses search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const notify = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 2600);
  };

  const allTopics = useMemo<CircuitTopic[]>(() => {
    const numberedCustom = customTopics.map((t, idx) => ({
      ...t,
      num: String(BUILT_IN_TOPICS.length + idx + 1).padStart(2, '0'),
    }));
    return [...BUILT_IN_TOPICS, ...numberedCustom];
  }, [customTopics]);

  const categories = useMemo(() => {
    const set = new Set<string>(['全部']);
    allTopics.forEach((t) => set.add(t.category));
    return Array.from(set);
  }, [allTopics]);

  const filteredTopics = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allTopics.filter((t) => {
      if (activeCategory !== '全部' && t.category !== activeCategory) return false;
      if (!q) return true;
      const hay = `${t.num} ${t.title} ${t.shortTitle} ${t.category} ${t.summary} ${t.keywords} ${t.tags.join(' ')} ${notesMap[t.id] || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [allTopics, activeCategory, searchQuery, notesMap]);

  const currentTopic = useMemo(
    () => allTopics.find((t) => t.id === activeView) || null,
    [allTopics, activeView],
  );

  const currentTopicIndex = currentTopic
    ? allTopics.findIndex((t) => t.id === currentTopic.id)
    : -1;
  const prevTopic = currentTopicIndex > 0 ? allTopics[currentTopicIndex - 1] : null;
  const nextTopic =
    currentTopicIndex >= 0 && currentTopicIndex < allTopics.length - 1
      ? allTopics[currentTopicIndex + 1]
      : null;

  const navigateTo = (viewId: ViewId) => {
    setActiveView(viewId);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenInLab = (netlist: string, title: string, preferredChannels?: string[]) => {
    setLabPayload((prev) => ({
      netlist,
      title,
      channels: preferredChannels,
      seq: prev.seq + 1,
    }));
    navigateTo('spice');
    notify(`已將「${title}」送入 SPICE 實驗室`);
  };

  const handleNoteChange = (topicId: string, val: string) => {
    setNotesMap((prev) => {
      const next = { ...prev, [topicId]: val };
      saveLocalJSON(STORAGE_KEYS.notes, next);
      return next;
    });
  };

  const handleSaveTopic = (
    draft: Omit<CircuitTopic, 'id' | 'num' | 'interactive' | 'updatedAt' | 'keywords'> & { id?: string },
  ) => {
    const now = new Date().toISOString().slice(0, 10);
    if (draft.id) {
      setCustomTopics((prev) => {
        const next = prev.map((t) =>
          t.id === draft.id
            ? {
                ...t,
                ...draft,
                keywords: `${draft.title} ${draft.category} ${draft.tags.join(' ')}`,
                updatedAt: now,
              }
            : t,
        );
        saveLocalJSON(STORAGE_KEYS.customTopics, next);
        return next;
      });
      notify('已更新自訂電路主題');
    } else {
      const id = `custom-${Date.now()}`;
      const newTopic: CircuitTopic = {
        ...draft,
        id,
        num: String(allTopics.length + 1).padStart(2, '0'),
        interactive: false,
        keywords: `${draft.title} ${draft.category} ${draft.tags.join(' ')}`,
        updatedAt: now,
        isCustom: true,
      };
      setCustomTopics((prev) => {
        const next = [...prev, newTopic];
        saveLocalJSON(STORAGE_KEYS.customTopics, next);
        return next;
      });
      setActiveView(id);
      notify('已新增學習電路主題');
    }
  };

  const handleDeleteCustomTopic = (id: string) => {
    setCustomTopics((prev) => {
      const next = prev.filter((t) => t.id !== id);
      saveLocalJSON(STORAGE_KEYS.customTopics, next);
      return next;
    });
    setActiveView('overview');
    notify('已刪除自訂主題');
  };

  const handleImportBackup = (payload: {
    notes?: Record<string, string>;
    customTopics?: CircuitTopic[];
  }) => {
    if (payload.notes && typeof payload.notes === 'object') {
      setNotesMap(payload.notes);
      saveLocalJSON(STORAGE_KEYS.notes, payload.notes);
    }
    if (Array.isArray(payload.customTopics)) {
      setCustomTopics(payload.customTopics);
      saveLocalJSON(STORAGE_KEYS.customTopics, payload.customTopics);
    }
  };

  const renderBuiltInChapter = (id: string) => {
    switch (id) {
      case 'rc':
        return <ChapterRC onOpenInLab={handleOpenInLab} />;
      case 'opa':
        return <ChapterOPA onOpenInLab={handleOpenInLab} />;
      case 'thevenin':
        return <ChapterThevenin onOpenInLab={handleOpenInLab} />;
      case 'mosfet':
        return <ChapterMosfet onOpenInLab={handleOpenInLab} />;
      case 'buck':
        return <ChapterBuck onOpenInLab={handleOpenInLab} />;
      case 'ldo':
        return <ChapterLDO onOpenInLab={handleOpenInLab} />;
      case 'buck-design':
        return <ChapterBuckDesign onOpenInLab={handleOpenInLab} />;
      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      {/* Mobile Topbar */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-4 py-3 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          aria-label="開啟章節目錄"
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-primary)]"
        >
          <Menu className="h-4 w-4" />
          目錄
        </button>
        <span className="truncate text-sm font-bold text-[var(--ink-primary)]">GOGAN 的電路設計</span>
        <button
          type="button"
          onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
          aria-label="切換深淺主題"
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-primary)]"
        >
          {theme === 'light' ? '深色' : '淺色'}
        </button>
      </header>

      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/45 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      <div className="flex min-h-screen">
        {/* Left Navigation Sidebar (288px, matching GOGAN Circuit Design Lab) */}
        <aside
          aria-label="電路知識庫目錄"
          className={`fixed inset-y-0 left-0 z-50 flex w-[288px] shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {/* Brand Header */}
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-4">
            <button
              type="button"
              onClick={() => navigateTo('overview')}
              className="flex items-center gap-3 text-left"
              title="回到知識庫總覽"
            >
              <div
                aria-hidden="true"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] shadow-xs"
              >
                <svg
                  width="21"
                  height="21"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M2 12h3c0-3 2-5 3.5-5S12 9 12 12c0-3 2-5 3.5-5S19 9 19 12h3" />
                  <line x1="6" y1="17" x2="18" y2="17" />
                  <circle cx="6" cy="17" r="1.4" fill="currentColor" />
                  <circle cx="18" cy="17" r="1.4" fill="currentColor" />
                </svg>
              </div>
              <div>
                <div className="text-[0.95rem] font-bold leading-tight text-[var(--ink-primary)]">
                  GOGAN 的電路設計
                </div>
                <div className="mt-0.5 whitespace-nowrap font-mono-num text-[0.68rem] tracking-wider text-[var(--ink-muted)]">
                  CIRCUIT · NGSPICE WASM
                </div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="關閉選單"
              className="rounded-md p-1 text-[var(--ink-secondary)] lg:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Search & Category Filters */}
          <div className="space-y-2.5 border-b border-[var(--border-subtle)] px-4 py-3.5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]" />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜尋電路、公式、關鍵字..."
                aria-label="搜尋電路、公式、關鍵字"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1.5 pr-7 pl-8 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
              />
              <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded border border-[var(--border-subtle)] px-1 font-mono-num text-[10px] text-[var(--ink-muted)]">
                /
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5" role="group" aria-label="分類篩選">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    activeCategory === cat
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Chapter Navigation List */}
          <nav aria-label="章節列表" className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
            {/* Overview */}
            <button
              type="button"
              onClick={() => navigateTo('overview')}
              className={`flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-colors ${
                activeView === 'overview'
                  ? 'border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-xs'
                  : 'border-transparent hover:bg-[var(--bg-surface)]/60'
              }`}
            >
              <span
                className={`flex h-6 w-8 shrink-0 items-center justify-center rounded-md font-mono-num text-[10px] font-bold ${
                  activeView === 'overview'
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border border-[var(--border-subtle)]'
                }`}
              >
                IDX
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-bold text-[var(--ink-primary)]">知識庫總覽</span>
                <span className="block truncate text-[11px] text-[var(--ink-muted)]">全部章節與個人筆記索引</span>
              </span>
            </button>

            {/* NEW: SPICE Lab & API Workspace */}
            <button
              type="button"
              onClick={() => navigateTo('spice')}
              className={`flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-colors ${
                activeView === 'spice'
                  ? 'border-[var(--accent)] bg-[var(--bg-surface)] shadow-xs'
                  : 'border-[var(--border-subtle)]/70 bg-[var(--accent-soft)]/50 hover:bg-[var(--bg-surface)]'
              }`}
            >
              <span
                className={`flex h-6 w-8 shrink-0 items-center justify-center rounded-md font-mono-num text-[10px] font-bold ${
                  activeView === 'spice'
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'bg-[var(--accent-soft)] text-[var(--trace-accent)]'
                }`}
              >
                API
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-bold text-[var(--ink-primary)]">
                  SPICE 模擬器 & API
                </span>
                <span className="block truncate text-[11px] text-[var(--ink-secondary)]">
                  純前端 Ngspice WASM · Web Worker
                </span>
              </span>
            </button>

            <div className="px-2 pt-3 pb-1 text-[11px] font-semibold text-[var(--ink-muted)]">
              電路章節 ({filteredTopics.length})
            </div>

            {filteredTopics.map((topic) => {
              const isActive = activeView === topic.id;
              return (
                <button
                  key={topic.id}
                  type="button"
                  onClick={() => navigateTo(topic.id)}
                  className={`flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-colors ${
                    isActive
                      ? 'border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-xs'
                      : 'border-transparent hover:bg-[var(--bg-surface)]/60'
                  }`}
                >
                  <span
                    className={`flex h-6 w-7 shrink-0 items-center justify-center rounded-md font-mono-num text-[11px] font-bold ${
                      isActive
                        ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                        : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border border-[var(--border-subtle)]'
                    }`}
                  >
                    {topic.num}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-bold text-[var(--ink-primary)]">
                      {topic.shortTitle}
                    </span>
                    <span className="block truncate text-[11px] text-[var(--ink-muted)]">{topic.category}</span>
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Sidebar Footer */}
          <div className="space-y-2 border-t border-[var(--border-subtle)] p-3.5">
            <button
              type="button"
              onClick={() => {
                setEditingTopic(null);
                setTopicModalOpen(true);
              }}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2.5 text-xs font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)]"
            >
              <Plus className="h-4 w-4" />
              新增學習電路主題
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
              >
                {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
                {theme === 'light' ? '切換深色' : '切換淺色'}
              </button>
              <button
                type="button"
                onClick={() => setBackupModalOpen(true)}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
              >
                備份 / 匯入
              </button>
            </div>
          </div>
        </aside>

        {/* Main Interactive Stage */}
        <main className="min-w-0 flex-1 px-4 pt-6 pb-24 sm:px-8 sm:pt-6 sm:pb-28 lg:px-10 lg:pt-8">
          <div className="mx-auto max-w-[1100px]">
            {activeView === 'spice' ? (
              <SpiceLabView
                initialNetlist={labPayload.netlist}
                initialTitle={labPayload.title}
                initialChannels={labPayload.channels}
                onNetlistChange={setLiveLabNetlist}
                onNotify={notify}
              />
            ) : activeView === 'overview' ? (
              /* Knowledge Base Overview */
              <div className="space-y-6">
                <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
                  <div>
                    <div className="mb-1 font-mono-num text-xs text-[var(--ink-muted)]">
                      INDEX · {allTopics.length} 個電路主題 · 純前端 Ngspice 46 WASM
                    </div>
                    <h1 className="text-2xl font-bold tracking-tight text-[var(--ink-primary)]">
                      GOGAN 的電路設計知識庫總覽
                    </h1>
                    <p className="mt-1 max-w-2xl text-sm text-[var(--ink-secondary)]">
                      結合 7 大核心互動推導章節與瀏覽器 Web Worker 內建 Ngspice 46 模擬引擎（.OP / .DC / .AC / .TRAN），100% 純靜態零後端，可直接部署至 GitHub Pages。
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigateTo('spice')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
                  >
                    <Activity className="h-3.5 w-3.5" />
                    開啟 SPICE 實驗室 & API
                  </button>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  {filteredTopics.map((topic) => {
                    const hasNote = Boolean(notesMap[topic.id]?.trim());
                    return (
                      <button
                        key={topic.id}
                        type="button"
                        onClick={() => navigateTo(topic.id)}
                        className="group rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-left shadow-xs transition-colors hover:border-[var(--accent)]"
                      >
                        <div className="mb-1.5 flex items-center justify-between gap-2 font-mono-num text-xs text-[var(--ink-muted)]">
                          <span>
                            <strong className="text-[var(--accent)]">CH {topic.num}</strong> · {topic.category}
                          </span>
                          <span>{hasNote ? '已撰寫筆記' : topic.interactive ? '互動 + SPICE' : '自訂筆記'}</span>
                        </div>
                        <h2 className="text-base font-bold text-[var(--ink-primary)] group-hover:text-[var(--accent)]">
                          {topic.title}
                        </h2>
                        <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                          {topic.summary}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : currentTopic ? (
              /* Chapter View */
              <div>
                {/* Chapter Header */}
                <div className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
                  <div className="min-w-0 flex-1">
                    <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono-num text-xs text-[var(--ink-muted)]">
                      <span className="font-bold text-[var(--accent)] whitespace-nowrap">CH {currentTopic.num}</span>
                      <span aria-hidden="true">·</span>
                      <span className="whitespace-nowrap">{currentTopic.category}</span>
                      {currentTopic.tags.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{currentTopic.tags.slice(0, 3).join(' / ')}</span>
                        </>
                      )}
                    </div>
                    <h1 className="text-2xl font-bold tracking-tight text-[var(--ink-primary)] sm:text-[1.75rem]">
                      {currentTopic.title}
                    </h1>
                    <p className="mt-1.5 max-w-3xl text-sm text-[var(--ink-secondary)]">
                      {currentTopic.summary}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {currentTopic.isCustom && (
                      <button
                        type="button"
                        onClick={() => handleDeleteCustomTopic(currentTopic.id)}
                        aria-label={`刪除 ${currentTopic.title}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--trace-err)] hover:border-[var(--trace-err)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        刪除
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => notesSectionRef.current?.scrollIntoView({ behavior: 'smooth' })}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] whitespace-nowrap"
                    >
                      跳至個人筆記
                    </button>
                  </div>
                </div>

                {/* Built-in interactive chapter OR Custom topic */}
                {currentTopic.interactive ? (
                  renderBuiltInChapter(currentTopic.id)
                ) : (
                  <div className="space-y-4">
                    {currentTopic.formulas && currentTopic.formulas.length > 0 && (
                      <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs space-y-2">
                        <h2 className="text-base font-bold text-[var(--ink-primary)]">核心公式</h2>
                        {currentTopic.formulas.map((f, i) => (
                          <div key={i} className="formula-block text-xs">
                            {f}
                          </div>
                        ))}
                      </div>
                    )}
                    {currentTopic.notes && currentTopic.notes.length > 0 && (
                      <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs space-y-2">
                        <h2 className="text-base font-bold text-[var(--ink-primary)]">原理推導與學習筆記</h2>
                        <ul className="list-disc space-y-1.5 pl-5 text-sm text-[var(--ink-secondary)]">
                          {currentTopic.notes.map((n, i) => (
                            <li key={i}>{n}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {currentTopic.spiceNetlist && (
                      <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs space-y-3">
                        <div className="flex items-center justify-between">
                          <h2 className="text-base font-bold text-[var(--ink-primary)]">自訂 SPICE Netlist</h2>
                          <button
                            type="button"
                            onClick={() => handleOpenInLab(currentTopic.spiceNetlist!, currentTopic.title)}
                            className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-ink)]"
                          >
                            送入 SPICE 實驗室模擬
                          </button>
                        </div>
                        <pre className="overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3 font-mono-num text-xs">
                          {currentTopic.spiceNetlist}
                        </pre>
                      </div>
                    )}
                    {currentTopic.pitfalls && currentTopic.pitfalls.length > 0 && (
                      <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs space-y-2">
                        <h2 className="text-base font-bold text-[var(--trace-err)]">必防陷阱 / Debug 備忘</h2>
                        <ul className="list-disc space-y-1.5 pl-5 text-sm text-[var(--ink-secondary)]">
                          {currentTopic.pitfalls.map((p, i) => (
                            <li key={i}>{p}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {/* Personal Study Notes Section */}
                <section
                  ref={notesSectionRef}
                  className="mt-6 rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs"
                >
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <h2 className="text-[1.02rem] font-bold text-[var(--ink-primary)]">
                      GOGAN 的本章學習筆記
                    </h2>
                    <span className="font-mono-num text-xs text-[var(--ink-muted)]">
                      {notesMap[currentTopic.id]?.trim() ? '已自動儲存在本機' : '尚未撰寫筆記'}
                    </span>
                  </div>
                  <textarea
                    value={notesMap[currentTopic.id] || ''}
                    onChange={(e) => handleNoteChange(currentTopic.id, e.target.value)}
                    rows={4}
                    aria-label="本章學習筆記"
                    placeholder="在這裡記錄你的實驗量測數據、SPICE 參數心得、料號規格或 Debug 筆記（自動儲存在本機）..."
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] p-3 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </section>

                {/* Prev / Next Chapter Navigation */}
                <nav
                  aria-label="章節導覽"
                  className="mt-6 flex flex-wrap items-center justify-between gap-3"
                >
                  {prevTopic ? (
                    <button
                      type="button"
                      onClick={() => navigateTo(prevTopic.id)}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-left transition-colors hover:border-[var(--accent)]"
                    >
                      <span className="block font-mono-num text-xs text-[var(--ink-muted)]">
                        ← 上一章 CH {prevTopic.num}
                      </span>
                      <span className="text-sm font-bold text-[var(--ink-primary)]">
                        {prevTopic.shortTitle}
                      </span>
                    </button>
                  ) : (
                    <div />
                  )}
                  {nextTopic && (
                    <button
                      type="button"
                      onClick={() => navigateTo(nextTopic.id)}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-right transition-colors hover:border-[var(--accent)]"
                    >
                      <span className="block font-mono-num text-xs text-[var(--ink-muted)]">
                        下一章 CH {nextTopic.num} →
                      </span>
                      <span className="text-sm font-bold text-[var(--ink-primary)]">
                        {nextTopic.shortTitle}
                      </span>
                    </button>
                  )}
                </nav>
              </div>
            ) : null}
          </div>
        </main>
      </div>

      {/* Modals */}
      <TopicModal
        open={topicModalOpen}
        editingTopic={editingTopic}
        onClose={() => setTopicModalOpen(false)}
        onSave={handleSaveTopic}
      />

      <BackupModal
        open={backupModalOpen}
        notesMap={notesMap}
        customTopics={customTopics}
        onClose={() => setBackupModalOpen(false)}
        onImport={handleImportBackup}
        onNotify={notify}
      />

      {/* Context-Aware Circuit Design Assistant */}
      <CircuitAssistant
        context={{
          viewId: activeView,
          viewName:
            activeView === 'spice'
              ? 'Ngspice 46 模擬實驗室'
              : activeView === 'overview'
                ? '知識庫總覽'
                : currentTopic?.title || '電路設計知識庫',
          chapterTitle: currentTopic ? `CH ${currentTopic.num} ${currentTopic.title}` : undefined,
          chapterSummary: currentTopic?.summary,
          activeNetlist: activeView === 'spice' ? liveLabNetlist : undefined,
        }}
        onLoadNetlistInLab={handleOpenInLab}
        onNotify={notify}
      />

      {/* Toast */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-5 bottom-20 z-[60] rounded-xl border border-[var(--border-strong)] bg-[var(--ink-primary)] px-4 py-2.5 text-xs font-medium text-[var(--bg-surface)] shadow-lg"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
