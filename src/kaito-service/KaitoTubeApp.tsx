import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Headphones,
  Link2,
  ListMusic,
  MessageSquare,
  Pause,
  Play,
  Repeat,
  RotateCw,
  Search,
  Settings,
  Shuffle,
  SkipBack,
  SkipForward,
  ThumbsUp,
  User,
  X,
} from 'lucide-react';

function readBoolSetting(key: string, defaultVal: boolean): boolean {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === '1' || raw === 'true') return true;
    if (raw === '0' || raw === 'false') return false;
  } catch {
    // ignore storage errors
  }
  return defaultVal;
}

function writeBoolSetting(key: string, val: boolean): void {
  try {
    window.localStorage.setItem(key, val ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

interface VideoItem {
  videoId: string;
  title: string;
  channelName: string;
  channelId?: string;
  channelAvatar?: string;
  views: string;
  published: string;
  duration: string;
  isLive: boolean;
  thumbnail: string;
  isPlaylist?: boolean;
  playlistId?: string;
  videoCountText?: string;
}

interface StreamFormat {
  url: string;
  audioUrl: string;
  label: string;
  height: number;
  hasAudio: boolean;
  codecScore?: number;
  bitrate?: number;
  isAudioOnly?: boolean;
  clientKey?: string;
  mimeType?: string;
  contentLength?: number;
  verified?: boolean;
}

function extractClenFromUrl(rawUrl: string): number {
  const m = String(rawUrl || '').match(/[?&]clen=(\d+)/);
  return m ? Number(m[1]) || 0 : 0;
}

function cleanMimeType(rawMime: unknown): string {
  return String(rawMime || '').split(';')[0].trim().toLowerCase();
}

type LiveChatRun =
  | { type: 'text'; text: string }
  | { type: 'emoji'; alt: string; url: string; isCustom: boolean };

interface LiveChatBadge {
  label: string;
  iconType?: string;
  url?: string;
}

interface LiveChatMessage {
  id: string;
  kind: 'text' | 'paid' | 'sticker' | 'membership' | 'gift' | 'engagement';
  author: string;
  authorAvatar: string;
  authorRole: 'owner' | 'moderator' | 'member' | 'normal';
  badges: LiveChatBadge[];
  runs: LiveChatRun[];
  amount?: string;
  subtext?: string;
  timestampText?: string;
  headerBg?: string;
  headerColor?: string;
  bodyBg?: string;
  bodyColor?: string;
  authorColor?: string;
  stickerUrl?: string;
}

interface LiveChatViewOption {
  title: string;
  continuation: string;
  selected: boolean;
}

interface LiveChatMeta {
  continuation: string;
  isReplay: boolean;
  views: LiveChatViewOption[];
}

function argbToCss(val: unknown, fallback = ''): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  const u = val >>> 0;
  const a = ((u >>> 24) & 0xff) / 255;
  const r = (u >>> 16) & 0xff;
  const g = (u >>> 8) & 0xff;
  const b = u & 0xff;
  return `rgba(${r},${g},${b},${a.toFixed(3)})`;
}

function formatLiveChatTimestamp(timestampUsec: unknown, timestampTextObj?: any): string {
  const simple = timestampTextObj ? getText(timestampTextObj) : '';
  if (simple) return simple;
  const us = Number(timestampUsec);
  if (!Number.isFinite(us) || us <= 0) return '';
  try {
    const d = new Date(Math.floor(us / 1000));
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  } catch {
    return '';
  }
}

function parseLiveChatRuns(runsObj: any): LiveChatRun[] {
  const arr: any[] = Array.isArray(runsObj?.runs)
    ? runsObj.runs
    : Array.isArray(runsObj)
      ? runsObj
      : [];
  if (arr.length === 0) {
    const plain = getText(runsObj);
    return plain ? [{ type: 'text', text: plain }] : [];
  }
  const out: LiveChatRun[] = [];
  for (const r of arr) {
    if (!r) continue;
    if (typeof r.text === 'string') {
      out.push({ type: 'text', text: r.text });
    } else if (r.emoji) {
      const em = r.emoji;
      const thumbs: any[] = em?.image?.thumbnails || [];
      const imgUrl = normalizeImageUrl(
        thumbs[thumbs.length - 1]?.url || thumbs[0]?.url || ''
      );
      const isCustom = Boolean(em.isCustomEmoji);
      const alt =
        String(
          em?.emojiId && !String(em.emojiId).includes('/')
            ? em.emojiId
            : em?.shortcuts?.[0] ||
                em?.image?.accessibility?.accessibilityData?.label ||
                ''
        );
      out.push({
        type: 'emoji',
        alt,
        url: imgUrl,
        isCustom,
      });
    }
  }
  return out;
}

function parseLiveChatBadges(rawBadges: any): {
  badges: LiveChatBadge[];
  role: 'owner' | 'moderator' | 'member' | 'normal';
} {
  const badges: LiveChatBadge[] = [];
  let role: 'owner' | 'moderator' | 'member' | 'normal' = 'normal';
  if (!Array.isArray(rawBadges)) return { badges, role };
  for (const b of rawBadges) {
    const br = b?.liveChatAuthorBadgeRenderer;
    if (!br) continue;
    const label = String(
      br?.tooltip || br?.accessibility?.accessibilityData?.label || ''
    );
    const iconType = String(br?.icon?.iconType || '');
    const thumbs: any[] = br?.customThumbnail?.thumbnails || [];
    const url = normalizeImageUrl(
      thumbs[thumbs.length - 1]?.url || thumbs[0]?.url || ''
    );
    if (iconType === 'OWNER') role = 'owner';
    else if (iconType === 'MODERATOR' && role !== 'owner') role = 'moderator';
    else if (url && role === 'normal') role = 'member';
    badges.push({ label, iconType: iconType || undefined, url: url || undefined });
  }
  return { badges, role };
}

function parseLiveChatResponse(resData: any): {
  items: LiveChatMessage[];
  deletedIds: string[];
  nextContinuation: string;
  timeoutMs: number;
  views: LiveChatViewOption[];
} {
  const items: LiveChatMessage[] = [];
  const deletedIds: string[] = [];
  const views: LiveChatViewOption[] = [];
  let nextContinuation = '';
  let timeoutMs = 2500;

  const lcc = resData?.continuationContents?.liveChatContinuation;
  if (!lcc) return { items, deletedIds, nextContinuation, timeoutMs, views };

  const subItems: any[] =
    lcc?.header?.liveChatHeaderRenderer?.viewSelector?.sortFilterSubMenuRenderer
      ?.subMenuItems || [];
  for (const si of subItems) {
    const c = si?.continuation?.reloadContinuationData?.continuation;
    if (c && String(c).length > 60) {
      views.push({
        title: String(si.title || 'チャット'),
        continuation: String(c),
        selected: Boolean(si.selected),
      });
    }
  }

  const conts: any[] = Array.isArray(lcc.continuations) ? lcc.continuations : [];
  for (const c of conts) {
    const data =
      c?.invalidationContinuationData ||
      c?.timedContinuationData ||
      c?.liveChatReplayContinuationData ||
      c?.reloadContinuationData;
    if (data?.continuation) {
      nextContinuation = String(data.continuation);
      const rawMs = Number(
        data.timeoutMs || data.timeUntilLastMessageMsec || 2500
      );
      if (Number.isFinite(rawMs) && rawMs > 0) {
        timeoutMs = Math.max(1000, Math.min(rawMs, 10000));
      }
      break;
    }
  }

  const rawActions: any[] = Array.isArray(lcc.actions) ? lcc.actions : [];
  const flatActions: any[] = [];
  for (const act of rawActions) {
    if (act?.replayChatItemAction?.actions) {
      for (const sub of act.replayChatItemAction.actions) {
        flatActions.push(sub);
      }
    } else {
      flatActions.push(act);
    }
  }

  for (const act of flatActions) {
    if (!act) continue;
    if (act.markChatItemAsDeletedAction?.targetItemId) {
      deletedIds.push(String(act.markChatItemAsDeletedAction.targetItemId));
      continue;
    }
    if (act.removeChatItemAction?.targetItemId) {
      deletedIds.push(String(act.removeChatItemAction.targetItemId));
      continue;
    }

    const item = act.addChatItemAction?.item;
    if (!item) continue;

    if (item.liveChatTextMessageRenderer) {
      const r = item.liveChatTextMessageRenderer;
      const id = String(r.id || '');
      if (!id) continue;
      const thumbs: any[] = r?.authorPhoto?.thumbnails || [];
      const { badges, role } = parseLiveChatBadges(r.authorBadges);
      items.push({
        id,
        kind: 'text',
        author: getText(r.authorName) || 'ユーザー',
        authorAvatar: normalizeImageUrl(
          thumbs[thumbs.length - 1]?.url || thumbs[0]?.url || ''
        ),
        authorRole: role,
        badges,
        runs: parseLiveChatRuns(r.message),
        timestampText: formatLiveChatTimestamp(r.timestampUsec, r.timestampText),
      });
    } else if (item.liveChatPaidMessageRenderer) {
      const r = item.liveChatPaidMessageRenderer;
      const id = String(r.id || '');
      if (!id) continue;
      const thumbs: any[] = r?.authorPhoto?.thumbnails || [];
      const { badges, role } = parseLiveChatBadges(r.authorBadges);
      items.push({
        id,
        kind: 'paid',
        author: getText(r.authorName) || 'ユーザー',
        authorAvatar: normalizeImageUrl(
          thumbs[thumbs.length - 1]?.url || thumbs[0]?.url || ''
        ),
        authorRole: role,
        badges,
        amount: getText(r.purchaseAmountText) || 'Super Chat',
        runs: parseLiveChatRuns(r.message),
        timestampText: formatLiveChatTimestamp(r.timestampUsec, r.timestampText),
        headerBg: argbToCss(r.headerBackgroundColor, 'rgba(30,136,229,1)'),
        headerColor: argbToCss(r.headerTextColor, '#ffffff'),
        bodyBg: argbToCss(r.bodyBackgroundColor, 'rgba(21,101,192,1)'),
        bodyColor: argbToCss(r.bodyTextColor, '#ffffff'),
        authorColor: argbToCss(r.authorNameTextColor, 'rgba(255,255,255,0.85)'),
      });
    } else if (item.liveChatPaidStickerRenderer) {
      const r = item.liveChatPaidStickerRenderer;
      const id = String(r.id || '');
      if (!id) continue;
      const thumbs: any[] = r?.authorPhoto?.thumbnails || [];
      const stickerThumbs: any[] = r?.sticker?.thumbnails || [];
      const { badges, role } = parseLiveChatBadges(r.authorBadges);
      items.push({
        id,
        kind: 'sticker',
        author: getText(r.authorName) || 'ユーザー',
        authorAvatar: normalizeImageUrl(
          thumbs[thumbs.length - 1]?.url || thumbs[0]?.url || ''
        ),
        authorRole: role,
        badges,
        amount: getText(r.purchaseAmountText) || 'Super Sticker',
        runs: [],
        stickerUrl: normalizeImageUrl(
          stickerThumbs[stickerThumbs.length - 1]?.url ||
            stickerThumbs[0]?.url ||
            ''
        ),
        timestampText: formatLiveChatTimestamp(r.timestampUsec, r.timestampText),
        headerBg: argbToCss(
          r.moneyChipBackgroundColor || r.backgroundColor,
          'rgba(30,136,229,1)'
        ),
        headerColor: argbToCss(r.moneyChipTextColor, '#ffffff'),
        bodyBg: argbToCss(r.backgroundColor, 'rgba(21,101,192,1)'),
        authorColor: argbToCss(r.authorNameTextColor, 'rgba(255,255,255,0.9)'),
      });
    } else if (item.liveChatMembershipItemRenderer) {
      const r = item.liveChatMembershipItemRenderer;
      const id = String(r.id || '');
      if (!id) continue;
      const thumbs: any[] = r?.authorPhoto?.thumbnails || [];
      const { badges, role } = parseLiveChatBadges(r.authorBadges);
      const subtext =
        getText(r.headerPrimaryText) || getText(r.headerSubtext) || 'メンバーになりました';
      items.push({
        id,
        kind: 'membership',
        author: getText(r.authorName) || 'メンバー',
        authorAvatar: normalizeImageUrl(
          thumbs[thumbs.length - 1]?.url || thumbs[0]?.url || ''
        ),
        authorRole: role === 'normal' ? 'member' : role,
        badges,
        subtext,
        runs: parseLiveChatRuns(r.message),
        timestampText: formatLiveChatTimestamp(r.timestampUsec, r.timestampText),
      });
    } else if (item.liveChatSponsorshipsGiftPurchaseAnnouncementRenderer) {
      const h =
        item.liveChatSponsorshipsGiftPurchaseAnnouncementRenderer?.header
          ?.liveChatSponsorshipsHeaderRenderer;
      const id = String(
        item.liveChatSponsorshipsGiftPurchaseAnnouncementRenderer?.id || ''
      );
      if (!id || !h) continue;
      const thumbs: any[] = h?.authorPhoto?.thumbnails || [];
      const { badges, role } = parseLiveChatBadges(h.authorBadges);
      items.push({
        id,
        kind: 'gift',
        author: getText(h.authorName) || 'メンバーギフト',
        authorAvatar: normalizeImageUrl(
          thumbs[thumbs.length - 1]?.url || thumbs[0]?.url || ''
        ),
        authorRole: role === 'normal' ? 'member' : role,
        badges,
        subtext: getText(h.primaryText) || 'メンバーシップギフトを贈りました',
        runs: [],
        timestampText: formatLiveChatTimestamp(
          item.liveChatSponsorshipsGiftPurchaseAnnouncementRenderer?.timestampUsec
        ),
      });
    } else if (item.giftMessageViewModel) {
      const g = item.giftMessageViewModel;
      const id = String(g.id || '');
      if (!id) continue;
      const srcs: any[] = g?.authorAvatar?.avatarViewModel?.image?.sources || [];
      const giftSrcs: any[] = g?.giftImage?.sources || [];
      items.push({
        id,
        kind: 'gift',
        author: String(g?.authorName?.content || '').trim() || '視聴者',
        authorAvatar: normalizeImageUrl(
          srcs[srcs.length - 1]?.url || srcs[0]?.url || ''
        ),
        authorRole: 'normal',
        badges: [],
        subtext: String(g?.text?.content || 'ギフトを送信しました'),
        runs: [],
        stickerUrl: normalizeImageUrl(
          giftSrcs[0]?.url || giftSrcs[giftSrcs.length - 1]?.url || ''
        ),
      });
    } else if (item.liveChatViewerEngagementMessageRenderer) {
      const r = item.liveChatViewerEngagementMessageRenderer;
      const id = String(r.id || '');
      const text = getText(r.message);
      if (!id || !text) continue;
      items.push({
        id,
        kind: 'engagement',
        author: '',
        authorAvatar: '',
        authorRole: 'normal',
        badges: [],
        runs: [{ type: 'text', text }],
      });
    }
  }

  return { items, deletedIds, nextContinuation, timeoutMs, views };
}

interface StreamInfo {
  clientKey: string;
  videoDetails: {
    title?: string;
    author?: string;
    channelId?: string;
    viewCount?: string;
    shortDescription?: string;
  };
  combined: StreamFormat[];
  hqList: StreamFormat[];
  audioList: StreamFormat[];
  hlsManifestUrl: string;
  diag?: string;
}

interface CommentItem {
  id: string;
  author: string;
  authorId?: string;
  authorAvatar?: string;
  published: string;
  text: string;
  likes?: string;
  replyCount?: string;
  replyToken?: string;
  replies?: CommentItem[];
  repliesNextToken?: string;
  repliesOpen?: boolean;
  repliesLoading?: boolean;
}

interface ChannelTabItem {
  title: string;
  params: string;
  selected?: boolean;
}

interface ChannelInfo {
  channelId: string;
  title: string;
  handle: string;
  subscribers: string;
  videoCount: string;
  description: string;
  avatar: string;
  banner: string;
  tabs: ChannelTabItem[];
  activeParams: string;
}

interface PlaylistInfo {
  playlistId: string;
  title: string;
  author: string;
  authorId?: string;
  videoCount: string;
  description: string;
  thumbnail: string;
}

type CategoryKey = 'trend' | 'music' | 'gaming' | 'anime' | 'live' | 'tech';
type StreamMode = 'normal' | 'hq' | 'audio';

interface HistoryEntry {
  view: 'feed' | 'watch' | 'channel' | 'playlist';
  category?: CategoryKey;
  query?: string;
  videoId?: string;
  playlistId?: string;
  channelId?: string;
  channelParams?: string;
}

const YT_API_BASES = [
  'https://www.googleapis.com/youtubei/v1',
  'https://youtubei.googleapis.com/youtubei/v1',
];

const REGION_META: Record<
  string,
  { gl: string; hl: string; trendQuery: string; label: string }
> = {
  'JP|ja': {
    gl: 'JP',
    hl: 'ja',
    trendQuery: '急上昇 トレンド 日本 人気動画',
    label: '日本',
  },
  'US|en': {
    gl: 'US',
    hl: 'en',
    trendQuery: 'trending popular videos today',
    label: 'アメリカ',
  },
  'KR|ko': {
    gl: 'KR',
    hl: 'ko',
    trendQuery: '인기 급상승 동영상',
    label: '韓国',
  },
  'GB|en': {
    gl: 'GB',
    hl: 'en',
    trendQuery: 'trending uk popular videos',
    label: 'イギリス',
  },
  'TW|zh-TW': {
    gl: 'TW',
    hl: 'zh-TW',
    trendQuery: '發燒影片 熱門',
    label: '台湾',
  },
};

const CATEGORY_TABS: Array<{ key: CategoryKey; label: string }> = [
  { key: 'trend', label: 'トレンド' },
  { key: 'music', label: '音楽' },
  { key: 'gaming', label: 'ゲーム' },
  { key: 'anime', label: 'アニメ' },
  { key: 'live', label: 'ライブ' },
  { key: 'tech', label: 'テクノロジー' },
];

const CATEGORY_QUERIES: Record<Exclude<CategoryKey, 'trend'>, Record<string, string>> = {
  music: {
    JP: '音楽 MV 人気 J-POP ボカロ',
    US: 'music official video popular',
    KR: 'K-POP MV 인기 음악',
    GB: 'music video trending uk',
    TW: '華語流行音樂 MV',
  },
  gaming: {
    JP: 'ゲーム 実況 マイクラ Apex',
    US: 'gaming playthrough popular',
    KR: '게임 실황 인기',
    GB: 'gaming trending',
    TW: '遊戲實況 熱門',
  },
  anime: {
    JP: 'アニメ 公式 PV OP ED',
    US: 'anime official trailer pv',
    KR: '애니메이션 공식 PV',
    GB: 'anime official trailer',
    TW: '動畫 官方 PV',
  },
  live: {
    JP: 'ライブ配信 生放送 配信中',
    US: 'live stream now',
    KR: '실시간 스트리밍 라이브',
    GB: 'live stream now',
    TW: '直播中 實況',
  },
  tech: {
    JP: 'ガジェット プログラミング 解説',
    US: 'tech review programming',
    KR: 'IT 테크 리뷰',
    GB: 'tech review',
    TW: '科技 開箱 評測',
  },
};

function getClients(gl: string, hl: string) {
  return {
    WEB: {
      clientName: 'WEB',
      clientVersion: '2.20260708.00.00',
      hl,
      gl,
    },
    WEB_SAFARI: {
      clientName: 'WEB',
      clientVersion: '2.20260708.00.00',
      browserName: 'Safari',
      osName: 'Macintosh',
      hl,
      gl,
    },
    MWEB: {
      clientName: 'MWEB',
      clientVersion: '2.20260708.00.00',
      osName: 'iOS',
      osVersion: '18.3',
      hl,
      gl,
    },
    ANDROID_VR: {
      clientName: 'ANDROID_VR',
      clientVersion: '1.60.19',
      androidSdkVersion: 32,
      osName: 'Android',
      osVersion: '12L',
      deviceMake: 'Oculus',
      deviceModel: 'Quest 3',
      hl,
      gl,
    },
    ANDROID_VR_ALT: {
      clientName: 'ANDROID_VR',
      clientVersion: '1.56.21',
      androidSdkVersion: 32,
      osName: 'Android',
      osVersion: '12L',
      deviceMake: 'Oculus',
      deviceModel: 'Quest 3',
      hl,
      gl,
    },
    ANDROID: {
      clientName: 'ANDROID',
      clientVersion: '20.03.35',
      osName: 'Android',
      osVersion: '14',
      androidSdkVersion: 34,
      hl,
      gl,
    },
    ANDROID_SDKLESS: {
      clientName: 'ANDROID',
      clientVersion: '20.10.38',
      osName: 'Android',
      osVersion: '15',
      hl,
      gl,
    },
    IOS: {
      clientName: 'IOS',
      clientVersion: '20.03.02',
      deviceMake: 'Apple',
      deviceModel: 'iPhone16,2',
      osName: 'iPhone',
      osVersion: '18.2.1.22C161',
      hl,
      gl,
    },
    IOS_ALT: {
      clientName: 'IOS',
      clientVersion: '20.11.6',
      deviceMake: 'Apple',
      deviceModel: 'iPhone16,2',
      osName: 'iPhone',
      osVersion: '18.3.2.22D82',
      hl,
      gl,
    },
    VISIONOS: {
      clientName: 'VISIONOS',
      clientVersion: '1.02',
      deviceMake: 'Apple',
      deviceModel: 'RealityDevice17,1',
      osName: 'visionOS',
      osVersion: '26.5.23O471',
      hl,
      gl,
    },
    TVHTML5: {
      clientName: 'TVHTML5',
      clientVersion: '7.20260707.07.00',
      platform: 'TV',
      hl,
      gl,
    },
  } as const;
}

type InnerTubeClientKey = keyof ReturnType<typeof getClients>;

function getText(obj: unknown): string {
  if (!obj) return '';
  if (typeof obj === 'string') return obj;
  const o = obj as Record<string, unknown>;
  if (typeof o.simpleText === 'string') return o.simpleText;
  if (Array.isArray(o.runs)) {
    return o.runs.map((r) => (r && typeof r.text === 'string' ? r.text : '')).join('');
  }
  if (typeof o.content === 'string') return o.content;
  return '';
}

function pickThumb(thumbs: unknown, vid: string): string {
  if (Array.isArray(thumbs) && thumbs.length > 0) {
    const valid = (thumbs as Array<{ url?: string; width?: number }>)
      .map((t) => {
        let u = String(t?.url || '').trim();
        if (u.startsWith('//')) u = 'https:' + u;
        return { url: u, width: Number(t?.width || 0) };
      })
      .filter((t) => t.url);
    const jpgs = valid.filter(
      (t) => !t.url.includes('vi_webp') && !t.url.includes('.webp')
    );
    const pool = jpgs.length > 0 ? jpgs : valid;
    const mid = pool.find((t) => t.width >= 320 && t.width <= 640);
    if (mid) return mid.url;
    if (pool[pool.length - 1]?.url) return pool[pool.length - 1].url;
  }
  return vid ? `https://i.ytimg.com/vi/${encodeURIComponent(vid)}/hqdefault.jpg` : '';
}

function extractVideoIdFromInput(input: string): string {
  const s = input.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s.startsWith('http') ? s : `https://${s}`);
    const v = u.searchParams.get('v');
    if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
    const m = u.pathname.match(/\/(shorts|embed|live)\/([A-Za-z0-9_-]{11})/);
    if (m) return m[2];
    if (u.hostname.replace(/\.$/, '') === 'youtu.be') {
      const id = u.pathname.replace(/^\/+/, '').split('/')[0];
      if (/^[A-Za-z0-9_-]{11}$/.test(id)) return id;
    }
  } catch {
    // not a URL
  }
  return '';
}

function extractPlaylistIdFromInput(input: string): string {
  const s = input.trim();
  if (/^(PL|OLAK5uy_|UU|FL|RD|LL)[A-Za-z0-9_-]{10,}$/.test(s)) return s;
  if (/^VL(PL|OLAK5uy_|UU|FL|RD|LL)[A-Za-z0-9_-]{10,}$/.test(s)) {
    return s.slice(2);
  }
  try {
    const u = new URL(s.startsWith('http') ? s : `https://${s}`);
    const list = u.searchParams.get('list');
    if (list && /^[A-Za-z0-9_-]{12,}$/.test(list)) return list;
  } catch {
    // not a URL
  }
  return '';
}

function getItemKey(v: VideoItem): string {
  return v.isPlaylist && v.playlistId ? `pl:${v.playlistId}` : `vid:${v.videoId}`;
}

