export type TransportKind = 'epoxy' | 'libcurl';

export type SearchEngineId = 'duckduckgo' | 'google' | 'startpage';

export type ServiceCategory = 'sns' | 'media' | 'info';

export type CloakPresetId = 'none' | 'google' | 'docs' | 'classroom' | 'wikipedia';

export type DesignThemeId = 'glass' | 'frost' | 'ocean' | 'solid';

export type ServiceId =
  | 'twitter'
  | 'instagram'
  | 'youtube'
  | 'spotify'
  | 'discord'
  | 'niconico'
  | 'soundcloud'
  | 'youtube_music'
  | 'wikipedia'
  | 'yahoo_news'
  | 'github'
  | 'tiktok'
  | 'mangarw'
  | 'chatwork'
  | 'poki'
  | 'movy';

export interface ServicePreset {
  id: ServiceId;
  category: ServiceCategory;
  name: string;
  altName?: string;
  url: string;
  displayHost: string;
  description: string;
  accentHex: string;
  hoverBg: string;
  tips: string;
  pinned?: boolean;
}

export interface CustomSiteItem {
  id: string;
  name: string;
  url: string;
  description: string;
  category: ServiceCategory;
  pinned: boolean;
  createdAt: number;
}

export interface BrowserTab {
  id: string;
  title: string;
  url: string; // empty string means Start Page
  isLoading: boolean;
  hasFrame: boolean;
  serviceId?: ServiceId;
  isPrivate?: boolean;
  transportUsed?: TransportKind;
  wispUsed?: string;
  lastError?: string | null;
}

export interface ClosedTabItem {
  id: string;
  title: string;
  url: string;
  serviceId?: ServiceId;
  isPrivate?: boolean;
  closedAt: number;
}

export interface BookmarkItem {
  id: string;
  title: string;
  url: string;
  createdAt: number;
}

export interface HistoryItem {
  id: string;
  title: string;
  url: string;
  visitedAt: number;
}

export interface BrowserSettings {
  wispMode: 'builtin' | 'public' | 'custom';
  customWispUrl: string;
  transport: TransportKind;
  searchEngine: SearchEngineId;
  openLinksInNewTab: boolean;
  autoFallback: boolean;
  hostTransports: Record<string, TransportKind>;
  pinnedIds: string[];
  cloakPreset: CloakPresetId;
  restoreTabsOnBoot: boolean;
  designTheme: DesignThemeId;
}

export interface ConnectionCandidate {
  transport: TransportKind;
  wispUrl: string;
  label: string;
}

export interface BackupPayload {
  version: 1;
  exportedAt: string;
  settings: BrowserSettings;
  bookmarks: BookmarkItem[];
  customSites: CustomSiteItem[];
}

export type EngineState = 'idle' | 'initializing' | 'ready' | 'error';
