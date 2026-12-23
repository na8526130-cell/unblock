/**
 * kaito — Google Apps Script (GAS) サーバー & Web App
 *
 * 主な機能:
 * 1. HTTP API エンドポイント（?api=... または ?action=... / POST JSON）
 *    - health        : サーバー稼働確認
 *    - search        : ニコニコ動画 Snapshot API v2 検索
 *    - recommend     : 直近7日間の人気動画一覧
 *    - thumb-base64  : サムネイル画像を Base64 Data URL に変換（キャッシュ付）
 *    - nico-base64   : thumb-base64 の別名
 *    - fetch         : SSRF 対策済み HTTP GET 中継（テキスト / JSON / HTML）
 *    - relay         : BACKEND_URL 設定時、指定パスをバックエンドへ中継
 * 2. Web アプリ画面配信（?api= 未指定時）
 *    - BACKEND_URL 設定あり: 全画面 iframe で対象アプリをそのまま表示
 *    - BACKEND_URL 設定なし: 同梱の index.html をそのまま表示
 *
 * 注意:
 * - Google Apps Script は WebSocket（/wisp/）および Service Worker / ffmpeg には非対応です。
 *   Scramjet の Wisp 通信を行う場合は、設定画面で公開 Wisp または Render 等の常駐サーバーを利用してください。
 */

var MAX_THUMB_BYTES = 2 * 1024 * 1024; // 2MB
var MAX_FETCH_CHARS = 1500000; // 約1.5MB相当のテキスト上限
var CACHE_TTL_SEC = 1800; // 30分

function getBackendUrl() {
  try {
    var props = PropertiesService.getScriptProperties();
    var raw = props.getProperty('BACKEND_URL') || '';
    return raw.trim().replace(/\/+$/, '');
  } catch (err) {
    return '';
  }
}

function isValidHttpUrl(url) {
  return /^https?:\/\/[a-zA-Z0-9.-]+(:\d+)?(\/.*)?$/.test(String(url || '').trim());
}