function parseLockupViewModel(lvm: Record<string, any>): VideoItem | null {
  const contentType = String(lvm?.contentType || '');
  const contentId = String(lvm?.contentId || '');
  const tapCmd =
    lvm?.rendererContext?.commandContext?.onTap?.innertubeCommand;
  const watchEp = tapCmd?.watchEndpoint;
  const browseEpId = String(tapCmd?.browseEndpoint?.browseId || '');
  const isCollectionThumb = Boolean(
    lvm?.contentImage?.collectionThumbnailViewModel
  );
  const looksLikePlaylistId =
    /^(PL|OLAK5uy_|UU|FL|RD|LL)[A-Za-z0-9_-]{10,}$/.test(contentId) ||
    browseEpId.startsWith('VL');
  const isPlaylist =
    contentType === 'LOCKUP_CONTENT_TYPE_PLAYLIST' ||
    isCollectionThumb ||
    looksLikePlaylistId;

  const meta = lvm?.metadata?.lockupMetadataViewModel;
  const rows: any[] = meta?.metadata?.contentMetadataViewModel?.metadataRows || [];

  if (isPlaylist) {
    const plId =
      (contentId && !/^[A-Za-z0-9_-]{11}$/.test(contentId) ? contentId : '') ||
      String(watchEp?.playlistId || '') ||
      browseEpId.replace(/^VL/, '');
    if (!plId) return null;

    const firstVid = String(watchEp?.videoId || '');
    const title = getText(meta?.title) || 'プレイリスト';
    let channelName = '';
    let channelId = '';
    let channelAvatar = '';
    if (rows[0]?.metadataParts?.[0]) {
      channelName = getText(rows[0].metadataParts[0].text);
      const cmdRun = rows[0].metadataParts[0]?.text?.commandRuns?.[0];
      channelId =
        cmdRun?.onTap?.innertubeCommand?.browseEndpoint?.browseId || '';
    }
    const avVm = meta?.image?.decoratedAvatarViewModel;
    if (avVm) {
      if (!channelId) {
        channelId =
          avVm?.rendererContext?.commandContext?.onTap?.innertubeCommand
            ?.browseEndpoint?.browseId || '';
      }
      const avSources = avVm?.avatar?.avatarViewModel?.image?.sources;
      if (Array.isArray(avSources) && avSources.length > 0) {
        channelAvatar = String(avSources[0]?.url || '');
      }
    }

    const primThumbVm =
      lvm?.contentImage?.collectionThumbnailViewModel?.primaryThumbnail
        ?.thumbnailViewModel || lvm?.contentImage?.thumbnailViewModel;
    const imgSources = primThumbVm?.image?.sources;
    let badgeText = '';
    const overlays: any[] = primThumbVm?.overlays || [];
    for (const ov of overlays) {
      const badges: any[] =
        ov?.thumbnailOverlayBadgeViewModel?.thumbnailBadges ||
        ov?.thumbnailBottomOverlayViewModel?.badges ||
        [];
      for (const b of badges) {
        const t = b?.thumbnailBadgeViewModel?.text;
        if (t) {
          badgeText = String(t);
          break;
        }
      }
      if (badgeText) break;
    }

    return {
      videoId: firstVid || plId,
      playlistId: plId,
      isPlaylist: true,
      videoCountText: badgeText || 'プレイリスト',
      title,
      channelName: channelName || 'YouTube',
      channelId,
      channelAvatar,
      views: '',
      published: '',
      duration: badgeText || 'プレイリスト',
      isLive: false,
      thumbnail: pickThumb(imgSources, firstVid),
    };
  }

  const vid = contentId || String(watchEp?.videoId || '');
  if (!/^[A-Za-z0-9_-]{11}$/.test(vid)) return null;
  const title = getText(meta?.title) || 'YouTube Video';
  let channelName = '';
  let channelId = '';
  let channelAvatar = '';
  let views = '';
  let published = '';
  if (rows[0]?.metadataParts?.[0]) {
    channelName = getText(rows[0].metadataParts[0].text);
    const cmdRun = rows[0].metadataParts[0]?.text?.commandRuns?.[0];
    channelId =
      cmdRun?.onTap?.innertubeCommand?.browseEndpoint?.browseId || '';
  }
  const avVm = meta?.image?.decoratedAvatarViewModel;
  if (avVm) {
    if (!channelId) {
      channelId =
        avVm?.rendererContext?.commandContext?.onTap?.innertubeCommand
          ?.browseEndpoint?.browseId || '';
    }
    const avSources = avVm?.avatar?.avatarViewModel?.image?.sources;
    if (Array.isArray(avSources) && avSources.length > 0) {
      channelAvatar = String(avSources[0]?.url || '');
    }
  }
  if (Array.isArray(rows[1]?.metadataParts)) {
    const parts = rows[1].metadataParts
      .map((p: any) => getText(p.text))
      .filter(Boolean);
    if (parts[0]) views = parts[0];
    if (parts[1]) published = parts[1];
  }
  let duration = '';
  const overlays: any[] = lvm?.contentImage?.thumbnailViewModel?.overlays || [];
  for (const ov of overlays) {
    const badges: any[] =
      ov?.thumbnailBottomOverlayViewModel?.badges ||
      ov?.thumbnailOverlayBadgeViewModel?.thumbnailBadges ||
      [];
    for (const b of badges) {
      const t = b?.thumbnailBadgeViewModel?.text;
      if (t) {
        duration = String(t);
        break;
      }
    }
  }
  const imgSources = lvm?.contentImage?.thumbnailViewModel?.image?.sources;
  return {
    videoId: vid,
    title,
    channelName: channelName || 'YouTube',
    channelId,
    channelAvatar,
    views,
    published,
    duration,
    isLive: duration === 'LIVE' || duration === 'ライブ',
    thumbnail: pickThumb(imgSources, vid),
  };
}

function extractVideos(root: unknown): VideoItem[] {
  const items: VideoItem[] = [];
  const seen = new Set<string>();

  function walk(node: unknown) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) walk(node[i]);
      return;
    }
    const obj = node as Record<string, any>;
    const vr = obj.videoRenderer || obj.compactVideoRenderer || obj.gridVideoRenderer;
    const pvr = obj.playlistVideoRenderer;
    const pr =
      obj.playlistRenderer ||
      obj.gridPlaylistRenderer ||
      obj.compactPlaylistRenderer;

    if (vr && vr.videoId && !seen.has(`vid:${vr.videoId}`)) {
      seen.add(`vid:${vr.videoId}`);
      const len = getText(vr.lengthText);
      const badgeLive =
        Array.isArray(vr.badges) &&
        vr.badges.some((b: any) => {
          const lbl =
            b?.metadataBadgeRenderer?.style || b?.metadataBadgeRenderer?.label || '';
          return String(lbl).includes('LIVE');
        });
      const byline = vr.ownerText || vr.longBylineText || vr.shortBylineText;
      const channelId =
        byline?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId ||
        vr.channelThumbnailSupportedRenderers?.channelThumbnailWithLinkRenderer
          ?.navigationEndpoint?.browseEndpoint?.browseId ||
        '';
      const avThumbs =
        vr.channelThumbnailSupportedRenderers?.channelThumbnailWithLinkRenderer
          ?.thumbnail?.thumbnails || vr.channelThumbnail?.thumbnails;
      items.push({
        videoId: vr.videoId,
        title: getText(vr.title),
        channelName: getText(byline) || 'YouTube',
        channelId,
        channelAvatar: Array.isArray(avThumbs) && avThumbs[0]?.url ? String(avThumbs[0].url) : '',
        views: getText(vr.viewCountText || vr.shortViewCountText),
        published: getText(vr.publishedTimeText),
        duration: len,
        isLive: badgeLive || len === 'LIVE',
        thumbnail: pickThumb(vr.thumbnail?.thumbnails, vr.videoId),
      });
    } else if (pvr && pvr.videoId && !seen.has(`vid:${pvr.videoId}`)) {
      seen.add(`vid:${pvr.videoId}`);
      const byline = pvr.shortBylineText || pvr.longBylineText;
      const channelId =
        byline?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId || '';
      const infoRuns = pvr.videoInfo?.runs;
      items.push({
        videoId: pvr.videoId,
        title: getText(pvr.title) || 'YouTube Video',
        channelName: getText(byline) || 'YouTube',
        channelId,
        views: Array.isArray(infoRuns) && infoRuns[0] ? getText(infoRuns[0]) : '',
        published: Array.isArray(infoRuns) && infoRuns[2] ? getText(infoRuns[2]) : '',
        duration: getText(pvr.lengthText),
        isLive: false,
        thumbnail: pickThumb(pvr.thumbnail?.thumbnails, pvr.videoId),
      });
    } else if (pr && pr.playlistId && !seen.has(`pl:${pr.playlistId}`)) {
      seen.add(`pl:${pr.playlistId}`);
      const byline = pr.longBylineText || pr.shortBylineText;
      const channelId =
        byline?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId || '';
      const firstVid = String(pr.navigationEndpoint?.watchEndpoint?.videoId || '');
      const countTxt =
        getText(pr.videoCountText || pr.videoCountShortText) ||
        (pr.videoCount ? `${pr.videoCount} 本の動画` : 'プレイリスト');
      const thumbs =
        pr.thumbnails?.[0]?.thumbnails ||
        pr.thumbnail?.thumbnails ||
        pr.thumbnailRenderer?.playlistVideoThumbnailRenderer?.thumbnail
          ?.thumbnails;
      items.push({
        videoId: firstVid || pr.playlistId,
        playlistId: pr.playlistId,
        isPlaylist: true,
        videoCountText: countTxt,
        title: getText(pr.title) || 'プレイリスト',
        channelName: getText(byline) || 'YouTube',
        channelId,
        views: '',
        published: '',
        duration: countTxt,
        isLive: false,
        thumbnail: pickThumb(thumbs, firstVid),
      });
    } else if (obj.lockupViewModel) {
      const parsed = parseLockupViewModel(obj.lockupViewModel);
      const k = parsed ? getItemKey(parsed) : '';
      if (parsed && !seen.has(k)) {
        seen.add(k);
        items.push(parsed);
      }
    }
    for (const k of Object.keys(obj)) {
      if (
        k === 'videoRenderer' ||
        k === 'compactVideoRenderer' ||
        k === 'gridVideoRenderer' ||
        k === 'playlistVideoRenderer' ||
        k === 'playlistRenderer' ||
        k === 'gridPlaylistRenderer' ||
        k === 'compactPlaylistRenderer' ||
        k === 'lockupViewModel'
      ) {
        continue;
      }
      walk(obj[k]);
    }
  }

  walk(root);
  return items;
}

function extractContinuationToken(node: unknown): string {
  let tok = '';
  function walk(n: unknown) {
    if (tok || !n || typeof n !== 'object') return;
    if (Array.isArray(n)) {
      for (let i = 0; i < n.length; i++) {
        walk(n[i]);
        if (tok) return;
      }
      return;
    }
    const obj = n as Record<string, any>;
    const cir = obj.continuationItemRenderer;
    if (cir) {
      let found =
        cir?.continuationEndpoint?.continuationCommand?.token ||
        cir?.button?.buttonRenderer?.command?.continuationCommand?.token ||
        cir?.button?.buttonViewModel?.onTap?.innertubeCommand
          ?.continuationCommand?.token ||
        '';
      if (!found && Array.isArray(cir?.button?.buttonRenderer?.command?.commandExecutorCommand?.commands)) {
        for (const cmd of cir.button.buttonRenderer.command.commandExecutorCommand.commands) {
          if (cmd?.continuationCommand?.token) {
            found = cmd.continuationCommand.token;
            break;
          }
        }
      }
      if (found) {
        tok = String(found);
        return;
      }
    }
    const civm = obj.continuationItemViewModel;
    if (civm) {
      const found =
        civm?.continuationCommand?.innertubeCommand?.continuationCommand
          ?.token ||
        civm?.continuationCommand?.continuationCommand?.token ||
        '';
      if (found) {
        tok = String(found);
        return;
      }
    }
    for (const k of Object.keys(obj)) {
      walk(obj[k]);
      if (tok) return;
    }
  }
  walk(node);
  return tok;
}

function extractWatchMetaAndCommentToken(nextData: any) {
  const out: {
    title: string;
    author: string;
    authorChannelId: string;
    authorAvatar: string;
    views: string;
    dateText: string;
    description: string;
    commentToken: string;
    relatedToken: string;
    liveChat: LiveChatMeta | null;
  } = {
    title: '',
    author: '',
    authorChannelId: '',
    authorAvatar: '',
    views: '',
    dateText: '',
    description: '',
    commentToken: '',
    relatedToken: '',
    liveChat: null,
  };
  try {
    const tc = nextData?.contents?.twoColumnWatchNextResults;
    const primary: any[] = tc?.results?.results?.contents || [];
    for (const item of primary) {
      const vpi = item?.videoPrimaryInfoRenderer;
      if (vpi) {
        out.title = getText(vpi.title) || out.title;
        const vc = vpi.viewCount?.videoViewCountRenderer;
        out.views = getText(vc?.viewCount || vc?.shortViewCount) || out.views;
        out.dateText = getText(vpi.dateText) || out.dateText;
      }
      const vsi = item?.videoSecondaryInfoRenderer;
      if (vsi) {
        const owner = vsi.owner?.videoOwnerRenderer;
        if (owner) {
          out.author = getText(owner.title) || out.author;
          out.authorChannelId =
            owner?.navigationEndpoint?.browseEndpoint?.browseId ||
            owner?.title?.runs?.[0]?.navigationEndpoint?.browseEndpoint
              ?.browseId ||
            out.authorChannelId;
          const avs = owner?.thumbnail?.thumbnails;
          if (Array.isArray(avs) && avs.length > 0) {
            out.authorAvatar = String(avs[avs.length - 1]?.url || '');
          }
        }
        out.description =
          vsi.attributedDescription?.content ||
          getText(vsi.description) ||
          out.description;
      }
      const isr = item?.itemSectionRenderer;
      if (isr && Array.isArray(isr.contents)) {
        for (const c of isr.contents) {
          const tok =
            c?.continuationItemRenderer?.continuationEndpoint?.continuationCommand
              ?.token;
          if (
            tok &&
            (isr.sectionIdentifier === 'comment-item-section' || !out.commentToken)
          ) {
            out.commentToken = tok;
          }
        }
      }
    }
    const secResults = tc?.secondaryResults?.secondaryResults?.results || [];
    out.relatedToken = extractContinuationToken(secResults);

    const lcr = tc?.conversationBar?.liveChatRenderer;
    if (lcr) {
      const subItems: any[] =
        lcr?.header?.liveChatHeaderRenderer?.viewSelector
          ?.sortFilterSubMenuRenderer?.subMenuItems || [];
      const views: LiveChatViewOption[] = [];
      for (const si of subItems) {
        const c = si?.continuation?.reloadContinuationData?.continuation;
        if (c && String(c).length > 60) {
          views.push({
            title: String(si.title || 'チャット'),
            continuation: String(c),
            selected: Boolean(si.selected),
          });
        }
      }
      let reloadCont = '';
      const lcrConts: any[] = Array.isArray(lcr.continuations)
        ? lcr.continuations
        : [];
      for (const c of lcrConts) {
        const d =
          c?.reloadContinuationData ||
          c?.invalidationContinuationData ||
          c?.timedContinuationData ||
          c?.liveChatReplayContinuationData;
        if (d?.continuation) {
          reloadCont = String(d.continuation);
          break;
        }
      }
      const initCont =
        reloadCont ||
        views.find((v) => v.selected)?.continuation ||
        views[0]?.continuation ||
        '';
      if (initCont) {
        out.liveChat = {
          continuation: initCont,
          isReplay: Boolean(lcr.isReplay),
          views,
        };
      }
    }
  } catch {
    // ignore parse edge cases
  }
  return out;
}

function extractCommentsPage(resData: any): {
  items: CommentItem[];
  nextToken: string;
} {
  const list: CommentItem[] = [];
  const seen = new Set<string>();
  let nextToken = '';

  const payloadByKey = new Map<string, any>();
  const mutations: any[] =
    resData?.frameworkUpdates?.entityBatchUpdate?.mutations || [];
  for (const m of mutations) {
    const cep = m?.payload?.commentEntityPayload;
    if (cep?.key) payloadByKey.set(cep.key, cep);
  }

  const pushPayload = (
    cep: any,
    replyToken = '',
    fallbackReplyText = ''
  ) => {
    if (!cep) return;
    const props = cep.properties || {};
    const authorObj = cep.author || {};
    const toolbar = cep.toolbar || {};
    const id = String(props.commentId || cep.key || '');
    const author = String(authorObj.displayName || 'ユーザー');
    const content = String(props.content?.content || '');
    const published = String(props.publishedTime || '');
    const key = id || `${author}:${content}`;
    if (!content || seen.has(key)) return;
    seen.add(key);
    list.push({
      id: key,
      author,
      authorId:
        authorObj?.channelPageEndpoint?.browseEndpoint?.browseId || '',
      authorAvatar: String(authorObj.avatarThumbnailUrl || ''),
      published,
      text: content,
      likes: String(toolbar.likeCountNotliked || ''),
      replyCount: String(toolbar.replyCount || fallbackReplyText || ''),
      replyToken,
      replies: [],
      repliesNextToken: '',
      repliesOpen: false,
      repliesLoading: false,
    });
  };

  const eps: any[] = resData?.onResponseReceivedEndpoints || [];
  for (const ep of eps) {
    const contItems: any[] =
      ep?.reloadContinuationItemsCommand?.continuationItems ||
      ep?.appendContinuationItemsAction?.continuationItems ||
      [];
    for (const item of contItems) {
      if (item?.commentThreadRenderer) {
        const ctr = item.commentThreadRenderer;
        const cKey = ctr?.commentViewModel?.commentViewModel?.commentKey;
        const crr = ctr?.replies?.commentRepliesRenderer;
        let replyTok = '';
        if (Array.isArray(crr?.contents)) {
          for (const rc of crr.contents) {
            const t =
              rc?.continuationItemRenderer?.continuationEndpoint
                ?.continuationCommand?.token;
            if (t) {
              replyTok = t;
              break;
            }
          }
        }
        if (!replyTok) {
          replyTok =
            crr?.viewReplies?.buttonRenderer?.command?.continuationCommand
              ?.token || '';
        }
        const replyLabel = getText(crr?.viewReplies?.buttonRenderer?.text);
        if (cKey && payloadByKey.has(cKey)) {
          pushPayload(payloadByKey.get(cKey), replyTok, replyLabel);
        } else if (ctr?.comment?.commentRenderer) {
          const cr = ctr.comment.commentRenderer;
          const id = String(cr.commentId || '');
          const author = getText(cr.authorText) || 'ユーザー';
          const content = getText(cr.contentText);
          const key = id || `${author}:${content}`;
          if (content && !seen.has(key)) {
            seen.add(key);
            list.push({
              id: key,
              author,
              authorId: cr?.authorEndpoint?.browseEndpoint?.browseId || '',
              authorAvatar: String(cr?.authorThumbnail?.thumbnails?.[0]?.url || ''),
              published: getText(cr.publishedTimeText),
              text: content,
              likes: getText(cr.voteCount),
              replyCount: replyLabel,
              replyToken: replyTok,
              replies: [],
              repliesNextToken: '',
              repliesOpen: false,
              repliesLoading: false,
            });
          }
        }
      } else if (item?.commentViewModel) {
        const cKey = item.commentViewModel?.commentKey;
        if (cKey && payloadByKey.has(cKey)) {
          pushPayload(payloadByKey.get(cKey));
        }
      } else if (item?.continuationItemRenderer || item?.continuationItemViewModel) {
        const t = extractContinuationToken(item);
        if (t) nextToken = String(t);
      }
    }
  }

  // Fallback walk if mutations weren't matched via endpoints
  if (list.length === 0) {
    for (const cep of payloadByKey.values()) {
      pushPayload(cep);
    }
  }
  if (!nextToken) {
    nextToken = extractContinuationToken(eps);
  }

  return { items: list, nextToken };
}

function parseChannelBrowse(
  data: any,
  channelId: string,
  fallbackTabParams = ''
): { info: ChannelInfo; videos: VideoItem[]; nextToken: string } {
  let title = '';
  let handle = '';
  let subscribers = '';
  let videoCount = '';
  let description = '';
  let avatar = '';
  let banner = '';

  const vm = data?.header?.pageHeaderRenderer?.content?.pageHeaderViewModel;
  if (vm) {
    title =
      getText(vm.title?.dynamicTextViewModel?.text) ||
      data?.header?.pageHeaderRenderer?.pageTitle ||
      '';
    const rows: any[] =
      vm.metadata?.contentMetadataViewModel?.metadataRows || [];
    for (const r of rows) {
      const parts: any[] = r?.metadataParts || [];
      for (const p of parts) {
        const t = getText(p?.text);
        if (!t) continue;
        if (t.startsWith('@') && !handle) handle = t;
        else if (
          (t.includes('登録者') || t.includes('subscriber')) &&
          !subscribers
        )
          subscribers = t;
        else if (
          (t.includes('動画') || t.includes('video')) &&
          !videoCount
        )
          videoCount = t;
      }
    }
    description =
      vm.description?.descriptionPreviewViewModel?.description?.content || '';
    const avImgs =
      vm.image?.decoratedAvatarViewModel?.avatar?.avatarViewModel?.image
        ?.sources || [];
    if (Array.isArray(avImgs) && avImgs.length > 0) {
      avatar = String(avImgs[avImgs.length - 1]?.url || '');
    }
    const bnImgs = vm.banner?.imageBannerViewModel?.image?.sources || [];
    if (Array.isArray(bnImgs) && bnImgs.length > 0) {
      banner = String(bnImgs[bnImgs.length - 1]?.url || '');
    }
  }

  const c4 = data?.header?.c4TabbedHeaderRenderer;
  if (c4) {
    title = title || c4.title || '';
    handle = handle || getText(c4.channelHandleText);
    subscribers = subscribers || getText(c4.subscriberCountText);
    videoCount = videoCount || getText(c4.videosCountText);
    const avs = c4.avatar?.thumbnails || [];
    if (!avatar && avs.length > 0) avatar = String(avs[avs.length - 1]?.url || '');
    const bns = c4.banner?.thumbnails || [];
    if (!banner && bns.length > 0) banner = String(bns[bns.length - 1]?.url || '');
  }

  const tabsRaw: any[] = data?.contents?.twoColumnBrowseResultsRenderer?.tabs || [];
  const tabs: ChannelTabItem[] = [];
  let activeParams = fallbackTabParams;
  let activeTabContent: any = null;
  for (const t of tabsRaw) {
    const tr = t?.tabRenderer;
    if (!tr?.title) continue;
    const params = String(tr?.endpoint?.browseEndpoint?.params || '');
    if (!params && !tr.selected) continue;
    tabs.push({
      title: String(tr.title),
      params,
      selected: Boolean(tr.selected),
    });
    if (tr.selected) {
      activeParams = params || activeParams;
      activeTabContent = tr.content;
    }
  }

  const videos = extractVideos(activeTabContent || data);
  const nextToken = extractContinuationToken(activeTabContent || data);

  return {
    info: {
      channelId,
      title: title || 'チャンネル',
      handle,
      subscribers,
      videoCount,
      description,
      avatar,
      banner,
      tabs,
      activeParams,
    },
    videos,
    nextToken,
  };
}

function parsePlaylistBrowse(
  data: any,
  playlistId: string
): { info: PlaylistInfo; videos: VideoItem[]; nextToken: string } {
  const cleanId = playlistId.replace(/^VL/, '');
  let title = '';
  let author = '';
  let authorId = '';
  let videoCount = '';
  let description = '';
  let thumbnail = '';

  const vm = data?.header?.pageHeaderRenderer?.content?.pageHeaderViewModel;
  if (vm) {
    title =
      getText(vm.title?.dynamicTextViewModel?.text) ||
      data?.header?.pageHeaderRenderer?.pageTitle ||
      '';
    const rows: any[] =
      vm.metadata?.contentMetadataViewModel?.metadataRows || [];
    for (const r of rows) {
      const parts: any[] = r?.metadataParts || [];
      for (const p of parts) {
        const avStackText = p?.avatarStack?.avatarStackViewModel?.text;
        if (avStackText) {
          author = author || getText(avStackText);
          const runs = avStackText?.commandRuns;
          if (Array.isArray(runs)) {
            for (const cr of runs) {
              const bid = cr?.onTap?.innertubeCommand?.browseEndpoint?.browseId;
              if (bid && !authorId) authorId = String(bid);
            }
          }
        }
        const t = getText(p?.text);
        if (!t) continue;
        if (
          (t.includes('本') || t.includes('video')) &&
          /\d/.test(t) &&
          !videoCount
        ) {
          videoCount = t;
        }
      }
    }
    description =
      vm.description?.descriptionPreviewViewModel?.description?.content || '';
    const heroImgs =
      vm.heroImage?.contentPreviewImageViewModel?.image?.sources || [];
    if (Array.isArray(heroImgs) && heroImgs.length > 0) {
      thumbnail = String(heroImgs[heroImgs.length - 1]?.url || '');
    }
  }

  const phr = data?.header?.playlistHeaderRenderer;
  if (phr) {
    title = title || getText(phr.title);
    author = author || getText(phr.ownerText);
    authorId =
      authorId ||
      phr?.ownerEndpoint?.browseEndpoint?.browseId ||
      phr?.ownerText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId ||
      '';
    videoCount = videoCount || getText(phr.numVideosText);
    description = description || getText(phr.descriptionText);
    const bImgs =
      phr?.playlistHeaderBanner?.heroPlaylistThumbnailRenderer?.thumbnail
        ?.thumbnails || [];
    if (!thumbnail && bImgs.length > 0) {
      thumbnail = String(bImgs[bImgs.length - 1]?.url || '');
    }
  }

  const videos = extractVideos(data?.contents || data).filter((v) => !v.isPlaylist);
  const nextToken = extractContinuationToken(data?.contents || data);
  if (!thumbnail && videos[0]?.thumbnail) {
    thumbnail = videos[0].thumbnail;
  }

  return {
    info: {
      playlistId: cleanId,
      title: title || 'プレイリスト',
      author,
      authorId,
      videoCount: videoCount || (videos.length > 0 ? `${videos.length} 本の動画` : ''),
      description,
      thumbnail,
    },
    videos,
    nextToken,
  };
}

function extractPlaylistPanel(nextData: any): {
  title: string;
  author: string;
  items: VideoItem[];
} {
  const pl = nextData?.contents?.twoColumnWatchNextResults?.playlist?.playlist;
  if (!pl || !Array.isArray(pl.contents)) {
    return { title: '', author: '', items: [] };
  }
  const items: VideoItem[] = [];
  const seen = new Set<string>();
  for (const entry of pl.contents) {
    const pvr = entry?.playlistPanelVideoRenderer;
    if (!pvr || !pvr.videoId || seen.has(pvr.videoId)) continue;
    seen.add(pvr.videoId);
    const byline = pvr.shortBylineText || pvr.longBylineText;
    items.push({
      videoId: String(pvr.videoId),
      title: getText(pvr.title) || 'YouTube Video',
      channelName: getText(byline) || 'YouTube',
      channelId:
        byline?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId || '',
      views: '',
      published: '',
      duration: getText(pvr.lengthText),
      isLive: false,
      thumbnail: pickThumb(pvr.thumbnail?.thumbnails, String(pvr.videoId)),
    });
  }
  return {
    title: String(pl.title || getText(pl.titleText) || ''),
    author: getText(pl.ownerName || pl.longBylineText || pl.shortBylineText),
    items,
  };
}

function normalizeImageUrl(raw: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s.startsWith('//')) return `https:${s}`;
  return s;
}

function arrayBufferToBase64DataUrl(buf: ArrayBuffer, contentType?: string | null): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    bin += String.fromCharCode.apply(
      null,
      Array.from(bytes.subarray(i, i + 8192))
    );
  }
  const ctRaw = String(contentType || 'image/jpeg').split(';')[0].trim().toLowerCase();
  const ct = ctRaw.startsWith('image/') ? ctRaw : 'image/jpeg';
  return `data:${ct};base64,${btoa(bin)}`;
}

