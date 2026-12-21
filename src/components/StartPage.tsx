import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Clock,
  EyeOff,
  Globe,
  Pencil,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import {
  FEATURED_SERVICES,
  SEARCH_ENGINES,
  SERVICE_CATEGORIES,
  getDisplayHost,
  resolveInputToUrl,
} from '../constants/services';
import type {
  BookmarkItem,
  BrowserSettings,
  ClosedTabItem,
  CustomSiteItem,
  EngineState,
  HistoryItem,
  ServiceCategory,
  ServicePreset,
} from '../types/browser';
import { ServiceBrandIcon } from './BrandIcons';
import { OmniboxSuggestions, type OmniboxSuggestionItem } from './OmniboxSuggestions';

interface StartPageProps {
  settings: BrowserSettings;
  engineState: EngineState;
  engineError: string | null;
  bookmarks: BookmarkItem[];
  history: HistoryItem[];
  customSites: CustomSiteItem[];
  closedTabs: ClosedTabItem[];
  isPrivateTab?: boolean;
  onNavigate: (url: string, serviceId?: ServicePreset['id']) => void;
  onOpenNewTab: (url: string, serviceId?: ServicePreset['id']) => void;
  onOpenPrivateTab: () => void;
  onRestoreClosedTab: () => void;
  onAddBookmark: (title: string, url: string) => void;
  onRemoveBookmark: (id: string) => void;
  onClearHistory: () => void;
  onRetryInit: () => void;
  onOpenSettings: () => void;
  onOpenApps: () => void;
  onOpenKaitoService: () => void;
  onAddCustomSite: () => void;
  onEditCustomSite: (site: CustomSiteItem) => void;
  onDeleteCustomSite: (id: string) => void;
  onMoveCustomSite: (id: string, dir: -1 | 1) => void;
  onTogglePinId: (id: string) => void;
}

