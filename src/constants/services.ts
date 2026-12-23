import type {
  BackupPayload,
  BookmarkItem,
  BrowserSettings,
  CloakPresetId,
  ConnectionCandidate,
  CustomSiteItem,
  DesignThemeId,
  SearchEngineId,
  ServiceCategory,
  ServicePreset,
  TransportKind,
} from '../types/browser';

export const PUBLIC_WISP_URL = 'wss://wisp.mercurywork.shop/';

export const SERVICE_CATEGORIES: Array<{ id: 'all' | ServiceCategory; label: string }> = [
  { id: 'all', label: 'すべて' },
  { id: 'sns', label: 'SNS・チャット' },
  { id: 'media', label: '動画・音楽' },
  { id: 'info', label: '情報・漫画' },
];

export const FEATURED_SERVICES: ServicePreset[] = [
  {
    id: 'twitter',
    category: 'sns',
    name: 'X',
    altName: 'Twitter',
    url: 'https://x.com',
    displayHost: 'x.com',
    description: 'タイムライン・投稿・トレンド',
    accentHex: '#60A5FA',
    hoverBg: 'hover:bg-[#2563EB]/[0.12] hover:border-[#3B82F6]/45',
    tips: 'ログイン・投稿・動画再生に対応',
    pinned: true,
  },
  {
    id: 'instagram',
    category: 'sns',
    name: 'Instagram',
    url: 'https://www.instagram.com',
    displayHost: 'instagram.com',
    description: '写真・リール・ストーリーズ',
    accentHex: '#60A5FA',
    hoverBg: 'hover:bg-[#2563EB]/[0.12] hover:border-[#3B82F6]/45',
    tips: 'フィード・リール・DMに対応',
    pinned: true,
  },
  {
    id: 'youtube',
    category: 'media',
    name: 'YouTube',
    url: 'https://www.youtube.com',
    displayHost: 'youtube.com',
    description: '動画・ライブ配信・音楽',
    accentHex: '#60A5FA',
    hoverBg: 'hover:bg-[#2563EB]/[0.12] hover:border-[#3B82F6]/45',
    tips: '動画検索・再生・チャンネル登録に対応',
    pinned: true,
  },
  {
    id: 'spotify',
    category: 'media',
    name: 'Spotify',
    url: 'https://open.spotify.com',
    displayHost: 'open.spotify.com',
    description: '音楽・ポッドキャスト・プレイリスト',
    accentHex: '#60A5FA',
    hoverBg: 'hover:bg-[#2563EB]/[0.12] hover:border-[#3B82F6]/45',
    tips: 'タブを切り替えても再生を維持',
    pinned: true,
  },
  {
    id: 'discord',
    category: 'sns',
    name: 'Discord',
    url: 'https://discord.com/app',
    displayHost: 'discord.com/app',
    description: 'チャット・サーバー・DM',
    accentHex: '#60A5FA',
    hoverBg: 'hover:bg-[#2563EB]/[0.12] hover:border-[#3B82F6]/45',
    tips: 'Web版クライアントをそのまま起動',
    pinned: true,
  },
  {
    id: 'niconico',
    category: 'media',
    name: 'ニコニコ動画',
    url: 'https://www.nicovideo.jp',
    displayHost: 'nicovideo.jp',
    description: 'コメント付き動画・生放送',
    accentHex: '#60A5FA',
    hoverBg: 'hover:bg-[#2563EB]/[0.12] hover:border-[#3B82F6]/45',
    tips: '日本語ユーザー向け動画サイト',
  },
  {
    id: 'soundcloud',
    category: 'media',
    name: 'SoundCloud',
    url: 'https://soundcloud.com',
    displayHost: 'soundcloud.com',
    description: 'インディーズ音楽・ミックス',
    accentHex: '#60A5FA',
    hoverBg: 'hover:bg-[#2563EB]/[0.12] hover:border-[#3B82F6]/45',
    tips: 'DRMの制約が少なく再生が安定しやすい',
  },
  {
    id: 'youtube_music',
    category: 'media',
    name: 'YouTube Music',
    url: 'https://music.youtube.com',
    displayHost: 'music.youtube.com',
    description: '音楽専用UIで軽快に再生',
    accentHex: '#60A5FA',
    hoverBg: 'hover:bg-[#2563EB]/[0.12] hover:border-[#3B82F6]/45',
    tips: 'プレイリストやラジオ再生に便利',
  },
  {
    id: 'tiktok',
    category: 'sns',
    name: 'TikTok',
    url: 'https://www.tiktok.com',
    displayHost: 'tiktok.com',
    description: '縦動画・ショートSNS',
    accentHex: '#60A5FA',
    hoverBg: 'hover:bg-[#2563EB]/[0.12] hover:border-[#3B82F6]/45',
    tips: '環境やBot対策により制限される場合あり',
  },
  {
    id: 'wikipedia',
    category: 'info',
    name: 'Wikipedia',
    url: 'https://ja.wikipedia.org',
    displayHost: 'ja.wikipedia.org',
    description: '軽量で快適な百科事典',
    accentHex: '#60A5FA',
    hoverBg: 'hover:bg-[#2563EB]/[0.12] hover:border-[#3B82F6]/45',
    tips: '非常に軽くプロキシ経由でも安定',
  },
  {
    id: 'yahoo_news',
    category: 'info',
    name: 'Yahoo!ニュース',
    url: 'https://news.yahoo.co.jp',
    displayHost: 'news.yahoo.co.jp',
    description: '国内・海外の最新ニュース',
    accentHex: '#60A5FA',
    hoverBg: 'hover:bg-[#2563EB]/[0.12] hover:border-[#3B82F6]/45',
    tips: '日本語ニュースを素早くチェック',
  },
  {
    id: 'github',
    category: 'info',
    name: 'GitHub',
    url: 'https://github.com',
    displayHost: 'github.com',
    description: 'リポジトリ・ドキュメント閲覧',
    accentHex: '#60A5FA',
    hoverBg: 'hover:bg-[#2563EB]/[0.12] hover:border-[#3B82F6]/45',
    tips: 'ソースコードやIssuesの確認に便利',
  },
  {
    id: 'mangarw',
    category: 'info',
    name: '漫画',
    altName: 'mangarw',
    url: 'https://mangarw.com',
    displayHost: 'mangarw.com',
    description: '漫画作品の閲覧・チェック',
    accentHex: '#60A5FA',
    hoverBg: 'hover:bg-[#2563EB]/[0.12] hover:border-[#3B82F6]/45',
    tips: 'タブ内で快適に閲覧',
  },
  {
    id: 'chatwork',
    category: 'sns',
    name: 'Chatwork',
    altName: 'チャットワーク',
    url: 'https://www.chatwork.com',
    displayHost: 'chatwork.com',
    description: 'ビジネスチャット・タスク管理',
    accentHex: '#60A5FA',
    hoverBg: 'hover:bg-[#2563EB]/[0.12] hover:border-[#3B82F6]/45',
    tips: 'グループチャット・連絡に対応',
  },
  {
    id: 'poki',
    category: 'media',
    name: 'ゲーム',
    altName: 'Poki',
    url: 'https://poki.com/jp',
    displayHost: 'poki.com/jp',
    description: 'ブラウザでそのまま遊べる無料ゲーム',
    accentHex: '#60A5FA',
    hoverBg: 'hover:bg-[#2563EB]/[0.12] hover:border-[#3B82F6]/45',
    tips: 'インストール不要で気軽にプレイ',
  },
  {
    id: 'movy',
    category: 'media',
    name: '映画',
    altName: 'Movy',
    url: 'https://www.movy.sx/',
    displayHost: 'movy.sx',
    description: '映画・作品の視聴・検索',
    accentHex: '#60A5FA',
    hoverBg: 'hover:bg-[#2563EB]/[0.12] hover:border-[#3B82F6]/45',
    tips: 'タブ内で映画作品を閲覧',
  },
];