const Base64Img: React.FC<{
  src?: string;
  alt: string;
  className?: string;
  fallbackVideoId?: string;
  fetchImage: (url: string, fallbackVideoId?: string) => Promise<string>;
  fallback?: React.ReactNode;
}> = ({ src, alt, className = '', fallbackVideoId, fetchImage, fallback = null }) => {
  const normalized = normalizeImageUrl(src || '');
  const hqFallbackUrl = fallbackVideoId
    ? `https://i.ytimg.com/vi/${encodeURIComponent(fallbackVideoId)}/hqdefault.jpg`
    : '';
  const effectiveSrc = normalized || hqFallbackUrl;
  const [dataUrl, setDataUrl] = useState<string>('');
  const [failed, setFailed] = useState<boolean>(false);

  useEffect(() => {
    setDataUrl('');
    setFailed(false);
    if (!effectiveSrc) return;
    let cancelled = false;
    fetchImage(effectiveSrc, fallbackVideoId)
      .then((res) => {
        if (!cancelled) {
          if (res) setDataUrl(res);
          else setFailed(true);
        }
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [effectiveSrc, fallbackVideoId, fetchImage]);

  if (!effectiveSrc) {
    return (
      <span className={`inline-flex items-center justify-center ${className}`}>
        {fallback}
      </span>
    );
  }

  if (failed) {
    return (
      <span className={`inline-flex items-center justify-center ${className}`}>
        {fallback}
      </span>
    );
  }

  if (!dataUrl) {
    return (
      <span
        aria-label={alt}
        className={`block bg-[#111827] animate-pulse ${className}`}
      />
    );
  }

  return <img src={dataUrl} alt={alt} className={className} />;
};

interface KaitoTubeAppProps {
  activeApp: 'kaito-tube' | 'kaito-nico' | 'iptv' | 'kaito-music' | 'kaito-abema';
  onSwitchApp: (app: 'kaito-tube' | 'kaito-nico' | 'iptv' | 'kaito-music' | 'kaito-abema') => void;
}

export default function App({ activeApp, onSwitchApp }: KaitoTubeAppProps) {
  const [regionKey, setRegionKey] = useState<string>('JP|ja');
  const [category, setCategory] = useState<CategoryKey>('trend');
  const [searchInput, setSearchInput] = useState<string>('');
  const [activeQuery, setActiveQuery] = useState<string>('');
  const [view, setView] = useState<'feed' | 'watch' | 'channel' | 'playlist'>('feed');
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  // Feed state
  const [feedLoading, setFeedLoading] = useState<boolean>(true);
  const [feedError, setFeedError] = useState<string>('');
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [feedNextToken, setFeedNextToken] = useState<string>('');
  const [feedEndpoint, setFeedEndpoint] = useState<'search' | 'browse'>('search');
  const [feedMoreLoading, setFeedMoreLoading] = useState<boolean>(false);

  // Watch state
  const [videoId, setVideoId] = useState<string>('');
  const [watchLoading, setWatchLoading] = useState<boolean>(false);
  const [watchTitle, setWatchTitle] = useState<string>('読み込み中...');
  const [watchAuthor, setWatchAuthor] = useState<string>('');
  const [watchAuthorId, setWatchAuthorId] = useState<string>('');
  const [watchAuthorAvatar, setWatchAuthorAvatar] = useState<string>('');
  const [watchStats, setWatchStats] = useState<string>('');
  const [watchDesc, setWatchDesc] = useState<string>('');
  const [descOpen, setDescOpen] = useState<boolean>(false);
  const [streamInfo, setStreamInfo] = useState<StreamInfo | null>(null);
  const [streamMode, setStreamMode] = useState<StreamMode>('normal');
  const [selectedQualIdx, setSelectedQualIdx] = useState<number>(0);
  const [playSeq, setPlaySeq] = useState<number>(0);
  const [streamError, setStreamError] = useState<string>('');
  const [relatedVideos, setRelatedVideos] = useState<VideoItem[]>([]);
  const [relatedNextToken, setRelatedNextToken] = useState<string>('');
  const [relatedMoreLoading, setRelatedMoreLoading] = useState<boolean>(false);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [commentsLoading, setCommentsLoading] = useState<boolean>(false);
  const [commentNextToken, setCommentNextToken] = useState<string>('');
  const [commentsMoreLoading, setCommentsMoreLoading] = useState<boolean>(false);

  // Settings & Autoplay state (ON by default)
  const [autoPlayOnLoad, setAutoPlayOnLoad] = useState<boolean>(() =>
    readBoolSetting('kt_auto_start', true)
  );
  const [autoPlayNext, setAutoPlayNext] = useState<boolean>(() =>
    readBoolSetting('kt_auto_next', true)
  );
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);

  // Live Chat state
  const [liveChatMeta, setLiveChatMeta] = useState<LiveChatMeta | null>(null);
  const [liveChatViewIdx, setLiveChatViewIdx] = useState<number>(0);
  const [liveChatMessages, setLiveChatMessages] = useState<LiveChatMessage[]>([]);
  const [liveChatOpen, setLiveChatOpen] = useState<boolean>(true);
  const [liveChatPaused, setLiveChatPaused] = useState<boolean>(false);
  const [liveChatLoading, setLiveChatLoading] = useState<boolean>(false);
  const [liveChatEnded, setLiveChatEnded] = useState<boolean>(false);
  const [liveChatError, setLiveChatError] = useState<string>('');
  const [liveChatAutoScroll, setLiveChatAutoScroll] = useState<boolean>(true);

  // Watch Playlist Queue state
  const [activePlaylistId, setActivePlaylistId] = useState<string>('');
  const [playlistQueueTitle, setPlaylistQueueTitle] = useState<string>('');
  const [playlistQueue, setPlaylistQueue] = useState<VideoItem[]>([]);
  const [playlistAutoplay, setPlaylistAutoplay] = useState<boolean>(() =>
    readBoolSetting('kt_auto_next', true)
  );
  const [playlistLoop, setPlaylistLoop] = useState<boolean>(false);
  const [playlistShuffle, setPlaylistShuffle] = useState<boolean>(false);

  // Playlist View state
  const [playlistId, setPlaylistId] = useState<string>('');
  const [playlistInfo, setPlaylistInfo] = useState<PlaylistInfo | null>(null);
  const [playlistVideos, setPlaylistVideos] = useState<VideoItem[]>([]);
  const [playlistNextToken, setPlaylistNextToken] = useState<string>('');
  const [playlistLoading, setPlaylistLoading] = useState<boolean>(false);
  const [playlistMoreLoading, setPlaylistMoreLoading] = useState<boolean>(false);
  const [playlistError, setPlaylistError] = useState<string>('');
  const [playlistDescOpen, setPlaylistDescOpen] = useState<boolean>(false);

  // Channel state
  const [channelId, setChannelId] = useState<string>('');
  const [channelInfo, setChannelInfo] = useState<ChannelInfo | null>(null);
  const [channelVideos, setChannelVideos] = useState<VideoItem[]>([]);
  const [channelNextToken, setChannelNextToken] = useState<string>('');
  const [channelLoading, setChannelLoading] = useState<boolean>(false);
  const [channelMoreLoading, setChannelMoreLoading] = useState<boolean>(false);
  const [channelError, setChannelError] = useState<string>('');
  const [channelDescOpen, setChannelDescOpen] = useState<boolean>(false);

  // Utility feedback
  const [toastMsg, setToastMsg] = useState<string>('');
  const [copiedHtml, setCopiedHtml] = useState<boolean>(false);

  // Refs for Origin:null sandboxed bridge & media sync
  const bridgeFrameRef = useRef<HTMLIFrameElement | null>(null);
  const bridgeReadyRef = useRef<boolean>(false);
  const bridgeQueueRef = useRef<any[]>([]);
  const reqIdRef = useRef<number>(0);
  const pendingReqsRef = useRef<
    Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>
  >(new Map());
  const visitorDataByClientRef = useRef<Record<string, string>>({});

  // Base64 image cache & concurrency pool
  const imgCacheRef = useRef<Map<string, string>>(new Map());
  const imgInflightRef = useRef<Map<string, Promise<string>>>(new Map());
  const imgActiveCountRef = useRef<number>(0);
  const imgTaskQueueRef = useRef<Array<() => void>>([]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioOnlyRef = useRef<HTMLAudioElement | null>(null);
  const activeAudioUrlRef = useRef<string>('');
  const resumeTimeRef = useRef<number>(0);
  const shouldAutoStartRef = useRef<boolean>(readBoolSetting('kt_auto_start', true));
  const feedReqTokenRef = useRef<number>(0);
  const watchReqTokenRef = useRef<number>(0);
  const channelReqTokenRef = useRef<number>(0);
  const playlistReqTokenRef = useRef<number>(0);
  const feedSentinelRef = useRef<HTMLDivElement | null>(null);
  const relatedSentinelRef = useRef<HTMLDivElement | null>(null);
  const channelSentinelRef = useRef<HTMLDivElement | null>(null);
  const playlistSentinelRef = useRef<HTMLDivElement | null>(null);
  const liveChatSessionRef = useRef<number>(0);
  const liveChatTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const liveChatContRef = useRef<string>('');
  const liveChatReplayFlagRef = useRef<boolean>(false);
  const liveChatSeenIdsRef = useRef<Set<string>>(new Set());
  const liveChatErrCountRef = useRef<number>(0);
  const liveChatListRef = useRef<HTMLDivElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    document.title = 'Google';
  }, []);

  const applyGoogleMediaSession = useCallback(() => {
    document.title = 'Google';
    try {
      if ('mediaSession' in navigator) {
        if (typeof MediaMetadata !== 'undefined') {
          navigator.mediaSession.metadata = new MediaMetadata({
            title: 'Google',
            artist: 'Google',
            album: 'Google',
          });
        }
      }
    } catch {
      // ignore unsupported browsers
    }
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(''), 2300);
    return () => clearTimeout(t);
  }, [toastMsg]);

  // Initialize Origin:null sandboxed iframe bridge
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const d = ev.data;
      if (!d || typeof d !== 'object') return;
      if (d.type === 'KT_BRIDGE_READY') {
        bridgeReadyRef.current = true;
        while (bridgeQueueRef.current.length > 0) {
          bridgeFrameRef.current?.contentWindow?.postMessage(
            bridgeQueueRef.current.shift(),
            '*'
          );
        }
        return;
      }
      if (d.type === 'KT_BRIDGE_RES') {
        const p = pendingReqsRef.current.get(d.id);
        if (!p) return;
        pendingReqsRef.current.delete(d.id);
        if (d.ok) p.resolve(d);
        else p.reject(new Error(d.error || `HTTP ${d.status}`));
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const bridgeSrcdoc =
    "<!DOCTYPE html><html><head><meta name='referrer' content='no-referrer'></he" +
    "ad><body><scr" +
    "ipt>" +
    "function abToDataUrl(buf, ctRaw) {" +
    "  const bytes = new Uint8Array(buf);" +
    "  let bin = '';" +
    "  for (let i = 0; i < bytes.length; i += 8192) {" +
    "    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));" +
    "  }" +
    "  const ctClean = String(ctRaw || 'image/jpeg').split(';')[0].trim().toLowerCase();" +
    "  const ct = ctClean.indexOf('image/') === 0 ? ctClean : 'image/jpeg';" +
    "  return 'data:' + ct + ';base64,' + btoa(bin);" +
    "}" +
    "window.addEventListener('message', async (ev) => {" +
    "  const d = ev.data;" +
    "  if (!d || d.type !== 'KT_BRIDGE_FETCH') return;" +
    "  try {" +
    "    const opts = { method: d.method || 'GET', mode: 'cors', credentials: 'omit', cache: 'no-store' };" +
    "    if (d.body) {" +
    "      opts.headers = { 'Content-Type': 'text/plain;charset=UTF-8' };" +
    "      opts.body = typeof d.body === 'string' ? d.body : JSON.stringify(d.body);" +
    "    }" +
    "    const r = await fetch(d.url, opts);" +
    "    if (d.asDataUrl) {" +
    "      if (!r.ok) { ev.source.postMessage({ type: 'KT_BRIDGE_RES', id: d.id, ok: false, status: r.status, error: 'HTTP ' + r.status }, '*'); return; }" +
    "      const ab = await r.arrayBuffer();" +
    "      const dataUrl = abToDataUrl(ab, r.headers.get('content-type'));" +
    "      ev.source.postMessage({ type: 'KT_BRIDGE_RES', id: d.id, ok: true, status: r.status, dataUrl }, '*');" +
    "      return;" +
    "    }" +
    "    if (d.asArrayBuffer) {" +
    "      if (!r.ok) { ev.source.postMessage({ type: 'KT_BRIDGE_RES', id: d.id, ok: false, status: r.status, error: 'HTTP ' + r.status }, '*'); return; }" +
    "      const ab = await r.arrayBuffer();" +
    "      ev.source.postMessage({ type: 'KT_BRIDGE_RES', id: d.id, ok: true, status: r.status, buffer: ab, contentType: r.headers.get('content-type') || '' }, '*', [ab]);" +
    "      return;" +
    "    }" +
    "    const text = await r.text();" +
    "    let json = null;" +
    "    try { json = JSON.parse(text); } catch (_) {}" +
    "    ev.source.postMessage({ type: 'KT_BRIDGE_RES', id: d.id, ok: r.ok, status: r.status, text, json }, '*');" +
    "  } catch (err) {" +
    "    ev.source.postMessage({ type: 'KT_BRIDGE_RES', id: d.id, ok: false, error: String(err && err.message || err) }, '*');" +
    "  }" +
    "});" +
    "window.parent.postMessage({ type: 'KT_BRIDGE_READY' }, '*');" +
    "</scr" +
    "ipt></bo" +
    "dy></html>";

  const bridgeFetch = useCallback(
    (
      url: string,
      method = 'POST',
      body: unknown = null,
      timeoutMs = 15000,
      asDataUrl = false,
      asArrayBuffer = false
    ) => {
      return new Promise<any>((resolve, reject) => {
        const id = ++reqIdRef.current;
        const timer = setTimeout(() => {
          if (pendingReqsRef.current.has(id)) {
            pendingReqsRef.current.delete(id);
            reject(new Error('通信タイムアウト'));
          }
        }, timeoutMs);
        pendingReqsRef.current.set(id, {
          resolve: (res) => {
            clearTimeout(timer);
            resolve(res);
          },
          reject: (err) => {
            clearTimeout(timer);
            reject(err);
          },
        });
        const msg = {
          type: 'KT_BRIDGE_FETCH',
          id,
          url,
          method,
          body,
          asDataUrl,
          asArrayBuffer,
        };
        if (bridgeReadyRef.current && bridgeFrameRef.current?.contentWindow) {
          bridgeFrameRef.current.contentWindow.postMessage(msg, '*');
        } else {
          bridgeQueueRef.current.push(msg);
        }
      });
    },
    []
  );

  const fetchSingleUrlBase64 = useCallback(
    async (url: string): Promise<string> => {
      try {
        const res = await bridgeFetch(url, 'GET', null, 12000, true);
        const dataUrl = String(res?.dataUrl || '');
        if (dataUrl.startsWith('data:image/')) return dataUrl;
      } catch {
        // try direct CORS fetch from window as backup
      }
      try {
        const r = await fetch(url, {
          mode: 'cors',
          credentials: 'omit',
          cache: 'no-store',
          referrerPolicy: 'no-referrer',
        });
        if (r.ok) {
          const ab = await r.arrayBuffer();
          const dataUrl = arrayBufferToBase64DataUrl(ab, r.headers.get('content-type'));
          if (dataUrl.startsWith('data:image/')) return dataUrl;
        }
      } catch {
        // fallback to same-origin backend Base64 proxy
      }
      const proxyRes = await fetch(`/api/thumb-base64?url=${encodeURIComponent(url)}`);
      if (!proxyRes.ok) throw new Error(`HTTP ${proxyRes.status}`);
      const proxyJson = await proxyRes.json();
      const proxyDataUrl = String(proxyJson?.dataUrl || '');
      if (!proxyDataUrl.startsWith('data:image/')) {
        throw new Error('Invalid base64 image');
      }
      return proxyDataUrl;
    },
    [bridgeFetch]
  );

  const fetchImageBase64 = useCallback(
    (rawUrl: string, fallbackVideoId?: string): Promise<string> => {
      const url = normalizeImageUrl(rawUrl);
      const fallbackUrl = fallbackVideoId
        ? `https://i.ytimg.com/vi/${encodeURIComponent(fallbackVideoId)}/hqdefault.jpg`
        : '';
      const primary = url || fallbackUrl;
      if (!primary) return Promise.resolve('');
      if (primary.startsWith('data:')) return Promise.resolve(primary);
      const cached = imgCacheRef.current.get(primary);
      if (cached) return Promise.resolve(cached);
      const inflight = imgInflightRef.current.get(primary);
      if (inflight) return inflight;

      const promise = new Promise<string>((resolve, reject) => {
        const run = async () => {
          imgActiveCountRef.current += 1;
          try {
            let dataUrl = '';
            try {
              dataUrl = await fetchSingleUrlBase64(primary);
            } catch {
              if (fallbackUrl && fallbackUrl !== primary) {
                dataUrl = await fetchSingleUrlBase64(fallbackUrl);
              } else {
                throw new Error('Image fetch failed');
              }
            }
            if (!dataUrl.startsWith('data:')) {
              throw new Error('Invalid base64 image');
            }
            if (imgCacheRef.current.size >= 240) {
              const oldest = imgCacheRef.current.keys().next().value;
              if (oldest) imgCacheRef.current.delete(oldest);
            }
            imgCacheRef.current.set(primary, dataUrl);
            resolve(dataUrl);
          } catch (err) {
            reject(err);
          } finally {
            imgActiveCountRef.current = Math.max(0, imgActiveCountRef.current - 1);
            imgInflightRef.current.delete(primary);
            const next = imgTaskQueueRef.current.shift();
            if (next) next();
          }
        };

        if (imgActiveCountRef.current < 8) {
          run();
        } else {
          imgTaskQueueRef.current.push(run);
        }
      });

      imgInflightRef.current.set(primary, promise);
      return promise;
    },
    [fetchSingleUrlBase64]
  );

  const ytInnerTube = useCallback(
    async (
      endpoint: string,
      payload: Record<string, unknown>,
      clientKey: InnerTubeClientKey = 'WEB',
      overrideRegionKey?: string,
      opts?: { skipVisitorData?: boolean }
    ) => {
      const reg =
        REGION_META[overrideRegionKey || regionKey] || REGION_META['JP|ja'];
      const clients = getClients(reg.gl, reg.hl);
      const client: Record<string, unknown> = { ...clients[clientKey] };
      if (!opts?.skipVisitorData) {
        const savedVd =
          visitorDataByClientRef.current[clientKey] ||
          visitorDataByClientRef.current.WEB ||
          '';
        if (savedVd && !client.visitorData) {
          client.visitorData = savedVd;
        }
      }
      const extraPayload: Record<string, unknown> = { ...payload };
      if (
        endpoint === 'player' &&
        !extraPayload.playbackContext &&
        (clientKey === 'WEB' ||
          clientKey === 'WEB_SAFARI' ||
          clientKey === 'MWEB' ||
          clientKey === 'TVHTML5')
      ) {
        extraPayload.playbackContext = {
          contentPlaybackContext: { signatureTimestamp: 20795 },
        };
      }
      const body = { context: { client }, ...extraPayload };
      let lastErr: unknown = null;
      for (const base of YT_API_BASES) {
        try {
          const res = await bridgeFetch(
            `${base}/${endpoint}?prettyPrint=false`,
            'POST',
            body
          );
          if (res?.json) {
            if (res.json.error) {
              throw new Error(
                `HTTP ${res.json.error.code || ''} ${res.json.error.message || 'InnerTube Error'}`
              );
            }
            const vd = res.json?.responseContext?.visitorData;
            if (vd && typeof vd === 'string') {
              visitorDataByClientRef.current[clientKey] = vd;
            }
            return res.json;
          }
        } catch (err) {
          lastErr = err;
        }
      }
      throw lastErr instanceof Error
        ? lastErr
        : new Error('InnerTube API通信エラー');
    },
    [bridgeFetch, regionKey]
  );

  const loadFeed = useCallback(
    async (opts?: {
      cat?: CategoryKey;
      q?: string;
      regKey?: string;
    }) => {
      const targetCat = opts?.cat ?? category;
      const targetQ = opts?.q ?? '';
      const targetRegKey = opts?.regKey ?? regionKey;
      const reg = REGION_META[targetRegKey] || REGION_META['JP|ja'];
      const reqToken = ++feedReqTokenRef.current;

      try {
        videoRef.current?.pause();
        audioRef.current?.pause();
        audioOnlyRef.current?.pause();
      } catch {
        // ignore
      }
      setView('feed');
      setCategory(targetCat);
      setActiveQuery(targetQ);
      setFeedLoading(true);
      setFeedError('');
      setFeedNextToken('');
      setFeedMoreLoading(false);

      try {
        let list: VideoItem[] = [];
        let nextTok = '';
        let endpoint: 'search' | 'browse' = 'search';

        if (targetQ) {
          const data = await ytInnerTube(
            'search',
            { query: targetQ },
            'WEB',
            targetRegKey
          );
          list = extractVideos(data);
          nextTok = extractContinuationToken(data);
          endpoint = 'search';
        } else if (targetCat === 'trend') {
          try {
            const browseData = await ytInnerTube(
              'browse',
              { browseId: 'FEtrending' },
              'WEB',
              targetRegKey
            );
            list = extractVideos(browseData);
            if (list.length > 0) {
              nextTok = extractContinuationToken(browseData);
              endpoint = 'browse';
            }
          } catch {
            // fallback to search
          }
          if (list.length === 0) {
            const searchData = await ytInnerTube(
              'search',
              { query: reg.trendQuery, params: 'EgIQAQ==' },
              'WEB',
              targetRegKey
            );
            list = extractVideos(searchData);
            nextTok = extractContinuationToken(searchData);
            endpoint = 'search';
          }
        } else {
          const catMap = CATEGORY_QUERIES[targetCat];
          const catQ = catMap[reg.gl] || catMap.JP;
          const searchData = await ytInnerTube(
            'search',
            { query: catQ, params: 'EgIQAQ==' },
            'WEB',
            targetRegKey
          );
          list = extractVideos(searchData);
          nextTok = extractContinuationToken(searchData);
          endpoint = 'search';
        }

        if (feedReqTokenRef.current !== reqToken) return;
        setVideos(list);
        setFeedEndpoint(endpoint);
        setFeedNextToken(nextTok);
      } catch (err) {
        if (feedReqTokenRef.current === reqToken) {
          setFeedError(
            err instanceof Error ? err.message : '動画一覧の取得に失敗しました'
          );
        }
      } finally {
        if (feedReqTokenRef.current === reqToken) {
          setFeedLoading(false);
        }
      }
    },
    [category, regionKey, ytInnerTube]
  );

  const loadMoreFeed = useCallback(async () => {
    if (!feedNextToken || feedMoreLoading) return;
    const reqToken = feedReqTokenRef.current;
    const cont = feedNextToken;
    setFeedMoreLoading(true);
    try {
      const data = await ytInnerTube(
        feedEndpoint,
        { continuation: cont },
        'WEB',
        regionKey
      );
      if (feedReqTokenRef.current !== reqToken) return;
      const more = extractVideos(data);
      const nextTok = extractContinuationToken(data);
      setVideos((prev) => {
        const seen = new Set(prev.map(getItemKey));
        const merged = [...prev];
        for (const item of more) {
          const k = getItemKey(item);
          if (!seen.has(k)) {
            seen.add(k);
            merged.push(item);
          }
        }
        return merged;
      });
      setFeedNextToken(nextTok && nextTok !== cont ? nextTok : '');
    } catch {
      // ignore transient pagination error
    } finally {
      if (feedReqTokenRef.current === reqToken) {
        setFeedMoreLoading(false);
      }
    }
  }, [feedEndpoint, feedMoreLoading, feedNextToken, regionKey, ytInnerTube]);

  const getCodecPriority = (mime?: string) => {
    const m = String(mime || '').toLowerCase();
    if (m.includes('avc1')) return 3;
    if (m.includes('mp4') && !m.includes('av01')) return 2;
    if (m.includes('av01')) return 1;
    return 0;
  };

  const canBrowserPlayVideo = (mime?: string) => {
    try {
      const m = String(mime || '');
      if (!m) return true;
      const el = document.createElement('video');
      return el.canPlayType(m) !== '';
    } catch {
      return true;
    }
  };

  const canBrowserPlayAudio = (mime?: string) => {
    try {
      const m = String(mime || '');
      if (!m) return true;
      const el = document.createElement('audio');
      return el.canPlayType(m) !== '';
    } catch {
      return true;
    }
  };

  const supportsNativeHls = () => {
    try {
      const el = document.createElement('video');
      return el.canPlayType('application/vnd.apple.mpegurl') !== '';
    } catch {
      return false;
    }
  };

  const parseClientPlayer = useCallback(
    (p: any, clientKey: string) => {
      const sd = p?.streamingData;
      if (!sd) return null;

      const combined: StreamFormat[] = [];
      for (const f of sd.formats || []) {
        if (f?.url && canBrowserPlayVideo(f.mimeType)) {
          combined.push({
            url: f.url,
            audioUrl: '',
            label: f.qualityLabel || (f.height ? `${f.height}p` : '360p'),
            height: f.height || 360,
            hasAudio: true,
            codecScore: getCodecPriority(f.mimeType),
            clientKey,
            mimeType: cleanMimeType(f.mimeType) || 'video/mp4',
            contentLength: Number(f.contentLength || 0) || extractClenFromUrl(f.url),
          });
        }
      }
      combined.sort((a, b) => b.height - a.height);

      const adaptive: any[] = (sd.adaptiveFormats || []).filter(
        (f: any) => f && f.url
      );
      const audioTracks = adaptive.filter((f) => {
        const m = String(f.mimeType || '');
        return m.startsWith('audio/') && canBrowserPlayAudio(m);
      });
      const rankedAudioRaw = audioTracks
        .map((f) => {
          const m = String(f.mimeType || '').toLowerCase();
          const bitrate = Number(f.bitrate || f.averageBitrate || 0);
          const kbps = bitrate > 0 ? Math.round(bitrate / 1000) : 0;
          const isMp4 = m.includes('mp4a') || m.includes('mp4');
          const codecLabel = m.includes('mp4a')
            ? 'AAC'
            : m.includes('opus')
              ? 'Opus'
              : isMp4
                ? 'M4A'
                : 'Audio';
          const label = kbps > 0 ? `${kbps}kbps (${codecLabel})` : codecLabel;
          const score = bitrate + (isMp4 ? 1000000 : 0);
          return {
            url: String(f.url),
            audioUrl: '',
            label,
            height: 0,
            hasAudio: true,
            codecScore: score,
            bitrate: kbps,
            isAudioOnly: true,
            clientKey,
            mimeType: cleanMimeType(f.mimeType) || (isMp4 ? 'audio/mp4' : 'audio/webm'),
            contentLength: Number(f.contentLength || 0) || extractClenFromUrl(String(f.url)),
          } as StreamFormat;
        })
        .sort((a, b) => (b.codecScore ?? 0) - (a.codecScore ?? 0));

      const audioByLabel = new Map<string, StreamFormat>();
      for (const track of rankedAudioRaw) {
        if (!audioByLabel.has(track.label)) {
          audioByLabel.set(track.label, track);
        }
      }
      const audioList = Array.from(audioByLabel.values());

      const bestAudio =
        audioTracks.find((f) => String(f.mimeType || '').includes('mp4a')) ||
        audioTracks.find((f) => String(f.mimeType || '').includes('mp4')) ||
        audioTracks[0] ||
        null;

      const byLabel = new Map<string, StreamFormat>();
      for (const f of adaptive) {
        const mime = String(f.mimeType || '');
        if (mime.startsWith('video/') && canBrowserPlayVideo(mime)) {
          const label = f.qualityLabel || (f.height ? `${f.height}p` : '');
          if (!label) continue;
          const score = getCodecPriority(mime);
          const prev = byLabel.get(label);
          if (!prev || score > (prev.codecScore ?? -1)) {
            byLabel.set(label, {
              url: f.url,
              audioUrl: bestAudio ? bestAudio.url : '',
              label,
              height: f.height || 0,
              hasAudio: false,
              codecScore: score,
              clientKey,
              mimeType: cleanMimeType(mime) || 'video/mp4',
              contentLength: Number(f.contentLength || 0) || extractClenFromUrl(String(f.url)),
            });
          }
        }
      }
      const hqList = Array.from(byLabel.values()).sort(
        (a, b) => b.height - a.height
      );

      return {
        clientKey,
        videoDetails: (p.videoDetails || {}) as StreamInfo['videoDetails'],
        combined,
        hqList,
        audioList,
        hlsManifestUrl: String(sd.hlsManifestUrl || ''),
      };
    },
    []
  );

  const dedupeFormats = (list: StreamFormat[]): StreamFormat[] => {
    const out: StreamFormat[] = [];
    const seen = new Set<string>();
    for (const item of list) {
      if (!item?.url || seen.has(item.url)) continue;
      seen.add(item.url);
      out.push(item);
    }
    return out;
  };

  const probeRangeUrl = useCallback(
    async (rawUrl: string): Promise<boolean> => {
      if (!rawUrl) return false;
      try {
        const target = rawUrl.includes('range=')
          ? rawUrl
          : `${rawUrl}${rawUrl.includes('?') ? '&' : '?'}range=0-1023`;
        await bridgeFetch(target, 'GET', null, 4500);
        return true;
      } catch {
        return false;
      }
    },
    [bridgeFetch]
  );

  const probeHlsManifest = useCallback(
    async (manifestUrl: string): Promise<boolean> => {
      if (!manifestUrl) return false;
      try {
        const extractFirstUri = (txt: string, base: string): string => {
          const lines = String(txt || '').split(/\r?\n/);
          for (const raw of lines) {
            const line = raw.trim();
            if (!line) continue;
            if (line.startsWith('#')) {
              const m = line.match(/URI="([^"]+)"/i);
              if (m && m[1]) {
                try {
                  return new URL(m[1], base).href;
                } catch {
                  return m[1];
                }
              }
              continue;
            }
            try {
              return new URL(line, base).href;
            } catch {
              return line;
            }
          }
          return '';
        };

        const res1 = await bridgeFetch(manifestUrl, 'GET', null, 4500);
        const firstUri = extractFirstUri(res1?.text || '', manifestUrl);
        if (!firstUri) return true;
        if (firstUri.includes('.m3u8')) {
          const res2 = await bridgeFetch(firstUri, 'GET', null, 4500);
          const segUri = extractFirstUri(res2?.text || '', firstUri);
          if (!segUri) return true;
          return await probeRangeUrl(segUri);
        }
        return await probeRangeUrl(firstUri);
      } catch {
        return false;
      }
    },
    [bridgeFetch, probeRangeUrl]
  );

  const resolveDirectStreams = useCallback(
    async (vid: string): Promise<StreamInfo | null> => {
      const nativeHls = supportsNativeHls();
      type ClientParsed = NonNullable<ReturnType<typeof parseClientPlayer>> & {
        combinedOk?: boolean;
        hqTopOk?: boolean;
        hqLowOk?: boolean;
        hqAudioOk?: boolean;
        hlsOk?: boolean;
        status?: string;
      };
      const results: ClientParsed[] = [];
      const diag: string[] = [];

      const fetchClient = async (
        clientKey: InnerTubeClientKey,
        forceVisitorId = false
      ): Promise<ClientParsed | null> => {
        const tag = forceVisitorId ? `${clientKey}*` : clientKey;
        try {
          const needsDedicatedVisitor =
            clientKey === 'ANDROID_VR' ||
            clientKey === 'ANDROID_VR_ALT' ||
            clientKey === 'VISIONOS';
          if (
            forceVisitorId ||
            (needsDedicatedVisitor && !visitorDataByClientRef.current[clientKey])
          ) {
            await ytInnerTube(
              'visitor_id',
              {},
              clientKey,
              undefined,
              { skipVisitorData: true }
            ).catch(() => null);
          }

          let p = await ytInnerTube(
            'player',
            {
              videoId: vid,
              contentCheckOk: true,
              racyCheckOk: true,
            },
            clientKey
          );
          let status = p?.playabilityStatus?.status || 'NO_STATUS';

          // If rejected for login/bot check and we haven't refreshed visitor_id yet, refresh once
          if (
            !forceVisitorId &&
            (status === 'LOGIN_REQUIRED' || status === 'UNPLAYABLE')
          ) {
            const vRes = await ytInnerTube(
              'visitor_id',
              {},
              clientKey,
              undefined,
              { skipVisitorData: true }
            ).catch(() => null);
            if (vRes?.responseContext?.visitorData) {
              p = await ytInnerTube(
                'player',
                {
                  videoId: vid,
                  contentCheckOk: true,
                  racyCheckOk: true,
                },
                clientKey
              );
              status = p?.playabilityStatus?.status || 'NO_STATUS';
            }
          }

          const parsed = parseClientPlayer(p, clientKey) as ClientParsed | null;
          if (
            !parsed ||
            (parsed.combined.length === 0 &&
              parsed.hqList.length === 0 &&
              parsed.audioList.length === 0 &&
              !parsed.hlsManifestUrl)
          ) {
            diag.push(`${tag}:${status}`);
            return null;
          }

          let combinedOk = false;
          let hqTopOk = false;
          let hqLowOk = false;
          let hqAudioOk = true;
          let hlsOk = false;
          const probes: Array<Promise<void>> = [];
          if (parsed.combined.length > 0) {
            probes.push(
              probeRangeUrl(parsed.combined[0].url).then((ok) => {
                combinedOk = ok;
              })
            );
          }
          const audioProbeUrl =
            parsed.audioList[0]?.url || parsed.hqList[0]?.audioUrl || '';
          if (parsed.hqList.length > 0) {
            probes.push(
              probeRangeUrl(parsed.hqList[0].url).then((ok) => {
                hqTopOk = ok;
              })
            );
            const lowTrack = parsed.hqList.find(
              (f) => f.height > 0 && f.height <= 360
            );
            if (lowTrack && lowTrack.url !== parsed.hqList[0].url) {
              probes.push(
                probeRangeUrl(lowTrack.url).then((ok) => {
                  hqLowOk = ok;
                })
              );
            }
          }
          if (audioProbeUrl) {
            probes.push(
              probeRangeUrl(audioProbeUrl).then((ok) => {
                hqAudioOk = ok;
              })
            );
          } else if (parsed.audioList.length === 0) {
            hqAudioOk = false;
          }
          if (nativeHls && parsed.hlsManifestUrl) {
            probes.push(
              probeHlsManifest(parsed.hlsManifestUrl).then((ok) => {
                hlsOk = ok;
              })
            );
          }
          await Promise.all(probes);
          parsed.status = status;
          parsed.combinedOk = combinedOk;
          parsed.hqTopOk = hqTopOk && hqAudioOk;
          parsed.hqLowOk = (hqTopOk || hqLowOk) && hqAudioOk;
          parsed.hqAudioOk = hqAudioOk;
          parsed.hlsOk = hlsOk;
          const anyHqOk = parsed.hqTopOk || parsed.hqLowOk;
          diag.push(
            `${tag}:${status}` +
              (parsed.combined.length
                ? `(mux:${combinedOk ? 'OK' : '403'})`
                : '') +
              (parsed.hlsManifestUrl
                ? `(hls:${hlsOk ? 'OK' : '403'})`
                : '') +
              (parsed.hqList.length
                ? `(hq:${anyHqOk ? 'OK' : hqAudioOk ? '403' : 'a403'})`
                : '')
          );
          return parsed;
        } catch {
          diag.push(`${tag}:ERR`);
          return null;
        }
      };

      const hasVerifiedVideo = () =>
        results.some(
          (r) =>
            r.combinedOk ||
            r.hqTopOk ||
            r.hqLowOk ||
            (nativeHls && r.hlsOk)
        );
      const hasVerifiedAudio = () =>
        results.some(
          (r) => r.hqAudioOk || r.combinedOk || (nativeHls && r.hlsOk)
        );

      // Step 1: Primary PO-token-free client (ANDROID_VR 1.60.19) — fast single request
      const vrPrimary = await fetchClient('ANDROID_VR', false);
      if (vrPrimary) results.push(vrPrimary);

      // Step 2: Only if primary didn't verify both video and audio, query Android / iOS / VR-alt
      if (!hasVerifiedVideo() || !hasVerifiedAudio()) {
        for (const k of ['ANDROID', 'ANDROID_VR_ALT', 'IOS', 'VISIONOS'] as const) {
          const r = await fetchClient(k, false);
          if (r) results.push(r);
          if (
            results.some((x) => (x.combinedOk || x.hqTopOk || (nativeHls && x.hlsOk)) && x.hqAudioOk)
          ) {
            break;
          }
        }
      }

      // Step 3: Extended fallbacks only if still missing verified playable audio/video
      if (!hasVerifiedVideo() || !hasVerifiedAudio()) {
        for (const k of ['ANDROID_SDKLESS', 'IOS_ALT', 'TVHTML5'] as const) {
          const r = await fetchClient(k, false);
          if (r) results.push(r);
          if (hasVerifiedVideo() && hasVerifiedAudio()) break;
        }
      }

      if (results.length === 0) {
        return {
          clientKey: '',
          videoDetails: {},
          combined: [],
          hqList: [],
          audioList: [],
          hlsManifestUrl: '',
          diag: diag.join(' / '),
        };
      }

      let bestDetails: StreamInfo['videoDetails'] = {};
      for (const r of results) {
        if (r.videoDetails?.title) {
          bestDetails = r.videoDetails;
          break;
        }
      }

      const clientOrder = [
        'ANDROID_VR',
        'ANDROID_VR_ALT',
        'ANDROID',
        'ANDROID_SDKLESS',
        'IOS',
        'IOS_ALT',
        'VISIONOS',
        'TVHTML5',
      ];
      results.sort(
        (a, b) =>
          clientOrder.indexOf(a.clientKey) - clientOrder.indexOf(b.clientKey)
      );

      const verifiedCombined: StreamFormat[] = [];
      const unverifiedCombined: StreamFormat[] = [];
      for (const r of results) {
        if (r.combinedOk) {
          verifiedCombined.push(...r.combined.map((f) => ({ ...f, verified: true })));
        } else {
          unverifiedCombined.push(...r.combined);
        }
      }

      const verifiedHlsRes = results.find((r) => r.hlsManifestUrl && r.hlsOk);
      const anyHlsRes = results.find((r) => r.hlsManifestUrl);
      const bestHls =
        verifiedHlsRes?.hlsManifestUrl || anyHlsRes?.hlsManifestUrl || '';

      const verifiedHq: StreamFormat[] = [];
      const unverifiedHq: StreamFormat[] = [];
      for (const r of results) {
        if (r.hqTopOk) {
          verifiedHq.push(...r.hqList.map((f) => ({ ...f, verified: true })));
        } else if (r.hqLowOk) {
          for (const f of r.hqList) {
            if ((f.height || 0) <= 360) verifiedHq.push({ ...f, verified: true });
            else unverifiedHq.push(f);
          }
        } else {
          unverifiedHq.push(...r.hqList);
        }
      }

      const normalRaw: StreamFormat[] = [...verifiedCombined];
      if (nativeHls && bestHls && verifiedHlsRes) {
        const hlsTrack: StreamFormat = {
          url: bestHls,
          audioUrl: '',
          label:
            verifiedCombined.length === 0 ? '自動 (HLS)' : '自動 (HLS高画質)',
          height: 720,
          hasAudio: true,
          codecScore: 4,
          clientKey: verifiedHlsRes.clientKey,
        };
        if (verifiedCombined.length === 0) normalRaw.unshift(hlsTrack);
        else normalRaw.push(hlsTrack);
      }
      const verifiedUpTo720 = verifiedHq.filter((f) => (f.height || 0) <= 720);
      normalRaw.push(...verifiedUpTo720, ...verifiedHq);
      normalRaw.push(...unverifiedCombined);
      if (nativeHls && bestHls && !verifiedHlsRes) {
        normalRaw.push({
          url: bestHls,
          audioUrl: '',
          label: '自動 (HLS)',
          height: 720,
          hasAudio: true,
          codecScore: 4,
          clientKey: anyHlsRes?.clientKey || 'IOS',
        });
      }
      const unverifiedUpTo720 = unverifiedHq.filter(
        (f) => (f.height || 0) <= 720
      );
      normalRaw.push(...unverifiedUpTo720, ...unverifiedHq);

      const hqRaw: StreamFormat[] = [];
      hqRaw.push(...verifiedHq);
      if (nativeHls && bestHls && verifiedHlsRes) {
        hqRaw.push({
          url: bestHls,
          audioUrl: '',
          label: '自動 (HLS高画質)',
          height: 1080,
          hasAudio: true,
          codecScore: 4,
          clientKey: verifiedHlsRes.clientKey,
        });
      }
      hqRaw.push(
        ...verifiedCombined,
        ...unverifiedHq,
        ...unverifiedCombined
      );

      const verifiedAudio: StreamFormat[] = [];
      const unverifiedAudio: StreamFormat[] = [];
      for (const r of results) {
        if (r.hqAudioOk) {
          verifiedAudio.push(...r.audioList.map((f) => ({ ...f, verified: true })));
        } else {
          unverifiedAudio.push(...r.audioList);
        }
      }

      // If pure adaptive audio is blocked (403), verified muxed MP4 (itag 18) and native HLS still play cleanly in <audio>
      const verifiedMuxAsAudio: StreamFormat[] = verifiedCombined.map((f) => ({
        ...f,
        audioUrl: '',
        label: `標準音声 (${f.label} MP4)`,
        isAudioOnly: true,
      }));
      const unverifiedMuxAsAudio: StreamFormat[] = unverifiedCombined.map((f) => ({
        ...f,
        audioUrl: '',
        label: `標準音声 (${f.label} MP4)`,
        isAudioOnly: true,
      }));
      const verifiedHlsAudio: StreamFormat[] =
        nativeHls && bestHls && verifiedHlsRes
          ? [
              {
                url: bestHls,
                audioUrl: '',
                label: '自動音声 (HLS)',
                height: 0,
                hasAudio: true,
                isAudioOnly: true,
                clientKey: verifiedHlsRes.clientKey,
              },
            ]
          : [];
      const unverifiedHlsAudio: StreamFormat[] =
        nativeHls && bestHls && !verifiedHlsRes
          ? [
              {
                url: bestHls,
                audioUrl: '',
                label: '自動音声 (HLS)',
                height: 0,
                hasAudio: true,
                isAudioOnly: true,
                clientKey: anyHlsRes?.clientKey || 'IOS',
              },
            ]
          : [];

      const normalList = dedupeFormats(normalRaw);
      const finalHqList = dedupeFormats(hqRaw);
      const finalAudioList = dedupeFormats([
        ...verifiedAudio,
        ...verifiedMuxAsAudio,
        ...verifiedHlsAudio,
        ...unverifiedAudio,
        ...unverifiedMuxAsAudio,
        ...unverifiedHlsAudio,
      ]);

      return {
        clientKey:
          (
            results.find(
              (r) => r.combinedOk || r.hqTopOk || r.hqLowOk || r.hqAudioOk || r.hlsOk
            ) || results[0]
          ).clientKey || 'ANDROID_VR',
        videoDetails: bestDetails,
        combined: normalList,
        hqList: finalHqList,
        audioList: finalAudioList,
        hlsManifestUrl: bestHls,
        diag: diag.join(' / '),
      };
    },
    [parseClientPlayer, probeHlsManifest, probeRangeUrl, ytInnerTube]
  );

  const safeSetTime = useCallback((el: HTMLMediaElement, t: number) => {
    if (!(t > 0.5)) return;
    const apply = () => {
      try {
        el.currentTime = t;
      } catch {
        // ignore seek timing error
      }
    };
    if (el.readyState >= 1) apply();
    else el.addEventListener('loadedmetadata', apply, { once: true });
  }, []);

  const playDirectTrack = useCallback(
    (fmt: StreamFormat) => {
      const v = videoRef.current;
      const a = audioRef.current;
      const ao = audioOnlyRef.current;
      if (!v || !a || !fmt?.url) return;
      setStreamError('');
      if (ao) {
        ao.pause();
        ao.removeAttribute('src');
      }
      v.setAttribute('referrerpolicy', 'no-referrer');
      a.setAttribute('referrerpolicy', 'no-referrer');
      const cur =
        resumeTimeRef.current > 0 ? resumeTimeRef.current : v.currentTime || 0;
      resumeTimeRef.current = 0;
      activeAudioUrlRef.current = fmt.audioUrl || '';
      v.src = fmt.url;
      if (fmt.audioUrl) {
        a.src = fmt.audioUrl;
        safeSetTime(a, cur);
      } else {
        a.pause();
        a.removeAttribute('src');
      }
      safeSetTime(v, cur);
      applyGoogleMediaSession();
      if (shouldAutoStartRef.current) {
        v.play().catch(() => {
          v.muted = true;
          v.play().catch(() => {});
        });
      }
    },
    [applyGoogleMediaSession, safeSetTime]
  );

  const playAudioOnlyTrack = useCallback(
    (fmt: StreamFormat) => {
      const v = videoRef.current;
      const a = audioRef.current;
      const ao = audioOnlyRef.current;
      if (!ao || !fmt?.url) return;
      setStreamError('');
      const cur =
        resumeTimeRef.current > 0 ? resumeTimeRef.current : ao.currentTime || 0;
      resumeTimeRef.current = 0;
      activeAudioUrlRef.current = '';
      if (v) {
        v.pause();
        v.removeAttribute('src');
      }
      if (a) {
        a.pause();
        a.removeAttribute('src');
      }
      ao.setAttribute('referrerpolicy', 'no-referrer');
      ao.src = fmt.url;
      safeSetTime(ao, cur);
      applyGoogleMediaSession();
      if (shouldAutoStartRef.current) {
        ao.play().catch(() => {});
      }
    },
    [applyGoogleMediaSession, safeSetTime]
  );

  const pushCurrentHistory = useCallback(
    (prev: HistoryEntry[]): HistoryEntry[] => {
      if (view === 'watch' && videoId) {
        return [...prev, { view: 'watch', videoId, playlistId: activePlaylistId || undefined }];
      }
      if (view === 'channel' && channelId) {
        return [
          ...prev,
          {
            view: 'channel',
            channelId,
            channelParams: channelInfo?.activeParams || '',
          },
        ];
      }
      if (view === 'playlist' && playlistId) {
        return [...prev, { view: 'playlist', playlistId }];
      }
      return [...prev, { view: 'feed', category, query: activeQuery }];
    },
    [activePlaylistId, activeQuery, category, channelId, channelInfo?.activeParams, playlistId, videoId, view]
  );

  const openChannel = useCallback(
    async (
      targetChannelId: string,
      tabParams = 'EgZ2aWRlb3PyBgQKAjoA',
      pushHist = true
    ) => {
      if (!targetChannelId) return;
      if (pushHist) {
        setHistory((prev) => pushCurrentHistory(prev));
      }

      const token = ++channelReqTokenRef.current;
      // Pause media if leaving watch view
      try {
        videoRef.current?.pause();
        audioRef.current?.pause();
        audioOnlyRef.current?.pause();
      } catch {
        // ignore
      }

      setView('channel');
      setChannelId(targetChannelId);
      setChannelLoading(true);
      setChannelError('');
      setChannelVideos([]);
      setChannelNextToken('');
      setChannelDescOpen(false);
      setChannelInfo((prev) =>
        prev?.channelId === targetChannelId ? prev : null
      );
      window.scrollTo({ top: 0, behavior: 'instant' });

      try {
        let data = await ytInnerTube(
          'browse',
          tabParams
            ? { browseId: targetChannelId, params: tabParams }
            : { browseId: targetChannelId },
          'WEB'
        );
        if (channelReqTokenRef.current !== token) return;

        let parsed = parseChannelBrowse(data, targetChannelId, tabParams);
        if (
          tabParams &&
          parsed.videos.length === 0 &&
          parsed.info.tabs.length === 0
        ) {
          data = await ytInnerTube('browse', { browseId: targetChannelId }, 'WEB');
          if (channelReqTokenRef.current !== token) return;
          parsed = parseChannelBrowse(data, targetChannelId, '');
        }

        setChannelInfo(parsed.info);
        setChannelVideos(parsed.videos);
        setChannelNextToken(parsed.nextToken);
      } catch (err) {
        if (channelReqTokenRef.current === token) {
          setChannelError(
            err instanceof Error
              ? err.message
              : 'チャンネル情報の取得に失敗しました'
          );
        }
      } finally {
        if (channelReqTokenRef.current === token) {
          setChannelLoading(false);
        }
      }
    },
    [pushCurrentHistory, ytInnerTube]
  );

  const loadMoreChannelVideos = useCallback(async () => {
    if (!channelNextToken || channelMoreLoading) return;
    const token = channelReqTokenRef.current;
    const cont = channelNextToken;
    setChannelMoreLoading(true);
    try {
      const data = await ytInnerTube('browse', { continuation: cont }, 'WEB');
      if (channelReqTokenRef.current !== token) return;
      const more = extractVideos(data);
      const nextTok = extractContinuationToken(data);
      setChannelVideos((prev) => {
        const seen = new Set(prev.map(getItemKey));
        const merged = [...prev];
        for (const item of more) {
          const k = getItemKey(item);
          if (!seen.has(k)) {
            seen.add(k);
            merged.push(item);
          }
        }
        return merged;
      });
      setChannelNextToken(nextTok && nextTok !== cont ? nextTok : '');
    } catch {
      // ignore transient pagination error
    } finally {
      if (channelReqTokenRef.current === token) {
        setChannelMoreLoading(false);
      }
    }
  }, [channelMoreLoading, channelNextToken, ytInnerTube]);

  const openPlaylist = useCallback(
    async (targetPlaylistId: string, pushHist = true) => {
      const cleanPlId = targetPlaylistId.replace(/^VL/, '').trim();
      if (!cleanPlId) return;
      if (pushHist) {
        setHistory((prev) => pushCurrentHistory(prev));
      }

      const token = ++playlistReqTokenRef.current;
      try {
        videoRef.current?.pause();
        audioRef.current?.pause();
        audioOnlyRef.current?.pause();
      } catch {
        // ignore
      }

      setView('playlist');
      setPlaylistId(cleanPlId);
      setPlaylistLoading(true);
      setPlaylistError('');
      setPlaylistVideos([]);
      setPlaylistNextToken('');
      setPlaylistDescOpen(false);
      setPlaylistInfo((prev) =>
        prev?.playlistId === cleanPlId ? prev : null
      );
      window.scrollTo({ top: 0, behavior: 'instant' });

      try {
        const browseId = cleanPlId.startsWith('VL') ? cleanPlId : `VL${cleanPlId}`;
        const data = await ytInnerTube('browse', { browseId }, 'WEB').catch(() => null);
        if (playlistReqTokenRef.current !== token) return;

        let parsed = data
          ? parsePlaylistBrowse(data, cleanPlId)
          : {
              info: {
                playlistId: cleanPlId,
                title: 'プレイリスト',
                author: '',
                authorId: '',
                videoCount: '',
                description: '',
                thumbnail: '',
              },
              videos: [],
              nextToken: '',
            };

        // Mix playlists (RD...) or restricted VL browse fallback to watch `next` endpoint
        if (parsed.videos.length === 0) {
          const nextPlData = await ytInnerTube(
            'next',
            { playlistId: cleanPlId },
            'WEB'
          ).catch(() => null);
          if (playlistReqTokenRef.current !== token) return;
          if (nextPlData) {
            const panel = extractPlaylistPanel(nextPlData);
            if (panel.items.length > 0) {
              parsed = {
                info: {
                  playlistId: cleanPlId,
                  title: panel.title || parsed.info.title || 'プレイリスト',
                  author: panel.author || parsed.info.author || '',
                  authorId: parsed.info.authorId || '',
                  videoCount: `${panel.items.length} 本の動画`,
                  description: parsed.info.description || '',
                  thumbnail: parsed.info.thumbnail || panel.items[0]?.thumbnail || '',
                },
                videos: panel.items,
                nextToken: '',
              };
            }
          }
        }

        setPlaylistInfo(parsed.info);
        setPlaylistVideos(parsed.videos);
        setPlaylistNextToken(parsed.nextToken);
      } catch (err) {
        if (playlistReqTokenRef.current === token) {
          setPlaylistError(
            err instanceof Error
              ? err.message
              : 'プレイリストの取得に失敗しました'
          );
        }
      } finally {
        if (playlistReqTokenRef.current === token) {
          setPlaylistLoading(false);
        }
      }
    },
    [pushCurrentHistory, ytInnerTube]
  );

  const loadMorePlaylistVideos = useCallback(async () => {
    if (!playlistNextToken || playlistMoreLoading) return;
    const token = playlistReqTokenRef.current;
    const cont = playlistNextToken;
    setPlaylistMoreLoading(true);
    try {
      const data = await ytInnerTube('browse', { continuation: cont }, 'WEB');
      if (playlistReqTokenRef.current !== token) return;
      const more = extractVideos(data).filter((v) => !v.isPlaylist);
      const nextTok = extractContinuationToken(data);
      setPlaylistVideos((prev) => {
        const seen = new Set(prev.map(getItemKey));
        const merged = [...prev];
        for (const item of more) {
          const k = getItemKey(item);
          if (!seen.has(k)) {
            seen.add(k);
            merged.push(item);
          }
        }
        return merged;
      });
      setPlaylistNextToken(nextTok && nextTok !== cont ? nextTok : '');
    } catch {
      // ignore transient pagination error
    } finally {
      if (playlistReqTokenRef.current === token) {
        setPlaylistMoreLoading(false);
      }
    }
  }, [playlistMoreLoading, playlistNextToken, ytInnerTube]);

  const openWatch = useCallback(
    async (
      vid: string,
      pushHist = true,
      opts?: {
        playlistId?: string;
        initialQueue?: VideoItem[];
        queueTitle?: string;
        preferredMode?: StreamMode;
        forceAutoPlay?: boolean;
      }
    ) => {
      if (pushHist) {
        setHistory((prev) => pushCurrentHistory(prev));
      }

      const token = ++watchReqTokenRef.current;
      try {
        videoRef.current?.pause();
        videoRef.current?.removeAttribute('src');
        audioRef.current?.pause();
        audioRef.current?.removeAttribute('src');
        audioOnlyRef.current?.pause();
        audioOnlyRef.current?.removeAttribute('src');
      } catch {
        // ignore
      }
      resumeTimeRef.current = 0;
      shouldAutoStartRef.current = Boolean(
        opts?.forceAutoPlay !== undefined ? opts.forceAutoPlay : autoPlayOnLoad
      );
      const targetPlId = opts?.playlistId ? opts.playlistId.replace(/^VL/, '') : '';
      if (targetPlId) {
        setActivePlaylistId(targetPlId);
        if (opts?.queueTitle) setPlaylistQueueTitle(opts.queueTitle);
        if (opts?.initialQueue && opts.initialQueue.length > 0) {
          setPlaylistQueue(opts.initialQueue);
        }
      } else {
        setActivePlaylistId('');
        setPlaylistQueueTitle('');
        setPlaylistQueue([]);
      }

      setView('watch');
      setVideoId(vid);
      setWatchLoading(true);
      setWatchTitle('読み込み中...');
      setWatchAuthor('');
      setWatchAuthorId('');
      setWatchAuthorAvatar('');
      setWatchStats('');
      setWatchDesc('');
      setDescOpen(false);
      setStreamInfo(null);
      setStreamError('');
      liveChatSessionRef.current += 1;
      if (liveChatTimerRef.current) {
        clearTimeout(liveChatTimerRef.current);
        liveChatTimerRef.current = null;
      }
      liveChatContRef.current = '';
      liveChatReplayFlagRef.current = false;
      liveChatSeenIdsRef.current = new Set();
      setLiveChatMeta(null);
      setLiveChatViewIdx(0);
      setLiveChatMessages([]);
      setLiveChatOpen(true);
      setLiveChatPaused(false);
      setLiveChatLoading(false);
      setLiveChatEnded(false);
      setLiveChatError('');
      setLiveChatAutoScroll(true);
      setRelatedVideos([]);
      setRelatedNextToken('');
      setRelatedMoreLoading(false);
      setComments([]);
      setCommentNextToken('');
      setCommentsMoreLoading(false);
      setCommentsLoading(true);
      window.scrollTo({ top: 0, behavior: 'instant' });

      try {
        const nextPayload = targetPlId
          ? { videoId: vid, playlistId: targetPlId }
          : { videoId: vid };
        const [info, nextData] = await Promise.all([
          resolveDirectStreams(vid),
          ytInnerTube('next', nextPayload, 'WEB').catch(() => null),
        ]);

        if (watchReqTokenRef.current !== token) return;

        const meta = extractWatchMetaAndCommentToken(nextData);
        const vd = info?.videoDetails || {};
        const finalTitle = vd.title || meta.title || vid;
        const finalAuthor = vd.author || meta.author || 'YouTube';
        const finalChannelId = vd.channelId || meta.authorChannelId || '';
        const finalViews = vd.viewCount
          ? `${Number(vd.viewCount).toLocaleString('ja-JP')} 回視聴`
          : meta.views;

        setWatchTitle(finalTitle);
        setWatchAuthor(finalAuthor);
        setWatchAuthorId(finalChannelId);
        setWatchAuthorAvatar(meta.authorAvatar || '');
        setWatchStats([finalViews, meta.dateText].filter(Boolean).join(' • '));
        setWatchDesc(vd.shortDescription || meta.description || '概要はありません。');
        setStreamInfo(info);

        if (targetPlId && nextData) {
          const panel = extractPlaylistPanel(nextData);
          if (panel.title) {
            setPlaylistQueueTitle(panel.title);
          }
          if (panel.items.length > 0 && (!opts?.initialQueue || opts.initialQueue.length === 0)) {
            setPlaylistQueue(panel.items);
          } else if (panel.items.length > 0 && opts?.initialQueue && opts.initialQueue.length > 0) {
            // Merge any additional playlist items not already in initialQueue
            const seenQ = new Set(opts.initialQueue.map((q) => q.videoId));
            const extra = panel.items.filter((q) => !seenQ.has(q.videoId));
            if (extra.length > 0) {
              setPlaylistQueue([...opts.initialQueue, ...extra]);
            }
          }
        }

        const pref = opts?.preferredMode;
        const canNormal = Boolean(info && (info.combined.length > 0 || info.hlsManifestUrl));
        const canHq = Boolean(info && info.hqList.length > 0);
        const canAudio = Boolean(info && info.audioList.length > 0);

        if (pref === 'audio' && canAudio) {
          setStreamMode('audio');
          setSelectedQualIdx(0);
          setPlaySeq((s) => s + 1);
        } else if (pref === 'hq' && canHq) {
          setStreamMode('hq');
          setSelectedQualIdx(0);
          setPlaySeq((s) => s + 1);
        } else if (canNormal) {
          setStreamMode('normal');
          setSelectedQualIdx(0);
          setPlaySeq((s) => s + 1);
        } else if (canHq) {
          setStreamMode('hq');
          setSelectedQualIdx(0);
          setPlaySeq((s) => s + 1);
        } else if (canAudio) {
          setStreamMode('audio');
          setSelectedQualIdx(0);
          setPlaySeq((s) => s + 1);
        } else {
          setStreamError(
            `ストリームを取得できませんでした。再取得をお試しください。${info?.diag ? ` [${info.diag}]` : ''}`
          );
        }

        // Live Chat (/youtubei/v1/next -> /youtubei/v1/live_chat/get_live_chat)
        if (meta.liveChat && meta.liveChat.continuation) {
          const lcMeta = meta.liveChat;
          const selectedIdx = Math.max(
            0,
            lcMeta.views.findIndex((v) => v.selected)
          );
          setLiveChatMeta(lcMeta);
          setLiveChatViewIdx(selectedIdx);
          startLiveChatPolling(lcMeta.continuation, lcMeta.isReplay, true);
        } else {
          setLiveChatMeta(null);
        }

        // Related (extract only from secondaryResults so playlist panel videos do not mix in)
        const secRoot =
          nextData?.contents?.twoColumnWatchNextResults?.secondaryResults ||
          nextData;
        let rel = secRoot ? extractVideos(secRoot) : [];
        let relTok = meta.relatedToken || '';
        if (rel.length === 0 && finalTitle) {
          const sr = await ytInnerTube(
            'search',
            { query: finalTitle, params: 'EgIQAQ==' },
            'WEB'
          ).catch(() => null);
          if (sr) {
            rel = extractVideos(sr);
            relTok = '';
          }
        }
        if (watchReqTokenRef.current === token) {
          setRelatedVideos(rel.filter((r) => r.videoId !== vid && !r.isPlaylist));
          setRelatedNextToken(relTok);
        }

        // Comments
        if (meta.commentToken) {
          try {
            const cData = await ytInnerTube(
              'next',
              { continuation: meta.commentToken },
              'WEB'
            );
            if (watchReqTokenRef.current === token) {
              const page = extractCommentsPage(cData);
              setComments(page.items);
              setCommentNextToken(page.nextToken);
            }
          } catch {
            if (watchReqTokenRef.current === token) {
              setComments([]);
              setCommentNextToken('');
            }
          }
        } else {
          setComments([]);
          setCommentNextToken('');
        }
      } catch (err) {
        if (watchReqTokenRef.current === token) {
          setWatchTitle('動画情報の取得に失敗しました');
          setStreamError(
            err instanceof Error ? err.message : 'ストリーム取得エラー'
          );
        }
      } finally {
        if (watchReqTokenRef.current === token) {
          setWatchLoading(false);
          setCommentsLoading(false);
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [autoPlayOnLoad, pushCurrentHistory, resolveDirectStreams, ytInnerTube]
  );

  const playPlaylistOffset = useCallback(
    (delta: number) => {
      if (!activePlaylistId || playlistQueue.length === 0) return;
      const curIdx = playlistQueue.findIndex((q) => q.videoId === videoId);
      let nextIdx = -1;
      if (playlistShuffle && delta > 0 && playlistQueue.length > 1) {
        const candidates = playlistQueue
          .map((_, i) => i)
          .filter((i) => i !== curIdx);
        nextIdx = candidates[Math.floor(Math.random() * candidates.length)];
      } else if (curIdx === -1) {
        nextIdx = 0;
      } else {
        nextIdx = curIdx + delta;
        if (nextIdx >= playlistQueue.length) {
          if (playlistLoop) nextIdx = 0;
          else return;
        } else if (nextIdx < 0) {
          if (playlistLoop) nextIdx = playlistQueue.length - 1;
          else nextIdx = 0;
        }
      }
      const nextItem = playlistQueue[nextIdx];
      if (!nextItem?.videoId) return;
      openWatch(nextItem.videoId, false, {
        playlistId: activePlaylistId,
        initialQueue: playlistQueue,
        queueTitle: playlistQueueTitle,
        preferredMode: streamMode,
        forceAutoPlay: true,
      });
    },
    [
      activePlaylistId,
      openWatch,
      playlistLoop,
      playlistQueue,
      playlistQueueTitle,
      playlistShuffle,
      streamMode,
      videoId,
    ]
  );

  const handleTrackEnded = useCallback(() => {
    if (activePlaylistId && playlistQueue.length > 0) {
      if (!playlistAutoplay) return;
      playPlaylistOffset(1);
      return;
    }
    if (!autoPlayNext) return;
    const nextRel = relatedVideos.find(
      (r) => r.videoId && !r.isPlaylist && r.videoId !== videoId
    );
    if (nextRel) {
      openWatch(nextRel.videoId, true, {
        preferredMode: streamMode,
        forceAutoPlay: true,
      });
    }
  }, [
    activePlaylistId,
    autoPlayNext,
    openWatch,
    playPlaylistOffset,
    playlistAutoplay,
    playlistQueue.length,
    relatedVideos,
    streamMode,
    videoId,
  ]);

  useEffect(() => {
    try {
      if (!('mediaSession' in navigator)) return;
      if (view === 'watch' && activePlaylistId && playlistQueue.length > 1) {
        navigator.mediaSession.setActionHandler('nexttrack', () =>
          playPlaylistOffset(1)
        );
        navigator.mediaSession.setActionHandler('previoustrack', () =>
          playPlaylistOffset(-1)
        );
      } else if (view === 'watch' && autoPlayNext && relatedVideos.length > 0) {
        navigator.mediaSession.setActionHandler('nexttrack', () => {
          const nextRel = relatedVideos.find(
            (r) => r.videoId && !r.isPlaylist && r.videoId !== videoId
          );
          if (nextRel) {
            openWatch(nextRel.videoId, true, {
              preferredMode: streamMode,
              forceAutoPlay: true,
            });
          }
        });
        navigator.mediaSession.setActionHandler('previoustrack', null);
      } else {
        navigator.mediaSession.setActionHandler('nexttrack', null);
        navigator.mediaSession.setActionHandler('previoustrack', null);
      }
    } catch {
      // ignore unsupported handlers
    }
  }, [
    activePlaylistId,
    autoPlayNext,
    openWatch,
    playPlaylistOffset,
    playlistQueue.length,
    relatedVideos,
    streamMode,
    videoId,
    view,
  ]);

  const loadMoreComments = useCallback(async () => {
    if (!commentNextToken || commentsMoreLoading) return;
    const token = watchReqTokenRef.current;
    const cont = commentNextToken;
    setCommentsMoreLoading(true);
    try {
      const cData = await ytInnerTube('next', { continuation: cont }, 'WEB');
      if (watchReqTokenRef.current !== token) return;
      const page = extractCommentsPage(cData);
      setComments((prev) => {
        const seen = new Set(prev.map((c) => c.id));
        const merged = [...prev];
        for (const item of page.items) {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            merged.push(item);
          }
        }
        return merged;
      });
      setCommentNextToken(page.nextToken !== cont ? page.nextToken : '');
    } catch {
      showToast('コメントの追加読み込みに失敗しました');
    } finally {
      if (watchReqTokenRef.current === token) {
        setCommentsMoreLoading(false);
      }
    }
  }, [commentNextToken, commentsMoreLoading, showToast, ytInnerTube]);

  const toggleCommentReplies = useCallback(
    async (commentId: string) => {
      const target = comments.find((c) => c.id === commentId);
      if (!target) return;

      if (target.repliesOpen) {
        setComments((prev) =>
          prev.map((c) => (c.id === commentId ? { ...c, repliesOpen: false } : c))
        );
        return;
      }

      if ((target.replies && target.replies.length > 0) || !target.replyToken) {
        setComments((prev) =>
          prev.map((c) => (c.id === commentId ? { ...c, repliesOpen: true } : c))
        );
        return;
      }

      const token = watchReqTokenRef.current;
      const replyTok = target.replyToken;
      setComments((prev) =>
        prev.map((c) =>
          c.id === commentId
            ? { ...c, repliesOpen: true, repliesLoading: true }
            : c
        )
      );

      try {
        const rData = await ytInnerTube('next', { continuation: replyTok }, 'WEB');
        if (watchReqTokenRef.current !== token) return;
        const page = extractCommentsPage(rData);
        setComments((prev) =>
          prev.map((c) =>
            c.id === commentId
              ? {
                  ...c,
                  repliesOpen: true,
                  repliesLoading: false,
                  replies: page.items,
                  repliesNextToken:
                    page.nextToken !== replyTok ? page.nextToken : '',
                }
              : c
          )
        );
      } catch {
        if (watchReqTokenRef.current === token) {
          setComments((prev) =>
            prev.map((c) =>
              c.id === commentId ? { ...c, repliesLoading: false } : c
            )
          );
          showToast('返信の取得に失敗しました');
        }
      }
    },
    [comments, showToast, ytInnerTube]
  );

  const loadMoreReplies = useCallback(
    async (commentId: string) => {
      const target = comments.find((c) => c.id === commentId);
      if (!target?.repliesNextToken || target.repliesLoading) return;
      const token = watchReqTokenRef.current;
      const cont = target.repliesNextToken;
      setComments((prev) =>
        prev.map((c) =>
          c.id === commentId ? { ...c, repliesLoading: true } : c
        )
      );
      try {
        const rData = await ytInnerTube('next', { continuation: cont }, 'WEB');
        if (watchReqTokenRef.current !== token) return;
        const page = extractCommentsPage(rData);
        setComments((prev) =>
          prev.map((c) => {
            if (c.id !== commentId) return c;
            const prevReplies = c.replies || [];
            const seen = new Set(prevReplies.map((r) => r.id));
            const merged = [...prevReplies];
            for (const item of page.items) {
              if (!seen.has(item.id)) {
                seen.add(item.id);
                merged.push(item);
              }
            }
            return {
              ...c,
              repliesLoading: false,
              replies: merged,
              repliesNextToken: page.nextToken !== cont ? page.nextToken : '',
            };
          })
        );
      } catch {
        if (watchReqTokenRef.current === token) {
          setComments((prev) =>
            prev.map((c) =>
              c.id === commentId ? { ...c, repliesLoading: false } : c
            )
          );
        }
      }
    },
    [comments, ytInnerTube]
  );

  const loadMoreRelated = useCallback(async () => {
    if (!relatedNextToken || relatedMoreLoading) return;
    const token = watchReqTokenRef.current;
    const cont = relatedNextToken;
    setRelatedMoreLoading(true);
    try {
      const data = await ytInnerTube('next', { continuation: cont }, 'WEB');
      if (watchReqTokenRef.current !== token) return;
      const more = extractVideos(data).filter((r) => r.videoId !== videoId);
      const nextTok = extractContinuationToken(data);
      setRelatedVideos((prev) => {
        const seen = new Set(prev.map((v) => v.videoId));
        const merged = [...prev];
        for (const item of more) {
          if (!seen.has(item.videoId)) {
            seen.add(item.videoId);
            merged.push(item);
          }
        }
        return merged;
      });
      setRelatedNextToken(nextTok !== cont ? nextTok : '');
    } catch {
      // ignore transient error
    } finally {
      if (watchReqTokenRef.current === token) {
        setRelatedMoreLoading(false);
      }
    }
  }, [relatedMoreLoading, relatedNextToken, videoId, ytInnerTube]);

  // Auto-load search results / feed videos when scrolling near bottom
  useEffect(() => {
    if (view !== 'feed' || !feedNextToken) return;
    const el = feedSentinelRef.current;
    const obs =
      el && typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              if (entries.some((e) => e.isIntersecting)) {
                loadMoreFeed();
              }
            },
            { rootMargin: '420px' }
          )
        : null;
    if (obs && el) obs.observe(el);

    const onScroll = () => {
      if (!feedSentinelRef.current) return;
      const rect = feedSentinelRef.current.getBoundingClientRect();
      if (rect.top <= window.innerHeight + 420) {
        loadMoreFeed();
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      obs?.disconnect();
      window.removeEventListener('scroll', onScroll);
    };
  }, [feedNextToken, loadMoreFeed, view]);

  // Auto-load related videos when scrolling near bottom of list
  useEffect(() => {
    if (view !== 'watch' || !relatedNextToken) return;
    const el = relatedSentinelRef.current;
    const obs =
      el && typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              if (entries.some((e) => e.isIntersecting)) {
                loadMoreRelated();
              }
            },
            { rootMargin: '420px' }
          )
        : null;
    if (obs && el) obs.observe(el);

    const onScroll = () => {
      if (!relatedSentinelRef.current) return;
      const rect = relatedSentinelRef.current.getBoundingClientRect();
      if (rect.top <= window.innerHeight + 420) {
        loadMoreRelated();
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      obs?.disconnect();
      window.removeEventListener('scroll', onScroll);
    };
  }, [loadMoreRelated, relatedNextToken, view]);

  // Auto-load channel videos when scrolling near bottom of channel grid
  useEffect(() => {
    if (view !== 'channel' || !channelNextToken) return;
    const el = channelSentinelRef.current;
    const obs =
      el && typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              if (entries.some((e) => e.isIntersecting)) {
                loadMoreChannelVideos();
              }
            },
            { rootMargin: '420px' }
          )
        : null;
    if (obs && el) obs.observe(el);

    const onScroll = () => {
      if (!channelSentinelRef.current) return;
      const rect = channelSentinelRef.current.getBoundingClientRect();
      if (rect.top <= window.innerHeight + 420) {
        loadMoreChannelVideos();
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      obs?.disconnect();
      window.removeEventListener('scroll', onScroll);
    };
  }, [channelNextToken, loadMoreChannelVideos, view]);

  // Auto-load playlist videos when scrolling near bottom of playlist view
  useEffect(() => {
    if (view !== 'playlist' || !playlistNextToken) return;
    const el = playlistSentinelRef.current;
    const obs =
      el && typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              if (entries.some((e) => e.isIntersecting)) {
                loadMorePlaylistVideos();
              }
            },
            { rootMargin: '420px' }
          )
        : null;
    if (obs && el) obs.observe(el);

    const onScroll = () => {
      if (!playlistSentinelRef.current) return;
      const rect = playlistSentinelRef.current.getBoundingClientRect();
      if (rect.top <= window.innerHeight + 420) {
        loadMorePlaylistVideos();
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      obs?.disconnect();
      window.removeEventListener('scroll', onScroll);
    };
  }, [loadMorePlaylistVideos, playlistNextToken, view]);

  // Sync video/audio playback when mode/quality/streamInfo changes
  useEffect(() => {
    if (view !== 'watch' || !streamInfo) return;
    if (streamMode === 'normal') {
      if (streamInfo.combined[selectedQualIdx]) {
        playDirectTrack(streamInfo.combined[selectedQualIdx]);
      } else if (streamInfo.hlsManifestUrl) {
        playDirectTrack({
          url: streamInfo.hlsManifestUrl,
          audioUrl: '',
          label: '自動 (HLS)',
          height: 720,
          hasAudio: true,
        });
      }
    } else if (streamMode === 'hq') {
      if (streamInfo.hqList[selectedQualIdx]) {
        playDirectTrack(streamInfo.hqList[selectedQualIdx]);
      }
    } else if (streamMode === 'audio') {
      if (streamInfo.audioList[selectedQualIdx]) {
        playAudioOnlyTrack(streamInfo.audioList[selectedQualIdx]);
      }
    }
  }, [
    playAudioOnlyTrack,
    playDirectTrack,
    playSeq,
    selectedQualIdx,
    streamInfo,
    streamMode,
    view,
  ]);

  // Initial load
  useEffect(() => {
    loadFeed({ cat: 'trend', q: '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleModeSwitch = (mode: StreamMode) => {
    setStreamError('');
    const currentMedia =
      streamMode === 'audio' ? audioOnlyRef.current : videoRef.current;
    const currentPos = currentMedia?.currentTime || 0;
    const wasPlaying = Boolean(currentMedia && !currentMedia.paused);
    shouldAutoStartRef.current = wasPlaying || autoPlayOnLoad;
    if (mode === 'normal') {
      if (streamInfo && (streamInfo.combined.length > 0 || streamInfo.hlsManifestUrl)) {
        resumeTimeRef.current = currentPos;
        setStreamMode('normal');
        setSelectedQualIdx(0);
        setPlaySeq((s) => s + 1);
      } else {
        showToast('通常ストリームが利用できない動画です');
      }
    } else if (mode === 'hq') {
      if (streamInfo && streamInfo.hqList.length > 0) {
        resumeTimeRef.current = currentPos;
        setStreamMode('hq');
        setSelectedQualIdx(0);
        setPlaySeq((s) => s + 1);
      } else {
        showToast('高画質ストリームが利用できない動画です');
      }
    } else {
      if (streamInfo && streamInfo.audioList.length > 0) {
        resumeTimeRef.current = currentPos;
        setStreamMode('audio');
        setSelectedQualIdx(0);
        setPlaySeq((s) => s + 1);
      } else {
        showToast('音声ストリームが利用できない動画です');
      }
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = searchInput.trim();
    if (!raw) return;
    const vid = extractVideoIdFromInput(raw);
    const plId = extractPlaylistIdFromInput(raw);
    if (vid && plId) {
      openWatch(vid, true, { playlistId: plId });
    } else if (plId) {
      openPlaylist(plId, true);
    } else if (vid) {
      openWatch(vid, true);
    } else {
      loadFeed({ cat: category, q: raw });
    }
  };

  const handleBack = () => {
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    if (!prev) {
      loadFeed({ cat: 'trend', q: '' });
      return;
    }
    if (prev.view === 'watch' && prev.videoId) {
      openWatch(
        prev.videoId,
        false,
        prev.playlistId ? { playlistId: prev.playlistId } : undefined
      );
    } else if (prev.view === 'playlist' && prev.playlistId) {
      openPlaylist(prev.playlistId, false);
    } else if (prev.view === 'channel' && prev.channelId) {
      openChannel(prev.channelId, prev.channelParams || '', false);
    } else {
      loadFeed({ cat: prev.category || 'trend', q: prev.query || '' });
    }
  };

  const handleCopyStandaloneHtml = async () => {
    try {
      const res = await fetch('/kaito-tube.html');
      const htmlText = await res.text();
      await navigator.clipboard.writeText(htmlText);
      setCopiedHtml(true);
      showToast('単体HTMLコードをコピーしました');
      setTimeout(() => setCopiedHtml(false), 2000);
    } catch {
      showToast('単体HTMLのコピーに失敗しました');
    }
  };

  const stopLiveChatPolling = useCallback(() => {
    liveChatSessionRef.current += 1;
    if (liveChatTimerRef.current) {
      clearTimeout(liveChatTimerRef.current);
      liveChatTimerRef.current = null;
    }
  }, []);

  const pollLiveChatStep = useCallback(
    async (sessionId: number) => {
      if (liveChatSessionRef.current !== sessionId) return;
      const cont = liveChatContRef.current;
      if (!cont) {
        setLiveChatLoading(false);
        setLiveChatEnded(true);
        return;
      }
      try {
        const isReplay = liveChatReplayFlagRef.current;
        const ep = isReplay
          ? 'live_chat/get_live_chat_replay'
          : 'live_chat/get_live_chat';
        const payload: Record<string, any> = { continuation: cont };
        if (isReplay) {
          const mediaEl =
            streamMode === 'audio' ? audioOnlyRef.current : videoRef.current;
          const posMs = Math.max(0, Math.floor((mediaEl?.currentTime || 0) * 1000));
          payload.currentPlayerState = { playerOffsetMs: String(posMs) };
        }
        const resData = await ytInnerTube(ep, payload, 'WEB');
        if (liveChatSessionRef.current !== sessionId) return;

        const parsed = parseLiveChatResponse(resData);
        liveChatErrCountRef.current = 0;
        setLiveChatLoading(false);
        setLiveChatError('');

        if (parsed.views.length > 0) {
          setLiveChatMeta((prev) =>
            prev ? { ...prev, views: parsed.views } : prev
          );
          const selIdx = parsed.views.findIndex((v) => v.selected);
          if (selIdx >= 0) setLiveChatViewIdx(selIdx);
        }

        if (parsed.items.length > 0 || parsed.deletedIds.length > 0) {
          const delSet =
            parsed.deletedIds.length > 0 ? new Set(parsed.deletedIds) : null;
          setLiveChatMessages((prev) => {
            const base = delSet ? prev.filter((m) => !delSet.has(m.id)) : prev;
            const fresh: LiveChatMessage[] = [];
            for (const m of parsed.items) {
              if (!liveChatSeenIdsRef.current.has(m.id)) {
                liveChatSeenIdsRef.current.add(m.id);
                fresh.push(m);
              }
            }
            if (fresh.length === 0 && !delSet) return prev;
            const merged = [...base, ...fresh];
            if (merged.length > 220) {
              return merged.slice(merged.length - 220);
            }
            return merged;
          });
        }

        if (parsed.nextContinuation) {
          liveChatContRef.current = parsed.nextContinuation;
          liveChatTimerRef.current = setTimeout(() => {
            void pollLiveChatStep(sessionId);
          }, parsed.timeoutMs);
        } else {
          liveChatContRef.current = '';
          setLiveChatEnded(true);
        }
      } catch (err) {
        if (liveChatSessionRef.current !== sessionId) return;
        liveChatErrCountRef.current += 1;
        const msg = err instanceof Error ? err.message : String(err || '');
        const fatal =
          /HTTP\s*(400|403|404)/i.test(msg) || liveChatErrCountRef.current >= 4;
        setLiveChatLoading(false);
        if (fatal) {
          setLiveChatEnded(true);
          setLiveChatError(`チャット取得エラー (${msg || '通信失敗'})`);
        } else {
          setLiveChatError('チャット取得を再試行中...');
          liveChatTimerRef.current = setTimeout(() => {
            void pollLiveChatStep(sessionId);
          }, 4000);
        }
      }
    },
    [streamMode, ytInnerTube]
  );

  const startLiveChatPolling = useCallback(
    (continuation: string, isReplay: boolean, resetMessages: boolean) => {
      stopLiveChatPolling();
      if (!continuation) return;
      const sessionId = liveChatSessionRef.current;
      liveChatContRef.current = continuation;
      liveChatReplayFlagRef.current = isReplay;
      liveChatErrCountRef.current = 0;
      if (resetMessages) {
        liveChatSeenIdsRef.current = new Set();
        setLiveChatMessages([]);
      }
      setLiveChatEnded(false);
      setLiveChatError('');
      setLiveChatLoading(true);
      void pollLiveChatStep(sessionId);
    },
    [pollLiveChatStep, stopLiveChatPolling]
  );

  const handleLiveChatViewSwitch = useCallback(
    (idx: number) => {
      if (!liveChatMeta || !liveChatMeta.views[idx]) return;
      const target = liveChatMeta.views[idx];
      setLiveChatViewIdx(idx);
      setLiveChatPaused(false);
      setLiveChatAutoScroll(true);
      startLiveChatPolling(target.continuation, liveChatMeta.isReplay, true);
    },
    [liveChatMeta, startLiveChatPolling]
  );

  const handleToggleLiveChatPause = useCallback(() => {
    if (!liveChatMeta) return;
    if (liveChatPaused) {
      setLiveChatPaused(false);
      const cont =
        liveChatContRef.current ||
        liveChatMeta.views[liveChatViewIdx]?.continuation ||
        liveChatMeta.continuation;
      if (cont) {
        startLiveChatPolling(cont, liveChatMeta.isReplay, false);
      }
    } else {
      setLiveChatPaused(true);
      stopLiveChatPolling();
    }
  }, [
    liveChatMeta,
    liveChatPaused,
    liveChatViewIdx,
    startLiveChatPolling,
    stopLiveChatPolling,
  ]);

  const handleToggleLiveChatOpen = useCallback(() => {
    setLiveChatOpen((prev) => {
      const next = !prev;
      if (!next) {
        stopLiveChatPolling();
      } else if (!liveChatPaused && liveChatMeta) {
        const cont =
          liveChatContRef.current ||
          liveChatMeta.views[liveChatViewIdx]?.continuation ||
          liveChatMeta.continuation;
        if (cont) {
          startLiveChatPolling(cont, liveChatMeta.isReplay, false);
        }
      }
      return next;
    });
  }, [
    liveChatMeta,
    liveChatPaused,
    liveChatViewIdx,
    startLiveChatPolling,
    stopLiveChatPolling,
  ]);

  // Stop live chat polling when leaving watch view or unmounting
  useEffect(() => {
    if (view !== 'watch') {
      stopLiveChatPolling();
    }
  }, [view, stopLiveChatPolling]);

  useEffect(() => {
    return () => {
      stopLiveChatPolling();
    };
  }, [stopLiveChatPolling]);

  // Auto-scroll live chat list when new messages arrive
  useEffect(() => {
    if (!liveChatOpen || !liveChatAutoScroll) return;
    const el = liveChatListRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [liveChatAutoScroll, liveChatMessages, liveChatOpen]);

  const currentFormats =
    streamMode === 'normal'
      ? streamInfo?.combined || []
      : streamMode === 'hq'
        ? streamInfo?.hqList || []
        : streamMode === 'audio'
          ? streamInfo?.audioList || []
          : [];

  return (
    <div className="min-h-screen bg-[#0f141b] text-[#f1f5f9]">
      {/* Sticky Header */}
      <header className="sticky top-0 z-40 bg-[#131a24]/95 backdrop-blur-md border-b border-white/[0.08]">
        <div className="max-w-[1360px] mx-auto px-3.5 py-2.5 flex flex-col gap-2.5">
          {/* Top Row */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setHistory([]);
                setSearchInput('');
                loadFeed({ cat: 'trend', q: '' });
              }}
              className="inline-flex items-center gap-2 shrink-0 py-1 px-0.5 cursor-pointer"
              title="トレンドへ戻る"
            >
              <span className="w-8 h-8 rounded-lg bg-[#ff7b1c] text-[#111827] font-extrabold text-[18px] inline-flex items-center justify-center shadow-sm">
                海
              </span>
              <span className="text-[18px] font-extrabold tracking-tight text-[#f1f5f9] whitespace-nowrap">
                海斗tube
              </span>
            </button>

            <select
              aria-label="サービス切り替え"
              value={activeApp}
              onChange={(e) => onSwitchApp(e.target.value as 'kaito-tube' | 'kaito-nico' | 'iptv' | 'kaito-music' | 'kaito-abema')}
              className="h-9 px-2.5 rounded-lg bg-[#18202c] hover:bg-[#273245] border border-white/[0.12] text-xs sm:text-[13px] font-bold text-[#f1f5f9] outline-none cursor-pointer shrink-0 transition-colors"
            >
              <option value="kaito-tube" className="bg-[#18202c]">海斗tube</option>
              <option value="kaito-nico" className="bg-[#18202c]">kaito-nico</option>
              <option value="iptv" className="bg-[#18202c]">IPTV</option>
              <option value="kaito-music" className="bg-[#18202c]">kaito-music</option>
              <option value="kaito-abema" className="bg-[#18202c]">kaito-abema</option>
            </select>

            <form
              onSubmit={handleSearchSubmit}
              className="flex-1 flex items-center bg-[#18202c] border border-white/[0.08] focus-within:border-[#ff7b1c] rounded-full h-10 pl-3.5 pr-1 min-w-0 transition-colors"
            >
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="動画を検索"
                autoComplete="off"
                spellCheck={false}
                className="flex-1 bg-transparent border-0 outline-none text-sm text-[#f1f5f9] placeholder-[#64748b] min-w-0"
              />
              <button
                type="submit"
                aria-label="動画を検索"
                className="w-9 h-9 rounded-full inline-flex items-center justify-center text-[#94a3b8] hover:bg-[#273245] hover:text-[#f1f5f9] transition-colors shrink-0 cursor-pointer"
              >
                <Search className="w-4 h-4" />
              </button>
            </form>

            {/* Standalone Single-File HTML Export Controls */}
            <div className="hidden sm:flex items-center gap-1.5 shrink-0">
              <a
                href="/kaito-tube.html"
                download="kaito-tube.html"
                className="h-9 px-3 rounded-lg bg-[#18202c] hover:bg-[#273245] border border-white/[0.08] text-xs font-semibold text-[#f1f5f9] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                title="HTML単体ファイルをダウンロード"
              >
                <Download className="w-3.5 h-3.5 text-[#ff7b1c]" />
                <span>HTML単体保存</span>
              </a>
              <button
                type="button"
                onClick={handleCopyStandaloneHtml}
                className="h-9 px-2.5 rounded-lg bg-[#18202c] hover:bg-[#273245] border border-white/[0.08] text-xs font-semibold text-[#94a3b8] hover:text-[#f1f5f9] inline-flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer"
                title="単体HTMLコードをコピー"
              >
                {copiedHtml ? (
                  <Check className="w-3.5 h-3.5 text-[#2dd4bf]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Sub-Toolbar / Region & Categories */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {history.length > 0 && (
              <button
                type="button"
                onClick={handleBack}
                className="h-9 px-3 rounded-[10px] bg-[#18202c] hover:bg-[#273245] border border-white/[0.08] text-[13px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>戻る</span>
              </button>
            )}

            <select
              value={regionKey}
              aria-label="地域を選択"
              onChange={(e) => {
                const nextReg = e.target.value;
                setRegionKey(nextReg);
                if (view === 'feed') {
                  loadFeed({ cat: category, q: activeQuery, regKey: nextReg });
                }
              }}
              className="h-9 pl-3 pr-7 rounded-[10px] bg-[#18202c] border border-white/[0.08] text-[13px] font-medium text-[#f1f5f9] outline-none cursor-pointer shrink-0"
            >
              {Object.entries(REGION_META).map(([k, v]) => (
                <option key={k} value={k} className="bg-[#18202c]">
                  {v.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                if (view === 'watch' && videoId) {
                  openWatch(
                    videoId,
                    false,
                    activePlaylistId
                      ? {
                          playlistId: activePlaylistId,
                          initialQueue: playlistQueue,
                          queueTitle: playlistQueueTitle,
                          preferredMode: streamMode,
                        }
                      : undefined
                  );
                } else if (view === 'playlist' && playlistId) {
                  openPlaylist(playlistId, false);
                } else if (view === 'channel' && channelId) {
                  openChannel(channelId, channelInfo?.activeParams || '', false);
                } else {
                  loadFeed({ cat: category, q: activeQuery });
                }
              }}
              aria-label="再読み込み"
              title="再読み込み"
              className="w-9 h-9 rounded-[10px] bg-[#18202c] hover:bg-[#273245] border border-white/[0.08] text-[#94a3b8] hover:text-[#f1f5f9] inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            >
              <RotateCw className="w-4 h-4" />
            </button>

            {CATEGORY_TABS.map((tab) => {
              const isActive =
                view === 'feed' && !activeQuery && category === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    loadFeed({ cat: tab.key, q: '' });
                  }}
                  className={`h-9 px-3 rounded-[10px] text-[13.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    isActive
                      ? 'text-[#ff7b1c]'
                      : 'text-[#94a3b8] hover:text-[#f1f5f9] hover:bg-white/[0.04]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="設定"
              title="設定"
              className="h-9 px-3 rounded-[10px] bg-[#18202c] hover:bg-[#273245] border border-white/[0.08] text-xs font-semibold text-[#f1f5f9] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Settings className="w-3.5 h-3.5 text-[#ff7b1c]" />
              <span>設定</span>
            </button>

            <a
              href="/kaito-tube.html"
              download="kaito-tube.html"
              className="sm:hidden h-9 px-3 rounded-[10px] bg-[#18202c] border border-white/[0.08] text-xs font-semibold text-[#f1f5f9] inline-flex items-center gap-1 whitespace-nowrap shrink-0 ml-auto"
            >
              <Download className="w-3.5 h-3.5 text-[#ff7b1c]" />
              <span>HTML保存</span>
            </a>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-[1360px] mx-auto px-3 pt-3.5 pb-14">
        {view === 'feed' ? (
          feedLoading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
              {Array.from({ length: 12 }).map((_, i) => (
                <div
                  key={i}
                  className="bg-[#18202c] border border-white/[0.08] rounded-xl overflow-hidden animate-pulse"
                >
                  <div className="aspect-video bg-[#1d2634]" />
                  <div className="p-3 space-y-2">
                    <div className="h-3 bg-[#232d3d] rounded w-11/12" />
                    <div className="h-3 bg-[#232d3d] rounded w-2/3" />
                    <div className="h-2.5 bg-[#232d3d] rounded w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : feedError ? (
            <div className="bg-[#18202c] border border-white/[0.08] rounded-xl p-6 text-center max-w-lg mx-auto my-8">
              <p className="font-bold mb-2">動画一覧の取得に失敗しました</p>
              <p className="text-xs text-[#94a3b8] mb-4">{feedError}</p>
              <button
                type="button"
                onClick={() => loadFeed({ cat: category, q: activeQuery })}
                className="px-4 py-2 rounded-lg bg-[#ff7b1c] text-[#111827] text-sm font-bold cursor-pointer"
              >
                再試行
              </button>
            </div>
          ) : videos.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#94a3b8]">
              動画が見つかりませんでした。
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
                {videos.map((v, idx) => {
                  const numStr = String(idx + 1).padStart(2, '0');
                  const metaLine = v.isPlaylist
                    ? 'プレイリスト'
                    : [v.views || '0 回視聴', v.published]
                        .filter(Boolean)
                        .join(' • ');
                  const handleItemOpen = () => {
                    if (v.isPlaylist && v.playlistId) {
                      openPlaylist(v.playlistId, true);
                    } else {
                      openWatch(v.videoId, true);
                    }
                  };
                  return (
                    <div
                      key={getItemKey(v)}
                      role="button"
                      tabIndex={0}
                      onClick={handleItemOpen}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleItemOpen();
                        }
                      }}
                      className="text-left bg-[#18202c] border border-white/[0.08] hover:border-[#ff7b1c]/40 rounded-xl overflow-hidden flex flex-col transition-transform duration-150 hover:-translate-y-0.5 cursor-pointer"
                    >
                      <div className="relative w-full aspect-video bg-[#0a0e14] overflow-hidden">
                        <Base64Img
                          src={v.thumbnail}
                          alt={v.title}
                          fallbackVideoId={v.videoId.length === 11 ? v.videoId : undefined}
                          fetchImage={fetchImageBase64}
                          className="absolute inset-0 w-full h-full object-cover block"
                        />
                        {v.isPlaylist ? (
                          <span className="absolute top-1.5 left-1.5 bg-[#0f141b]/90 text-[#2dd4bf] text-[10.5px] font-extrabold px-1.5 py-0.5 rounded-md border border-[#2dd4bf]/40 inline-flex items-center gap-1">
                            <ListMusic className="w-3 h-3" />
                            <span>PLAYLIST</span>
                          </span>
                        ) : v.isLive ? (
                          <span className="absolute top-1.5 left-1.5 bg-[#ef4444] text-white text-[11px] font-extrabold px-1.5 py-0.5 rounded-md tracking-wide">
                            LIVE {numStr}
                          </span>
                        ) : (
                          <span className="absolute top-1.5 left-1.5 bg-[#0f141b]/85 text-[#f8fafc] text-xs font-bold tabular-nums px-1.5 py-0.5 rounded-md border border-white/10">
                            {numStr}
                          </span>
                        )}
                        {v.duration && !v.isLive && (
                          <span className="absolute right-1.5 bottom-1.5 bg-[#0a0e14]/85 text-white text-[11px] font-semibold tabular-nums px-1.5 py-0.5 rounded inline-flex items-center gap-1">
                            {v.isPlaylist && <ListMusic className="w-3 h-3 text-[#2dd4bf]" />}
                            <span>{v.duration}</span>
                          </span>
                        )}
                      </div>
                      <div className="p-2.5 sm:p-3 flex flex-col gap-1.5 flex-1 w-full">
                        <h3 className="text-[13.5px] sm:text-sm font-bold leading-snug text-[#f1f5f9] line-clamp-2">
                          {v.title}
                        </h3>
                        {v.channelId ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openChannel(v.channelId!, 'EgZ2aWRlb3PyBgQKAjoA', true);
                            }}
                            className="inline-flex items-center gap-1.5 text-left text-xs font-medium text-[#2dd4bf] hover:underline truncate cursor-pointer w-fit max-w-full"
                          >
                            {v.channelAvatar && (
                              <Base64Img
                                src={v.channelAvatar}
                                alt={v.channelName}
                                fetchImage={fetchImageBase64}
                                className="w-4 h-4 rounded-full object-cover shrink-0"
                              />
                            )}
                            <span className="truncate">{v.channelName}</span>
                          </button>
                        ) : (
                          <p className="text-xs font-medium text-[#2dd4bf] truncate">
                            {v.channelName}
                          </p>
                        )}
                        <p className="text-[11.5px] text-[#94a3b8] truncate tabular-nums">
                          {metaLine}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>

              {feedNextToken && (
                <div
                  ref={feedSentinelRef}
                  className="mt-5 flex justify-center"
                >
                  <button
                    type="button"
                    onClick={loadMoreFeed}
                    disabled={feedMoreLoading}
                    className="h-9 px-5 rounded-lg bg-[#18202c] hover:bg-[#273245] border border-white/[0.08] text-xs font-semibold text-[#f1f5f9] cursor-pointer disabled:opacity-60"
                  >
                    {feedMoreLoading ? '読み込み中...' : 'さらに表示'}
                  </button>
                </div>
              )}
            </>
          )
        ) : view === 'channel' ? (
          /* Channel / Account View */
          <div>
            {channelLoading && !channelInfo ? (
              <div className="space-y-4 animate-pulse">
                <div className="h-32 sm:h-48 bg-[#18202c] rounded-xl border border-white/[0.08]" />
                <div className="flex items-center gap-4 px-2">
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-[#1d2634]" />
                  <div className="space-y-2 flex-1">
                    <div className="h-5 w-48 bg-[#1d2634] rounded" />
                    <div className="h-3.5 w-64 bg-[#1d2634] rounded" />
                  </div>
                </div>
              </div>
            ) : channelError && !channelInfo ? (
              <div className="bg-[#18202c] border border-white/[0.08] rounded-xl p-6 text-center max-w-lg mx-auto my-8">
                <p className="font-bold mb-2">チャンネルの読み込みに失敗しました</p>
                <p className="text-xs text-[#94a3b8] mb-4">{channelError}</p>
                <button
                  type="button"
                  onClick={() => openChannel(channelId, 'EgZ2aWRlb3PyBgQKAjoA', false)}
                  className="px-4 py-2 rounded-lg bg-[#ff7b1c] text-[#111827] text-sm font-bold cursor-pointer"
                >
                  再試行
                </button>
              </div>
            ) : (
              <div>
                {channelInfo?.banner && (
                  <div className="relative w-full h-28 sm:h-44 rounded-xl overflow-hidden bg-[#18202c] border border-white/[0.08] mb-4">
                    <Base64Img
                      src={channelInfo.banner}
                      alt={channelInfo.title}
                      fetchImage={fetchImageBase64}
                      className="absolute inset-0 w-full h-full object-cover block"
                    />
                  </div>
                )}

                <div className="bg-[#18202c] border border-white/[0.08] rounded-xl p-4 mb-4">
                  <div className="flex items-start gap-3.5 sm:gap-4">
                    <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full overflow-hidden bg-[#0a0e14] border border-white/[0.12] shrink-0 flex items-center justify-center">
                      {channelInfo?.avatar ? (
                        <Base64Img
                          src={channelInfo.avatar}
                          alt={channelInfo.title}
                          fetchImage={fetchImageBase64}
                          className="w-full h-full object-cover block"
                          fallback={<User className="w-7 h-7 text-[#64748b]" />}
                        />
                      ) : (
                        <User className="w-7 h-7 text-[#64748b]" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <h1 className="text-lg sm:text-2xl font-extrabold text-[#f1f5f9] break-words">
                        {channelInfo?.title || 'チャンネル'}
                      </h1>
                      <p className="text-xs sm:text-[13px] text-[#94a3b8] mt-1 flex flex-wrap gap-x-2 gap-y-0.5">
                        {channelInfo?.handle && (
                          <span className="text-[#2dd4bf] font-semibold">
                            {channelInfo.handle}
                          </span>
                        )}
                        {channelInfo?.subscribers && (
                          <span>{channelInfo.subscribers}</span>
                        )}
                        {channelInfo?.videoCount && (
                          <span>{channelInfo.videoCount}</span>
                        )}
                      </p>
                      {channelInfo?.description && (
                        <div className="mt-2">
                          <button
                            type="button"
                            onClick={() => setChannelDescOpen((o) => !o)}
                            className="text-xs text-[#94a3b8] hover:text-[#f1f5f9] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <span>
                              {channelDescOpen ? 'チャンネル概要を閉じる' : 'チャンネル概要を表示'}
                            </span>
                            {channelDescOpen ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                          {channelDescOpen && (
                            <p className="mt-1.5 text-xs text-[#cbd5e1] whitespace-pre-wrap break-words leading-relaxed">
                              {channelInfo.description}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {channelInfo?.tabs && channelInfo.tabs.length > 0 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar mt-4 pt-3 border-t border-white/[0.08]">
                      {channelInfo.tabs.map((tab) => {
                        const isActive =
                          tab.selected ||
                          (channelInfo.activeParams &&
                            tab.params === channelInfo.activeParams);
                        return (
                          <button
                            key={`${tab.title}-${tab.params}`}
                            type="button"
                            onClick={() =>
                              openChannel(channelId, tab.params, false)
                            }
                            className={`h-8 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                              isActive
                                ? 'bg-[#ff7b1c] text-[#111827]'
                                : 'bg-[#1e2736] text-[#94a3b8] hover:text-[#f1f5f9] hover:bg-[#273245]'
                            }`}
                          >
                            {tab.title}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {channelLoading ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
                    {Array.from({ length: 8 }).map((_, i) => (
                      <div
                        key={i}
                        className="bg-[#18202c] border border-white/[0.08] rounded-xl overflow-hidden animate-pulse"
                      >
                        <div className="aspect-video bg-[#1d2634]" />
                        <div className="p-3 space-y-2">
                          <div className="h-3 bg-[#232d3d] rounded w-11/12" />
                          <div className="h-2.5 bg-[#232d3d] rounded w-1/2" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : channelVideos.length === 0 ? (
                  <div className="py-10 text-center text-sm text-[#94a3b8]">
                    このタブには表示できる動画がありません。
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
                      {channelVideos.map((v) => {
                        const openItem = () => {
                          if (v.isPlaylist && v.playlistId) {
                            openPlaylist(v.playlistId, true);
                          } else {
                            openWatch(v.videoId, true);
                          }
                        };
                        return (
                          <button
                            key={getItemKey(v)}
                            type="button"
                            onClick={openItem}
                            className="text-left bg-[#18202c] border border-white/[0.08] hover:border-[#ff7b1c]/40 rounded-xl overflow-hidden flex flex-col transition-transform duration-150 hover:-translate-y-0.5 cursor-pointer"
                          >
                            <div className="relative w-full aspect-video bg-[#0a0e14] overflow-hidden">
                              <Base64Img
                                src={v.thumbnail}
                                alt={v.title}
                                fallbackVideoId={v.videoId.length === 11 ? v.videoId : undefined}
                                fetchImage={fetchImageBase64}
                                className="absolute inset-0 w-full h-full object-cover block"
                              />
                              {v.isPlaylist && (
                                <span className="absolute top-1.5 left-1.5 bg-[#0f141b]/90 text-[#2dd4bf] text-[10.5px] font-extrabold px-1.5 py-0.5 rounded-md border border-[#2dd4bf]/40 inline-flex items-center gap-1">
                                  <ListMusic className="w-3 h-3" />
                                  <span>PLAYLIST</span>
                                </span>
                              )}
                              {v.duration && !v.isLive && (
                                <span className="absolute right-1.5 bottom-1.5 bg-[#0a0e14]/85 text-white text-[11px] font-semibold tabular-nums px-1.5 py-0.5 rounded">
                                  {v.duration}
                                </span>
                              )}
                            </div>
                            <div className="p-2.5 sm:p-3 flex flex-col gap-1 flex-1 w-full">
                              <h3 className="text-[13.5px] sm:text-sm font-bold leading-snug text-[#f1f5f9] line-clamp-2">
                                {v.title}
                              </h3>
                              <p className="text-[11.5px] text-[#94a3b8] truncate tabular-nums">
                                {v.isPlaylist
                                  ? 'プレイリスト'
                                  : [v.views, v.published].filter(Boolean).join(' • ')}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {channelNextToken && (
                      <div
                        ref={channelSentinelRef}
                        className="mt-5 flex justify-center"
                      >
                        <button
                          type="button"
                          onClick={loadMoreChannelVideos}
                          disabled={channelMoreLoading}
                          className="h-9 px-5 rounded-lg bg-[#18202c] hover:bg-[#273245] border border-white/[0.08] text-xs font-semibold text-[#f1f5f9] cursor-pointer disabled:opacity-60"
                        >
                          {channelMoreLoading
                            ? '読み込み中...'
                            : '動画をさらに表示'}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        ) : view === 'playlist' ? (
          /* Playlist View */
          <div>
            {playlistLoading && !playlistInfo ? (
              <div className="space-y-4 animate-pulse">
                <div className="h-40 bg-[#18202c] rounded-xl border border-white/[0.08]" />
                {Array.from({ length: 6 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-20 bg-[#18202c] rounded-xl border border-white/[0.08]"
                  />
                ))}
              </div>
            ) : playlistError && playlistVideos.length === 0 ? (
              <div className="bg-[#18202c] border border-white/[0.08] rounded-xl p-6 text-center max-w-lg mx-auto my-8">
                <p className="font-bold mb-2">プレイリストの読み込みに失敗しました</p>
                <p className="text-xs text-[#94a3b8] mb-4">{playlistError}</p>
                <button
                  type="button"
                  onClick={() => openPlaylist(playlistId, false)}
                  className="px-4 py-2 rounded-lg bg-[#ff7b1c] text-[#111827] text-sm font-bold cursor-pointer"
                >
                  再試行
                </button>
              </div>
            ) : (
              <div>
                <div className="bg-[#18202c] border border-white/[0.08] rounded-xl p-4 mb-5 flex flex-col sm:flex-row gap-4 items-start">
                  <div className="relative w-full sm:w-64 aspect-video rounded-lg overflow-hidden bg-[#0a0e14] border border-white/[0.1] shrink-0">
                    {(playlistInfo?.thumbnail || playlistVideos[0]?.thumbnail) && (
                      <Base64Img
                        src={playlistInfo?.thumbnail || playlistVideos[0]?.thumbnail}
                        alt={playlistInfo?.title || 'プレイリスト'}
                        fallbackVideoId={playlistVideos[0]?.videoId}
                        fetchImage={fetchImageBase64}
                        className="absolute inset-0 w-full h-full object-cover block"
                      />
                    )}
                    <span className="absolute right-1.5 bottom-1.5 bg-[#0a0e14]/85 text-[#2dd4bf] text-[11px] font-bold px-2 py-0.5 rounded inline-flex items-center gap-1">
                      <ListMusic className="w-3 h-3" />
                      <span>{playlistInfo?.videoCount || `${playlistVideos.length} 本の動画`}</span>
                    </span>
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#2dd4bf] mb-1">
                      <ListMusic className="w-3.5 h-3.5" />
                      <span>プレイリスト</span>
                    </div>
                    <h1 className="text-lg sm:text-2xl font-extrabold text-[#f1f5f9] break-words">
                      {playlistInfo?.title || 'プレイリスト'}
                    </h1>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-[13px] text-[#94a3b8] mt-1.5">
                      {playlistInfo?.author &&
                        (playlistInfo.authorId ? (
                          <button
                            type="button"
                            onClick={() =>
                              openChannel(
                                playlistInfo.authorId!,
                                'EgZ2aWRlb3PyBgQKAjoA',
                                true
                              )
                            }
                            className="text-[#2dd4bf] font-semibold hover:underline cursor-pointer"
                          >
                            {playlistInfo.author}
                          </button>
                        ) : (
                          <span className="text-[#2dd4bf] font-semibold">
                            {playlistInfo.author}
                          </span>
                        ))}
                      {playlistInfo?.videoCount && (
                        <span>{playlistInfo.videoCount}</span>
                      )}
                    </div>

                    {playlistInfo?.description && (
                      <div className="mt-2">
                        <button
                          type="button"
                          onClick={() => setPlaylistDescOpen((o) => !o)}
                          className="text-xs text-[#94a3b8] hover:text-[#f1f5f9] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span>
                            {playlistDescOpen ? '概要を閉じる' : '概要を表示'}
                          </span>
                          {playlistDescOpen ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                        {playlistDescOpen && (
                          <p className="mt-1.5 text-xs text-[#cbd5e1] whitespace-pre-wrap break-words leading-relaxed">
                            {playlistInfo.description}
                          </p>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2.5 mt-4">
                      <button
                        type="button"
                        disabled={playlistVideos.length === 0}
                        onClick={() => {
                          if (!playlistVideos[0]) return;
                          openWatch(playlistVideos[0].videoId, true, {
                            playlistId,
                            initialQueue: playlistVideos,
                            queueTitle: playlistInfo?.title || 'プレイリスト',
                            preferredMode: 'normal',
                          });
                        }}
                        className="h-9 px-4 rounded-lg bg-[#ff7b1c] hover:bg-[#ff8c38] text-[#111827] text-xs sm:text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>すべて再生</span>
                      </button>
                      <button
                        type="button"
                        disabled={playlistVideos.length === 0}
                        onClick={() => {
                          if (!playlistVideos[0]) return;
                          openWatch(playlistVideos[0].videoId, true, {
                            playlistId,
                            initialQueue: playlistVideos,
                            queueTitle: playlistInfo?.title || 'プレイリスト',
                            preferredMode: 'audio',
                          });
                        }}
                        className="h-9 px-4 rounded-lg bg-[#1e2736] hover:bg-[#273245] border border-white/[0.1] text-[#f1f5f9] text-xs sm:text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Headphones className="w-3.5 h-3.5 text-[#ff7b1c]" />
                        <span>音声で連続再生</span>
                      </button>
                    </div>
                  </div>
                </div>

                {playlistVideos.length === 0 ? (
                  <div className="py-10 text-center text-sm text-[#94a3b8]">
                    再生できる動画が見つかりませんでした。
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {playlistVideos.map((v, idx) => (
                      <div
                        key={`${v.videoId}-${idx}`}
                        role="button"
                        tabIndex={0}
                        onClick={() =>
                          openWatch(v.videoId, true, {
                            playlistId,
                            initialQueue: playlistVideos,
                            queueTitle: playlistInfo?.title || 'プレイリスト',
                          })
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            openWatch(v.videoId, true, {
                              playlistId,
                              initialQueue: playlistVideos,
                              queueTitle: playlistInfo?.title || 'プレイリスト',
                            });
                          }
                        }}
                        className="flex items-center gap-3 bg-[#18202c] border border-white/[0.08] hover:border-[#ff7b1c]/40 rounded-xl p-2 transition-colors cursor-pointer"
                      >
                        <span className="w-6 text-center text-xs font-bold text-[#94a3b8] tabular-nums shrink-0">
                          {idx + 1}
                        </span>
                        <div className="relative w-32 sm:w-40 aspect-video rounded-lg overflow-hidden bg-[#0a0e14] shrink-0">
                          <Base64Img
                            src={v.thumbnail}
                            alt={v.title}
                            fallbackVideoId={v.videoId}
                            fetchImage={fetchImageBase64}
                            className="absolute inset-0 w-full h-full object-cover block"
                          />
                          {v.duration && !v.isLive && (
                            <span className="absolute right-1 bottom-1 bg-[#0a0e14]/85 text-white text-[10px] font-semibold tabular-nums px-1 py-0.5 rounded">
                              {v.duration}
                            </span>
                          )}
                        </div>
                        <div className="flex-1 min-w-0 flex flex-col gap-1">
                          <p className="text-[13px] sm:text-sm font-bold text-[#f1f5f9] line-clamp-2 leading-snug">
                            {v.title}
                          </p>
                          <p className="text-xs text-[#2dd4bf] truncate">
                            {v.channelName}
                          </p>
                          {(v.views || v.published) && (
                            <p className="text-[11px] text-[#94a3b8] truncate tabular-nums">
                              {[v.views, v.published].filter(Boolean).join(' • ')}
                            </p>
                          )}
                        </div>
                      </div>
                    ))}

                    {playlistNextToken && (
                      <div
                        ref={playlistSentinelRef}
                        className="mt-4 flex justify-center"
                      >
                        <button
                          type="button"
                          onClick={loadMorePlaylistVideos}
                          disabled={playlistMoreLoading}
                          className="h-9 px-5 rounded-lg bg-[#18202c] hover:bg-[#273245] border border-white/[0.08] text-xs font-semibold text-[#f1f5f9] cursor-pointer disabled:opacity-60"
                        >
                          {playlistMoreLoading
                            ? '読み込み中...'
                            : 'さらに表示'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          /* Watch View */
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-5 items-start">
            <div>
              {/* Video / Audio Player Box */}
              <div className="relative w-full aspect-video bg-black rounded-xl overflow-hidden border border-white/[0.08]">
                <video
                  ref={videoRef}
                  controls
                  autoPlay={autoPlayOnLoad}
                  playsInline
                  className={streamMode === 'audio' ? 'hidden' : 'w-full h-full bg-black block'}
                  onPlay={() => {
                    shouldAutoStartRef.current = true;
                    applyGoogleMediaSession();
                    const v = videoRef.current;
                    const a = audioRef.current;
                    if (v && a && activeAudioUrlRef.current && a.src) {
                      if (Math.abs(a.currentTime - v.currentTime) > 0.2) {
                        try {
                          a.currentTime = v.currentTime;
                        } catch {
                          // ignore seek timing
                        }
                      }
                      a.play().catch(() => {});
                    }
                  }}
                  onEnded={handleTrackEnded}
                  onPause={() => {
                    if (activeAudioUrlRef.current) audioRef.current?.pause();
                  }}
                  onSeeking={() => {
                    const v = videoRef.current;
                    const a = audioRef.current;
                    if (v && a && activeAudioUrlRef.current && a.src) {
                      try {
                        a.currentTime = v.currentTime;
                      } catch {
                        // ignore seek timing
                      }
                    }
                  }}
                  onRateChange={() => {
                    const v = videoRef.current;
                    const a = audioRef.current;
                    if (v && a && activeAudioUrlRef.current) {
                      a.playbackRate = v.playbackRate;
                    }
                  }}
                  onVolumeChange={() => {
                    const v = videoRef.current;
                    const a = audioRef.current;
                    if (v && a && activeAudioUrlRef.current) {
                      a.volume = v.volume;
                      a.muted = v.muted;
                    }
                  }}
                  onError={() => {
                    if (!streamInfo || streamMode === 'audio') return;
                    const list =
                      streamMode === 'normal'
                        ? streamInfo.combined
                        : streamInfo.hqList;
                    const nextIdx = selectedQualIdx + 1;
                    if (nextIdx < list.length) {
                      setSelectedQualIdx(nextIdx);
                      return;
                    }
                    if (
                      supportsNativeHls() &&
                      streamInfo.hlsManifestUrl &&
                      videoRef.current?.src !== streamInfo.hlsManifestUrl
                    ) {
                      playDirectTrack({
                        url: streamInfo.hlsManifestUrl,
                        audioUrl: '',
                        label: 'HLS',
                        height: 720,
                        hasAudio: true,
                      });
                      return;
                    }
                    const errCode = videoRef.current?.error?.code || 0;
                    const diagText = streamInfo.diag
                      ? ` [${streamInfo.diag} / vErr:${errCode}]`
                      : '';
                    setStreamError(
                      `ストリームの読み込みに失敗しました。再取得ボタンをお試しください。${diagText}`
                    );
                  }}
                />
                <audio
                  ref={audioRef}
                  className="hidden"
                  onError={() => {
                    if (!activeAudioUrlRef.current || !streamInfo || streamMode === 'audio') return;
                    const list =
                      streamMode === 'normal'
                        ? streamInfo.combined
                        : streamInfo.hqList;
                    const nextIdx = selectedQualIdx + 1;
                    if (nextIdx < list.length) {
                      setSelectedQualIdx(nextIdx);
                    }
                  }}
                />

                {/* Audio-only stream stage */}
                <div
                  className={
                    streamMode === 'audio'
                      ? 'absolute inset-0 bg-[#0a0e14] flex flex-col justify-between p-3 sm:p-4'
                      : 'hidden'
                  }
                >
                  {videoId && (
                    <Base64Img
                      src={`https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`}
                      alt={watchTitle}
                      fallbackVideoId={videoId}
                      fetchImage={fetchImageBase64}
                      className="absolute inset-0 w-full h-full object-cover opacity-25 blur-sm scale-105 pointer-events-none"
                    />
                  )}
                  <div className="relative z-10 flex items-center gap-3 sm:gap-4 my-auto">
                    <div className="relative w-24 sm:w-36 aspect-video rounded-lg overflow-hidden bg-[#141a24] border border-white/[0.14] shrink-0 shadow-lg">
                      {videoId && (
                        <Base64Img
                          src={`https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`}
                          alt={watchTitle}
                          fallbackVideoId={videoId}
                          fetchImage={fetchImageBase64}
                          className="absolute inset-0 w-full h-full object-cover block"
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#ff7b1c] mb-1">
                        <Headphones className="w-3.5 h-3.5" />
                        <span>音声ストリーム再生中</span>
                      </div>
                      <p className="text-xs sm:text-sm font-bold text-[#f1f5f9] line-clamp-2">
                        {watchTitle}
                      </p>
                      <p className="text-[11px] sm:text-xs text-[#94a3b8] mt-1 truncate">
                        {streamInfo?.audioList[selectedQualIdx]?.label || '音声トラック'}
                      </p>
                    </div>
                  </div>
                  <audio
                    ref={audioOnlyRef}
                    controls
                    autoPlay={autoPlayOnLoad}
                    className="relative z-10 w-full h-10"
                    onPlay={() => {
                      shouldAutoStartRef.current = true;
                      applyGoogleMediaSession();
                    }}
                    onEnded={handleTrackEnded}
                    onError={() => {
                      if (streamMode !== 'audio' || !streamInfo) return;
                      const nextIdx = selectedQualIdx + 1;
                      if (nextIdx < streamInfo.audioList.length) {
                        setSelectedQualIdx(nextIdx);
                        return;
                      }
                      const errCode = audioOnlyRef.current?.error?.code || 0;
                      const diagText = streamInfo.diag
                        ? ` [${streamInfo.diag} / aErr:${errCode}]`
                        : '';
                      setStreamError(
                        `音声ストリームの読み込みに失敗しました。再取得ボタンをお試しください。${diagText}`
                      );
                    }}
                  />
                </div>
              </div>

              {/* Stream Switcher Buttons */}
              <div className="flex flex-wrap gap-2 mt-3">
                <button
                  type="button"
                  onClick={() => handleModeSwitch('normal')}
                  className={`h-10 px-3.5 rounded-[10px] text-[13.5px] font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                    streamMode === 'normal'
                      ? 'bg-[#ff7b1c] text-[#111827] border-[#ff7b1c]'
                      : 'bg-[#18202c] text-[#94a3b8] border-white/[0.08] hover:bg-[#273245] hover:text-[#f1f5f9]'
                  }`}
                >
                  通常ストリーム
                </button>
                <button
                  type="button"
                  onClick={() => handleModeSwitch('hq')}
                  className={`h-10 px-3.5 rounded-[10px] text-[13.5px] font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                    streamMode === 'hq'
                      ? 'bg-[#ff7b1c] text-[#111827] border-[#ff7b1c]'
                      : 'bg-[#18202c] text-[#94a3b8] border-white/[0.08] hover:bg-[#273245] hover:text-[#f1f5f9]'
                  }`}
                >
                  高画質ストリーム
                </button>
                <button
                  type="button"
                  onClick={() => handleModeSwitch('audio')}
                  className={`h-10 px-3.5 rounded-[10px] text-[13.5px] font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                    streamMode === 'audio'
                      ? 'bg-[#ff7b1c] text-[#111827] border-[#ff7b1c]'
                      : 'bg-[#18202c] text-[#94a3b8] border-white/[0.08] hover:bg-[#273245] hover:text-[#f1f5f9]'
                  }`}
                >
                  音声ストリーム
                </button>
              </div>

              {/* Video Title & Channel */}
              <h1 className="text-lg sm:text-xl font-extrabold leading-snug text-[#f1f5f9] mt-3.5 break-words">
                {watchTitle}
              </h1>
              <div className="flex flex-wrap items-center gap-2.5 mt-2.5 text-[13.5px]">
                {watchAuthorId ? (
                  <button
                    type="button"
                    onClick={() =>
                      openChannel(watchAuthorId, 'EgZ2aWRlb3PyBgQKAjoA', true)
                    }
                    className="inline-flex items-center gap-2 bg-[#18202c] hover:bg-[#273245] border border-white/[0.08] rounded-full py-1 pl-1.5 pr-3 transition-colors cursor-pointer"
                  >
                    {watchAuthorAvatar ? (
                      <Base64Img
                        src={watchAuthorAvatar}
                        alt={watchAuthor}
                        fetchImage={fetchImageBase64}
                        className="w-6 h-6 rounded-full object-cover block shrink-0"
                      />
                    ) : (
                      <span className="w-6 h-6 rounded-full bg-[#273245] inline-flex items-center justify-center shrink-0">
                        <User className="w-3.5 h-3.5 text-[#94a3b8]" />
                      </span>
                    )}
                    <span className="text-[#2dd4bf] font-semibold">
                      {watchAuthor}
                    </span>
                  </button>
                ) : (
                  <span className="text-[#2dd4bf] font-semibold">
                    {watchAuthor}
                  </span>
                )}
                {watchStats && (
                  <span className="text-[#94a3b8] tabular-nums">
                    {watchStats}
                  </span>
                )}
              </div>

              {/* Control / Quality Panel */}
              <div className="mt-3.5 bg-[#18202c] border border-white/[0.08] rounded-xl p-3 flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13px] font-semibold text-[#94a3b8]">
                    {streamMode === 'audio' ? '音質:' : '画質:'}
                  </span>
                  <select
                    value={selectedQualIdx}
                    onChange={(e) => setSelectedQualIdx(Number(e.target.value))}
                    disabled={currentFormats.length === 0}
                    className="h-8.5 px-2.5 rounded-lg bg-[#1e2736] border border-white/[0.08] text-xs font-medium text-[#f1f5f9] outline-none cursor-pointer"
                  >
                    {currentFormats.length === 0 ? (
                      <option>{watchLoading ? '解析中...' : '利用不可'}</option>
                    ) : (
                      currentFormats.map((f, idx) => (
                        <option key={`${f.label}-${idx}`} value={idx}>
                          {f.label}
                          {f.audioUrl ? ' (映像+音声同期)' : ''}
                        </option>
                      ))
                    )}
                  </select>

                  <button
                    type="button"
                    onClick={() =>
                      videoId &&
                      openWatch(
                        videoId,
                        false,
                        activePlaylistId
                          ? {
                              playlistId: activePlaylistId,
                              initialQueue: playlistQueue,
                              queueTitle: playlistQueueTitle,
                              preferredMode: streamMode,
                            }
                          : undefined
                      )
                    }
                    title="再取得"
                    aria-label="再取得"
                    className="w-8.5 h-8.5 rounded-lg bg-[#1e2736] hover:bg-[#273245] border border-white/[0.08] text-[#94a3b8] hover:text-[#f1f5f9] inline-flex items-center justify-center cursor-pointer"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      const shareUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
                      try {
                        await navigator.clipboard.writeText(shareUrl);
                        showToast('動画URLをコピーしました');
                      } catch {
                        showToast(shareUrl);
                      }
                    }}
                    title="動画URLをコピー"
                    aria-label="動画URLをコピー"
                    className="w-8.5 h-8.5 rounded-lg bg-[#1e2736] hover:bg-[#273245] border border-white/[0.08] text-[#94a3b8] hover:text-[#f1f5f9] inline-flex items-center justify-center cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const nextVal = !autoPlayNext;
                      setAutoPlayNext(nextVal);
                      setPlaylistAutoplay(nextVal);
                      writeBoolSetting('kt_auto_next', nextVal);
                      showToast(
                        nextVal ? '自動再生をONにしました' : '自動再生をOFFにしました'
                      );
                    }}
                    title="再生終了後に次の動画を自動再生"
                    className={`h-8.5 px-2.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                      autoPlayNext
                        ? 'bg-[#ff7b1c]/15 text-[#ff7b1c] border-[#ff7b1c]/40'
                        : 'bg-[#1e2736] text-[#94a3b8] border-white/[0.08] hover:text-[#f1f5f9]'
                    }`}
                  >
                    自動再生 {autoPlayNext ? 'ON' : 'OFF'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setDescOpen((o) => !o)}
                    className="ml-auto h-8.5 px-2.5 rounded-lg text-xs font-semibold text-[#94a3b8] hover:text-[#f1f5f9] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>{descOpen ? '概要欄を閉じる' : '概要欄を表示'}</span>
                    {descOpen ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {streamError && (
                  <p className="text-xs text-[#f87171]">{streamError}</p>
                )}

                {descOpen && (
                  <div className="pt-2.5 border-t border-white/[0.08] text-[13px] text-[#94a3b8] leading-relaxed whitespace-pre-wrap break-words">
                    {watchDesc}
                  </div>
                )}
              </div>

              {/* Comments Section */}
              <div className="mt-5 pt-4 border-t border-white/[0.08]">
                <h2 className="text-base font-bold text-[#f1f5f9] mb-3">
                  コメント
                </h2>
                {commentsLoading ? (
                  <p className="text-[13px] text-[#94a3b8]">読み込み中...</p>
                ) : comments.length === 0 ? (
                  <p className="text-[13px] text-[#94a3b8]">
                    コメントはありません。
                  </p>
                ) : (
                  <>
                    <div className="divide-y divide-white/[0.05]">
                      {comments.map((c) => {
                        const hasReplies = Boolean(c.replyToken || c.replyCount);
                        const replyLabel = c.repliesOpen
                          ? '返信を隠す'
                          : c.replyCount
                            ? `${c.replyCount}件の返信を表示`
                            : '返信を表示';
                        return (
                          <div key={c.id} className="py-3">
                            <div className="flex items-start gap-2.5">
                              {c.authorId ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openChannel(
                                      c.authorId!,
                                      'EgZ2aWRlb3PyBgQKAjoA',
                                      true
                                    )
                                  }
                                  className="w-7 h-7 rounded-full overflow-hidden bg-[#1e2736] shrink-0 cursor-pointer"
                                  title={c.author}
                                >
                                  {c.authorAvatar ? (
                                    <Base64Img
                                      src={c.authorAvatar}
                                      alt={c.author}
                                      fetchImage={fetchImageBase64}
                                      className="w-full h-full object-cover block"
                                    />
                                  ) : (
                                    <User className="w-4 h-4 text-[#64748b] m-auto" />
                                  )}
                                </button>
                              ) : (
                                <span className="w-7 h-7 rounded-full overflow-hidden bg-[#1e2736] shrink-0 inline-flex items-center justify-center">
                                  {c.authorAvatar ? (
                                    <Base64Img
                                      src={c.authorAvatar}
                                      alt={c.author}
                                      fetchImage={fetchImageBase64}
                                      className="w-full h-full object-cover block"
                                    />
                                  ) : (
                                    <User className="w-4 h-4 text-[#64748b]" />
                                  )}
                                </span>
                              )}

                              <div className="flex-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs mb-1">
                                  {c.authorId ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openChannel(
                                          c.authorId!,
                                          'EgZ2aWRlb3PyBgQKAjoA',
                                          true
                                        )
                                      }
                                      className="font-semibold text-[#2dd4bf] hover:underline cursor-pointer"
                                    >
                                      {c.author}
                                    </button>
                                  ) : (
                                    <span className="font-semibold text-[#2dd4bf]">
                                      {c.author}
                                    </span>
                                  )}
                                  {c.published && (
                                    <span className="text-[#64748b]">
                                      {c.published}
                                    </span>
                                  )}
                                </div>

                                <p className="text-[13.5px] text-[#f1f5f9] whitespace-pre-wrap break-words">
                                  {c.text}
                                </p>

                                <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs text-[#94a3b8]">
                                  {c.likes && (
                                    <span className="inline-flex items-center gap-1 tabular-nums">
                                      <ThumbsUp className="w-3 h-3" />
                                      <span>{c.likes}</span>
                                    </span>
                                  )}
                                  {hasReplies && (
                                    <button
                                      type="button"
                                      onClick={() => toggleCommentReplies(c.id)}
                                      className="inline-flex items-center gap-1 text-[#ff7b1c] hover:text-[#ff8c38] font-semibold cursor-pointer"
                                    >
                                      <MessageSquare className="w-3 h-3" />
                                      <span>{replyLabel}</span>
                                    </button>
                                  )}
                                </div>

                                {c.repliesOpen && (
                                  <div className="mt-2.5 pl-3 border-l border-white/10 space-y-2.5">
                                    {c.repliesLoading &&
                                      (!c.replies || c.replies.length === 0) && (
                                        <p className="text-xs text-[#94a3b8]">
                                          返信を読み込み中...
                                        </p>
                                      )}
                                    {(c.replies || []).map((rep) => (
                                      <div
                                        key={rep.id}
                                        className="flex items-start gap-2"
                                      >
                                        {rep.authorId ? (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              openChannel(
                                                rep.authorId!,
                                                'EgZ2aWRlb3PyBgQKAjoA',
                                                true
                                              )
                                            }
                                            className="w-5 h-5 rounded-full overflow-hidden bg-[#1e2736] shrink-0 mt-0.5 cursor-pointer"
                                          >
                                            {rep.authorAvatar ? (
                                              <Base64Img
                                                src={rep.authorAvatar}
                                                alt={rep.author}
                                                fetchImage={fetchImageBase64}
                                                className="w-full h-full object-cover block"
                                              />
                                            ) : (
                                              <User className="w-3 h-3 text-[#64748b] m-auto" />
                                            )}
                                          </button>
                                        ) : (
                                          <span className="w-5 h-5 rounded-full overflow-hidden bg-[#1e2736] shrink-0 mt-0.5 inline-flex items-center justify-center">
                                            <User className="w-3 h-3 text-[#64748b]" />
                                          </span>
                                        )}
                                        <div className="flex-1 min-w-0">
                                          <div className="flex flex-wrap items-center gap-x-2 text-[11.5px] mb-0.5">
                                            {rep.authorId ? (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  openChannel(
                                                    rep.authorId!,
                                                    'EgZ2aWRlb3PyBgQKAjoA',
                                                    true
                                                  )
                                                }
                                                className="font-semibold text-[#2dd4bf] hover:underline cursor-pointer"
                                              >
                                                {rep.author}
                                              </button>
                                            ) : (
                                              <span className="font-semibold text-[#2dd4bf]">
                                                {rep.author}
                                              </span>
                                            )}
                                            {rep.published && (
                                              <span className="text-[#64748b]">
                                                {rep.published}
                                              </span>
                                            )}
                                          </div>
                                          <p className="text-[13px] text-[#f1f5f9] whitespace-pre-wrap break-words">
                                            {rep.text}
                                          </p>
                                        </div>
                                      </div>
                                    ))}
                                    {c.repliesNextToken && (
                                      <button
                                        type="button"
                                        onClick={() => loadMoreReplies(c.id)}
                                        disabled={c.repliesLoading}
                                        className="h-8 px-3 rounded-lg bg-[#18202c] hover:bg-[#273245] border border-white/[0.08] text-xs font-semibold text-[#ff7b1c] hover:text-[#ff8c38] cursor-pointer disabled:opacity-60 inline-flex items-center"
                                      >
                                        {c.repliesLoading
                                          ? '読み込み中...'
                                          : '返信をさらに表示'}
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {commentNextToken && (
                      <div className="mt-3 flex justify-center">
                        <button
                          type="button"
                          onClick={loadMoreComments}
                          disabled={commentsMoreLoading}
                          className="h-9 px-5 rounded-lg bg-[#18202c] hover:bg-[#273245] border border-white/[0.08] text-xs font-semibold text-[#f1f5f9] cursor-pointer disabled:opacity-60"
                        >
                          {commentsMoreLoading
                            ? '読み込み中...'
                            : 'コメントをさらに表示'}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Right Column: Live Chat + Playlist Queue + Related Videos */}
            <div className="space-y-5">
              {liveChatMeta && (
                <div className="bg-[#18202c] border border-white/[0.08] rounded-xl overflow-hidden flex flex-col">
                  {/* Live Chat Header */}
                  <div className="px-3 py-2.5 border-b border-white/[0.08] flex items-center justify-between gap-2 bg-[#131a24]/60">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          liveChatEnded
                            ? 'bg-[#64748b]'
                            : liveChatPaused
                              ? 'bg-[#f59e0b]'
                              : 'bg-[#ef4444] animate-pulse'
                        }`}
                      />
                      <span className="text-xs font-bold text-[#f1f5f9] truncate">
                        {liveChatMeta.isReplay ? 'チャットリプレイ' : 'ライブチャット'}
                      </span>
                      {liveChatMeta.views.length > 1 && liveChatOpen && (
                        <select
                          value={liveChatViewIdx}
                          onChange={(e) =>
                            handleLiveChatViewSwitch(Number(e.target.value))
                          }
                          className="h-7 px-2 rounded-md bg-[#1e2736] border border-white/[0.08] text-[11px] font-semibold text-[#cbd5e1] outline-none cursor-pointer max-w-[130px]"
                        >
                          {liveChatMeta.views.map((v, i) => (
                            <option key={`${v.title}-${i}`} value={i}>
                              {v.title}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {liveChatOpen && !liveChatEnded && (
                        <button
                          type="button"
                          onClick={handleToggleLiveChatPause}
                          title={liveChatPaused ? 'チャット再開' : 'チャット一時停止'}
                          className={`h-7 px-2 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                            liveChatPaused
                              ? 'bg-[#ff7b1c] text-[#111827] border-[#ff7b1c]'
                              : 'bg-[#1e2736] hover:bg-[#273245] text-[#cbd5e1] border-white/[0.08]'
                          }`}
                        >
                          {liveChatPaused ? (
                            <>
                              <Play className="w-3 h-3 fill-current" />
                              <span>再開</span>
                            </>
                          ) : (
                            <>
                              <Pause className="w-3 h-3" />
                              <span>停止</span>
                            </>
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleToggleLiveChatOpen}
                        className="h-7 px-2 rounded-md bg-[#1e2736] hover:bg-[#273245] border border-white/[0.08] text-[11px] font-semibold text-[#cbd5e1] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>{liveChatOpen ? '閉じる' : '開く'}</span>
                        {liveChatOpen ? (
                          <ChevronUp className="w-3 h-3" />
                        ) : (
                          <ChevronDown className="w-3 h-3" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Live Chat Body */}
                  {liveChatOpen && (
                    <div className="relative">
                      <div
                        ref={liveChatListRef}
                        onScroll={(e) => {
                          const el = e.currentTarget;
                          const nearBottom =
                            el.scrollHeight - el.scrollTop - el.clientHeight <= 48;
                          if (nearBottom !== liveChatAutoScroll) {
                            setLiveChatAutoScroll(nearBottom);
                          }
                        }}
                        className="h-[380px] lg:h-[440px] overflow-y-auto px-3 py-2.5 space-y-2 text-[12.5px] leading-snug"
                      >
                        {liveChatLoading && liveChatMessages.length === 0 ? (
                          <p className="text-xs text-[#94a3b8] text-center py-8">
                            ライブチャットを読み込み中...
                          </p>
                        ) : liveChatMessages.length === 0 ? (
                          <p className="text-xs text-[#94a3b8] text-center py-8">
                            {liveChatEnded
                              ? 'チャットは終了しました。'
                              : 'チャットメッセージの到着を待機中...'}
                          </p>
                        ) : (
                          liveChatMessages.map((msg) => {
                            if (msg.kind === 'engagement') {
                              return (
                                <div
                                  key={msg.id}
                                  className="px-2.5 py-2 rounded-lg bg-[#131a24] border border-white/[0.06] text-[11px] text-[#94a3b8] leading-relaxed"
                                >
                                  {msg.runs.map((r, i) =>
                                    r.type === 'text' ? (
                                      <span key={i}>{r.text}</span>
                                    ) : null
                                  )}
                                </div>
                              );
                            }

                            if (msg.kind === 'paid') {
                              return (
                                <div
                                  key={msg.id}
                                  className="rounded-lg overflow-hidden shadow-sm border border-white/10"
                                >
                                  <div
                                    className="px-2.5 py-1.5 flex items-center gap-2"
                                    style={{
                                      backgroundColor: msg.headerBg,
                                      color: msg.headerColor,
                                    }}
                                  >
                                    {msg.authorAvatar ? (
                                      <Base64Img
                                        src={msg.authorAvatar}
                                        alt={msg.author}
                                        fetchImage={fetchImageBase64}
                                        className="w-6 h-6 rounded-full object-cover shrink-0 bg-black/20"
                                      />
                                    ) : (
                                      <span className="w-6 h-6 rounded-full bg-black/20 inline-flex items-center justify-center shrink-0">
                                        <User className="w-3 h-3" />
                                      </span>
                                    )}
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-center gap-1 flex-wrap">
                                        <span
                                          className="text-[11.5px] font-bold truncate"
                                          style={{ color: msg.authorColor }}
                                        >
                                          {msg.author}
                                        </span>
                                        {msg.badges.map((b, bi) =>
                                          b.url ? (
                                            <Base64Img
                                              key={bi}
                                              src={b.url}
                                              alt={b.label}
                                              fetchImage={fetchImageBase64}
                                              className="w-3.5 h-3.5 inline-block shrink-0"
                                            />
                                          ) : null
                                        )}
                                      </div>
                                      <div className="text-xs font-extrabold">
                                        {msg.amount}
                                      </div>
                                    </div>
                                  </div>
                                  {msg.runs.length > 0 && (
                                    <div
                                      className="px-2.5 py-2 text-[12.5px] break-words"
                                      style={{
                                        backgroundColor: msg.bodyBg,
                                        color: msg.bodyColor,
                                      }}
                                    >
                                      {msg.runs.map((r, ri) =>
                                        r.type === 'text' ? (
                                          <span key={ri}>{r.text}</span>
                                        ) : !r.isCustom && r.alt ? (
                                          <span key={ri} className="inline-block align-middle mx-0.5">
                                            {r.alt}
                                          </span>
                                        ) : (
                                          <Base64Img
                                            key={ri}
                                            src={r.url}
                                            alt={r.alt}
                                            fetchImage={fetchImageBase64}
                                            className="w-4 h-4 inline-block align-middle mx-0.5 object-contain"
                                            fallback={<span>{r.alt}</span>}
                                          />
                                        )
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            }

                            if (msg.kind === 'sticker') {
                              return (
                                <div
                                  key={msg.id}
                                  className="rounded-lg px-2.5 py-2 flex items-center justify-between gap-2 border border-white/10"
                                  style={{
                                    backgroundColor: msg.bodyBg,
                                    color: msg.headerColor,
                                  }}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    {msg.authorAvatar ? (
                                      <Base64Img
                                        src={msg.authorAvatar}
                                        alt={msg.author}
                                        fetchImage={fetchImageBase64}
                                        className="w-6 h-6 rounded-full object-cover shrink-0 bg-black/20"
                                      />
                                    ) : (
                                      <span className="w-6 h-6 rounded-full bg-black/20 inline-flex items-center justify-center shrink-0">
                                        <User className="w-3 h-3" />
                                      </span>
                                    )}
                                    <div className="min-w-0">
                                      <p
                                        className="text-[11.5px] font-bold truncate"
                                        style={{ color: msg.authorColor }}
                                      >
                                        {msg.author}
                                      </p>
                                      <p className="text-xs font-extrabold">
                                        {msg.amount}
                                      </p>
                                    </div>
                                  </div>
                                  {msg.stickerUrl && (
                                    <Base64Img
                                      src={msg.stickerUrl}
                                      alt={msg.amount || 'Sticker'}
                                      fetchImage={fetchImageBase64}
                                      className="w-12 h-12 object-contain shrink-0"
                                    />
                                  )}
                                </div>
                              );
                            }

                            if (msg.kind === 'membership' || msg.kind === 'gift') {
                              return (
                                <div
                                  key={msg.id}
                                  className="rounded-lg px-2.5 py-2 bg-[#0f9d58]/20 border border-[#2dd4bf]/35 flex items-start gap-2"
                                >
                                  {msg.authorAvatar ? (
                                    <Base64Img
                                      src={msg.authorAvatar}
                                      alt={msg.author}
                                      fetchImage={fetchImageBase64}
                                      className="w-6 h-6 rounded-full object-cover shrink-0 mt-0.5 bg-[#1e2736]"
                                    />
                                  ) : (
                                    <span className="w-6 h-6 rounded-full bg-[#1e2736] inline-flex items-center justify-center shrink-0 mt-0.5">
                                      <User className="w-3 h-3 text-[#2dd4bf]" />
                                    </span>
                                  )}
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1 flex-wrap">
                                      <span className="text-[11.5px] font-bold text-[#2dd4bf]">
                                        {msg.author}
                                      </span>
                                      {msg.badges.map((b, bi) =>
                                        b.url ? (
                                          <Base64Img
                                            key={bi}
                                            src={b.url}
                                            alt={b.label}
                                            fetchImage={fetchImageBase64}
                                            className="w-3.5 h-3.5 inline-block shrink-0"
                                          />
                                        ) : null
                                      )}
                                    </div>
                                    {msg.subtext && (
                                      <p className="text-xs font-semibold text-[#f1f5f9]">
                                        {msg.subtext}
                                      </p>
                                    )}
                                    {msg.runs.length > 0 && (
                                      <p className="text-[12px] text-[#e2e8f0] mt-0.5 break-words">
                                        {msg.runs.map((r, ri) =>
                                          r.type === 'text' ? (
                                            <span key={ri}>{r.text}</span>
                                          ) : !r.isCustom && r.alt ? (
                                            <span key={ri} className="inline-block align-middle mx-0.5">
                                              {r.alt}
                                            </span>
                                          ) : (
                                            <Base64Img
                                              key={ri}
                                              src={r.url}
                                              alt={r.alt}
                                              fetchImage={fetchImageBase64}
                                              className="w-4 h-4 inline-block align-middle mx-0.5 object-contain"
                                              fallback={<span>{r.alt}</span>}
                                            />
                                          )
                                        )}
                                      </p>
                                    )}
                                  </div>
                                  {msg.stickerUrl && (
                                    <Base64Img
                                      src={msg.stickerUrl}
                                      alt="ギフト"
                                      fetchImage={fetchImageBase64}
                                      className="w-8 h-8 object-contain shrink-0"
                                    />
                                  )}
                                </div>
                              );
                            }

                            const authorColorClass =
                              msg.authorRole === 'owner'
                                ? 'bg-[#ffd600] text-[#111827] px-1.5 py-0.5 rounded'
                                : msg.authorRole === 'moderator'
                                  ? 'text-[#60a5fa]'
                                  : msg.authorRole === 'member'
                                    ? 'text-[#34d399]'
                                    : 'text-[#94a3b8]';

                            return (
                              <div
                                key={msg.id}
                                className="flex items-start gap-2 py-0.5"
                              >
                                {msg.authorAvatar ? (
                                  <Base64Img
                                    src={msg.authorAvatar}
                                    alt={msg.author}
                                    fetchImage={fetchImageBase64}
                                    className="w-5 h-5 rounded-full object-cover shrink-0 mt-0.5 bg-[#1e2736]"
                                  />
                                ) : (
                                  <span className="w-5 h-5 rounded-full bg-[#1e2736] inline-flex items-center justify-center shrink-0 mt-0.5">
                                    <User className="w-3 h-3 text-[#94a3b8]" />
                                  </span>
                                )}
                                <div className="min-w-0 flex-1 break-words leading-relaxed">
                                  {msg.timestampText && (
                                    <span className="text-[10.5px] text-[#64748b] tabular-nums mr-1.5">
                                      {msg.timestampText}
                                    </span>
                                  )}
                                  <span
                                    className={`text-[11.5px] font-bold mr-1 inline-flex items-center gap-1 ${authorColorClass}`}
                                  >
                                    <span>{msg.author}</span>
                                    {msg.badges.map((b, bi) =>
                                      b.url ? (
                                        <Base64Img
                                          key={bi}
                                          src={b.url}
                                          alt={b.label}
                                          fetchImage={fetchImageBase64}
                                          className="w-3.5 h-3.5 inline-block shrink-0"
                                        />
                                      ) : b.iconType === 'MODERATOR' ? (
                                        <span
                                          key={bi}
                                          title={b.label || 'モデレーター'}
                                          className="text-[10px]"
                                        >
                                          🔧
                                        </span>
                                      ) : b.iconType === 'VERIFIED' ? (
                                        <Check
                                          key={bi}
                                          className="w-3 h-3 inline-block shrink-0"
                                        />
                                      ) : null
                                    )}
                                  </span>
                                  <span className="text-[#f1f5f9]">
                                    {msg.runs.map((r, ri) =>
                                      r.type === 'text' ? (
                                        <span key={ri}>{r.text}</span>
                                      ) : !r.isCustom && r.alt ? (
                                        <span key={ri} className="inline-block align-middle mx-0.5">
                                          {r.alt}
                                        </span>
                                      ) : (
                                        <Base64Img
                                          key={ri}
                                          src={r.url}
                                          alt={r.alt}
                                          fetchImage={fetchImageBase64}
                                          className="w-4.5 h-4.5 inline-block align-middle mx-0.5 object-contain"
                                          fallback={<span>{r.alt}</span>}
                                        />
                                      )
                                    )}
                                  </span>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>

                      {!liveChatAutoScroll && (
                        <button
                          type="button"
                          onClick={() => {
                            setLiveChatAutoScroll(true);
                            const el = liveChatListRef.current;
                            if (el) el.scrollTop = el.scrollHeight;
                          }}
                          className="absolute bottom-3 left-1/2 -translate-x-1/2 h-7 px-3 rounded-full bg-[#ff7b1c] hover:bg-[#ff8c38] text-[#111827] text-[11px] font-bold shadow-lg inline-flex items-center gap-1 cursor-pointer"
                        >
                          <ArrowDown className="w-3 h-3" />
                          <span>最新のチャットへ</span>
                        </button>
                      )}

                      {liveChatError && (
                        <div className="px-3 py-1 bg-[#131a24] border-t border-white/[0.06] text-[10.5px] text-[#94a3b8]">
                          {liveChatError}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {activePlaylistId && playlistQueue.length > 0 && (
                <div className="bg-[#18202c] border border-white/[0.08] rounded-xl overflow-hidden">
                  <div className="p-3 border-b border-white/[0.08] flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openPlaylist(activePlaylistId, true)}
                        className="text-left min-w-0 cursor-pointer group"
                      >
                        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#2dd4bf]">
                          <ListMusic className="w-3.5 h-3.5" />
                          <span>プレイリスト再生中</span>
                          <span className="text-[#94a3b8] tabular-nums">
                            ({Math.max(1, playlistQueue.findIndex((q) => q.videoId === videoId) + 1)} / {playlistQueue.length})
                          </span>
                        </div>
                        <p className="text-sm font-bold text-[#f1f5f9] group-hover:underline truncate mt-0.5">
                          {playlistQueueTitle || 'プレイリスト'}
                        </p>
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => playPlaylistOffset(-1)}
                        title="前の動画"
                        className="h-8 px-2.5 rounded-lg bg-[#1e2736] hover:bg-[#273245] border border-white/[0.08] text-xs font-semibold text-[#f1f5f9] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <SkipBack className="w-3.5 h-3.5" />
                        <span>前へ</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => playPlaylistOffset(1)}
                        title="次の動画"
                        className="h-8 px-2.5 rounded-lg bg-[#1e2736] hover:bg-[#273245] border border-white/[0.08] text-xs font-semibold text-[#f1f5f9] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>次へ</span>
                        <SkipForward className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPlaylistAutoplay((a) => !a)}
                        className={`h-8 px-2.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                          playlistAutoplay
                            ? 'bg-[#ff7b1c] text-[#111827] border-[#ff7b1c]'
                            : 'bg-[#1e2736] text-[#94a3b8] border-white/[0.08]'
                        }`}
                      >
                        連続 {playlistAutoplay ? 'ON' : 'OFF'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPlaylistLoop((l) => !l)}
                        title="ループ再生"
                        className={`w-8 h-8 rounded-lg border inline-flex items-center justify-center cursor-pointer ${
                          playlistLoop
                            ? 'bg-[#2dd4bf]/20 text-[#2dd4bf] border-[#2dd4bf]/40'
                            : 'bg-[#1e2736] text-[#94a3b8] border-white/[0.08]'
                        }`}
                      >
                        <Repeat className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPlaylistShuffle((s) => !s)}
                        title="シャッフル再生"
                        className={`w-8 h-8 rounded-lg border inline-flex items-center justify-center cursor-pointer ${
                          playlistShuffle
                            ? 'bg-[#2dd4bf]/20 text-[#2dd4bf] border-[#2dd4bf]/40'
                            : 'bg-[#1e2736] text-[#94a3b8] border-white/[0.08]'
                        }`}
                      >
                        <Shuffle className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="max-h-[340px] overflow-y-auto divide-y divide-white/[0.05]">
                    {playlistQueue.map((q, idx) => {
                      const isCurrent = q.videoId === videoId;
                      return (
                        <button
                          key={`${q.videoId}-${idx}`}
                          type="button"
                          onClick={() =>
                            openWatch(q.videoId, false, {
                              playlistId: activePlaylistId,
                              initialQueue: playlistQueue,
                              queueTitle: playlistQueueTitle,
                              preferredMode: streamMode,
                            })
                          }
                          className={`w-full text-left flex items-center gap-2.5 p-2 transition-colors cursor-pointer ${
                            isCurrent
                              ? 'bg-[#ff7b1c]/15 border-l-2 border-l-[#ff7b1c]'
                              : 'hover:bg-white/[0.04]'
                          }`}
                        >
                          <span
                            className={`w-5 text-center text-[11px] font-bold tabular-nums shrink-0 ${
                              isCurrent ? 'text-[#ff7b1c]' : 'text-[#64748b]'
                            }`}
                          >
                            {isCurrent ? '▶' : idx + 1}
                          </span>
                          <div className="relative w-20 aspect-video rounded overflow-hidden bg-[#0a0e14] shrink-0">
                            <Base64Img
                              src={q.thumbnail}
                              alt={q.title}
                              fallbackVideoId={q.videoId}
                              fetchImage={fetchImageBase64}
                              className="absolute inset-0 w-full h-full object-cover block"
                            />
                            {q.duration && (
                              <span className="absolute right-0.5 bottom-0.5 bg-[#0a0e14]/85 text-white text-[9.5px] font-semibold tabular-nums px-1 rounded">
                                {q.duration}
                              </span>
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p
                              className={`text-xs font-bold leading-snug line-clamp-2 ${
                                isCurrent ? 'text-[#ff7b1c]' : 'text-[#f1f5f9]'
                              }`}
                            >
                              {q.title}
                            </p>
                            <p className="text-[11px] text-[#94a3b8] truncate mt-0.5">
                              {q.channelName}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <h2 className="text-base font-bold text-[#f1f5f9] mb-3">
                  関連動画
                </h2>
              {watchLoading && relatedVideos.length === 0 ? (
                <p className="text-[13px] text-[#94a3b8]">読み込み中...</p>
              ) : relatedVideos.length === 0 ? (
                <p className="text-[13px] text-[#94a3b8]">
                  関連動画はありません。
                </p>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {relatedVideos.map((r) => (
                    <div
                      key={r.videoId}
                      role="button"
                      tabIndex={0}
                      onClick={() => openWatch(r.videoId, true)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openWatch(r.videoId, true);
                        }
                      }}
                      className="text-left flex gap-2.5 bg-[#18202c] border border-white/[0.08] hover:border-[#ff7b1c]/40 rounded-[10px] p-1.5 transition-colors cursor-pointer"
                    >
                      <div className="relative w-36 aspect-video rounded-md overflow-hidden bg-[#0a0e14] shrink-0">
                        <Base64Img
                          src={r.thumbnail}
                          alt={r.title}
                          fallbackVideoId={r.videoId}
                          fetchImage={fetchImageBase64}
                          className="absolute inset-0 w-full h-full object-cover block"
                        />
                        {r.duration && (
                          <span className="absolute right-1 bottom-1 bg-[#0a0e14]/85 text-white text-[10px] font-semibold tabular-nums px-1 py-0.5 rounded">
                            {r.duration}
                          </span>
                        )}
                      </div>
                      <div className="flex-1 min-w-0 flex flex-col gap-1 py-0.5">
                        <p className="text-[13px] font-bold leading-snug text-[#f1f5f9] line-clamp-2">
                          {r.title}
                        </p>
                        {r.channelId ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openChannel(
                                r.channelId!,
                                'EgZ2aWRlb3PyBgQKAjoA',
                                true
                              );
                            }}
                            className="text-left text-xs font-medium text-[#2dd4bf] hover:underline truncate cursor-pointer w-fit max-w-full"
                          >
                            {r.channelName}
                          </button>
                        ) : (
                          <p className="text-xs font-medium text-[#2dd4bf] truncate">
                            {r.channelName}
                          </p>
                        )}
                        <p className="text-[11px] text-[#94a3b8] truncate tabular-nums">
                          {[r.views, r.published].filter(Boolean).join(' • ')}
                        </p>
                      </div>
                    </div>
                  ))}

                  {relatedNextToken && (
                    <div
                      ref={relatedSentinelRef}
                      className="py-3 flex justify-center"
                    >
                      <button
                        type="button"
                        onClick={loadMoreRelated}
                        disabled={relatedMoreLoading}
                        className="h-8.5 px-4 rounded-lg bg-[#18202c] hover:bg-[#273245] border border-white/[0.08] text-xs font-semibold text-[#94a3b8] hover:text-[#f1f5f9] cursor-pointer disabled:opacity-60"
                      >
                        {relatedMoreLoading
                          ? '関連動画を読み込み中...'
                          : '関連動画をさらに読み込む'}
                      </button>
                    </div>
                  )}
                </div>
              )}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Settings Modal */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="w-full max-w-md bg-[#18202c] border border-white/[0.12] rounded-xl p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <div className="flex items-center gap-2">
                <Settings className="w-4 h-4 text-[#ff7b1c]" />
                <h2 className="text-base font-bold text-[#f1f5f9]">再生設定</h2>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label="閉じる"
                className="w-8 h-8 rounded-lg bg-[#1e2736] hover:bg-[#273245] text-[#94a3b8] hover:text-[#f1f5f9] inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3 bg-[#131a24] border border-white/[0.08] rounded-xl p-3.5">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#f1f5f9]">
                    次の動画・音声を自動再生
                  </p>
                  <p className="text-xs text-[#94a3b8] mt-0.5">
                    再生終了時にプレイリストの次曲や関連動画を自動で続けて再生します（デフォルト: ON）
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const nextVal = !autoPlayNext;
                    setAutoPlayNext(nextVal);
                    setPlaylistAutoplay(nextVal);
                    writeBoolSetting('kt_auto_next', nextVal);
                  }}
                  className={`h-8 px-3.5 rounded-lg text-xs font-bold shrink-0 cursor-pointer transition-colors ${
                    autoPlayNext
                      ? 'bg-[#ff7b1c] text-[#111827]'
                      : 'bg-[#1e2736] text-[#94a3b8] border border-white/[0.08]'
                  }`}
                >
                  {autoPlayNext ? 'ON' : 'OFF'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 bg-[#131a24] border border-white/[0.08] rounded-xl p-3.5">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#f1f5f9]">
                    動画を開いたときに自動再生
                  </p>
                  <p className="text-xs text-[#94a3b8] mt-0.5">
                    動画・音声ページを開いた直後に自動で再生を開始します（デフォルト: ON）
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const nextVal = !autoPlayOnLoad;
                    setAutoPlayOnLoad(nextVal);
                    writeBoolSetting('kt_auto_start', nextVal);
                  }}
                  className={`h-8 px-3.5 rounded-lg text-xs font-bold shrink-0 cursor-pointer transition-colors ${
                    autoPlayOnLoad
                      ? 'bg-[#ff7b1c] text-[#111827]'
                      : 'bg-[#1e2736] text-[#94a3b8] border border-white/[0.08]'
                  }`}
                >
                  {autoPlayOnLoad ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => {
                  setAutoPlayNext(true);
                  setAutoPlayOnLoad(true);
                  setPlaylistAutoplay(true);
                  writeBoolSetting('kt_auto_next', true);
                  writeBoolSetting('kt_auto_start', true);
                  showToast('デフォルト設定（自動再生 ON）に戻しました');
                }}
                className="h-9 px-3 rounded-lg bg-[#1e2736] hover:bg-[#273245] border border-white/[0.08] text-xs font-semibold text-[#94a3b8] hover:text-[#f1f5f9] cursor-pointer"
              >
                デフォルトに戻す
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="h-9 px-4 rounded-lg bg-[#ff7b1c] hover:bg-[#ff8c38] text-xs font-bold text-[#111827] cursor-pointer"
              >
                完了
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toastMsg && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 bg-[#1e2736] border border-white/[0.12] text-[#f1f5f9] px-4 py-2 rounded-full text-[13px] font-semibold shadow-lg z-50">
          {toastMsg}
        </div>
      )}

      {/* Hidden Sandboxed Iframe (Origin: null) */}
      <iframe
        ref={bridgeFrameRef}
        srcDoc={bridgeSrcdoc}
        sandbox="allow-scripts"
        title="Direct Stream Bridge"
        className="hidden"
      />
    </div>
  );
}
