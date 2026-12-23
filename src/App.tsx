import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import type { Frame } from '@mercuryworkshop/scramjet-controller';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  EyeOff,
  Globe,
  Home,
  LayoutGrid,
  Lock,
  Maximize2,
  Minimize2,
  Plus,
  RotateCcw,
  RotateCw,
  Settings,
  Shield,
  X,
} from 'lucide-react';
import {
  CLOAK_PRESETS,
  DEFAULT_PINNED_IDS,
  DEFAULT_SETTINGS,
  FEATURED_SERVICES,
  SEARCH_ENGINES,
  buildConnectionCandidates,
  getDisplayHost,
  getHostnameKey,
  getTitleFromUrl,
  inferServiceIdFromUrl,
  resolveActiveWispUrl,
  resolveInputToUrl,
  validateExternalHttpUrl,
} from './constants/services';
import { scramjetManager } from './lib/scramjetClient';
import { ScramjetMark, ServiceBrandIcon } from './components/BrandIcons';
import { AppsPage } from './components/AppsPage';
import { CustomSiteModal } from './components/CustomSiteModal';
import { KaitoSplash } from './components/KaitoSplash';
import { MobileBottomBar } from './components/MobileBottomBar';
import { MobileTabSheet } from './components/MobileTabSheet';
import { OmniboxSuggestions, type OmniboxSuggestionItem } from './components/OmniboxSuggestions';
import { OfflineIndicator } from './components/PWAControls';
import { SettingsDrawer } from './components/SettingsDrawer';
import { StartPage } from './components/StartPage';
import type { ActiveService } from './kaito-service/KaitoServiceRoot';
import type {
  BackupPayload,
  BookmarkItem,
  BrowserSettings,
  BrowserTab,
  CloakPresetId,
  ClosedTabItem,
  CustomSiteItem,
  DesignThemeId,
  EngineState,
  HistoryItem,
  ServiceCategory,
  ServiceId,
  TransportKind,
} from './types/browser';

const KaitoServiceRoot = lazy(() => import('./kaito-service/KaitoServiceRoot'));

const STORAGE_KEYS = {
  settings: 'scramjet_hub_settings_v1',
  bookmarks: 'scramjet_hub_bookmarks_v1',
  history: 'scramjet_hub_history_v1',
  customSites: 'kaito_custom_sites_v1',
  sessionTabs: 'kaito_session_tabs_v1',
  closedTabs: 'kaito_closed_tabs_v1',
  lastCloak: 'kaito_last_cloak_v1',
};

interface SavedSession {
  tabs: Array<{
    id: string;
    title: string;
    url: string;
    serviceId?: ServiceId;
  }>;
  activeTabId: string;
}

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

function createInitialTab(isPrivate = false): BrowserTab {
  return {
    id: createId(),
    title: isPrivate ? '履歴なしタブ' : '新しいタブ',
    url: '',
    isLoading: false,
    hasFrame: false,
    isPrivate,
  };
}

function loadInitialTabs(settings: BrowserSettings): { tabs: BrowserTab[]; activeTabId: string } {
  if (settings.restoreTabsOnBoot) {
    const saved = loadJson<SavedSession | null>(STORAGE_KEYS.sessionTabs, null);
    if (saved && Array.isArray(saved.tabs) && saved.tabs.length > 0) {
      const validTabs: BrowserTab[] = [];
      for (const item of saved.tabs.slice(0, 20)) {
        if (!item || typeof item.id !== 'string') continue;
        if (item.url) {
          const safeUrl = validateExternalHttpUrl(item.url);
          if (!safeUrl) continue;
          validTabs.push({
            id: item.id,
            title: typeof item.title === 'string' && item.title ? item.title : getTitleFromUrl(safeUrl),
            url: safeUrl,
            serviceId: item.serviceId ?? inferServiceIdFromUrl(safeUrl),
            isLoading: false,
            hasFrame: true,
          });
        } else {
          validTabs.push({
            id: item.id,
            title: '新しいタブ',
            url: '',
            isLoading: false,
            hasFrame: false,
          });
        }
      }
      if (validTabs.length > 0) {
        const activeId = validTabs.some((t) => t.id === saved.activeTabId)
          ? saved.activeTabId
          : validTabs[0].id;
        return { tabs: validTabs, activeTabId: activeId };
      }
    }
  }
  const initial = createInitialTab();
  return { tabs: [initial], activeTabId: initial.id };
}

