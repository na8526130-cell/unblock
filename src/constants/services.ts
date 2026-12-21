import type { BrowserSettings, SearchEngineId, ServicePreset } from '../types/browser';

export const PUBLIC_WISP_URL = 'wss://wisp.mercurywork.shop/';

export const FEATURED_SERVICES: ServicePreset[] = [
  {
    id: 'twitter',
    name: 'X',
    altName: 'Twitter',
    url: 'https://x.com',
    displayHost: 'x.com',
    description: 'タイムライン・投稿・トレンド',
    accentHex: '#E5E7EB',
    hoverBg: 'hover:bg-[#E5E7EB]/[0.06] hover:border-[#E5E7EB]/25',
    tips: 'ログイン・投稿・動画再生に対応',
  },
  {
    id: 'instagram',
    name: 'Instagram',
    url: 'https://www.instagram.com',
    displayHost: 'instagram.com',
    description: '写真・リール・ストーリーズ',
    accentHex: '#E1306C',
    hoverBg: 'hover:bg-[#E1306C]/[0.07] hover:border-[#E1306C]/30',
    tips: 'フィード・リール・DMに対応',
  },
  {
    id: 'youtube',
    name: 'YouTube',
    url: 'https://www.youtube.com',
    displayHost: 'youtube.com',
    description: '動画・ライブ配信・音楽',
    accentHex: '#FF0033',
    hoverBg: 'hover:bg-[#FF0033]/[0.07] hover:border-[#FF0033]/30',
    tips: '動画検索・再生・チャンネル登録に対応',
  },
  {
    id: 'spotify',
    name: 'Spotify',
    url: 'https://open.spotify.com',
    displayHost: 'open.spotify.com',
    description: '音楽・ポッドキャスト・プレイリスト',
    accentHex: '#1DB954',
    hoverBg: 'hover:bg-[#1DB954]/[0.07] hover:border-[#1DB954]/30',
    tips: 'タブを切り替えても再生を維持',
  },
  {
    id: 'discord',
    name: 'Discord',
    url: 'https://discord.com/app',
    displayHost: 'discord.com/app',
    description: 'チャット・サーバー・DM',
    accentHex: '#5865F2',
    hoverBg: 'hover:bg-[#5865F2]/[0.08] hover:border-[#5865F2]/35',
    tips: 'Web版クライアントをそのまま起動',
  },
];

export const SEARCH_ENGINES: Record<
  SearchEngineId,
  { label: string; buildUrl: (query: string) => string }
> = {
  duckduckgo: {
    label: 'DuckDuckGo',
    buildUrl: (q) => `https://duckduckgo.com/?q=${encodeURIComponent(q)}`,
  },
  google: {
    label: 'Google',
    buildUrl: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`,
  },
  startpage: {
    label: 'Startpage',
    buildUrl: (q) => `https://www.startpage.com/sp/search?query=${encodeURIComponent(q)}`,
  },
};

export const DEFAULT_SETTINGS: BrowserSettings = {
  wispMode: 'builtin',
  customWispUrl: '',
  transport: 'epoxy',
  searchEngine: 'duckduckgo',
  openLinksInNewTab: true,
};

export function getBuiltinWispUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/wisp/`;
}

export function normalizeWispUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') {
      return null;
    }
    if (!parsed.pathname.endsWith('/')) {
      parsed.pathname = `${parsed.pathname}/`;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function resolveActiveWispUrl(settings: BrowserSettings): string {
  if (settings.wispMode === 'public') {
    return PUBLIC_WISP_URL;
  }
  if (settings.wispMode === 'custom') {
    return normalizeWispUrl(settings.customWispUrl) ?? getBuiltinWispUrl();
  }
  return getBuiltinWispUrl();
}

export function resolveInputToUrl(rawInput: string, searchEngine: SearchEngineId): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // Reject unsafe schemes immediately
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('file:')
  ) {
    return null;
  }

  // Match service shortcuts like "youtube", "twitter", "x", "discord", "spotify", "instagram"
  const aliasMap: Record<string, string> = {
    x: 'https://x.com',
    twitter: 'https://x.com',
    ig: 'https://www.instagram.com',
    instagram: 'https://www.instagram.com',
    yt: 'https://www.youtube.com',
    youtube: 'https://www.youtube.com',
    spotify: 'https://open.spotify.com',
    discord: 'https://discord.com/app',
  };
  if (aliasMap[lower]) {
    return aliasMap[lower];
  }

  // Explicit http(s) URL
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.toString();
      }
      return null;
    } catch {
      return null;
    }
  }

  // Looks like a domain name (no spaces, contains a dot, valid hostname shape)
  const hasSpaces = /\s/.test(trimmed);
  if (!hasSpaces && /^([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}([:/?#].*)?$/.test(trimmed)) {
    try {
      return new URL(`https://${trimmed}`).toString();
    } catch {
      return null;
    }
  }

  // Otherwise treat as search query
  return SEARCH_ENGINES[searchEngine].buildUrl(trimmed);
}

export function validateExternalHttpUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function getDisplayHost(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return rawUrl;
  }
}

export function inferServiceIdFromUrl(rawUrl: string): ServicePreset['id'] | undefined {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    if (host === 'x.com' || host.endsWith('.x.com') || host === 'twitter.com' || host.endsWith('.twitter.com')) {
      return 'twitter';
    }
    if (host === 'instagram.com' || host.endsWith('.instagram.com')) {
      return 'instagram';
    }
    if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be') {
      return 'youtube';
    }
    if (host === 'spotify.com' || host.endsWith('.spotify.com')) {
      return 'spotify';
    }
    if (host === 'discord.com' || host.endsWith('.discord.com')) {
      return 'discord';
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function getTitleFromUrl(rawUrl: string): string {
  const serviceId = inferServiceIdFromUrl(rawUrl);
  if (serviceId) {
    const preset = FEATURED_SERVICES.find((s) => s.id === serviceId);
    if (preset) return preset.altName ? `${preset.name} (${preset.altName})` : preset.name;
  }
  return getDisplayHost(rawUrl);
}
