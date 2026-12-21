import { useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  Clock,
  Plus,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import {
  FEATURED_SERVICES,
  SEARCH_ENGINES,
  getDisplayHost,
  resolveInputToUrl,
} from '../constants/services';
import type {
  BookmarkItem,
  BrowserSettings,
  EngineState,
  HistoryItem,
  ServicePreset,
} from '../types/browser';
import { ServiceBrandIcon } from './BrandIcons';

interface StartPageProps {
  settings: BrowserSettings;
  engineState: EngineState;
  engineError: string | null;
  bookmarks: BookmarkItem[];
  history: HistoryItem[];
  onNavigate: (url: string, serviceId?: ServicePreset['id']) => void;
  onOpenNewTab: (url: string, serviceId?: ServicePreset['id']) => void;
  onAddBookmark: (title: string, url: string) => void;
  onRemoveBookmark: (id: string) => void;
  onClearHistory: () => void;
  onRetryInit: () => void;
  onOpenSettings: () => void;
}

export function StartPage({
  settings,
  engineState,
  engineError,
  bookmarks,
  history,
  onNavigate,
  onOpenNewTab,
  onAddBookmark,
  onRemoveBookmark,
  onClearHistory,
  onRetryInit,
  onOpenSettings,
}: StartPageProps) {
  const [query, setQuery] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);
  const [showAddBookmark, setShowAddBookmark] = useState(false);
  const [bmTitle, setBmTitle] = useState('');
  const [bmUrl, setBmUrl] = useState('');
  const [bmError, setBmError] = useState<string | null>(null);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    setInputError(null);
    const resolved = resolveInputToUrl(query, settings.searchEngine);
    if (!resolved) {
      setInputError('有効なURLまたは検索キーワードを入力してください。');
      return;
    }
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
    <div className="h-full w-full overflow-y-auto scram-scroll bg-[#0D0F12]">
      <div className="mx-auto max-w-5xl px-6 py-12 md:py-16">
        {/* Hero & Primary Omnibox */}
        <section className="mx-auto max-w-2xl text-center">
          <h1
            className="font-display text-3xl font-semibold tracking-tight text-[#F0F2F5] sm:text-4xl"
            style={{ textWrap: 'balance' }}
          >
            好きなサービスへ、ひとつ窓から。
          </h1>
          <p className="mt-3 text-sm text-[#8F98A8] sm:text-[15px]">
            Scramjet と Wisp 経由で、X・Instagram・YouTube・Spotify・Discord をブラウザ内のタブで開きます。
          </p>

          <form onSubmit={handleSearchSubmit} className="mt-8">
            <div className="flex items-center gap-3 rounded-xl border border-white/[0.1] bg-[#15181F] px-4 py-2.5 transition-colors focus-within:border-[#4F8EF7]/70 focus-within:bg-[#171B23]">
              <Search className="h-4 w-4 shrink-0 text-[#7A8394]" aria-hidden="true" />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (inputError) setInputError(null);
                }}
                placeholder={`URLを入力、または ${SEARCH_ENGINES[settings.searchEngine].label} で検索`}
                aria-label="URLまたは検索キーワード"
                className="w-full min-w-0 bg-transparent text-sm text-[#F0F2F5] placeholder-[#6B7484] focus:outline-none"
              />
              <button
                type="submit"
                className="shrink-0 whitespace-nowrap rounded-lg bg-[#4F8EF7] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#3B7CE8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4F8EF7]"
              >
                開く
              </button>
            </div>
            {inputError && (
              <p className="mt-2 text-left text-xs text-rose-400" role="alert">
                {inputError}
              </p>
            )}
          </form>

          {/* Engine state banner only when initializing or errored */}
          {engineState === 'initializing' && (
            <p className="mt-4 text-xs text-[#8F98A8]">
              Scramjet エンジンと Wisp 接続を準備しています…
            </p>
          )}
          {engineState === 'error' && engineError && (
            <div
              className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/25 bg-rose-500/[0.06] px-4 py-3 text-left text-xs text-rose-200"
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
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-white/10 bg-white/[0.05] px-3 py-1.5 font-medium text-[#E5E7EB] transition-colors hover:bg-white/[0.1]"
                >
                  <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                  接続設定
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Featured 5 Services */}
        <section className="mt-12" aria-labelledby="services-heading">
          <div className="mb-4 flex items-baseline justify-between gap-4">
            <h2 id="services-heading" className="text-sm font-semibold text-[#D5DAE3]">
              クイックアクセス
            </h2>
            <span className="text-xs text-[#7A8394]">
              クリックで起動 · 右上で新しいタブ
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {FEATURED_SERVICES.map((service) => (
              <div
                key={service.id}
                className={`group relative flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#14171D] p-4 transition-colors duration-150 ${service.hoverBg}`}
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
                    className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/[0.05] text-[#F0F2F5] transition-colors group-hover:bg-white/[0.09] focus-visible:outline-2 focus-visible:outline-[#4F8EF7]"
                    style={{ color: service.accentHex }}
                    aria-label={`${service.name} を開く`}
                  >
                    <ServiceBrandIcon id={service.id} className="h-5 w-5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenNewTab(service.url, service.id)}
                    title={`${service.name} を新しいタブで開く`}
                    aria-label={`${service.name} を新しいタブで開く`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7A8394] opacity-70 transition-colors hover:bg-white/[0.08] hover:text-[#F0F2F5] hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-[#4F8EF7]"
                  >
                    <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  </button>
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
                  className="mt-5 w-full text-left focus-visible:outline-2 focus-visible:outline-[#4F8EF7]"
                >
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-display text-base font-semibold text-[#F0F2F5]">
                      {service.name}
                    </span>
                    {service.altName && (
                      <span className="text-xs text-[#7A8394]">{service.altName}</span>
                    )}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#8F98A8]">
                    {service.description}
                  </p>
                  <div className="mt-3 border-t border-white/[0.06] pt-2.5 font-mono text-[11px] text-[#6E7787] tabular-nums">
                    {service.displayHost}
                  </div>
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Bookmarks & History Split */}
        <section className="mt-12 grid grid-cols-1 gap-8 border-t border-white/[0.07] pt-8 lg:grid-cols-2">
          {/* Bookmarks */}
          <div>
            <div className="mb-3 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#D5DAE3]">
                <Bookmark className="h-4 w-4 text-[#7A8394]" aria-hidden="true" />
                <h2>ブックマーク</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowAddBookmark((v) => !v)}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium text-[#8F98A8] transition-colors hover:bg-white/[0.06] hover:text-[#F0F2F5]"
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
                className="mb-4 space-y-2.5 rounded-xl border border-white/[0.08] bg-[#14171D] p-3.5"
              >
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={bmTitle}
                    onChange={(e) => setBmTitle(e.target.value)}
                    placeholder="表示名（例: ニュース）"
                    className="rounded-lg border border-white/[0.09] bg-[#0D0F12] px-3 py-2 text-xs text-[#F0F2F5] placeholder-[#6B7484] focus:border-[#4F8EF7] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={bmUrl}
                    onChange={(e) => {
                      setBmUrl(e.target.value);
                      if (bmError) setBmError(null);
                    }}
                    placeholder="https://example.com"
                    className="rounded-lg border border-white/[0.09] bg-[#0D0F12] px-3 py-2 font-mono text-xs text-[#F0F2F5] placeholder-[#6B7484] focus:border-[#4F8EF7] focus:outline-none"
                  />
                </div>
                {bmError && <p className="text-xs text-rose-400">{bmError}</p>}
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="rounded-lg bg-[#4F8EF7] px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#3B7CE8]"
                  >
                    保存
                  </button>
                </div>
              </form>
            )}

            {bookmarks.length === 0 ? (
              <p className="py-6 text-xs text-[#6E7787]">
                よく使うサイトをブックマークに追加すると、ここからすぐ開けます。
              </p>
            ) : (
              <ul className="divide-y divide-white/[0.06] border-t border-white/[0.06]">
                {bookmarks.map((bm) => (
                  <li key={bm.id} className="group flex items-center justify-between gap-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => onNavigate(bm.url)}
                      className="flex min-w-0 flex-1 items-baseline gap-2.5 text-left transition-colors hover:text-[#4F8EF7]"
                    >
                      <span className="truncate text-sm text-[#E5E7EB] group-hover:text-white">
                        {bm.title}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-[#6E7787]">
                        {getDisplayHost(bm.url)}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveBookmark(bm.id)}
                      aria-label={`${bm.title} を削除`}
                      className="shrink-0 rounded-md p-1.5 text-[#6E7787] opacity-0 transition-all hover:bg-white/[0.06] hover:text-rose-400 group-hover:opacity-100 focus-visible:opacity-100"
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
              <div className="flex items-center gap-2 text-sm font-semibold text-[#D5DAE3]">
                <Clock className="h-4 w-4 text-[#7A8394]" aria-hidden="true" />
                <h2>最近の履歴</h2>
              </div>
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={onClearHistory}
                  className="whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium text-[#8F98A8] transition-colors hover:bg-white/[0.06] hover:text-rose-300"
                >
                  履歴を消去
                </button>
              )}
            </div>

            {history.length === 0 ? (
              <p className="py-6 text-xs text-[#6E7787]">
                まだ閲覧履歴はありません。上のサービスカードや検索バーから開いてみましょう。
              </p>
            ) : (
              <ul className="divide-y divide-white/[0.06] border-t border-white/[0.06]">
                {history.slice(0, 8).map((item) => (
                  <li key={item.id} className="group flex items-center justify-between gap-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => onNavigate(item.url)}
                      className="flex min-w-0 flex-1 items-baseline gap-2.5 text-left"
                    >
                      <span className="truncate text-sm text-[#E5E7EB] group-hover:text-white">
                        {item.title}
                      </span>
                      <span className="hidden truncate font-mono text-[11px] text-[#6E7787] sm:inline">
                        {getDisplayHost(item.url)}
                      </span>
                    </button>
                    <span className="shrink-0 font-mono text-[11px] text-[#6E7787] tabular-nums">
                      {formatVisitedTime(item.visitedAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Quiet compatibility footer */}
        <footer className="mt-14 border-t border-white/[0.06] pt-6 text-xs text-[#6B7484]">
          <p className="leading-relaxed">
            一部のサービスではログイン時の認証や DRM（Spotify の一部楽曲保護再生など）にブラウザ側の制約がある場合があります。接続が不安定な場合は右上の「設定」から Wisp サーバーやトランスポート（Epoxy / libcurl）を切り替えられます。
          </p>
        </footer>
      </div>
    </div>
  );
}