function parseUrlParts(rawUrl) {
  var trimmed = String(rawUrl || '').trim();
  var m = trimmed.match(/^(https?):\/\/([^\/:?#]+)(?::(\d+))?([^?#]*)?(\?[^#]*)?/i);
  if (!m) return null;
  return {
    full: trimmed,
    protocol: m[1].toLowerCase(),
    hostname: m[2].toLowerCase(),
    port: m[3] || '',
    pathname: m[4] || '/',
    search: m[5] || '',
  };
}

function isBlockedHostname(hostname) {
  var host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === 'metadata.google.internal' ||
    host === 'metadata' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    return true;
  }
  if (/^127\./.test(host)) return true;
  if (/^10\./.test(host)) return true;
  if (/^192\.168\./.test(host)) return true;
  if (/^169\.254\./.test(host)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(host)) return true;
  if (/^0\./.test(host)) return true;
  if (/^fc|^fd|^fe80/i.test(host)) return true;
  return false;
}

function assertSafePublicUrl(rawUrl) {
  var parts = parseUrlParts(rawUrl);
  if (!parts || (parts.protocol !== 'http' && parts.protocol !== 'https')) {
    throw new Error('http:// または https:// の有効な URL を指定してください');
  }
  if (isBlockedHostname(parts.hostname)) {
    throw new Error('内部アドレス・ローカルホストへのアクセスは禁止されています');
  }
  return parts;
}

function escapeHtmlAttr(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function jsonResponse(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

function formatSecToDuration(sec) {
  var total = Math.max(0, Math.floor(Number(sec) || 0));
  var h = Math.floor(total / 3600);
  var m = Math.floor((total % 3600) / 60);
  var s = total % 60;
  var pad = function (n) {
    return n < 10 ? '0' + n : String(n);
  };
  if (h > 0) {
    return h + ':' + pad(m) + ':' + pad(s);
  }
  return m + ':' + pad(s);
}

function makeCacheKey(prefix, value) {
  var digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(value || ''),
  );
  var hex = digest
    .map(function (b) {
      var v = (b + 256) % 256;
      return (v < 16 ? '0' : '') + v.toString(16);
    })
    .join('')
    .slice(0, 40);
  return prefix + '_' + hex;
}

/**
 * サーバー稼働確認
 */
function gasCheckHealth() {
  var backendUrl = getBackendUrl();
  return {
    ok: true,
    status: 'ok',
    runtime: 'gas-v8',
    service: 'kaito-gas-server',
    backendConfigured: Boolean(backendUrl),
    websocketSupported: false,
    endpoints: ['health', 'search', 'recommend', 'thumb-base64', 'nico-base64', 'fetch', 'relay'],
    timestamp: new Date().toISOString(),
  };
}

/**
 * ニコニコ動画 Snapshot API v2 検索
 */
function gasSearchNico(opts) {
  opts = opts || {};
  var q = String(opts.q || '').trim();
  var sort = String(opts.sort || 'v');
  var order = String(opts.order || 'd') === 'a' ? '+' : '-';
  var page = Math.max(1, parseInt(String(opts.page || '1'), 10) || 1);
  var limit = Math.min(50, Math.max(1, parseInt(String(opts.limit || '20'), 10) || 20));
  var offset = (page - 1) * limit;
  var recentDays = Math.max(0, parseInt(String(opts.recentDays || '0'), 10) || 0);

  var sortMap = {
    v: order + 'viewCounter',
    f: order + 'startTime',
    r: order + 'commentCounter',
    m: order + 'mylistCounter',
    l: order + 'likeCounter',
  };
  var sortExpr = sortMap[sort] || '-viewCounter';

  var params = [
    'q=' + encodeURIComponent(q),
    'fields=' +
      encodeURIComponent(
        'contentId,title,userId,channelId,viewCounter,lengthSeconds,thumbnailUrl,startTime,commentCounter,mylistCounter,likeCounter,genre,tags',
      ),
    '_sort=' + encodeURIComponent(sortExpr),
    '_offset=' + encodeURIComponent(String(offset)),
    '_limit=' + encodeURIComponent(String(limit)),
    '_context=' + encodeURIComponent('kaito-gas-server'),
  ];
  if (q) {
    params.push('targets=' + encodeURIComponent('title,description,tags'));
  }
  if (recentDays > 0) {
    var since = new Date(Date.now() - recentDays * 24 * 60 * 60 * 1000);
    params.push(
      'filters[startTime][gte]=' +
        encodeURIComponent(since.toISOString().slice(0, 19) + '+00:00'),
    );
  }

  var apiUrl =
    'https://snapshot.search.nicovideo.jp/api/v2/snapshot/video/contents/search?' +
    params.join('&');

  var res = UrlFetchApp.fetch(apiUrl, {
    method: 'get',
    muteHttpExceptions: true,
    followRedirects: true,
    headers: {
      'User-Agent': 'kaito-gas-server/1.0',
      Accept: 'application/json',
    },
  });

  var code = res.getResponseCode();
  if (code < 200 || code >= 300) {
    return {
      ok: false,
      success: false,
      status: code,
      error: 'Niconico Snapshot API HTTP ' + code,
      videos: [],
      items: [],
    };
  }

  var json = JSON.parse(res.getContentText());
  var totalCount = Number((json.meta && json.meta.totalCount) || 0);
  var rows = Array.isArray(json.data) ? json.data : [];

  var items = rows.map(function (row) {
    var id = String(row.contentId || '');
    var digits = id.replace(/\D/g, '');
    return {
      id: id,
      nicoId: id,
      title: String(row.title || '動画 ' + id),
      channel: row.channelId
        ? '公式チャンネル (' + row.channelId + ')'
        : row.userId
          ? 'ユーザー ' + row.userId
          : 'ニコニコ動画',
      userId: row.userId ? String(row.userId) : undefined,
      channelId: row.channelId ? String(row.channelId) : undefined,
      channel_url: row.channelId
        ? 'https://ch.nicovideo.jp/ch' + row.channelId
        : row.userId
          ? 'https://www.nicovideo.jp/user/' + row.userId
          : '',
      thumbnail:
        row.thumbnailUrl ||
        'https://nicovideo.cdn.nimg.jp/thumbnails/' + digits + '/' + digits,
      duration: formatSecToDuration(row.lengthSeconds),
      views: Number(row.viewCounter || 0),
      url: 'https://www.nicovideo.jp/watch/' + id,
      platform: 'niconico',
      category: row.genre || '総合',
      description: row.tags ? 'タグ: ' + row.tags : '',
      uploadedAt: row.startTime
        ? String(row.startTime).slice(0, 10).replace(/-/g, '/')
        : '',
      likeCount: Number(row.likeCounter || 0),
      commentCount: Number(row.commentCounter || 0),
    };
  });

  return {
    ok: true,
    success: true,
    platform: 'niconico',
    query: q,
    total: totalCount || items.length,
    hasNext: offset + items.length < totalCount,
    videos: items,
    items: items,
  };
}

/**
 * サムネイル画像を Base64 Data URL に変換（SSRF 対策・CacheService キャッシュ付き）
 */
function gasFetchThumbBase64(rawUrl) {
  var parts = assertSafePublicUrl(rawUrl);
  var cache = CacheService.getScriptCache();
  var cacheKey = makeCacheKey('thumb', parts.full);
  var cached = cache.get(cacheKey);
  if (cached) {
    return {
      ok: true,
      success: true,
      cached: true,
      dataUrl: cached,
    };
  }

  var isNico =
    parts.hostname === 'nicovideo.jp' ||
    parts.hostname.endsWith('.nicovideo.jp') ||
    parts.hostname === 'nimg.jp' ||
    parts.hostname.endsWith('.nimg.jp') ||
    parts.hostname === 'nicoseiga.jp' ||
    parts.hostname.endsWith('.nicoseiga.jp');

  var headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
  };
  if (isNico) {
    headers.Referer = 'https://www.nicovideo.jp/';
  }

  var res = UrlFetchApp.fetch(parts.full, {
    method: 'get',
    muteHttpExceptions: true,
    followRedirects: true,
    headers: headers,
  });

  var code = res.getResponseCode();
  if (code < 200 || code >= 300) {
    return {
      ok: false,
      success: false,
      status: code,
      error: 'サムネイルの取得に失敗しました (HTTP ' + code + ')',
    };
  }

  var allHeaders = res.getAllHeaders();
  var rawCt = String(
    allHeaders['Content-Type'] || allHeaders['content-type'] || 'image/jpeg',
  );
  var ct = rawCt.split(';')[0].trim().toLowerCase();
  if (ct.indexOf('image/') !== 0) {
    return {
      ok: false,
      success: false,
      status: 415,
      error: '画像以外のレスポンスです',
    };
  }

  var bytes = res.getContent();
  if (bytes.length > MAX_THUMB_BYTES) {
    return {
      ok: false,
      success: false,
      status: 413,
      error: '画像サイズが大きすぎます',
    };
  }

  var dataUrl = 'data:' + ct + ';base64,' + Utilities.base64Encode(bytes);
  // GAS CacheService は 1 エントリ最大 100KB のため、上限内のときのみキャッシュ
  if (dataUrl.length < 95000) {
    try {
      cache.put(cacheKey, dataUrl, CACHE_TTL_SEC);
    } catch (err) {
      // キャッシュ失敗時は無視してそのまま返す
    }
  }

  return {
    ok: true,
    success: true,
    cached: false,
    dataUrl: dataUrl,
  };
}

/**
 * SSRF 対策済み HTTP GET 中継
 */
function gasFetchUrl(rawUrl) {
  var parts = assertSafePublicUrl(rawUrl);
  var res = UrlFetchApp.fetch(parts.full, {
    method: 'get',
    muteHttpExceptions: true,
    followRedirects: true,
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    },
  });

  var code = res.getResponseCode();
  var allHeaders = res.getAllHeaders();
  var contentType = String(
    allHeaders['Content-Type'] || allHeaders['content-type'] || 'text/plain',
  );
  var text = res.getContentText('UTF-8');
  var truncated = false;
  if (text.length > MAX_FETCH_CHARS) {
    text = text.slice(0, MAX_FETCH_CHARS);
    truncated = true;
  }

  return {
    ok: code >= 200 && code < 400,
    status: code,
    contentType: contentType,
    truncated: truncated,
    body: text,
  };
}

/**
 * BACKEND_URL（Render / Vercel）への API 中継
 */
function gasRelayBackend(rawPath, params) {
  var base = getBackendUrl();
  if (!base || !isValidHttpUrl(base)) {
    return { ok: false, error: 'BACKEND_URL が未設定です' };
  }
  var cleanPath = String(rawPath || '/scramjet-health').trim();
  if (cleanPath.charAt(0) !== '/') {
    cleanPath = '/' + cleanPath;
  }
  // パストラバーサル・外部URLへの書き換え防止
  if (cleanPath.indexOf('://') !== -1 || cleanPath.indexOf('..') !== -1) {
    return { ok: false, error: '無効なパスです' };
  }

  var qs = [];
  if (params && typeof params === 'object') {
    for (var k in params) {
      if (
        Object.prototype.hasOwnProperty.call(params, k) &&
        k !== 'api' &&
        k !== 'action' &&
        k !== 'path'
      ) {
        qs.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(params[k])));
      }
    }
  }
  var target = base + cleanPath + (qs.length ? '?' + qs.join('&') : '');
  var res = UrlFetchApp.fetch(target, {
    method: 'get',
    muteHttpExceptions: true,
    followRedirects: true,
  });

  var code = res.getResponseCode();
  var text = res.getContentText('UTF-8');
  var parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    parsed = null;
  }

  return {
    ok: code >= 200 && code < 300,
    status: code,
    data: parsed !== null ? parsed : text,
  };
}

