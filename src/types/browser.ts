export type TransportKind = 'epoxy' | 'libcurl';

export type SearchEngineId = 'duckduckgo' | 'google' | 'startpage';

export type ServiceId = 'twitter' | 'instagram' | 'youtube' | 'spotify' | 'discord';

export interface ServicePreset {
  id: ServiceId;
  name: string;
  altName?: string;
  url: string;
  displayHost: string;
  description: string;
  accentHex: string;
  hoverBg: string;
  tips: string;
}

export interface BrowserTab {
  id: string;
  title: string;
  url: string; // empty string means Start Page
  isLoading: boolean;
  hasFrame: boolean;
  serviceId?: ServiceId;
  lastError?: string | null;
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
}

export type EngineState = 'idle' | 'initializing' | 'ready' | 'error';