export const PINNED_SERVICES = FEATURED_SERVICES.filter((s) => s.pinned);
export const DEFAULT_PINNED_IDS = PINNED_SERVICES.map((s) => s.id);

export const CLOAK_PRESETS: Record<
  CloakPresetId,
  { label: string; title: string; icon: string }
> = {
  none: {
    label: 'なし（kaito）',
    title: 'kaito',
    icon: '/icon.svg',
  },
  google: {
    label: 'Google 検索',
    title: 'Google',
    icon: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAzMiAzMiI+PGNpcmNsZSBjeD0iMTYiIGN5PSIxNiIgcj0iMTUiIGZpbGw9IiNmZmYiLz48dGV4dCB4PSIxNiIgeT0iMjIiIGZvbnQtZmFtaWx5PSJBcmlhbCxzYW5zLXNlcmlmIiBmb250LXNpemU9IjIwIiBmb250LXdlaWdodD0iNzAwIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIiBmaWxsPSIjNDI4NUY0Ij5HPC90ZXh0Pjwvc3ZnPg==',
  },
  docs: {
    label: 'Google ドキュメント',
    title: '無題のドキュメント - Google ドキュメント',
    icon: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAzMiAzMiI+PHJlY3QgeD0iNCIgeT0iMiIgd2lkdGg9IjI0IiBoZWlnaHQ9IjI4IiByeD0iNCIgZmlsbD0iIzQyODVGNCIvPjxyZWN0IHg9IjkiIHk9IjEwIiB3aWR0aD0iMTQiIGhlaWdodD0iMi41IiByeD0iMSIgZmlsbD0iI2ZmZiIvPjxyZWN0IHg9IjkiIHk9IjE1IiB3aWR0aD0iMTQiIGhlaWdodD0iMi41IiByeD0iMSIgZmlsbD0iI2ZmZiIvPjxyZWN0IHg9IjkiIHk9IjIwIiB3aWR0aD0iOSIgaGVpZ2h0PSIyLjUiIHJ4PSIxIiBmaWxsPSIjZmZmIi8+PC9zdmc+',
  },
  classroom: {
    label: 'Classroom',
    title: 'ホーム - Classroom',
    icon: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAzMiAzMiI+PHJlY3QgeD0iMiIgeT0iNCIgd2lkdGg9IjI4IiBoZWlnaHQ9IjI0IiByeD0iMyIgZmlsbD0iIzBGOUQ1OCIvPjxyZWN0IHg9IjQiIHk9IjYiIHdpZHRoPSIyNCIgaGVpZ2h0PSIyMCIgcng9IjEuNSIgZmlsbD0iIzEyODc0QyIvPjxjaXJjbGUgY3g9IjE2IiBjeT0iMTMiIHI9IjMuMiIgZmlsbD0iI2ZmZiIvPjxwYXRoIGQ9Ik0xMCAyMmMwLTMuMyAyLjctNS41IDYtNS41czYgMi4yIDYgNS41eiIgZmlsbD0iI2ZmZiIvPjwvc3ZnPg==',
  },
  wikipedia: {
    label: 'Wikipedia',
    title: 'メインページ - Wikipedia',
    icon: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAzMiAzMiI+PHJlY3QgeD0iMiIgeT0iMiIgd2lkdGg9IjI4IiBoZWlnaHQ9IjI4IiByeD0iNSIgZmlsbD0iI2ZmZiIgc3Ryb2tlPSIjZDFkNWRiIi8+PHRleHQgeD0iMTYiIHk9IjIzIiBmb250LWZhbWlseT0iR2VvcmdpYSxzZXJpZiIgZm9udC1zaXplPSIxOSIgZm9udC13ZWlnaHQ9IjcwMCIgdGV4dC1hbmNob3I9Im1pZGRsZSIgZmlsbD0iIzExMSI+VzwvdGV4dD48L3N2Zz4=',
  },
};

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