export function StartPage({
  settings,
  engineState,
  engineError,
  bookmarks,
  history,
  customSites,
  closedTabs,
  isPrivateTab = false,
  onNavigate,
  onOpenNewTab,
  onOpenPrivateTab,
  onRestoreClosedTab,
  onAddBookmark,
  onRemoveBookmark,
  onClearHistory,
  onRetryInit,
  onOpenSettings,
  onOpenApps,
  onOpenKaitoService,
  onAddCustomSite,
  onEditCustomSite,
  onDeleteCustomSite,
  onMoveCustomSite,
  onTogglePinId,
}: StartPageProps) {
  const [query, setQuery] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState(-1);
  const [category, setCategory] = useState<'all' | ServiceCategory>('all');
  const [editMode, setEditMode] = useState(false);
  const [showAddBookmark, setShowAddBookmark] = useState(false);
  const [bmTitle, setBmTitle] = useState('');
  const [bmUrl, setBmUrl] = useState('');
  const [bmError, setBmError] = useState<string | null>(null);

  const visibleServices =
    category === 'all'
      ? FEATURED_SERVICES
      : FEATURED_SERVICES.filter((s) => s.category === category);

  const visibleCustomSites =
    category === 'all'
      ? customSites
      : customSites.filter((s) => s.category === category);

  const suggestions = useMemo<OmniboxSuggestionItem[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const results: OmniboxSuggestionItem[] = [];
    const seenUrls = new Set<string>();

    const pushUnique = (item: OmniboxSuggestionItem) => {
      if (seenUrls.has(item.url) && item.kind !== 'search') return;
      seenUrls.add(item.url);
      results.push(item);
    };

    for (const s of FEATURED_SERVICES) {
      if (
        s.name.toLowerCase().includes(q) ||
        (s.altName && s.altName.toLowerCase().includes(q)) ||
        s.displayHost.toLowerCase().includes(q)
      ) {
        pushUnique({
          id: `svc-${s.id}`,
          kind: 'service',
          title: s.altName ? `${s.name} (${s.altName})` : s.name,
          subtitle: s.displayHost,
          url: s.url,
          serviceId: s.id,
        });
      }
    }

    for (const c of customSites) {
      if (c.name.toLowerCase().includes(q) || c.url.toLowerCase().includes(q)) {
        pushUnique({
          id: `cs-${c.id}`,
          kind: 'custom',
          title: c.name,
          subtitle: getDisplayHost(c.url),
          url: c.url,
        });
      }
    }

    for (const b of bookmarks) {
      if (b.title.toLowerCase().includes(q) || b.url.toLowerCase().includes(q)) {
        pushUnique({
          id: `bm-${b.id}`,
          kind: 'bookmark',
          title: b.title,
          subtitle: getDisplayHost(b.url),
          url: b.url,
        });
      }
    }

    for (const h of history) {
      if (h.title.toLowerCase().includes(q) || h.url.toLowerCase().includes(q)) {
        pushUnique({
          id: `hi-${h.id}`,
          kind: 'history',
          title: h.title,
          subtitle: getDisplayHost(h.url),
          url: h.url,
        });
      }
    }

    const searchUrl = resolveInputToUrl(query, settings.searchEngine);
    if (searchUrl) {
      results.push({
        id: 'search-query',
        kind: 'search',
        title: query.trim(),
        subtitle: `${SEARCH_ENGINES[settings.searchEngine].label} で検索 / URLを開く`,
        url: searchUrl,
      });
    }

    return results.slice(0, 7);
  }, [query, customSites, bookmarks, history, settings.searchEngine]);

  const handleSelectSuggestion = (item: OmniboxSuggestionItem) => {
    setShowSuggestions(false);
    setActiveSuggestionIdx(-1);
    setQuery('');
    onNavigate(item.url, item.serviceId);
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    setInputError(null);
    if (activeSuggestionIdx >= 0 && suggestions[activeSuggestionIdx]) {
      handleSelectSuggestion(suggestions[activeSuggestionIdx]);
      return;
    }
    const resolved = resolveInputToUrl(query, settings.searchEngine);
    if (!resolved) {
      setInputError('有効なURLまたは検索キーワードを入力してください。');
      return;
    }
    setShowSuggestions(false);
    setActiveSuggestionIdx(-1);
    onNavigate(resolved);
    setQuery('');
  };

  const handleAddBookmarkSubmit = (e: FormEvent) => {
    e.preventDefault();
    setBmError(null);
    const resolved = resolveInputToUrl(bmUrl, settings.searchEngine);
    if (!resolved || !/^https?:\/\//i.test(resolved)) {
      setBmError('https:// から始まるURLまたはドメインを入力してください。');
      return;
    }
    const finalTitle = bmTitle.trim() || getDisplayHost(resolved);
    onAddBookmark(finalTitle, resolved);
    setBmTitle('');
    setBmUrl('');
    setShowAddBookmark(false);
  };

  const formatVisitedTime = (ts: number) => {
    try {
      return new Intl.DateTimeFormat('ja-JP', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(ts));
    } catch {
      return '';
    }
  };

  return (
    <div className="kaito-ambient h-full w-full overflow-y-auto scram-scroll">
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 md:py-14">
        {/* Hero Title (no subtitle) & Primary Omnibox */}
        <section className="mx-auto max-w-2xl text-center">
          <h1
            className="font-display text-4xl font-bold tracking-tight text-white sm:text-5xl"
            style={{ textWrap: 'balance' }}
          >
            kaito
          </h1>

          {isPrivateTab && (
            <div className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-sky-400/35 bg-sky-500/10 px-3 py-1 text-xs font-medium text-sky-200">
              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
              履歴なしモード（履歴・セッションを保存しません）
            </div>
          )}

          <form onSubmit={handleSearchSubmit} className="relative mt-7">
            <div className="kaito-input flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 sm:gap-3 sm:px-4">
              <Search className="h-4 w-4 shrink-0 text-[#93C5FD]" aria-hidden="true" />
              <input
                type="text"
                value={query}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => window.setTimeout(() => setShowSuggestions(false), 120)}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setShowSuggestions(true);
                  setActiveSuggestionIdx(-1);
                  if (inputError) setInputError(null);
                }}
                onKeyDown={(e) => {
                  if (!showSuggestions || suggestions.length === 0) return;
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setActiveSuggestionIdx((i) => (i + 1) % suggestions.length);
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setActiveSuggestionIdx((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
                  } else if (e.key === 'Escape') {
                    setShowSuggestions(false);
                  }
                }}
                placeholder={`URLを入力、または ${SEARCH_ENGINES[settings.searchEngine].label} で検索`}
                aria-label="URLまたは検索キーワード"
                className="w-full min-w-0 bg-transparent text-sm text-white placeholder-[#94A3B8]/80 focus:outline-none"
              />
              <button
                type="submit"
                className="kaito-btn-primary shrink-0 whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6]"
              >
                開く
              </button>
            </div>
            {showSuggestions && suggestions.length > 0 && (
              <OmniboxSuggestions
                items={suggestions}
                activeIndex={activeSuggestionIdx}
                onSelect={handleSelectSuggestion}
                onHover={setActiveSuggestionIdx}
              />
            )}
            {inputError && (
              <p className="mt-2 text-left text-xs text-rose-400" role="alert">
                {inputError}
              </p>
            )}
          </form>

          {engineState === 'initializing' && (
            <p className="mt-4 text-xs text-[#60A5FA]">
              接続エンジンを準備しています…
            </p>
          )}
          {engineState === 'error' && engineError && (
            <div
              className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-950/30 px-4 py-3 text-left text-xs text-rose-200"
              role="alert"
            >
              <span className="min-w-0 flex-1">{engineError}</span>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={onRetryInit}
                  className="whitespace-nowrap rounded-md border border-rose-400/30 bg-rose-500/15 px-3 py-1.5 font-medium text-rose-100 transition-colors hover:bg-rose-500/25"
                >
                  再試行
                </button>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-blue-500/25 bg-[#0D1422] px-3 py-1.5 font-medium text-blue-100 transition-colors hover:bg-blue-600/20"
                >
                  <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                  接続設定
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Featured Services & Custom Sites */}
        <section className="mt-10" aria-labelledby="services-heading">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="services-heading" className="text-sm font-semibold text-white">
                クイックアクセス
              </h2>
              <span className="text-xs text-[#64748B] tabular-nums">
                {visibleServices.length + visibleCustomSites.length} 件
              </span>
              <button
                type="button"
                onClick={onOpenApps}
                className="kaito-btn whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-medium text-[#93C5FD] hover:text-white"
              >
                アプリ
              </button>
              <button
                type="button"
                onClick={onOpenKaitoService}
                className="kaito-btn whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-medium text-[#93C5FD] hover:text-white"
              >
                海斗サービス
              </button>
              <button
                type="button"
                onClick={onOpenPrivateTab}
                className="kaito-btn inline-flex items-center gap-1 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-medium text-sky-200 hover:text-white"
              >
                <EyeOff className="h-3 w-3" aria-hidden="true" />
                履歴なし
              </button>
              <button
                type="button"
                onClick={onAddCustomSite}
                className="kaito-btn inline-flex items-center gap-1 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-medium text-[#E2E8F0] hover:text-white"
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                サイト追加
              </button>
              <button
                type="button"
                onClick={() => setEditMode((v) => !v)}
                className={`whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
                  editMode
                    ? 'kaito-btn-primary'
                    : 'kaito-btn text-[#CBD5E1] hover:text-white'
                }`}
              >
                {editMode ? '編集完了' : 'ピン編集'}
              </button>
              {closedTabs.length > 0 && (
                <button
                  type="button"
                  onClick={onRestoreClosedTab}
                  className="kaito-btn inline-flex items-center gap-1 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-medium text-[#93C5FD] hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  閉じたタブを復元
                </button>
              )}
            </div>

            <div
              className="kaito-surface flex items-center gap-1 overflow-x-auto rounded-xl p-1"
              role="tablist"
              aria-label="カテゴリ絞り込み"
            >
              {SERVICE_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={category === cat.id}
                  onClick={() => setCategory(cat.id)}
                  className={`whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    category === cat.id
                      ? 'kaito-btn-primary'
                      : 'text-[#CBD5E1] hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {visibleServices.map((service) => {
              const isPinned = settings.pinnedIds.includes(service.id);
              return (
                <div
                  key={service.id}
                  className={`kaito-surface kaito-surface-interactive group relative flex flex-col justify-between rounded-2xl p-4 ${
                    editMode && isPinned ? 'ring-1 ring-[#60A5FA]/70' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onNavigate(service.url, service.id)}
                      onAuxClick={(e) => {
                        if (e.button === 1) {
                          e.preventDefault();
                          onOpenNewTab(service.url, service.id);
                        }
                      }}
                      className="flex h-10 w-10 items-center justify-center rounded-lg border border-blue-500/20 bg-[#2563EB]/10 text-[#60A5FA] transition-colors group-hover:bg-[#2563EB]/20 group-hover:text-[#93C5FD] focus-visible:outline-2 focus-visible:outline-[#3B82F6]"
                      aria-label={`${service.name} を開く`}
                    >
                      <ServiceBrandIcon id={service.id} className="h-5 w-5" />
                    </button>

                    <div className="flex items-center gap-1">
                      {editMode && (
                        <button
                          type="button"
                          onClick={() => onTogglePinId(service.id)}
                          title={isPinned ? 'ピン留め解除' : '上部バーにピン留め'}
                          aria-label={isPinned ? `${service.name} のピンを解除` : `${service.name} をピン留め`}
                          className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                            isPinned
                              ? 'border-[#3B82F6] bg-[#2563EB] text-white'
                              : 'border-blue-500/20 bg-[#05070A] text-[#94A3B8] hover:text-white'
                          }`}
                        >
                          <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenNewTab(service.url, service.id)}
                        title={`${service.name} を新しいタブで開く`}
                        aria-label={`${service.name} を新しいタブで開く`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-[#64748B] opacity-75 transition-colors hover:bg-[#2563EB]/20 hover:text-white hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-[#3B82F6]"
                      >
                        <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onNavigate(service.url, service.id)}
                    onAuxClick={(e) => {
                      if (e.button === 1) {
                        e.preventDefault();
                        onOpenNewTab(service.url, service.id);
                      }
                    }}
                    className="mt-5 w-full text-left focus-visible:outline-2 focus-visible:outline-[#3B82F6]"
                  >
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-display text-base font-semibold text-white">
                        {service.name}
                      </span>
                      {service.altName && (
                        <span className="text-xs text-[#64748B]">{service.altName}</span>
                      )}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#94A3B8]">
                      {service.description}
                    </p>
                    <div className="mt-3 border-t border-blue-500/15 pt-2.5 font-mono text-[11px] text-[#60A5FA]/75 tabular-nums">
                      {service.displayHost}
                    </div>
                  </button>
                </div>
              );
            })}

            {visibleCustomSites.map((site, idx) => (
              <div
                key={site.id}
                className={`kaito-surface kaito-surface-interactive group relative flex flex-col justify-between rounded-2xl p-4 ${
                  site.pinned && editMode ? 'ring-1 ring-[#60A5FA]/70' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate(site.url)}
                    className="flex h-10 w-10 items-center justify-center rounded-lg border border-blue-500/25 bg-[#2563EB]/15 text-[#93C5FD]"
                    aria-label={`${site.name} を開く`}
                  >
                    <Globe className="h-5 w-5" aria-hidden="true" />
                  </button>

                  <div className="flex items-center gap-0.5">
                    {editMode ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onMoveCustomSite(site.id, -1)}
                          disabled={idx === 0}
                          aria-label="左へ移動"
                          className="rounded-md p-1.5 text-[#94A3B8] hover:bg-[#2563EB]/20 hover:text-white disabled:opacity-30"
                        >
                          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onMoveCustomSite(site.id, 1)}
                          disabled={idx === visibleCustomSites.length - 1}
                          aria-label="右へ移動"
                          className="rounded-md p-1.5 text-[#94A3B8] hover:bg-[#2563EB]/20 hover:text-white disabled:opacity-30"
                        >
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditCustomSite(site)}
                          aria-label={`${site.name} を編集`}
                          className="rounded-md p-1.5 text-[#60A5FA] hover:bg-[#2563EB]/20 hover:text-white"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteCustomSite(site.id)}
                          aria-label={`${site.name} を削除`}
                          className="rounded-md p-1.5 text-rose-400 hover:bg-rose-500/20"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onOpenNewTab(site.url)}
                        title={`${site.name} を新しいタブで開く`}
                        aria-label={`${site.name} を新しいタブで開く`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-[#64748B] opacity-75 transition-colors hover:bg-[#2563EB]/20 hover:text-white hover:opacity-100"
                      >
                        <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate(site.url)}
                  className="mt-5 w-full text-left"
                >
                  <div className="flex items-baseline gap-1.5">
                    <span className="truncate font-display text-base font-semibold text-white">
                      {site.name}
                    </span>
                    <span className="shrink-0 text-[10px] text-[#60A5FA]/80">カスタム</span>
                  </div>
                  <p className="mt-1 truncate text-xs leading-relaxed text-[#94A3B8]">
                    {site.description || '追加したカスタムサイト'}
                  </p>
                  <div className="mt-3 border-t border-blue-500/15 pt-2.5 font-mono text-[11px] text-[#60A5FA]/75 tabular-nums">
                    {getDisplayHost(site.url)}
                  </div>
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Bookmarks & History Split */}
        <section className="mt-12 grid grid-cols-1 gap-8 border-t border-blue-500/15 pt-8 lg:grid-cols-2">
          {/* Bookmarks */}
          <div>
            <div className="mb-3 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Bookmark className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
                <h2>ブックマーク</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowAddBookmark((v) => !v)}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium text-[#94A3B8] transition-colors hover:bg-[#2563EB]/15 hover:text-white"
              >
                {showAddBookmark ? (
                  <>
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    閉じる
                  </>
                ) : (
                  <>
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    追加
                  </>
                )}
              </button>
            </div>

            {showAddBookmark && (
              <form
                onSubmit={handleAddBookmarkSubmit}
                className="mb-4 space-y-2.5 rounded-xl border border-blue-500/20 bg-[#0A0F1A] p-3.5"
              >
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={bmTitle}
                    onChange={(e) => setBmTitle(e.target.value)}
                    placeholder="表示名（例: ニュース）"
                    className="rounded-lg border border-blue-500/20 bg-[#05070A] px-3 py-2 text-xs text-white placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={bmUrl}
                    onChange={(e) => {
                      setBmUrl(e.target.value);
                      if (bmError) setBmError(null);
                    }}
                    placeholder="https://example.com"
                    className="rounded-lg border border-blue-500/20 bg-[#05070A] px-3 py-2 font-mono text-xs text-white placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
                  />
                </div>
                {bmError && <p className="text-xs text-rose-400">{bmError}</p>}
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="rounded-lg bg-[#2563EB] px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8]"
                  >
                    保存
                  </button>
                </div>
              </form>
            )}

            {bookmarks.length === 0 ? (
              <p className="py-6 text-xs text-[#64748B]">
                よく使うサイトをブックマークに追加すると、ここからすぐ開けます。
              </p>
            ) : (
              <ul className="divide-y divide-blue-500/15 border-t border-blue-500/15">
                {bookmarks.map((bm) => (
                  <li key={bm.id} className="group flex items-center justify-between gap-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => onNavigate(bm.url)}
                      className="flex min-w-0 flex-1 items-baseline gap-2.5 text-left transition-colors hover:text-[#60A5FA]"
                    >
                      <span className="truncate text-sm text-[#E2E8F0] group-hover:text-white">
                        {bm.title}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-[#60A5FA]/70">
                        {getDisplayHost(bm.url)}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveBookmark(bm.id)}
                      aria-label={`${bm.title} を削除`}
                      className="shrink-0 rounded-md p-1.5 text-[#64748B] opacity-0 transition-all hover:bg-blue-500/15 hover:text-rose-400 group-hover:opacity-100 focus-visible:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Recent History */}
          <div>
            <div className="mb-3 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Clock className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
                <h2>最近の履歴</h2>
              </div>
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={onClearHistory}
                  className="whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium text-[#94A3B8] transition-colors hover:bg-[#2563EB]/15 hover:text-rose-300"
                >
                  履歴を消去
                </button>
              )}
            </div>

            {history.length === 0 ? (
              <p className="py-6 text-xs text-[#64748B]">
                まだ閲覧履歴はありません。上のサービスカードや検索バーから開いてみましょう。
              </p>
            ) : (
              <ul className="divide-y divide-blue-500/15 border-t border-blue-500/15">
                {history.slice(0, 8).map((item) => (
                  <li key={item.id} className="group flex items-center justify-between gap-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => onNavigate(item.url)}
                      className="flex min-w-0 flex-1 items-baseline gap-2.5 text-left"
                    >
                      <span className="truncate text-sm text-[#E2E8F0] group-hover:text-white">
                        {item.title}
                      </span>
                      <span className="hidden truncate font-mono text-[11px] text-[#60A5FA]/70 sm:inline">
                        {getDisplayHost(item.url)}
                      </span>
                    </button>
                    <span className="shrink-0 font-mono text-[11px] text-[#64748B] tabular-nums">
                      {formatVisitedTime(item.visitedAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
