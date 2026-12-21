/**
 * kaito — Google Apps Script (GAS) Web App
 *
 * 使い方:
 * 1. Apps Script エディタに Code.gs と index.html（および appsscript.json）を配置
 * 2. フル機能（Scramjet / Wisp / 海斗サービス）を使う場合:
 *    プロジェクトの設定 → スクリプト プロパティ に
 *      BACKEND_URL = https://あなたのRenderまたはVercelのURL
 *    を追加してください（末尾スラッシュなし）。
 * 3. 「デプロイ」→「新しいデプロイ」→ 種類「ウェブアプリ」で公開
 */

function getBackendUrl() {
  try {
    var props = PropertiesService.getScriptProperties();
    var raw = props.getProperty('BACKEND_URL') || '';
    return raw.trim().replace(/\/+$/, '');
  } catch (err) {
    return '';
  }
}

function doGet(e) {
  var backendUrl = getBackendUrl();
  var template = HtmlService.createTemplateFromFile('index');
  template.backendUrl = backendUrl;

  var output = template.evaluate()
    .setTitle('kaito')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);

  return output;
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