export const DESIGN_THEMES: Record<
  DesignThemeId,
  { label: string; description: string; preview: string }
> = {
  glass: {
    label: 'リキッドガラス',
    description: '透き通る黒青の標準デザイン',
    preview: 'linear-gradient(135deg, rgba(37,99,235,0.45), rgba(10,16,30,0.85))',
  },
  frost: {
    label: 'フロスト',
    description: '明るめですりガラス感を強調',
    preview: 'linear-gradient(135deg, rgba(147,197,253,0.45), rgba(15,28,52,0.82))',
  },
  ocean: {
    label: 'オーシャン',
    description: '深いブルーの光沢と奥行き',
    preview: 'linear-gradient(135deg, rgba(59,130,246,0.65), rgba(8,22,54,0.92))',
  },
  solid: {
    label: 'フラット',
    description: '透明感オフのシンプルな黒青',
    preview: 'linear-gradient(135deg, #1e3a8a, #05070a)',
  },
};

export const DEFAULT_SETTINGS: BrowserSettings = {
  wispMode: 'builtin',
  customWispUrl: '',
  transport: 'epoxy',
  searchEngine: 'duckduckgo',
  openLinksInNewTab: true,
  autoFallback: true,
  hostTransports: {},
  pinnedIds: DEFAULT_PINNED_IDS,
  cloakPreset: 'none',
  restoreTabsOnBoot: true,
  designTheme: 'glass',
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

export function getHostnameKey(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function getPreferredTransportForUrl(
  settings: BrowserSettings,
  rawUrl?: string,
): TransportKind {
  if (rawUrl) {
    const hostKey = getHostnameKey(rawUrl);
    if (hostKey && settings.hostTransports[hostKey]) {
      return settings.hostTransports[hostKey];
    }
  }
  return settings.transport;
}

export function buildConnectionCandidates(
  settings: BrowserSettings,
  rawUrl?: string,
): ConnectionCandidate[] {
  const primaryTransport = getPreferredTransportForUrl(settings, rawUrl);
  const altTransport: TransportKind = primaryTransport === 'epoxy' ? 'libcurl' : 'epoxy';
  const isVercelHost = window.location.hostname.endsWith('.vercel.app');
  const usePublicFirst = settings.wispMode === 'builtin' && isVercelHost;
  const primaryWisp = usePublicFirst ? PUBLIC_WISP_URL : resolveActiveWispUrl(settings);
  const builtinWisp = getBuiltinWispUrl();
  const primaryLabel =
    settings.wispMode === 'public' || usePublicFirst
      ? '公開Wisp'
      : settings.wispMode === 'custom'
        ? 'カスタムWisp'
        : '内蔵Wisp';

  const candidates: ConnectionCandidate[] = [
    {
      transport: primaryTransport,
      wispUrl: primaryWisp,
      label: `${primaryLabel} / ${primaryTransport === 'epoxy' ? 'Epoxy' : 'libcurl'}`,
    },
  ];

  if (!settings.autoFallback) {
    return candidates;
  }

  // Fallback 1: switch transport on same Wisp
  candidates.push({
    transport: altTransport,
    wispUrl: primaryWisp,
    label: `${primaryLabel} / ${altTransport === 'epoxy' ? 'Epoxy' : 'libcurl'}`,
  });

  // Fallback 2: switch Wisp endpoint
  const secondaryWisp =
    primaryWisp === PUBLIC_WISP_URL ? builtinWisp : PUBLIC_WISP_URL;
  const secondaryLabel = secondaryWisp === PUBLIC_WISP_URL ? '公開Wisp' : '内蔵Wisp';
  if (secondaryWisp !== primaryWisp) {
    candidates.push({
      transport: primaryTransport,
      wispUrl: secondaryWisp,
      label: `${secondaryLabel} / ${primaryTransport === 'epoxy' ? 'Epoxy' : 'libcurl'}`,
    });
    candidates.push({
      transport: altTransport,
      wispUrl: secondaryWisp,
      label: `${secondaryLabel} / ${altTransport === 'epoxy' ? 'Epoxy' : 'libcurl'}`,
    });
  }

  return candidates;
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

  // Match service shortcuts
  const aliasMap: Record<string, string> = {
    x: 'https://x.com',
    twitter: 'https://x.com',
    ig: 'https://www.instagram.com',
    instagram: 'https://www.instagram.com',
    yt: 'https://www.youtube.com',
    youtube: 'https://www.youtube.com',
    ytmusic: 'https://music.youtube.com',
    'youtube music': 'https://music.youtube.com',
    spotify: 'https://open.spotify.com',
    discord: 'https://discord.com/app',
    niconico: 'https://www.nicovideo.jp',
    ニコニコ: 'https://www.nicovideo.jp',
    ニコニコ動画: 'https://www.nicovideo.jp',
    soundcloud: 'https://soundcloud.com',
    wiki: 'https://ja.wikipedia.org',
    wikipedia: 'https://ja.wikipedia.org',
    yahoo: 'https://news.yahoo.co.jp',
    nhk: 'https://www3.nhk.or.jp/news/',
    github: 'https://github.com',
    tiktok: 'https://www.tiktok.com',
    mangarw: 'https://mangarw.com',
    漫画: 'https://mangarw.com',
    chatwork: 'https://www.chatwork.com',
    cw: 'https://www.chatwork.com',
    チャットワーク: 'https://www.chatwork.com',
    poki: 'https://poki.com/jp',
    game: 'https://poki.com/jp',
    games: 'https://poki.com/jp',
    ゲーム: 'https://poki.com/jp',
    movy: 'https://www.movy.sx/',
    movie: 'https://www.movy.sx/',
    movies: 'https://www.movy.sx/',
    映画: 'https://www.movy.sx/',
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
    if (host === 'music.youtube.com') {
      return 'youtube_music';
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
    if (host === 'nicovideo.jp' || host.endsWith('.nicovideo.jp')) {
      return 'niconico';
    }
    if (host === 'soundcloud.com' || host.endsWith('.soundcloud.com')) {
      return 'soundcloud';
    }
    if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
      return 'tiktok';
    }
    if (host === 'wikipedia.org' || host.endsWith('.wikipedia.org')) {
      return 'wikipedia';
    }
    if (host === 'news.yahoo.co.jp') {
      return 'yahoo_news';
    }
    if (host === 'github.com' || host.endsWith('.github.com')) {
      return 'github';
    }
    if (host === 'mangarw.com' || host.endsWith('.mangarw.com')) {
      return 'mangarw';
    }
    if (host === 'chatwork.com' || host.endsWith('.chatwork.com')) {
      return 'chatwork';
    }
    if (host === 'poki.com' || host.endsWith('.poki.com')) {
      return 'poki';
    }
    if (host === 'movy.sx' || host.endsWith('.movy.sx')) {
      return 'movy';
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

export function validateBackupPayload(raw: unknown): BackupPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const settingsRaw = (obj.settings && typeof obj.settings === 'object'
    ? obj.settings
    : {}) as Record<string, unknown>;

  const validWisp =
    settingsRaw.wispMode === 'builtin' ||
    settingsRaw.wispMode === 'public' ||
    settingsRaw.wispMode === 'custom'
      ? settingsRaw.wispMode
      : DEFAULT_SETTINGS.wispMode;
  const validTransport =
    settingsRaw.transport === 'epoxy' || settingsRaw.transport === 'libcurl'
      ? settingsRaw.transport
      : DEFAULT_SETTINGS.transport;
  const validSearch =
    settingsRaw.searchEngine === 'duckduckgo' ||
    settingsRaw.searchEngine === 'google' ||
    settingsRaw.searchEngine === 'startpage'
      ? settingsRaw.searchEngine
      : DEFAULT_SETTINGS.searchEngine;
  const validCloak =
    settingsRaw.cloakPreset === 'none' ||
    settingsRaw.cloakPreset === 'google' ||
    settingsRaw.cloakPreset === 'docs' ||
    settingsRaw.cloakPreset === 'classroom' ||
    settingsRaw.cloakPreset === 'wikipedia'
      ? settingsRaw.cloakPreset
      : DEFAULT_SETTINGS.cloakPreset;
  const validDesign: DesignThemeId =
    settingsRaw.designTheme === 'glass' ||
    settingsRaw.designTheme === 'frost' ||
    settingsRaw.designTheme === 'ocean' ||
    settingsRaw.designTheme === 'solid'
      ? settingsRaw.designTheme
      : DEFAULT_SETTINGS.designTheme;

  const hostTransports: Record<string, TransportKind> = {};
  if (settingsRaw.hostTransports && typeof settingsRaw.hostTransports === 'object') {
    for (const [k, v] of Object.entries(settingsRaw.hostTransports as Record<string, unknown>).slice(0, 100)) {
      if ((v === 'epoxy' || v === 'libcurl') && k.length > 0 && k.length <= 120) {
        hostTransports[k.toLowerCase()] = v;
      }
    }
  }

  const pinnedIds = Array.isArray(settingsRaw.pinnedIds)
    ? settingsRaw.pinnedIds.filter((x): x is string => typeof x === 'string').slice(0, 20)
    : DEFAULT_PINNED_IDS;

  const settings: BrowserSettings = {
    wispMode: validWisp,
    customWispUrl:
      typeof settingsRaw.customWispUrl === 'string'
        ? normalizeWispUrl(settingsRaw.customWispUrl) ?? ''
        : '',
    transport: validTransport,
    searchEngine: validSearch,
    openLinksInNewTab:
      typeof settingsRaw.openLinksInNewTab === 'boolean'
        ? settingsRaw.openLinksInNewTab
        : DEFAULT_SETTINGS.openLinksInNewTab,
    autoFallback:
      typeof settingsRaw.autoFallback === 'boolean'
        ? settingsRaw.autoFallback
        : DEFAULT_SETTINGS.autoFallback,
    hostTransports,
    pinnedIds,
    cloakPreset: validCloak,
    restoreTabsOnBoot:
      typeof settingsRaw.restoreTabsOnBoot === 'boolean'
        ? settingsRaw.restoreTabsOnBoot
        : DEFAULT_SETTINGS.restoreTabsOnBoot,
    designTheme: validDesign,
  };

  const bookmarks: BookmarkItem[] = [];
  if (Array.isArray(obj.bookmarks)) {
    for (const item of obj.bookmarks.slice(0, 200)) {
      if (!item || typeof item !== 'object') continue;
      const b = item as Record<string, unknown>;
      const safeUrl = typeof b.url === 'string' ? validateExternalHttpUrl(b.url) : null;
      if (!safeUrl) continue;
      bookmarks.push({
        id: typeof b.id === 'string' && b.id ? b.id : `bm-${Math.random().toString(36).slice(2, 8)}`,
        title: typeof b.title === 'string' && b.title.trim() ? b.title.trim().slice(0, 80) : getDisplayHost(safeUrl),
        url: safeUrl,
        createdAt: typeof b.createdAt === 'number' ? b.createdAt : Date.now(),
      });
    }
  }

  const customSites: CustomSiteItem[] = [];
  if (Array.isArray(obj.customSites)) {
    for (const item of obj.customSites.slice(0, 100)) {
      if (!item || typeof item !== 'object') continue;
      const c = item as Record<string, unknown>;
      const safeUrl = typeof c.url === 'string' ? validateExternalHttpUrl(c.url) : null;
      if (!safeUrl) continue;
      const cat: ServiceCategory =
        c.category === 'sns' || c.category === 'media' || c.category === 'info'
          ? c.category
          : 'info';
      customSites.push({
        id: typeof c.id === 'string' && c.id ? c.id : `cs-${Math.random().toString(36).slice(2, 8)}`,
        name: typeof c.name === 'string' && c.name.trim() ? c.name.trim().slice(0, 40) : getDisplayHost(safeUrl),
        url: safeUrl,
        description: typeof c.description === 'string' ? c.description.trim().slice(0, 120) : '',
        category: cat,
        pinned: Boolean(c.pinned),
        createdAt: typeof c.createdAt === 'number' ? c.createdAt : Date.now(),
      });
    }
  }

  return {
    version: 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    settings,
    bookmarks,
    customSites,
  };
}