function handleApiRequest(action, params) {
  try {
    if (action === 'health') {
      return jsonResponse(gasCheckHealth());
    }
    if (action === 'search') {
      return jsonResponse(
        gasSearchNico({
          q: params.q || '',
          sort: params.sort || 'v',
          order: params.order || 'd',
          page: params.page || '1',
          limit: params.limit || '20',
          recentDays: params.recentDays || '0',
        }),
      );
    }
    if (action === 'recommend') {
      return jsonResponse(
        gasSearchNico({
          q: '',
          sort: 'v',
          order: 'd',
          page: '1',
          limit: params.limit || '24',
          recentDays: '7',
        }),
      );
    }
    if (action === 'thumb-base64' || action === 'nico-base64') {
      return jsonResponse(gasFetchThumbBase64(params.url || ''));
    }
    if (action === 'fetch') {
      return jsonResponse(gasFetchUrl(params.url || ''));
    }
    if (action === 'relay') {
      return jsonResponse(gasRelayBackend(params.path || '/scramjet-health', params));
    }
    return jsonResponse({
      ok: false,
      error: '未対応の action です: ' + action,
    });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  }
}

function doGet(e) {
  var params = (e && e.parameter) || {};
  var apiAction = String(params.api || params.action || '').trim().toLowerCase();

  // API モード（?api=health, ?api=search&q=..., ?api=fetch&url=..., ?api=thumb-base64&url=...）
  if (apiAction) {
    return handleApiRequest(apiAction, params);
  }

  // Web アプリ表示モード
  var backendUrl = getBackendUrl();
  if (backendUrl && isValidHttpUrl(backendUrl)) {
    var safeUrl = escapeHtmlAttr(backendUrl);
    var html =
      '<!doctype html>' +
      '<html lang="ja" class="dark">' +
      '<head><meta charset="UTF-8" />' +
      '<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />' +
      '<title>kaito</title>' +
      '<style>' +
      'html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#05070a;}' +
      'iframe{display:block;width:100%;height:100%;border:0;}' +
      '</style></head>' +
      '<body><iframe src="' +
      safeUrl +
      '" title="kaito" ' +
      'allow="autoplay; clipboard-read; clipboard-write; encrypted-media; fullscreen; microphone; camera; picture-in-picture" ' +
      'allowfullscreen></iframe></body></html>';

    return HtmlService.createHtmlOutput(html)
      .setTitle('kaito')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1.0, viewport-fit=cover')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }

  var template = HtmlService.createTemplateFromFile('index');
  template.backendUrl = backendUrl;

  return template
    .evaluate()
    .setTitle('kaito')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function doPost(e) {
  var body = {};
  try {
    var raw = (e && e.postData && e.postData.contents) || '{}';
    body = JSON.parse(raw);
  } catch (err) {
    return jsonResponse({ ok: false, error: '有効な JSON を送信してください' });
  }
  var action = String(body.api || body.action || '').trim().toLowerCase();
  if (!action) {
    return jsonResponse({ ok: false, error: 'action を指定してください' });
  }
  return handleApiRequest(action, body);
}

/**
 * 任意のバックエンド疎通確認（クライアント側からの呼び出し用）
 */
function checkBackendHealth() {
  var base = getBackendUrl();
  if (!base) {
    return { ok: false, reason: 'BACKEND_URL is not configured' };
  }
  try {
    var res = UrlFetchApp.fetch(base + '/scramjet-health', {
      method: 'get',
      muteHttpExceptions: true,
    });
    return {
      ok: res.getResponseCode() >= 200 && res.getResponseCode() < 300,
      status: res.getResponseCode(),
      body: res.getContentText(),
    };
  } catch (err) {
    return { ok: false, reason: String(err) };
  }
}
