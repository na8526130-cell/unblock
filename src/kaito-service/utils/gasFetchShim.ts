import Hls from 'hls.js';

interface GasApiResult {
  status?: number;
  contentType?: string;
  body?: string;
  bodyBase64?: string;
  headers?: Record<string, string>;
}

interface CacheEntry {
  expiresAt: number;
  status: number;
  contentType: string;
  body?: string;
  bodyBase64?: string;
}

const GAS_GLOBAL = typeof window !== 'undefined' ? (window as any) : null;
const IS_GAS_RUNTIME = Boolean(GAS_GLOBAL?.google?.script?.run);

const LS_PREFIX = 'kaito_gas_c1:';
const LS_INDEX_KEY = 'kaito_gas_c1_idx';
const MAX_LS_ENTRIES = 60;
const MAX_LS_VALUE_LEN = 110_000;
const MAX_MEMORY_ENTRIES = 250;

const IPTV_RAW_BASE_URL = 'https://raw.githubusercontent.com/na8526130-cell/IPTV/master/playlists';

// Verified CORS-enabled public hosts (access-control-allow-origin: *) so the browser
// can fetch and Base64-encode them directly with zero GAS UrlFetchApp quota usage.
const CORS_IMAGE_HOSTS = new Set([
  'i.ytimg.com',
  'img.youtube.com',
  'yt3.ggpht.com',
  'i.imgur.com',
  'upload.wikimedia.org',
  'raw.githubusercontent.com',
  'is1-ssl.mzstatic.com',
]);

function toSameOriginApiPath(input: RequestInfo | URL): string | null {
  try {
    const raw =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    if (!raw) return null;
    if (raw.startsWith('/api/')) return raw;
    if (raw.startsWith('api/')) return `/${raw}`;
    const parsed = new URL(raw, window.location.href);
    if (parsed.origin === window.location.origin && parsed.pathname.startsWith('/api/')) {
      return `${parsed.pathname}${parsed.search}`;
    }
    return null;
  } catch {
    return null;
  }
}

function decodeBase64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function normalizeHeaders(input: RequestInfo | URL, init?: RequestInit): Record<string, string> {
  const out: Record<string, string> = {};
  const appendFrom = (h?: HeadersInit) => {
    if (!h) return;
    new Headers(h).forEach((value, key) => {
      out[key] = value;
    });
  };
  if (typeof Request !== 'undefined' && input instanceof Request) {
    appendFrom(input.headers);
  }
  appendFrom(init?.headers);
  return out;
}

async function readBodyString(input: RequestInfo | URL, init?: RequestInit): Promise<string> {
  if (init?.body != null) {
    if (typeof init.body === 'string') return init.body;
    if (init.body instanceof URLSearchParams) return init.body.toString();
    try {
      return await new Response(init.body).text();
    } catch {
      return '';
    }
  }
  if (typeof Request !== 'undefined' && input instanceof Request && input.method !== 'GET' && input.method !== 'HEAD') {
    try {
      return await input.clone().text();
    } catch {
      return '';
    }
  }
  return '';
}

function callGasBackend(
  pathAndQuery: string,
  method: string,
  headers: Record<string, string>,
  body: string
): Promise<GasApiResult> {
  return new Promise((resolve, reject) => {
    try {
      GAS_GLOBAL.google.script.run
        .withSuccessHandler((res: GasApiResult) => resolve(res || {}))
        .withFailureHandler((err: any) =>
          reject(err instanceof Error ? err : new Error(String(err?.message || err || 'GAS request failed')))
        )
        .apiRequest(pathAndQuery, method, headers, body);
    } catch (err) {
      reject(err);
    }
  });
}

