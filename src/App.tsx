import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { Frame } from '@mercuryworkshop/scramjet-controller';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Home,
  Lock,
  Maximize2,
  Minimize2,
  Plus,
  RotateCw,
  Settings,
  X,
} from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  FEATURED_SERVICES,
  getTitleFromUrl,
  inferServiceIdFromUrl,
  resolveActiveWispUrl,
  resolveInputToUrl,
  validateExternalHttpUrl,
} from './constants/services';
import { scramjetManager } from './lib/scramjetClient';
import { ScramjetMark, ServiceBrandIcon } from './components/BrandIcons';
import { SettingsDrawer } from './components/SettingsDrawer';
import { StartPage } from './components/StartPage';
import type {
  BookmarkItem,
  BrowserSettings,
  BrowserTab,
  EngineState,
  HistoryItem,
  ServiceId,
} from './types/browser';

const STORAGE_KEYS = {
  settings: 'scramjet_hub_settings_v1',
  bookmarks: 'scramjet_hub_bookmarks_v1',
  history: 'scramjet_hub_history_v1',
};

function createId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function createInitialTab(): BrowserTab {
  return {
    id: createId(),
    title: '新しいタブ',
    url: '',
    isLoading: false,
    hasFrame: false,
  };
}

export default function App() {
  const [settings, setSettings] = useState<BrowserSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...loadJson<Partial<BrowserSettings>>(STORAGE_KEYS.settings, {}),
  }));
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>(() =>
    loadJson<BookmarkItem[]>(STORAGE_KEYS.bookmarks, []),
  );
  const [history, setHistory] = useState<HistoryItem[]>(() =>
    loadJson<HistoryItem[]>(STORAGE_KEYS.history, []),
  );

  const [tabs, setTabs] = useState<BrowserTab[]>(() => [createInitialTab()]);
  const [activeTabId, setActiveTabId] = useState<string>(() => tabs[0].id);
  const [omniboxValue, setOmniboxValue] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [engineState, setEngineState] = useState<EngineState>('idle');
  const [engineError, setEngineError] = useState<string | null>(null);
  const [quickStatus, setQuickStatus] = useState<string | null>(null);

  const iframeRefs = useRef<Map<string, HTMLIFrameElement>>(new Map());
  const frameRefs = useRef<Map<string, Frame>>(new Map());
  const pendingUrlsRef = useRef<Map<string, string>>(new Map());
  const omniboxInputRef = useRef<HTMLInputElement | null>(null);
  const initialQueryHandledRef = useRef(false);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? tabs[0],
    [tabs, activeTabId],
  );

  const activeWispUrl = useMemo(() => resolveActiveWispUrl(settings), [settings]);

  // Persist user preferences, bookmarks, and history locally
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    } catch {
      // Ignore storage quota issues
    }
  }, [settings]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.bookmarks, JSON.stringify(bookmarks));
    } catch {
      // Ignore storage quota issues
    }
  }, [bookmarks]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(history));
    } catch {
      // Ignore storage quota issues
    }
  }, [history]);

  // Sync omnibox with the active tab's URL
  useEffect(() => {
    if (document.activeElement !== omniboxInputRef.current) {
      setOmniboxValue(activeTab?.url ?? '');
    }
  }, [activeTab?.id, activeTab?.url]);

  const showTransientNotice = useCallback((message: string) => {
    setQuickStatus(message);
    window.setTimeout(() => {
      setQuickStatus((curr) => (curr === message ? null : curr));
    }, 2600);
  }, []);

  const recordHistory = useCallback((url: string, title?: string) => {
    const safeUrl = validateExternalHttpUrl(url);
    if (!safeUrl) return;
    const entryTitle = title?.trim() || getTitleFromUrl(safeUrl);
    setHistory((prev) => {
      const deduped = prev.filter((item) => item.url !== safeUrl);
      return [
        {
          id: createId(),
          title: entryTitle,
          url: safeUrl,
          visitedAt: Date.now(),
        },
        ...deduped,
      ].slice(0, 40);
    });
  }, []);

  const initEngine = useCallback(
    async (targetSettings: BrowserSettings = settings) => {
      setEngineState('initializing');
      setEngineError(null);
      try {
        const wispUrl = resolveActiveWispUrl(targetSettings);
        await scramjetManager.ensureReady(targetSettings.transport, wispUrl);
        setEngineState('ready');
        return true;
      } catch (err) {
        setEngineState('error');
        setEngineError(
          err instanceof Error
            ? err.message
            : 'Scramjet エンジンの初期化に失敗しました。設定を確認してください。',
        );
        return false;
      }
    },
    [settings],
  );

  // Boot Scramjet engine on mount
  useEffect(() => {
    void initEngine();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const navigateTabToUrl = useCallback(
    async (tabId: string, rawUrl: string, explicitServiceId?: ServiceId) => {
      const safeUrl = validateExternalHttpUrl(rawUrl);
      if (!safeUrl) {
        showTransientNotice('http:// または https:// のURLのみ開けます。');
        return;
      }

      const serviceId = explicitServiceId ?? inferServiceIdFromUrl(safeUrl);
      const nextTitle = getTitleFromUrl(safeUrl);

      setTabs((prev) =>
        prev.map((tab) =>
          tab.id === tabId
            ? {
                ...tab,
                url: safeUrl,
                title: nextTitle,
                serviceId,
                isLoading: true,
                hasFrame: true,
                lastError: null,
              }
            : tab,
        ),
      );
      recordHistory(safeUrl, nextTitle);

      // Ensure Scramjet is ready before navigating the frame
      const ready = await initEngine();
      if (!ready) {
        setTabs((prev) =>
          prev.map((tab) =>
            tab.id === tabId
              ? {
                  ...tab,
                  isLoading: false,
                  lastError: '接続エンジンの初期化に失敗しました。',
                }
              : tab,
          ),
        );
        return;
      }

      const existingFrame = frameRefs.current.get(tabId);
      if (existingFrame) {
        try {
          existingFrame.go(safeUrl);
          window.setTimeout(() => {
            setTabs((prev) =>
              prev.map((t) => (t.id === tabId ? { ...t, isLoading: false } : t)),
            );
          }, 1200);
        } catch (err) {
          setTabs((prev) =>
            prev.map((tab) =>
              tab.id === tabId
                ? {
                    ...tab,
                    isLoading: false,
                    lastError: err instanceof Error ? err.message : 'ページの読み込みに失敗しました。',
                  }
                : tab,
            ),
          );
        }
        return;
      }

      // Queue URL until iframe ref mounts and attaches to Scramjet Frame
      pendingUrlsRef.current.set(tabId, safeUrl);
    },
    [initEngine, recordHistory, showTransientNotice],
  );

  const openUrlInNewTab = useCallback(
    (rawUrl: string, serviceId?: ServiceId) => {
      const safeUrl = validateExternalHttpUrl(rawUrl);
      if (!safeUrl) return;
      const newTabId = createId();
      const inferred = serviceId ?? inferServiceIdFromUrl(safeUrl);
      const nextTitle = getTitleFromUrl(safeUrl);
      setTabs((prev) => [
        ...prev,
        {
          id: newTabId,
          title: nextTitle,
          url: safeUrl,
          serviceId: inferred,
          isLoading: true,
          hasFrame: true,
        },
      ]);
      setActiveTabId(newTabId);
      void navigateTabToUrl(newTabId, safeUrl, inferred);
    },
    [navigateTabToUrl],
  );

  const createBlankTab = useCallback(() => {
    const newTab = createInitialTab();
    setTabs((prev) => [...prev, newTab]);
    setActiveTabId(newTab.id);
    window.setTimeout(() => {
      omniboxInputRef.current?.focus();
    }, 30);
  }, []);

  const closeTab = useCallback(
    (tabId: string) => {
      frameRefs.current.delete(tabId);
      iframeRefs.current.delete(tabId);
      pendingUrlsRef.current.delete(tabId);

      setTabs((prev) => {
        if (prev.length === 1) {
          const fresh = createInitialTab();
          setActiveTabId(fresh.id);
          return [fresh];
        }
        const idx = prev.findIndex((t) => t.id === tabId);
        const nextTabs = prev.filter((t) => t.id !== tabId);
        if (activeTabId === tabId) {
          const fallbackIdx = Math.max(0, idx - 1);
          setActiveTabId(nextTabs[fallbackIdx].id);
        }
        return nextTabs;
      });
    },
    [activeTabId],
  );

  // Attach Scramjet Frame whenever a tab's iframe mounts and engine is ready
  useEffect(() => {
    if (engineState !== 'ready') return;

    tabs.forEach((tab) => {
      if (!tab.hasFrame) return;
      if (frameRefs.current.has(tab.id)) return;
      const iframe = iframeRefs.current.get(tab.id);
      if (!iframe) return;

      void (async () => {
        try {
          const frame = await scramjetManager.attachFrame(iframe, {
            onUrlChange: (updatedUrl) => {
              const safeUrl = validateExternalHttpUrl(updatedUrl);
              if (!safeUrl) return;
              const nextServiceId = inferServiceIdFromUrl(safeUrl);
              const nextTitle = getTitleFromUrl(safeUrl);
              setTabs((prev) =>
                prev.map((t) =>
                  t.id === tab.id
                    ? { ...t, url: safeUrl, title: nextTitle, serviceId: nextServiceId, isLoading: false }
                    : t,
                ),
              );
              recordHistory(safeUrl, nextTitle);
            },
            onOpenNewTab: (nextUrl) => {
              openUrlInNewTab(nextUrl);
            },
          });

          frameRefs.current.set(tab.id, frame);
          const pendingUrl = pendingUrlsRef.current.get(tab.id) ?? tab.url;
          if (pendingUrl) {
            pendingUrlsRef.current.delete(tab.id);
            frame.go(pendingUrl);
          }
          window.setTimeout(() => {
            setTabs((prev) =>
              prev.map((t) => (t.id === tab.id ? { ...t, isLoading: false } : t)),
            );
          }, 1200);
        } catch (err) {
          setTabs((prev) =>
            prev.map((t) =>
              t.id === tab.id
                ? {
                    ...t,
                    isLoading: false,
                    lastError:
                      err instanceof Error ? err.message : 'フレームの作成に失敗しました。',
                  }
                : t,
            ),
          );
        }
      })();
    });
  }, [engineState, tabs, recordHistory, openUrlInNewTab]);

  // Handle escaped link redirect query param (/?url=...)
  useEffect(() => {
    if (initialQueryHandledRef.current) return;
    initialQueryHandledRef.current = true;
    const params = new URLSearchParams(window.location.search);
    const initialUrl = params.get('url');
    if (initialUrl) {
      const safe = validateExternalHttpUrl(initialUrl);
      if (safe) {
        void navigateTabToUrl(activeTabId, safe);
        window.history.replaceState({}, '', '/');
      }
    }
  }, [activeTabId, navigateTabToUrl]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && focusMode) {
        setFocusMode(false);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        omniboxInputRef.current?.focus();
        omniboxInputRef.current?.select();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 't') {
        e.preventDefault();
        createBlankTab();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'w') {
        e.preventDefault();
        if (activeTab) closeTab(activeTab.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focusMode, activeTab, closeTab, createBlankTab]);

  const handleOmniboxSubmit = (e: FormEvent) => {
    e.preventDefault();
    const resolved = resolveInputToUrl(omniboxValue, settings.searchEngine);
    if (!resolved) {
      showTransientNotice('有効なURLまたは検索キーワードを入力してください。');
      return;
    }
    omniboxInputRef.current?.blur();
    void navigateTabToUrl(activeTab.id, resolved);
  };

  const handleBack = () => {
    const frame = frameRefs.current.get(activeTab.id);
    if (frame) {
      try {
        frame.back();
      } catch {
        // Ignore cross-origin history errors
      }
    }
  };

  const handleForward = () => {
    const frame = frameRefs.current.get(activeTab.id);
    if (frame) {
      try {
        frame.forward();
      } catch {
        // Ignore cross-origin history errors
      }
    }
  };

  const handleReload = () => {
    if (!activeTab.url) {
      void initEngine();
      return;
    }
    setTabs((prev) =>
      prev.map((t) => (t.id === activeTab.id ? { ...t, isLoading: true, lastError: null } : t)),
    );
    const frame = frameRefs.current.get(activeTab.id);
    if (frame) {
      try {
        frame.reload();
      } catch {
        frame.go(activeTab.url);
      }
      window.setTimeout(() => {
        setTabs((prev) =>
          prev.map((t) => (t.id === activeTab.id ? { ...t, isLoading: false } : t)),
        );
      }, 1000);
    } else {
      void navigateTabToUrl(activeTab.id, activeTab.url, activeTab.serviceId);
    }
  };

  const handleGoHome = () => {
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? { ...t, url: '', title: '新しいタブ', serviceId: undefined, isLoading: false, lastError: null }
          : t,
      ),
    );
    setOmniboxValue('');
  };

  const isCurrentBookmarked = useMemo(() => {
    if (!activeTab?.url) return false;
    return bookmarks.some((b) => b.url === activeTab.url);
  }, [activeTab?.url, bookmarks]);

  const handleToggleBookmark = () => {
    if (!activeTab?.url) return;
    if (isCurrentBookmarked) {
      setBookmarks((prev) => prev.filter((b) => b.url !== activeTab.url));
      showTransientNotice('ブックマークから削除しました。');
    } else {
      setBookmarks((prev) => [
        {
          id: createId(),
          title: activeTab.title || getTitleFromUrl(activeTab.url),
          url: activeTab.url,
          createdAt: Date.now(),
        },
        ...prev,
      ]);
      showTransientNotice('ブックマークに追加しました。');
    }
  };

  const handleAddBookmark = (title: string, url: string) => {
    setBookmarks((prev) => {
      if (prev.some((b) => b.url === url)) return prev;
      return [{ id: createId(), title, url, createdAt: Date.now() }, ...prev];
    });
    showTransientNotice('ブックマークを保存しました。');
  };

  const handleRemoveBookmark = (id: string) => {
    setBookmarks((prev) => prev.filter((b) => b.id !== id));
  };

  const handleClearHistory = () => {
    setHistory([]);
    showTransientNotice('閲覧履歴を消去しました。');
  };

  const handleClearCookies = async () => {
    await scramjetManager.clearCookies();
    showTransientNotice('Cookie を消去しました。');
  };

  const handleSaveSettings = async (next: BrowserSettings) => {
    setSettings(next);
    const nextWisp = resolveActiveWispUrl(next);
    if (engineState === 'ready') {
      await scramjetManager.switchTransport(next.transport, nextWisp);
    } else {
      await initEngine(next);
    }
    showTransientNotice(`接続先を更新しました（${next.transport === 'epoxy' ? 'Epoxy' : 'libcurl'}）`);
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#0D0F12] text-[#F0F2F5]">
      {/* Browser Chrome (hidden in Focus mode) */}
      {!focusMode && (
        <header className="shrink-0 border-b border-white/[0.08] bg-[#12151B]">
          {/* Row 1: Tab Strip */}
          <div className="flex h-10 items-end gap-1 overflow-x-auto px-2.5 pt-1.5 scram-scroll">
            <div className="mr-2 flex h-8 shrink-0 items-center gap-1.5 px-1.5 text-[#D5DAE3]">
              <ScramjetMark className="h-4 w-4 text-[#4F8EF7]" />
              <span className="font-display text-xs font-semibold tracking-tight whitespace-nowrap">
                Scramjet
              </span>
            </div>

            <div className="flex min-w-0 flex-1 items-end gap-1">
              {tabs.map((tab) => {
                const isActive = tab.id === activeTabId;
                return (
                  <div
                    key={tab.id}
                    role="tab"
                    aria-selected={isActive}
                    tabIndex={0}
                    onClick={() => setActiveTabId(tab.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setActiveTabId(tab.id);
                      }
                    }}
                    className={`group flex h-8 max-w-[210px] min-w-[116px] shrink-0 cursor-pointer items-center gap-2 rounded-t-lg px-3 text-xs transition-colors ${
                      isActive
                        ? 'border border-b-0 border-white/[0.08] bg-[#1A1E26] text-[#F0F2F5]'
                        : 'text-[#8F98A8] hover:bg-white/[0.04] hover:text-[#D5DAE3]'
                    }`}
                  >
                    {tab.serviceId ? (
                      <span
                        className="shrink-0"
                        style={{
                          color: FEATURED_SERVICES.find((s) => s.id === tab.serviceId)?.accentHex,
                        }}
                      >
                        <ServiceBrandIcon id={tab.serviceId} className="h-3.5 w-3.5" />
                      </span>
                    ) : (
                      <Home className="h-3.5 w-3.5 shrink-0 text-[#7A8394]" aria-hidden="true" />
                    )}
                    <span className="min-w-0 flex-1 truncate whitespace-nowrap font-medium">
                      {tab.title}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        closeTab(tab.id);
                      }}
                      aria-label={`${tab.title} タブを閉じる`}
                      className="shrink-0 rounded p-0.5 text-[#7A8394] opacity-70 transition-colors hover:bg-white/[0.1] hover:text-white hover:opacity-100"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={createBlankTab}
                title="新しいタブ (Ctrl/Cmd + T)"
                aria-label="新しいタブを開く"
                className="mb-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#8F98A8] transition-colors hover:bg-white/[0.07] hover:text-white"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Compact quick launcher icons for the 5 services */}
            <div className="mb-0.5 hidden shrink-0 items-center gap-0.5 border-l border-white/[0.07] pl-2 md:flex">
              {FEATURED_SERVICES.map((service) => (
                <button
                  key={service.id}
                  type="button"
                  title={`${service.name} を新しいタブで開く`}
                  aria-label={`${service.name} を新しいタブで開く`}
                  onClick={() => openUrlInNewTab(service.url, service.id)}
                  className="flex h-7 w-7 items-center justify-center rounded-md text-[#8F98A8] transition-colors hover:bg-white/[0.08] hover:text-white"
                >
                  <ServiceBrandIcon id={service.id} className="h-3.5 w-3.5" />
                </button>
              ))}
            </div>
          </div>

          {/* Row 2: Navigation & Omnibox */}
          <div className="flex h-12 items-center gap-2 border-t border-white/[0.05] bg-[#1A1E26] px-2.5">
            <div className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                onClick={handleBack}
                disabled={!activeTab?.url}
                title="戻る"
                aria-label="戻る"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#B5BCC9] transition-colors hover:bg-white/[0.07] hover:text-white disabled:opacity-35 disabled:hover:bg-transparent"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleForward}
                disabled={!activeTab?.url}
                title="進む"
                aria-label="進む"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#B5BCC9] transition-colors hover:bg-white/[0.07] hover:text-white disabled:opacity-35 disabled:hover:bg-transparent"
              >
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleReload}
                title="再読み込み"
                aria-label="再読み込み"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#B5BCC9] transition-colors hover:bg-white/[0.07] hover:text-white"
              >
                <RotateCw
                  className={`h-3.5 w-3.5 ${activeTab?.isLoading ? 'animate-spin text-[#4F8EF7]' : ''}`}
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                onClick={handleGoHome}
                title="スタートページへ"
                aria-label="スタートページへ"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#B5BCC9] transition-colors hover:bg-white/[0.07] hover:text-white"
              >
                <Home className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleOmniboxSubmit} className="relative min-w-0 flex-1">
              <div className="flex h-8 items-center gap-2 rounded-lg border border-white/[0.08] bg-[#0E1116] px-3 transition-colors focus-within:border-[#4F8EF7]/70">
                <Lock className="h-3.5 w-3.5 shrink-0 text-[#6E7787]" aria-hidden="true" />
                <input
                  ref={omniboxInputRef}
                  type="text"
                  value={omniboxValue}
                  onChange={(e) => setOmniboxValue(e.target.value)}
                  onFocus={(e) => e.currentTarget.select()}
                  placeholder="URLを入力、または検索（例: youtube.com / x.com / discord）"
                  aria-label="アドレスバー"
                  className="w-full min-w-0 bg-transparent font-mono text-xs text-[#F0F2F5] placeholder-[#6B7484] focus:outline-none"
                />
                {activeTab?.url && (
                  <button
                    type="button"
                    onClick={handleToggleBookmark}
                    title={isCurrentBookmarked ? 'ブックマークを解除' : 'ブックマークに追加'}
                    aria-label={isCurrentBookmarked ? 'ブックマークを解除' : 'ブックマークに追加'}
                    className="shrink-0 rounded p-1 text-[#8F98A8] transition-colors hover:bg-white/[0.08] hover:text-white"
                  >
                    {isCurrentBookmarked ? (
                      <BookmarkCheck className="h-3.5 w-3.5 text-[#4F8EF7]" aria-hidden="true" />
                    ) : (
                      <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                )}
              </div>
              {activeTab?.isLoading && (
                <div className="pointer-events-none absolute right-1 bottom-0 left-1 h-[2px] overflow-hidden rounded-full bg-white/[0.05]">
                  <div className="h-full w-1/2 animate-pulse rounded-full bg-[#4F8EF7]" />
                </div>
              )}
            </form>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => setFocusMode(true)}
                title="集中モード（ツールバーを隠す）"
                aria-label="集中モード"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#B5BCC9] transition-colors hover:bg-white/[0.07] hover:text-white"
              >
                <Maximize2 className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                title="接続とブラウザ設定"
                aria-label="設定"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#B5BCC9] transition-colors hover:bg-white/[0.07] hover:text-white"
              >
                <Settings className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </header>
      )}

      {/* Main Viewport Area: Keep Scramjet iframes mounted so Spotify/Discord persist */}
      <main className="relative min-h-0 flex-1 bg-[#0D0F12]">
        {/* Focus Mode floating restore trigger */}
        {focusMode && (
          <button
            type="button"
            onClick={() => setFocusMode(false)}
            title="ツールバーを表示 (Esc)"
            aria-label="ツールバーを表示"
            className="fixed top-3 right-3 z-40 inline-flex items-center gap-1.5 rounded-lg border border-white/[0.15] bg-[#12151B]/90 px-3 py-1.5 text-xs font-medium text-[#F0F2F5] backdrop-blur-md transition-colors hover:bg-[#1A1E26]"
          >
            <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
            ツールバーを表示
          </button>
        )}

        {/* Active Start Page */}
        {!activeTab?.url && (
          <StartPage
            settings={settings}
            engineState={engineState}
            engineError={engineError}
            bookmarks={bookmarks}
            history={history}
            onNavigate={(url, serviceId) => void navigateTabToUrl(activeTab.id, url, serviceId)}
            onOpenNewTab={(url, serviceId) => openUrlInNewTab(url, serviceId)}
            onAddBookmark={handleAddBookmark}
            onRemoveBookmark={handleRemoveBookmark}
            onClearHistory={handleClearHistory}
            onRetryInit={() => void initEngine()}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}

        {/* Mounted Scramjet Frames */}
        {tabs.map((tab) => {
          if (!tab.hasFrame) return null;
          const isVisible = tab.id === activeTabId && Boolean(tab.url);
          return (
            <div
              key={tab.id}
              className={`absolute inset-0 h-full w-full bg-white ${
                isVisible ? 'block' : 'hidden'
              }`}
            >
              {tab.lastError ? (
                <div className="flex h-full w-full flex-col items-center justify-center bg-[#0D0F12] px-6 text-center">
                  <p className="font-display text-lg font-semibold text-[#F0F2F5]">
                    ページを読み込めませんでした
                  </p>
                  <p className="mt-2 max-w-md text-sm text-[#8F98A8]">{tab.lastError}</p>
                  <p className="mt-1 font-mono text-xs text-[#6B7484]">
                    {activeWispUrl}
                  </p>
                  <div className="mt-6 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void navigateTabToUrl(tab.id, tab.url, tab.serviceId)}
                      className="rounded-lg bg-[#4F8EF7] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#3B7CE8]"
                    >
                      再読み込み
                    </button>
                    <button
                      type="button"
                      onClick={() => setSettingsOpen(true)}
                      className="rounded-lg border border-white/[0.12] bg-white/[0.05] px-4 py-2 text-xs font-medium text-[#E5E7EB] transition-colors hover:bg-white/[0.1]"
                    >
                      Wisp 設定を開く
                    </button>
                  </div>
                </div>
              ) : null}
              <iframe
                ref={(el) => {
                  if (el) {
                    iframeRefs.current.set(tab.id, el);
                  } else {
                    iframeRefs.current.delete(tab.id);
                  }
                }}
                title={tab.title || 'Scramjet タブ'}
                className={`h-full w-full border-0 ${tab.lastError ? 'hidden' : 'block'}`}
                allow="autoplay; clipboard-read; clipboard-write; encrypted-media; fullscreen; microphone; camera; picture-in-picture"
              />
            </div>
          );
        })}

        {/* Transient bottom-right feedback toast */}
        {quickStatus && (
          <div
            role="status"
            className="pointer-events-none fixed right-5 bottom-5 z-40 rounded-lg border border-white/[0.12] bg-[#161A22] px-4 py-2.5 text-xs font-medium text-[#F0F2F5] shadow-xl"
          >
            {quickStatus}
          </div>
        )}
      </main>

      <SettingsDrawer
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onSaveSettings={handleSaveSettings}
        onClearCookies={handleClearCookies}
        onClearHistory={handleClearHistory}
      />
    </div>
  );
}