export default function App() {
  const [settings, setSettings] = useState<BrowserSettings>(() => {
    const saved = loadJson<Partial<BrowserSettings>>(STORAGE_KEYS.settings, {});
    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      hostTransports: saved.hostTransports ?? {},
      pinnedIds: Array.isArray(saved.pinnedIds) ? saved.pinnedIds : DEFAULT_PINNED_IDS,
    };
  });

  const initialSessionRef = useRef<{ tabs: BrowserTab[]; activeTabId: string } | null>(null);
  if (!initialSessionRef.current) {
    initialSessionRef.current = loadInitialTabs(settings);
  }

  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>(() =>
    loadJson<BookmarkItem[]>(STORAGE_KEYS.bookmarks, []),
  );
  const [history, setHistory] = useState<HistoryItem[]>(() =>
    loadJson<HistoryItem[]>(STORAGE_KEYS.history, []),
  );
  const [customSites, setCustomSites] = useState<CustomSiteItem[]>(() =>
    loadJson<CustomSiteItem[]>(STORAGE_KEYS.customSites, []),
  );
  const [closedTabs, setClosedTabs] = useState<ClosedTabItem[]>(() =>
    loadJson<ClosedTabItem[]>(STORAGE_KEYS.closedTabs, []),
  );

  const [tabs, setTabs] = useState<BrowserTab[]>(() => initialSessionRef.current!.tabs);
  const [activeTabId, setActiveTabId] = useState<string>(
    () => initialSessionRef.current!.activeTabId,
  );
  const [panelView, setPanelView] = useState<'browser' | 'apps' | 'kaito-service'>('browser');
  const [kaitoServiceMounted, setKaitoServiceMounted] = useState(false);
  const [kaitoServiceApp, setKaitoServiceApp] = useState<ActiveService>('kaito-tube');
  const [kaitoServiceSwitchKey, setKaitoServiceSwitchKey] = useState(0);

  const [omniboxValue, setOmniboxValue] = useState('');
  const [omniboxFocused, setOmniboxFocused] = useState(false);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState(-1);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mobileTabsOpen, setMobileTabsOpen] = useState(false);
  const [siteModalOpen, setSiteModalOpen] = useState(false);
  const [editingSite, setEditingSite] = useState<CustomSiteItem | null>(null);

  const [focusMode, setFocusMode] = useState(false);
  const [engineState, setEngineState] = useState<EngineState>('idle');
  const [engineError, setEngineError] = useState<string | null>(null);
  const [quickStatus, setQuickStatus] = useState<string | null>(null);
  const [dismissedNicoHint, setDismissedNicoHint] = useState(false);
  const [lastCloakPreset, setLastCloakPreset] = useState<CloakPresetId>(() => {
    const saved = loadJson<CloakPresetId>(STORAGE_KEYS.lastCloak, 'google');
    return saved && saved !== 'none' && CLOAK_PRESETS[saved] ? saved : 'google';
  });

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

  // Apply switchable design theme immediately to root html element
  useEffect(() => {
    document.documentElement.dataset.design = settings.designTheme ?? 'glass';
  }, [settings.designTheme]);

  // Apply cloak preset to document.title and favicon
  useEffect(() => {
    const preset = CLOAK_PRESETS[settings.cloakPreset] ?? CLOAK_PRESETS.none;
    document.title = preset.title;
    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = preset.icon;
    if (settings.cloakPreset !== 'none') {
      setLastCloakPreset(settings.cloakPreset);
      try {
        window.localStorage.setItem(STORAGE_KEYS.lastCloak, JSON.stringify(settings.cloakPreset));
      } catch {
        // Ignore
      }
    }
  }, [settings.cloakPreset]);

  // Persist user preferences, bookmarks, history, custom sites, session tabs, closed tabs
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
      // Ignore
    }
  }, [bookmarks]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(history));
    } catch {
      // Ignore
    }
  }, [history]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.customSites, JSON.stringify(customSites));
    } catch {
      // Ignore
    }
  }, [customSites]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.closedTabs, JSON.stringify(closedTabs.slice(0, 15)));
    } catch {
      // Ignore
    }
  }, [closedTabs]);

  useEffect(() => {
    if (!settings.restoreTabsOnBoot) {
      try {
        window.localStorage.removeItem(STORAGE_KEYS.sessionTabs);
      } catch {
        // Ignore
      }
      return;
    }
    // Exclude private tabs from session persistence
    const publicTabs = tabs.filter((t) => !t.isPrivate);
    if (publicTabs.length === 0) return;
    const payload: SavedSession = {
      tabs: publicTabs.slice(0, 20).map((t) => ({
        id: t.id,
        title: t.title,
        url: t.url,
        serviceId: t.serviceId,
      })),
      activeTabId: publicTabs.some((t) => t.id === activeTabId) ? activeTabId : publicTabs[0].id,
    };
    try {
      window.localStorage.setItem(STORAGE_KEYS.sessionTabs, JSON.stringify(payload));
    } catch {
      // Ignore
    }
  }, [tabs, activeTabId, settings.restoreTabsOnBoot]);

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
    }, 2800);
  }, []);

  const toggleCloak = useCallback(() => {
    setSettings((prev) => {
      const next: CloakPresetId = prev.cloakPreset === 'none' ? lastCloakPreset : 'none';
      showTransientNotice(
        next === 'none' ? '表示を kaito に戻しました。' : `偽装中: ${CLOAK_PRESETS[next].label}`,
      );
      return { ...prev, cloakPreset: next };
    });
  }, [lastCloakPreset, showTransientNotice]);

  const openKaitoService = useCallback((app: ActiveService) => {
    setKaitoServiceApp(app);
    setKaitoServiceMounted(true);
    setKaitoServiceSwitchKey((k) => k + 1);
    setPanelView('kaito-service');
  }, []);

  const closeKaitoService = useCallback(() => {
    setKaitoServiceMounted(false);
    setPanelView((curr) => (curr === 'kaito-service' ? 'browser' : curr));
  }, []);

  const recordHistory = useCallback((url: string, title?: string, isPrivate?: boolean) => {
    if (isPrivate) return;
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
      ].slice(0, 60);
    });
  }, []);

  const initEngine = useCallback(
    async (targetSettings: BrowserSettings = settings, targetUrl?: string) => {
      setEngineState('initializing');
      setEngineError(null);
      try {
        const candidates = buildConnectionCandidates(targetSettings, targetUrl);
        const result = await scramjetManager.ensureReadyWithFallback(candidates);
        setEngineState('ready');
        if (result.fellBack) {
          showTransientNotice(`自動切替で接続しました（${result.label}）`);
        }
        return result;
      } catch (err) {
        setEngineState('error');
        setEngineError(
          err instanceof Error
            ? err.message
            : 'Scramjet エンジンの初期化に失敗しました。設定を確認してください。',
        );
        return null;
      }
    },
    [settings, showTransientNotice],
  );

  // Boot Scramjet engine on mount
  useEffect(() => {
    void initEngine();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const navigateTabToUrl = useCallback(
    async (
      tabId: string,
      rawUrl: string,
      explicitServiceId?: ServiceId,
      overrideSettings?: BrowserSettings,
    ) => {
      const safeUrl = validateExternalHttpUrl(rawUrl);
      if (!safeUrl) {
        showTransientNotice('http:// または https:// のURLのみ開けます。');
        return;
      }

      const serviceId = explicitServiceId ?? inferServiceIdFromUrl(safeUrl);
      const nextTitle = getTitleFromUrl(safeUrl);
      const targetTab = tabs.find((t) => t.id === tabId);
      const isPrivate = Boolean(targetTab?.isPrivate);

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
      recordHistory(safeUrl, nextTitle, isPrivate);

      const usedSettings = overrideSettings ?? settings;
      const result = await initEngine(usedSettings, safeUrl);
      if (!result) {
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

      setTabs((prev) =>
        prev.map((tab) =>
          tab.id === tabId
            ? { ...tab, transportUsed: result.transport, wispUsed: result.wispUrl }
            : tab,
        ),
      );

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

      pendingUrlsRef.current.set(tabId, safeUrl);
    },
    [initEngine, recordHistory, settings, showTransientNotice, tabs],
  );

  const openUrlInNewTab = useCallback(
    (rawUrl: string, serviceId?: ServiceId, isPrivate = false) => {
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
          isPrivate,
          isLoading: true,
          hasFrame: true,
        },
      ]);
      setActiveTabId(newTabId);
      setPanelView('browser');
      void navigateTabToUrl(newTabId, safeUrl, inferred);
    },
    [navigateTabToUrl],
  );

  const createBlankTab = useCallback((isPrivate = false) => {
    const newTab = createInitialTab(isPrivate);
    setTabs((prev) => [...prev, newTab]);
    setActiveTabId(newTab.id);
    setPanelView('browser');
    if (isPrivate) {
      showTransientNotice('履歴なしタブを開きました。');
    }
    window.setTimeout(() => {
      omniboxInputRef.current?.focus();
    }, 30);
  }, [showTransientNotice]);

  const closeTab = useCallback(
    (tabId: string) => {
      const target = tabs.find((t) => t.id === tabId);
      if (target && target.url && !target.isPrivate) {
        setClosedTabs((prev) => [
          {
            id: createId(),
            title: target.title || getTitleFromUrl(target.url),
            url: target.url,
            serviceId: target.serviceId,
            closedAt: Date.now(),
          },
          ...prev,
        ].slice(0, 15));
      }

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
    [activeTabId, tabs],
  );

  const restoreClosedTab = useCallback(
    (closedId?: string) => {
      setClosedTabs((prev) => {
        if (prev.length === 0) return prev;
        const target = closedId ? prev.find((c) => c.id === closedId) : prev[0];
        if (!target) return prev;
        const remaining = prev.filter((c) => c.id !== target.id);
        window.setTimeout(() => {
          openUrlInNewTab(target.url, target.serviceId);
          showTransientNotice(`復元しました: ${target.title}`);
        }, 0);
        return remaining;
      });
    },
    [openUrlInNewTab, showTransientNotice],
  );

  const retryWithHostTransport = useCallback(
    async (tab: BrowserTab, transport: TransportKind) => {
      const hostKey = getHostnameKey(tab.url);
      const nextSettings: BrowserSettings = hostKey
        ? {
            ...settings,
            hostTransports: { ...settings.hostTransports, [hostKey]: transport },
          }
        : { ...settings, transport };
      setSettings(nextSettings);
      showTransientNotice(
        `${hostKey || 'このサイト'} を ${transport === 'epoxy' ? 'Epoxy' : 'libcurl'} に記憶して再接続します…`,
      );
      await navigateTabToUrl(tab.id, tab.url, tab.serviceId, nextSettings);
    },
    [navigateTabToUrl, settings, showTransientNotice],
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
              recordHistory(safeUrl, nextTitle, tab.isPrivate);
            },
            onOpenNewTab: (nextUrl) => {
              openUrlInNewTab(nextUrl, undefined, tab.isPrivate);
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

  const handleReload = useCallback(() => {
    if (!activeTab?.url) {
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
  }, [activeTab, initEngine, navigateTabToUrl]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (mobileTabsOpen) {
          setMobileTabsOpen(false);
          return;
        }
        if (siteModalOpen) {
          setSiteModalOpen(false);
          return;
        }
        if (settingsOpen) {
          setSettingsOpen(false);
          return;
        }
        if (focusMode) {
          setFocusMode(false);
          return;
        }
      }
      if (e.altKey && e.key.toLowerCase() === 'x') {
        e.preventDefault();
        toggleCloak();
        return;
      }
      if (e.metaKey || e.ctrlKey) {
        const key = e.key.toLowerCase();
        if (key === 'l') {
          e.preventDefault();
          omniboxInputRef.current?.focus();
          omniboxInputRef.current?.select();
        } else if (e.shiftKey && key === 't') {
          e.preventDefault();
          restoreClosedTab();
        } else if (e.shiftKey && key === 'n') {
          e.preventDefault();
          createBlankTab(true);
        } else if (key === 't') {
          e.preventDefault();
          createBlankTab(false);
        } else if (key === 'w') {
          e.preventDefault();
          if (panelView === 'kaito-service') {
            closeKaitoService();
          } else if (activeTab) {
            closeTab(activeTab.id);
          }
        } else if (key === 'r' && activeTab?.url) {
          e.preventDefault();
          handleReload();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTab,
    closeKaitoService,
    closeTab,
    createBlankTab,
    focusMode,
    handleReload,
    mobileTabsOpen,
    panelView,
    restoreClosedTab,
    settingsOpen,
    siteModalOpen,
    toggleCloak,
  ]);

  // Omnibox live suggestions
  const omniboxSuggestions = useMemo<OmniboxSuggestionItem[]>(() => {
    if (!omniboxFocused) return [];
    const q = omniboxValue.trim().toLowerCase();
    if (!q || /^https?:\/\//i.test(q) && q === (activeTab?.url ?? '').toLowerCase()) {
      return [];
    }
    const results: OmniboxSuggestionItem[] = [];
    const seen = new Set<string>();
    const add = (item: OmniboxSuggestionItem) => {
      if (seen.has(item.url) && item.kind !== 'search') return;
      seen.add(item.url);
      results.push(item);
    };

    for (const s of FEATURED_SERVICES) {
      if (
        s.name.toLowerCase().includes(q) ||
        (s.altName && s.altName.toLowerCase().includes(q)) ||
        s.displayHost.toLowerCase().includes(q)
      ) {
        add({
          id: `os-svc-${s.id}`,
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
        add({
          id: `os-cs-${c.id}`,
          kind: 'custom',
          title: c.name,
          subtitle: getDisplayHost(c.url),
          url: c.url,
        });
      }
    }
    for (const b of bookmarks) {
      if (b.title.toLowerCase().includes(q) || b.url.toLowerCase().includes(q)) {
        add({
          id: `os-bm-${b.id}`,
          kind: 'bookmark',
          title: b.title,
          subtitle: getDisplayHost(b.url),
          url: b.url,
        });
      }
    }
    for (const h of history) {
      if (h.title.toLowerCase().includes(q) || h.url.toLowerCase().includes(q)) {
        add({
          id: `os-hi-${h.id}`,
          kind: 'history',
          title: h.title,
          subtitle: getDisplayHost(h.url),
          url: h.url,
        });
      }
    }
    const resolved = resolveInputToUrl(omniboxValue, settings.searchEngine);
    if (resolved) {
      results.push({
        id: 'os-search',
        kind: 'search',
        title: omniboxValue.trim(),
        subtitle: `${SEARCH_ENGINES[settings.searchEngine].label} で検索 / URLを開く`,
        url: resolved,
      });
    }
    return results.slice(0, 7);
  }, [activeTab?.url, bookmarks, customSites, history, omniboxFocused, omniboxValue, settings.searchEngine]);

  const handleSelectOmniboxSuggestion = (item: OmniboxSuggestionItem) => {
    setOmniboxFocused(false);
    setActiveSuggestionIdx(-1);
    omniboxInputRef.current?.blur();
    setPanelView('browser');
    void navigateTabToUrl(activeTab.id, item.url, item.serviceId);
  };

  const handleOmniboxSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (activeSuggestionIdx >= 0 && omniboxSuggestions[activeSuggestionIdx]) {
      handleSelectOmniboxSuggestion(omniboxSuggestions[activeSuggestionIdx]);
      return;
    }
    const resolved = resolveInputToUrl(omniboxValue, settings.searchEngine);
    if (!resolved) {
      showTransientNotice('有効なURLまたは検索キーワードを入力してください。');
      return;
    }
    setOmniboxFocused(false);
    setActiveSuggestionIdx(-1);
    omniboxInputRef.current?.blur();
    setPanelView('browser');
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

  const handleGoHome = () => {
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? {
              ...t,
              url: '',
              title: t.isPrivate ? '履歴なしタブ' : '新しいタブ',
              serviceId: undefined,
              isLoading: false,
              lastError: null,
            }
          : t,
      ),
    );
    setPanelView('browser');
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
    const transportChanged =
      next.wispMode !== settings.wispMode ||
      next.customWispUrl !== settings.customWispUrl ||
      next.transport !== settings.transport;
    if (engineState === 'ready') {
      const nextWisp = buildConnectionCandidates(next)[0]?.wispUrl ?? resolveActiveWispUrl(next);
      await scramjetManager.switchTransport(next.transport, nextWisp);
    } else {
      await initEngine(next);
    }
    showTransientNotice(`接続先を更新しました（${next.transport === 'epoxy' ? 'Epoxy' : 'libcurl'}）`);
    if (transportChanged && activeTab?.url) {
      window.setTimeout(() => {
        void navigateTabToUrl(activeTab.id, activeTab.url, activeTab.serviceId, next);
      }, 100);
    }
  };

  const handleTogglePinId = (id: string) => {
    setSettings((prev) => {
      const exists = prev.pinnedIds.includes(id);
      const nextIds = exists
        ? prev.pinnedIds.filter((x) => x !== id)
        : [...prev.pinnedIds, id];
      return { ...prev, pinnedIds: nextIds };
    });
  };

  const handleSaveCustomSite = (input: {
    id?: string;
    name: string;
    url: string;
    description: string;
    category: ServiceCategory;
    pinned: boolean;
  }) => {
    if (input.id) {
      setCustomSites((prev) =>
        prev.map((s) => (s.id === input.id ? { ...s, ...input } : s)),
      );
      showTransientNotice('カスタムサイトを更新しました。');
    } else {
      const created: CustomSiteItem = {
        id: createId(),
        name: input.name,
        url: input.url,
        description: input.description,
        category: input.category,
        pinned: input.pinned,
        createdAt: Date.now(),
      };
      setCustomSites((prev) => [...prev, created]);
      showTransientNotice('カスタムサイトを追加しました。');
    }
  };

  const handleDeleteCustomSite = (id: string) => {
    setCustomSites((prev) => prev.filter((s) => s.id !== id));
    showTransientNotice('カスタムサイトを削除しました。');
  };

  const handleMoveCustomSite = (id: string, dir: -1 | 1) => {
    setCustomSites((prev) => {
      const idx = prev.findIndex((s) => s.id === id);
      if (idx < 0) return prev;
      const nextIdx = idx + dir;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  };

  const handleExportBackup = () => {
    const payload: BackupPayload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      settings,
      bookmarks,
      customSites,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kaito-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showTransientNotice('バックアップを書き出しました。');
  };

  const handleImportBackup = (payload: BackupPayload) => {
    setSettings(payload.settings);
    setBookmarks(payload.bookmarks);
    setCustomSites(payload.customSites);
    showTransientNotice('バックアップを読み込みました。');
  };

  const handleRemoveHostTransport = (host: string) => {
    setSettings((prev) => {
      const next = { ...prev.hostTransports };
      delete next[host];
      return { ...prev, hostTransports: next };
    });
  };

  const pinnedBuiltIn = useMemo(
    () => FEATURED_SERVICES.filter((s) => settings.pinnedIds.includes(s.id)),
    [settings.pinnedIds],
  );
  const pinnedCustom = useMemo(
    () => customSites.filter((c) => c.pinned),
    [customSites],
  );

  const handleChangeDesignTheme = useCallback((theme: DesignThemeId) => {
    setSettings((prev) => ({ ...prev, designTheme: theme }));
  }, []);

  return (
    <div className="kaito-ambient flex h-[100dvh] w-screen flex-col overflow-hidden text-[#F1F5F9]">
      {/* Browser Chrome (hidden in Focus mode) */}
      {!focusMode && (
        <header className="kaito-chrome shrink-0 border-b">
          {/* Row 1: Tab Strip */}
          <div className="flex h-10 items-end gap-1 overflow-x-auto px-2.5 pt-1.5 scram-scroll">
            <div className="mr-2 flex h-8 shrink-0 items-center gap-1.5 px-1.5 text-white">
              <ScramjetMark className="h-4 w-4 text-[#3B82F6]" />
              <span className="font-display text-xs font-semibold tracking-tight whitespace-nowrap">
                kaito
              </span>
            </div>

            <div className="flex min-w-0 flex-1 items-end gap-1">
              {tabs.map((tab) => {
                const isActive = panelView === 'browser' && tab.id === activeTabId;
                return (
                  <div
                    key={tab.id}
                    role="tab"
                    aria-selected={isActive}
                    tabIndex={0}
                    onClick={() => {
                      setActiveTabId(tab.id);
                      setPanelView('browser');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setActiveTabId(tab.id);
                        setPanelView('browser');
                      }
                    }}
                    className={`group flex h-8 max-w-[210px] min-w-[116px] shrink-0 cursor-pointer items-center gap-2 rounded-t-xl px-3 text-xs transition-colors ${
                      isActive
                        ? 'kaito-tab-active text-white'
                        : 'text-[#94A3B8] hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {tab.isPrivate ? (
                      <EyeOff className="h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
                    ) : tab.serviceId ? (
                      <span className="shrink-0 text-[#60A5FA]">
                        <ServiceBrandIcon id={tab.serviceId} className="h-3.5 w-3.5" />
                      </span>
                    ) : (
                      <Home className="h-3.5 w-3.5 shrink-0 text-[#60A5FA]" aria-hidden="true" />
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
                      className="shrink-0 rounded p-0.5 text-[#64748B] opacity-75 transition-colors hover:bg-[#2563EB]/25 hover:text-white hover:opacity-100"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}

              {kaitoServiceMounted && (
                <div
                  role="tab"
                  aria-selected={panelView === 'kaito-service'}
                  tabIndex={0}
                  onClick={() => setPanelView('kaito-service')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setPanelView('kaito-service');
                    }
                  }}
                  className={`group flex h-8 max-w-[180px] min-w-[116px] shrink-0 cursor-pointer items-center gap-2 rounded-t-xl px-3 text-xs transition-colors ${
                    panelView === 'kaito-service'
                      ? 'kaito-tab-active text-white'
                      : 'text-[#94A3B8] hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <ScramjetMark className="h-3.5 w-3.5 shrink-0 text-[#60A5FA]" />
                  <span className="min-w-0 flex-1 truncate whitespace-nowrap font-medium">
                    海斗サービス
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      closeKaitoService();
                    }}
                    aria-label="海斗サービスタブを閉じる"
                    className="shrink-0 rounded p-0.5 text-[#64748B] opacity-75 transition-colors hover:bg-[#2563EB]/25 hover:text-white hover:opacity-100"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => createBlankTab(false)}
                title="新しいタブ (Ctrl/Cmd + T)"
                aria-label="新しいタブを開く"
                className="mb-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#94A3B8] transition-colors hover:bg-[#2563EB]/20 hover:text-white"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>

              {closedTabs.length > 0 && (
                <button
                  type="button"
                  onClick={() => restoreClosedTab()}
                  title="閉じたタブを復元 (Ctrl/Cmd + Shift + T)"
                  aria-label="閉じたタブを復元"
                  className="mb-0.5 hidden h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#60A5FA] transition-colors hover:bg-[#2563EB]/20 hover:text-white sm:flex"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            {/* Pinned quick launcher icons */}
            {(pinnedBuiltIn.length > 0 || pinnedCustom.length > 0) && (
              <div className="mb-0.5 hidden shrink-0 items-center gap-0.5 border-l border-blue-500/20 pl-2 md:flex">
                {pinnedBuiltIn.slice(0, 8).map((service) => (
                  <button
                    key={service.id}
                    type="button"
                    title={`${service.name} を新しいタブで開く`}
                    aria-label={`${service.name} を新しいタブで開く`}
                    onClick={() => openUrlInNewTab(service.url, service.id)}
                    className="flex h-7 w-7 items-center justify-center rounded-md text-[#94A3B8] transition-colors hover:bg-[#2563EB]/20 hover:text-[#60A5FA]"
                  >
                    <ServiceBrandIcon id={service.id} className="h-3.5 w-3.5" />
                  </button>
                ))}
                {pinnedCustom.slice(0, 4).map((site) => (
                  <button
                    key={site.id}
                    type="button"
                    title={`${site.name} を新しいタブで開く`}
                    aria-label={`${site.name} を新しいタブで開く`}
                    onClick={() => openUrlInNewTab(site.url)}
                    className="flex h-7 w-7 items-center justify-center rounded-md text-[#94A3B8] transition-colors hover:bg-[#2563EB]/20 hover:text-[#60A5FA]"
                  >
                    <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Row 2: Navigation & Omnibox */}
          <div className="flex h-12 items-center gap-1.5 border-t border-white/10 px-2 sm:gap-2 sm:px-2.5">
            <div className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                onClick={handleBack}
                disabled={!activeTab?.url}
                title="戻る"
                aria-label="戻る"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-[#94A3B8] transition-colors hover:bg-[#2563EB]/20 hover:text-white disabled:opacity-35 disabled:hover:bg-transparent sm:h-8 sm:w-8"
              >
                <ArrowLeft className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleForward}
                disabled={!activeTab?.url}
                title="進む"
                aria-label="進む"
                className="hidden h-8 w-8 items-center justify-center rounded-lg text-[#94A3B8] transition-colors hover:bg-[#2563EB]/20 hover:text-white disabled:opacity-35 disabled:hover:bg-transparent sm:flex"
              >
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleReload}
                title="再読み込み (Ctrl/Cmd + R)"
                aria-label="再読み込み"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-[#94A3B8] transition-colors hover:bg-[#2563EB]/20 hover:text-white sm:h-8 sm:w-8"
              >
                <RotateCw
                  className={`h-3.5 w-3.5 ${activeTab?.isLoading ? 'animate-spin text-[#3B82F6]' : ''}`}
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                onClick={handleGoHome}
                title="スタートページへ"
                aria-label="スタートページへ"
                className="hidden h-8 w-8 items-center justify-center rounded-lg text-[#94A3B8] transition-colors hover:bg-[#2563EB]/20 hover:text-white sm:flex"
              >
                <Home className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleOmniboxSubmit} className="relative min-w-0 flex-1">
              <div
                className={`kaito-input flex h-8 items-center gap-1.5 rounded-xl px-2.5 sm:gap-2 sm:px-3 ${
                  activeTab?.isPrivate ? '!border-sky-400/50' : ''
                }`}
              >
                {activeTab?.isPrivate ? (
                  <EyeOff className="h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
                ) : (
                  <Lock className="hidden h-3.5 w-3.5 shrink-0 text-[#60A5FA] sm:block" aria-hidden="true" />
                )}
                <input
                  ref={omniboxInputRef}
                  type="text"
                  value={omniboxValue}
                  onChange={(e) => {
                    setOmniboxValue(e.target.value);
                    setActiveSuggestionIdx(-1);
                  }}
                  onFocus={(e) => {
                    setOmniboxFocused(true);
                    e.currentTarget.select();
                  }}
                  onBlur={() => {
                    window.setTimeout(() => {
                      setOmniboxFocused(false);
                      setActiveSuggestionIdx(-1);
                    }, 120);
                  }}
                  onKeyDown={(e) => {
                    if (omniboxSuggestions.length === 0) return;
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setActiveSuggestionIdx((i) => (i + 1) % omniboxSuggestions.length);
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setActiveSuggestionIdx((i) =>
                        i <= 0 ? omniboxSuggestions.length - 1 : i - 1,
                      );
                    } else if (e.key === 'Escape') {
                      setOmniboxFocused(false);
                      omniboxInputRef.current?.blur();
                    }
                  }}
                  placeholder={activeTab?.isPrivate ? '履歴なしモード' : 'URL・検索'}
                  aria-label="アドレスバー"
                  className="w-full min-w-0 bg-transparent font-mono text-xs text-white placeholder-[#64748B] focus:outline-none"
                />
                {activeTab?.url && (
                  <button
                    type="button"
                    onClick={handleToggleBookmark}
                    title={isCurrentBookmarked ? 'ブックマークを解除' : 'ブックマークに追加'}
                    aria-label={isCurrentBookmarked ? 'ブックマークを解除' : 'ブックマークに追加'}
                    className="shrink-0 rounded p-1 text-[#94A3B8] transition-colors hover:bg-[#2563EB]/20 hover:text-white"
                  >
                    {isCurrentBookmarked ? (
                      <BookmarkCheck className="h-3.5 w-3.5 text-[#3B82F6]" aria-hidden="true" />
                    ) : (
                      <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                )}
              </div>
              {omniboxFocused && omniboxSuggestions.length > 0 && (
                <OmniboxSuggestions
                  items={omniboxSuggestions}
                  activeIndex={activeSuggestionIdx}
                  onSelect={handleSelectOmniboxSuggestion}
                  onHover={setActiveSuggestionIdx}
                />
              )}
              {activeTab?.isLoading && (
                <div className="pointer-events-none absolute right-1 bottom-0 left-1 h-[2px] overflow-hidden rounded-full bg-blue-500/15">
                  <div className="h-full w-1/2 animate-pulse rounded-full bg-[#3B82F6]" />
                </div>
              )}
            </form>

            <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
              <button
                type="button"
                onClick={toggleCloak}
                title="画面カモフラージュ切替 (Alt + X)"
                aria-label="画面カモフラージュ切替"
                className={`flex h-7 w-7 items-center justify-center rounded-xl transition-colors sm:h-8 sm:w-8 ${
                  settings.cloakPreset !== 'none'
                    ? 'kaito-btn-primary'
                    : 'kaito-btn text-[#CBD5E1] hover:text-white'
                }`}
              >
                <Shield className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => createBlankTab(true)}
                title="履歴なしタブ (Ctrl/Cmd + Shift + N)"
                aria-label="履歴なしタブを開く"
                className="kaito-btn hidden h-8 w-8 items-center justify-center rounded-xl text-[#CBD5E1] hover:text-sky-200 sm:flex"
              >
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setPanelView((v) => (v === 'apps' ? 'browser' : 'apps'))}
                title={`アプリ一覧（全${FEATURED_SERVICES.length + customSites.length}サービス）`}
                aria-label="アプリ"
                className={`inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-xl px-2 text-xs font-medium transition-colors sm:h-8 sm:px-2.5 ${
                  panelView === 'apps'
                    ? 'kaito-btn-primary'
                    : 'kaito-btn text-[#93C5FD] hover:text-white'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">アプリ</span>
              </button>
              <button
                type="button"
                onClick={() => setFocusMode(true)}
                title="集中モード（ツールバーを隠す）"
                aria-label="集中モード"
                className="kaito-btn hidden h-8 w-8 items-center justify-center rounded-xl text-[#CBD5E1] hover:text-white sm:flex"
              >
                <Maximize2 className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                title="接続とブラウザ設定"
                aria-label="設定"
                className="kaito-btn hidden h-8 w-8 items-center justify-center rounded-xl text-[#CBD5E1] hover:text-white sm:flex"
              >
                <Settings className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </header>
      )}

      {/* Main Viewport Area: Keep Scramjet iframes & 海斗サービス mounted */}
      <main className="relative min-h-0 flex-1 bg-[#05070A]">
        {focusMode && (
          <button
            type="button"
            onClick={() => setFocusMode(false)}
            title="ツールバーを表示 (Esc)"
            aria-label="ツールバーを表示"
            className="kaito-btn fixed top-3 right-3 z-40 inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-white"
          >
            <Minimize2 className="h-3.5 w-3.5 text-[#60A5FA]" aria-hidden="true" />
            ツールバーを表示
          </button>
        )}

        {panelView === 'apps' && (
          <AppsPage
            customSites={customSites}
            onBack={() => setPanelView('browser')}
            onOpenService={(url, serviceId) => {
              setPanelView('browser');
              void navigateTabToUrl(activeTab.id, url, serviceId);
            }}
            onOpenServiceNewTab={(url, serviceId) => {
              setPanelView('browser');
              openUrlInNewTab(url, serviceId);
            }}
            onLaunchKaitoService={openKaitoService}
            onAddCustomSite={() => {
              setEditingSite(null);
              setSiteModalOpen(true);
            }}
            onEditCustomSite={(site) => {
              setEditingSite(site);
              setSiteModalOpen(true);
            }}
            onDeleteCustomSite={handleDeleteCustomSite}
          />
        )}

        {/* Region-block fallback hint specifically for Niconico */}
        {panelView === 'browser' &&
          activeTab?.serviceId === 'niconico' &&
          Boolean(activeTab?.url) &&
          !dismissedNicoHint && (
            <div className="absolute right-3 bottom-3 left-3 z-30 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-500/35 bg-[#070B12]/95 px-3.5 py-2.5 text-xs text-white shadow-xl backdrop-blur-md sm:left-auto sm:max-w-md">
              <span className="min-w-0 flex-1 text-[#CBD5E1]">
                海外判定で制限される場合は、内蔵の海斗ニコから視聴できます。
              </span>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => openKaitoService('kaito-nico')}
                  className="whitespace-nowrap rounded-lg bg-[#2563EB] px-3 py-1.5 font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
                >
                  海斗ニコを開く
                </button>
                <button
                  type="button"
                  onClick={() => setDismissedNicoHint(true)}
                  aria-label="案内を閉じる"
                  className="rounded-md p-1 text-[#94A3B8] hover:bg-blue-500/20 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

        {panelView === 'browser' && !activeTab?.url && (
          <StartPage
            settings={settings}
            engineState={engineState}
            engineError={engineError}
            bookmarks={bookmarks}
            history={history}
            customSites={customSites}
            closedTabs={closedTabs}
            isPrivateTab={activeTab?.isPrivate}
            onNavigate={(url, serviceId) => void navigateTabToUrl(activeTab.id, url, serviceId)}
            onOpenNewTab={(url, serviceId) => openUrlInNewTab(url, serviceId, activeTab?.isPrivate)}
            onOpenPrivateTab={() => createBlankTab(true)}
            onRestoreClosedTab={() => restoreClosedTab()}
            onAddBookmark={handleAddBookmark}
            onRemoveBookmark={handleRemoveBookmark}
            onClearHistory={handleClearHistory}
            onRetryInit={() => void initEngine()}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenApps={() => setPanelView('apps')}
            onOpenKaitoService={() => {
              if (kaitoServiceMounted) {
                setPanelView('kaito-service');
              } else {
                openKaitoService('kaito-tube');
              }
            }}
            onAddCustomSite={() => {
              setEditingSite(null);
              setSiteModalOpen(true);
            }}
            onEditCustomSite={(site) => {
              setEditingSite(site);
              setSiteModalOpen(true);
            }}
            onDeleteCustomSite={handleDeleteCustomSite}
            onMoveCustomSite={handleMoveCustomSite}
            onTogglePinId={handleTogglePinId}
          />
        )}

        {/* Mounted Scramjet Frames */}
        {tabs.map((tab) => {
          if (!tab.hasFrame) return null;
          const isVisible = panelView === 'browser' && tab.id === activeTabId && Boolean(tab.url);
          return (
            <div
              key={tab.id}
              className={`absolute inset-0 h-full w-full bg-white ${
                isVisible ? 'block' : 'hidden'
              }`}
            >
              {tab.lastError ? (
                <div className="flex h-full w-full flex-col items-center justify-center bg-[#05070A] px-6 text-center">
                  <p className="font-display text-lg font-semibold text-white">
                    ページを読み込めませんでした
                  </p>
                  <p className="mt-2 max-w-md text-sm text-[#94A3B8]">{tab.lastError}</p>
                  <p className="mt-1 font-mono text-xs text-[#60A5FA]/70">
                    {tab.wispUsed ?? activeWispUrl}
                  </p>
                  <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => void navigateTabToUrl(tab.id, tab.url, tab.serviceId)}
                      className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
                    >
                      再読み込み
                    </button>
                    <button
                      type="button"
                      onClick={() => void retryWithHostTransport(tab, 'epoxy')}
                      className="rounded-lg border border-blue-500/30 bg-[#0B1220] px-3.5 py-2 text-xs font-medium text-[#60A5FA] transition-colors hover:bg-[#2563EB]/20 hover:text-white"
                    >
                      Epoxy で試す
                    </button>
                    <button
                      type="button"
                      onClick={() => void retryWithHostTransport(tab, 'libcurl')}
                      className="rounded-lg border border-blue-500/30 bg-[#0B1220] px-3.5 py-2 text-xs font-medium text-[#60A5FA] transition-colors hover:bg-[#2563EB]/20 hover:text-white"
                    >
                      libcurl で試す
                    </button>
                    <button
                      type="button"
                      onClick={() => setSettingsOpen(true)}
                      className="rounded-lg border border-blue-500/30 bg-[#0B1220] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#2563EB]/20"
                    >
                      接続設定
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
                title={tab.title || 'kaito タブ'}
                className={`h-full w-full border-0 ${tab.lastError ? 'hidden' : 'block'}`}
                allow="autoplay; clipboard-read; clipboard-write; encrypted-media; fullscreen; microphone; camera; picture-in-picture"
              />
            </div>
          );
        })}

        {/* Persistent 海斗サービス pane inside main */}
        {kaitoServiceMounted && (
          <div
            className={`absolute inset-0 h-full w-full overflow-y-auto overflow-x-hidden bg-[#0f141b] ${
              panelView === 'kaito-service' ? 'block' : 'hidden'
            }`}
          >
            <Suspense
              fallback={
                <div className="flex h-full w-full items-center justify-center bg-[#05070A] text-sm text-[#60A5FA]">
                  海斗サービスを読み込み中…
                </div>
              }
            >
              <KaitoServiceRoot
                key={kaitoServiceSwitchKey}
                initialApp={kaitoServiceApp}
              />
            </Suspense>
          </div>
        )}

        {quickStatus && (
          <div
            role="status"
            className="pointer-events-none fixed right-3 bottom-16 z-40 rounded-lg border border-blue-500/30 bg-[#0A101D] px-4 py-2.5 text-xs font-medium text-white shadow-xl md:right-5 md:bottom-5"
          >
            {quickStatus}
          </div>
        )}
      </main>

      {!focusMode && (
        <MobileBottomBar
          canGoBack={Boolean(activeTab?.url)}
          tabCount={tabs.length + (kaitoServiceMounted ? 1 : 0)}
          appsActive={panelView === 'apps'}
          onBack={handleBack}
          onHome={handleGoHome}
          onToggleApps={() => setPanelView((v) => (v === 'apps' ? 'browser' : 'apps'))}
          onOpenTabs={() => setMobileTabsOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}

      <MobileTabSheet
        open={mobileTabsOpen}
        tabs={tabs}
        activeTabId={activeTabId}
        panelView={panelView}
        kaitoServiceMounted={kaitoServiceMounted}
        closedTabs={closedTabs}
        cloaked={settings.cloakPreset !== 'none'}
        onClose={() => setMobileTabsOpen(false)}
        onSelectTab={(id) => {
          setActiveTabId(id);
          setPanelView('browser');
        }}
        onCloseTab={closeTab}
        onSelectKaitoService={() => setPanelView('kaito-service')}
        onCloseKaitoService={closeKaitoService}
        onNewTab={createBlankTab}
        onRestoreClosedTab={restoreClosedTab}
        onToggleCloak={toggleCloak}
      />

      <CustomSiteModal
        open={siteModalOpen}
        editingSite={editingSite}
        searchEngine={settings.searchEngine}
        onClose={() => setSiteModalOpen(false)}
        onSave={handleSaveCustomSite}
      />

      <SettingsDrawer
        open={settingsOpen}
        settings={settings}
        closedTabsCount={closedTabs.length}
        onClose={() => setSettingsOpen(false)}
        onSaveSettings={handleSaveSettings}
        onClearCookies={handleClearCookies}
        onClearHistory={handleClearHistory}
        onRestoreClosedTab={() => restoreClosedTab()}
        onExportBackup={handleExportBackup}
        onImportBackup={handleImportBackup}
        onRemoveHostTransport={handleRemoveHostTransport}
        onChangeDesignTheme={handleChangeDesignTheme}
      />

      <OfflineIndicator />
      <KaitoSplash disabled={settings.cloakPreset !== 'none'} />
    </div>
  );
}