function buildFetchResponse(res: GasApiResult): Response {
  const status = typeof res.status === 'number' && res.status >= 100 && res.status <= 599 ? res.status : 500;
  const respHeaders = new Headers(res.headers || {});
  if (res.contentType && !respHeaders.has('Content-Type')) {
    respHeaders.set('Content-Type', res.contentType);
  }
  if (status === 204 || status === 304) {
    return new Response(null, { status, headers: respHeaders });
  }
  if (typeof res.bodyBase64 === 'string' && res.bodyBase64.length > 0) {
    const bytes = decodeBase64ToBytes(res.bodyBase64);
    const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    return new Response(ab, { status, headers: respHeaders });
  }
  return new Response(typeof res.body === 'string' ? res.body : '', { status, headers: respHeaders });
}

if (IS_GAS_RUNTIME && typeof window !== 'undefined' && typeof window.fetch === 'function') {
  const nativeFetch = window.fetch.bind(window);
  const memoryCache = new Map<string, CacheEntry>();
  const inFlight = new Map<string, Promise<GasApiResult>>();

  function getCachePolicy(apiPath: string): { ttlMs: number; persist: boolean } | null {
    const qIdx = apiPath.indexOf('?');
    const pathname = qIdx >= 0 ? apiPath.slice(0, qIdx) : apiPath;
    const params = new URLSearchParams(qIdx >= 0 ? apiPath.slice(qIdx + 1) : '');

    if (pathname === '/api/health') return { ttlMs: 60_000, persist: false };
    if (pathname === '/api/iptv/countries') return { ttlMs: 24 * 60 * 60_000, persist: true };
    if (pathname === '/api/iptv/channels') {
      if (params.get('refresh') === '1') return null;
      return { ttlMs: 60 * 60_000, persist: true };
    }
    if (pathname === '/api/thumb-base64' || pathname === '/api/nico-base64') {
      return { ttlMs: 24 * 60 * 60_000, persist: true };
    }
    if (pathname.startsWith('/api/nico/dic/')) return { ttlMs: 24 * 60 * 60_000, persist: true };
    if (pathname === '/api/nico/ranking') return { ttlMs: 15 * 60_000, persist: false };
    if (pathname === '/api/nico/search' || pathname === '/api/search' || pathname === '/api/recommend') {
      return { ttlMs: 5 * 60_000, persist: false };
    }
    if (pathname.startsWith('/api/nico/video/') || pathname.startsWith('/api/nico/related/')) {
      return { ttlMs: 10 * 60_000, persist: false };
    }
    if (pathname.startsWith('/api/nico/comments/')) return { ttlMs: 5 * 60_000, persist: false };
    if (pathname === '/api/nico/live' || pathname === '/api/nico/live/search') {
      return { ttlMs: 60_000, persist: false };
    }
    if (pathname === '/api/gmusic/charts') return { ttlMs: 60 * 60_000, persist: true };
    if (pathname === '/api/gmusic/lyrics') return { ttlMs: 24 * 60 * 60_000, persist: true };
    if (pathname === '/api/gmusic/search') return { ttlMs: 10 * 60_000, persist: false };
    if (pathname === '/api/gmusic/related') return { ttlMs: 15 * 60_000, persist: false };
    if (pathname === '/api/gmusic/suggestions') return { ttlMs: 10 * 60_000, persist: false };
    return null;
  }

  function hashKey(str: string): string {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36) + '_' + str.length.toString(36);
  }

  function readLsIndex(): string[] {
    try {
      const raw = window.localStorage.getItem(LS_INDEX_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function writeLsEntry(cacheKey: string, entry: CacheEntry) {
    try {
      const serialized = JSON.stringify(entry);
      if (serialized.length > MAX_LS_VALUE_LEN) return;
      const lsKey = LS_PREFIX + hashKey(cacheKey);
      window.localStorage.setItem(lsKey, serialized);
      const idx = readLsIndex().filter((k) => k !== lsKey);
      idx.push(lsKey);
      while (idx.length > MAX_LS_ENTRIES) {
        const old = idx.shift();
        if (old) window.localStorage.removeItem(old);
      }
      window.localStorage.setItem(LS_INDEX_KEY, JSON.stringify(idx));
    } catch {
      // Ignore storage quota errors
    }
  }

  function readLsEntry(cacheKey: string): CacheEntry | null {
    try {
      const lsKey = LS_PREFIX + hashKey(cacheKey);
      const raw = window.localStorage.getItem(lsKey);
      if (!raw) return null;
      const parsed: CacheEntry = JSON.parse(raw);
      if (!parsed || typeof parsed.expiresAt !== 'number' || parsed.expiresAt <= Date.now()) {
        window.localStorage.removeItem(lsKey);
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  function getCachedResult(apiPath: string, persist: boolean): GasApiResult | null {
    const now = Date.now();
    const mem = memoryCache.get(apiPath);
    if (mem) {
      if (mem.expiresAt > now) {
        return { status: mem.status, contentType: mem.contentType, body: mem.body, bodyBase64: mem.bodyBase64 };
      }
      memoryCache.delete(apiPath);
    }
    if (persist) {
      const ls = readLsEntry(apiPath);
      if (ls) {
        memoryCache.set(apiPath, ls);
        return { status: ls.status, contentType: ls.contentType, body: ls.body, bodyBase64: ls.bodyBase64 };
      }
    }
    return null;
  }

  function putCachedResult(apiPath: string, result: GasApiResult, ttlMs: number, persist: boolean) {
    const status = typeof result.status === 'number' ? result.status : 500;
    const isCacheableSuccess = status >= 200 && status < 300;
    const isNegThumb =
      (apiPath.startsWith('/api/thumb-base64') || apiPath.startsWith('/api/nico-base64')) &&
      (status === 403 || status === 404 || status === 415);
    if (!isCacheableSuccess && !isNegThumb) return;

    const effectiveTtl = isNegThumb ? 10 * 60_000 : ttlMs;
    const entry: CacheEntry = {
      expiresAt: Date.now() + effectiveTtl,
      status,
      contentType: result.contentType || 'application/json; charset=utf-8',
      body: result.body,
      bodyBase64: result.bodyBase64,
    };
    if (memoryCache.size >= MAX_MEMORY_ENTRIES) {
      const firstKey = memoryCache.keys().next().value;
      if (firstKey !== undefined) memoryCache.delete(firstKey);
    }
    memoryCache.set(apiPath, entry);
    if (persist && isCacheableSuccess) {
      writeLsEntry(apiPath, entry);
    }
  }

  async function tryBrowserCorsThumbBase64(targetUrl: string): Promise<GasApiResult | null> {
    try {
      const parsed = new URL(targetUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
      if (!CORS_IMAGE_HOSTS.has(parsed.hostname.toLowerCase())) return null;

      const resp = await nativeFetch(parsed.toString(), {
        method: 'GET',
        mode: 'cors',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      });
      if (!resp.ok) return null;
      const ct = (resp.headers.get('content-type') || 'image/jpeg').split(';')[0].trim().toLowerCase();
      if (!ct.startsWith('image/')) return null;
      const blob = await resp.blob();
      if (blob.size > 2 * 1024 * 1024) return null;

      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('FileReader failed'));
        reader.readAsDataURL(blob);
      });
      if (!dataUrl.startsWith('data:image/')) return null;

      return {
        status: 200,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify({ ok: true, success: true, cached: false, dataUrl }),
      };
    } catch {
      return null;
    }
  }

  function parseM3uClient(content: string) {
    const lines = content.replace(/\r/g, '').split('\n');
    const channels: any[] = [];
    const signItems: { u: string; r?: string }[] = [];
    let unavailableCount = 0;
    let pendingMeta: {
      name: string;
      logo: string;
      tvgId: string;
      chno: string;
      country: string;
      groupTitle: string;
      geoBlocked: boolean;
    } | null = null;

    const getAttr = (line: string, attr: string): string => {
      const m = line.match(new RegExp(`${attr}="([^"]*)"`, 'i'));
      return m ? m[1].trim() : '';
    };

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      if (line.startsWith('#EXTINF')) {
        const commaIdx = line.lastIndexOf(',');
        const rawTitle = commaIdx >= 0 ? line.slice(commaIdx + 1).trim() : '';
        const geoBlocked = rawTitle.includes('Ⓖ');
        const cleanedTitle = rawTitle.replace(/\s*Ⓖ\s*/g, ' ').replace(/\s+/g, ' ').trim();
        const tvgName = getAttr(line, 'tvg-name').replace(/\s*Ⓖ\s*/g, ' ').trim();
        pendingMeta = {
          name: cleanedTitle || tvgName || '無名チャンネル',
          logo: getAttr(line, 'tvg-logo'),
          tvgId: getAttr(line, 'tvg-id'),
          chno: getAttr(line, 'tvg-chno'),
          country: getAttr(line, 'tvg-country'),
          groupTitle: getAttr(line, 'group-title'),
          geoBlocked,
        };
        continue;
      }
      if (line.startsWith('#')) continue;
      if (!pendingMeta) continue;

      if (line.includes('NO PUBLIC STREAM') || !/^https?:\/\//i.test(line)) {
        unavailableCount++;
        pendingMeta = null;
        continue;
      }

      try {
        const originalParsed = new URL(line);
        const origHost = originalParsed.hostname.toLowerCase();
        let resolvedUrl = line;
        if (origHost === 'cdn-live1.qvc.jp' || pendingMeta.tvgId.toLowerCase() === 'qvc.jp') {
          resolvedUrl = 'https://d1flvb4iqlercm.cloudfront.net/live/live_1080p_2nd.m3u8';
        } else if (
          origHost === 'gstv-tnz-gsmediastreaming.preview-jpea.channel.media.azure.net' ||
          pendingMeta.tvgId.toLowerCase() === 'gstv.jp'
        ) {
          resolvedUrl =
            'https://japaneast.av.mk.io/mediakindcdn-mediakind/ca01a143-f823-4432-b670-c22ff9643ce4/index.qfm/manifest(format=m3u8-aapl)';
        }

        const parsed = new URL(resolvedUrl);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          pendingMeta = null;
          continue;
        }
        const host = parsed.hostname.toLowerCase();
        const isMov3 = host === 'mov3.co' || host.endsWith('.mov3.co');
        const preferProxy =
          isMov3 ||
          host === 'd1flvb4iqlercm.cloudfront.net' ||
          host === 'stream3.shopch.jp' ||
          host === 'media-osa.hls.nhkworld.jp';
        const referer = isMov3 ? 'https://mov3.co/' : '';
        const safeLogo = /^https?:\/\//i.test(pendingMeta.logo) ? pendingMeta.logo : '';
        const lower = resolvedUrl.toLowerCase();
        const isDash =
          !lower.includes('format=m3u8') &&
          (lower.includes('format=mpd') || lower.includes('.mpd') || lower.includes('.ism/manifest'));
        const isHls = !isDash && (lower.includes('.m3u8') || lower.includes('format=m3u8') || lower.includes('/hls/'));

        signItems.push(referer ? { u: parsed.toString(), r: referer } : { u: parsed.toString() });
        channels.push({
          id: `${pendingMeta.tvgId || pendingMeta.chno || channels.length}-${channels.length}`,
          name: pendingMeta.name,
          logo: safeLogo,
          tvgId: pendingMeta.tvgId,
          chno: pendingMeta.chno,
          country: pendingMeta.country,
          groupTitle: pendingMeta.groupTitle,
          geoBlocked: pendingMeta.geoBlocked,
          url: parsed.toString(),
          proxyUrl: '',
          preferProxy,
          format: isDash ? 'dash' : isHls ? 'hls' : 'stream',
        });
      } catch {
        // skip invalid url
      }
      pendingMeta = null;
    }

    return { channels, signItems, unavailableCount };
  }

  async function tryBrowserDirectIptvChannels(country: string): Promise<GasApiResult | null> {
    try {
      if (!/^[a-z0-9_]{2,40}$/.test(country)) return null;
      const playlistUrl = `${IPTV_RAW_BASE_URL}/playlist_${country}.m3u8`;
      const resp = await nativeFetch(playlistUrl, {
        method: 'GET',
        mode: 'cors',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      });
      if (!resp.ok) return null;
      const text = await resp.text();
      const parsed = parseM3uClient(text);

      // Sign proxy URLs in GAS locally (0 UrlFetchApp calls) so HMAC protection remains strict.
      if (parsed.signItems.length > 0) {
        const signBatch = parsed.signItems.slice(0, 500);
        try {
          const signRes = await callGasBackend(
            '/api/iptv/sign',
            'POST',
            { 'Content-Type': 'application/json' },
            JSON.stringify({ items: signBatch })
          );
          if (signRes.status === 200 && signRes.body) {
            const signed = JSON.parse(signRes.body);
            const urls: string[] = Array.isArray(signed?.urls) ? signed.urls : [];
            for (let i = 0; i < urls.length && i < parsed.channels.length; i++) {
              if (typeof urls[i] === 'string' && urls[i]) {
                parsed.channels[i].proxyUrl = urls[i];
              }
            }
          }
        } catch {
          // Direct streams still play even if signing fails
        }
      }

      // Reuse cached country metadata if present
      let meta = { id: country, label: country, flag: '📺', group: 'その他', priority: 999 };
      const countriesCached = getCachedResult('/api/iptv/countries', true);
      if (countriesCached?.body) {
        try {
          const list = JSON.parse(countriesCached.body)?.countries;
          const found = Array.isArray(list) ? list.find((c: any) => c?.id === country) : null;
          if (found) meta = found;
        } catch {}
      }

      return {
        status: 200,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify({
          ok: true,
          country,
          meta,
          channels: parsed.channels,
          unavailableCount: parsed.unavailableCount,
          cached: false,
        }),
      };
    } catch {
      return null;
    }
  }

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const apiPath = toSameOriginApiPath(input);
    if (!apiPath) {
      return nativeFetch(input, init);
    }

    const method = (
      init?.method ||
      (typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET')
    ).toUpperCase();
    const headers = normalizeHeaders(input, init);
    const body = method === 'GET' || method === 'HEAD' ? '' : await readBodyString(input, init);

    const cachePolicy = method === 'GET' ? getCachePolicy(apiPath) : null;
    if (cachePolicy) {
      const hit = getCachedResult(apiPath, cachePolicy.persist);
      if (hit) return buildFetchResponse(hit);
    }

    // Deduplicate concurrent identical GET requests (e.g. React StrictMode double mounts or duplicate logos)
    const dedupeKey = method === 'GET' ? apiPath : '';
    if (dedupeKey && inFlight.has(dedupeKey)) {
      try {
        const shared = await inFlight.get(dedupeKey)!;
        return buildFetchResponse(shared);
      } catch (err: any) {
        return new Response(
          JSON.stringify({ ok: false, success: false, error: err?.message || 'GAS backend error' }),
          { status: 502, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
        );
      }
    }

    const runRequest = async (): Promise<GasApiResult> => {
      if (method === 'GET') {
        const qIdx = apiPath.indexOf('?');
        const pathname = qIdx >= 0 ? apiPath.slice(0, qIdx) : apiPath;
        const params = new URLSearchParams(qIdx >= 0 ? apiPath.slice(qIdx + 1) : '');

        // 1) Try browser-direct CORS fetch for supported thumbnail/logo hosts (0 UrlFetchApp calls)
        if (pathname === '/api/thumb-base64' || pathname === '/api/nico-base64') {
          const targetUrl = params.get('url') || '';
          if (targetUrl) {
            const directThumb = await tryBrowserCorsThumbBase64(targetUrl);
            if (directThumb) return directThumb;
          }
        }

        // 2) Try browser-direct GitHub raw playlist fetch + local GAS token signing (0 UrlFetchApp calls)
        if (pathname === '/api/iptv/channels') {
          const country = (params.get('country') || 'japan').trim().toLowerCase();
          const directChannels = await tryBrowserDirectIptvChannels(country);
          if (directChannels) return directChannels;
        }

        // 3) Browser-direct iTunes RSS JP/US charts (CORS enabled, 0 UrlFetchApp calls)
        if (pathname === '/api/gmusic/charts') {
          try {
            const country = (params.get('country') || 'jp').toLowerCase() === 'us' ? 'us' : 'jp';
            const resp = await nativeFetch(`https://itunes.apple.com/${country}/rss/topsongs/limit=30/json`, {
              method: 'GET',
              mode: 'cors',
              credentials: 'omit',
            });
            if (resp.ok) {
              const data = await resp.json();
              const entries: any[] = Array.isArray(data?.feed?.entry) ? data.feed.entry : [];
              const items = entries.map((e, idx) => {
                const imgs = Array.isArray(e?.['im:image']) ? e['im:image'] : [];
                const rawArt = String(imgs[imgs.length - 1]?.label || imgs[0]?.label || '');
                return {
                  rank: idx + 1,
                  chartId: String(e?.id?.attributes?.['im:id'] || idx),
                  title: String(e?.['im:name']?.label || ''),
                  artist: String(e?.['im:artist']?.label || ''),
                  album: String(e?.['im:collection']?.['im:name']?.label || ''),
                  genre: String(e?.category?.attributes?.label || ''),
                  thumbnail: rawArt.replace(/\/\d+x\d+bb\./, '/400x400bb.'),
                };
              });
              return {
                status: 200,
                contentType: 'application/json; charset=utf-8',
                body: JSON.stringify({ ok: true, items }),
              };
            }
          } catch {}
        }

        // 4) Browser-direct LRCLIB synced lyrics (CORS enabled, 0 UrlFetchApp calls)
        if (pathname === '/api/gmusic/lyrics') {
          try {
            const title = (params.get('title') || '').trim();
            const artist = (params.get('artist') || '').trim();
            const duration = Number(params.get('duration') || 0);
            if (!title) {
              return {
                status: 200,
                contentType: 'application/json; charset=utf-8',
                body: JSON.stringify({ ok: true, syncedLyrics: '', plainLyrics: '' }),
              };
            }
            const cleanTitle = title
              .replace(/\s*[\(\[【（](?:official|mv|music video|lyric|audio|feat\.?|ft\.?|cover|live|ver\.?)[^)\]}】）]*[\)\]】）]/gi, '')
              .trim();
            const qs = new URLSearchParams({ track_name: cleanTitle || title });
            if (artist) qs.set('artist_name', artist);
            if (duration > 0) qs.set('duration', String(Math.round(duration)));
            let best: any = null;
            const r1 = await nativeFetch(`https://lrclib.net/api/get?${qs.toString()}`, {
              method: 'GET',
              mode: 'cors',
              credentials: 'omit',
            });
            if (r1.ok) best = await r1.json();
            if (!best || (!best.syncedLyrics && !best.plainLyrics)) {
              const sq = [cleanTitle || title, artist].filter(Boolean).join(' ');
              const r2 = await nativeFetch(`https://lrclib.net/api/search?q=${encodeURIComponent(sq)}`, {
                method: 'GET',
                mode: 'cors',
                credentials: 'omit',
              });
              if (r2.ok) {
                const list: any[] = await r2.json();
                if (Array.isArray(list) && list.length > 0) {
                  best = list.find((x) => x?.syncedLyrics) || list.find((x) => x?.plainLyrics) || list[0];
                }
              }
            }
            return {
              status: 200,
              contentType: 'application/json; charset=utf-8',
              body: JSON.stringify({
                ok: true,
                syncedLyrics: String(best?.syncedLyrics || ''),
                plainLyrics: String(best?.plainLyrics || ''),
                trackName: String(best?.trackName || title),
                artistName: String(best?.artistName || artist),
              }),
            };
          } catch {}
        }
      }

      return callGasBackend(apiPath, method, headers, body);
    };

    const promise = runRequest();
    if (dedupeKey) inFlight.set(dedupeKey, promise);

    try {
      const gasRes = await promise;
      if (cachePolicy) {
        putCachedResult(apiPath, gasRes, cachePolicy.ttlMs, cachePolicy.persist);
      }
      return buildFetchResponse(gasRes);
    } catch (err: any) {
      return new Response(
        JSON.stringify({ ok: false, success: false, error: err?.message || 'GAS backend error' }),
        { status: 502, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
      );
    } finally {
      if (dedupeKey) inFlight.delete(dedupeKey);
    }
  };

  // Patch hls.js loader so /api/iptv/hls and /api/nico/hls requests route through GAS backend
  // while direct external HTTPS streams keep using the native loader.
  const NativeHlsLoader: any = Hls.DefaultConfig.loader;

  class GasAwareHlsLoader {
    public context: any = null;
    public stats: any;
    private inner: any = null;
    private aborted = false;

    constructor(config: any) {
      this.inner = new NativeHlsLoader(config);
      this.stats = this.inner.stats;
    }

    abort() {
      this.aborted = true;
      if (this.inner && typeof this.inner.abort === 'function') {
        this.inner.abort();
      }
    }

    destroy() {
      this.aborted = true;
      if (this.inner && typeof this.inner.destroy === 'function') {
        this.inner.destroy();
      }
      this.inner = null;
      this.context = null;
    }

    load(context: any, loaderConfig: any, callbacks: any) {
      this.context = context;
      this.aborted = false;
      const apiPath = toSameOriginApiPath(context?.url || '');
      if (!apiPath) {
        return this.inner.load(context, loaderConfig, callbacks);
      }

      const now = performance.now();
      const stats = this.stats;
      stats.aborted = false;
      stats.loaded = 0;
      stats.total = 0;
      stats.retry = 0;
      stats.loading.start = now;
      stats.loading.first = 0;
      stats.loading.end = 0;

      const reqHeaders: Record<string, string> = {};
      if (
        typeof context.rangeStart === 'number' &&
        typeof context.rangeEnd === 'number' &&
        context.rangeEnd > context.rangeStart
      ) {
        reqHeaders['Range'] = `bytes=${context.rangeStart}-${context.rangeEnd - 1}`;
      }

      window
        .fetch(apiPath, { method: 'GET', headers: reqHeaders })
        .then(async (resp) => {
          if (this.aborted) return;
          const finishTime = performance.now();
          stats.loading.first = finishTime;
          stats.loading.end = finishTime;

          if (!resp.ok) {
            const errText = await resp.text().catch(() => '');
            if (this.aborted) return;
            callbacks.onError(
              { code: resp.status, text: errText || resp.statusText || `HTTP ${resp.status}` },
              context,
              resp,
              stats
            );
            return;
          }

          let data: any;
          if (context.responseType === 'arraybuffer') {
            data = await resp.arrayBuffer();
            stats.loaded = data.byteLength;
            stats.total = data.byteLength;
          } else if (context.responseType === 'json') {
            data = await resp.json();
            const size = JSON.stringify(data).length;
            stats.loaded = size;
            stats.total = size;
          } else {
            data = await resp.text();
            stats.loaded = data.length;
            stats.total = data.length;
          }
          if (this.aborted) return;
          callbacks.onSuccess({ url: context.url, data }, stats, context, resp);
        })
        .catch((err) => {
          if (this.aborted) return;
          callbacks.onError(
            { code: 0, text: err?.message || 'Network error' },
            context,
            null,
            stats
          );
        });
    }
  }

  Hls.DefaultConfig.loader = GasAwareHlsLoader as any;
}
