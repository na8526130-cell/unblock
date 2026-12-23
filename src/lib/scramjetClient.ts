import type { ProxyTransport } from '@mercuryworkshop/proxy-transports';
import type { ScramjetConfig } from '@mercuryworkshop/scramjet';
import type { Controller, Frame } from '@mercuryworkshop/scramjet-controller';
import type { ConnectionCandidate, TransportKind } from '../types/browser';

interface ScramjetControllerGlobal {
  Controller: typeof Controller;
}

function getControllerGlobal(): ScramjetControllerGlobal {
  const g = (globalThis as unknown as { $scramjetController?: ScramjetControllerGlobal })
    .$scramjetController;
  if (!g || !g.Controller) {
    throw new Error('Scramjet コントローラーの読み込みに失敗しました。ページを再読み込みしてください。');
  }
  return g;
}

interface ScramjetCoreGlobal {
  defaultConfig?: ScramjetConfig;
}

function ensureScramjetCoreLoaded(): ScramjetCoreGlobal {
  const core = (globalThis as unknown as { $scramjet?: ScramjetCoreGlobal }).$scramjet;
  if (!core) {
    throw new Error('Scramjet コアライブラリの読み込みに失敗しました。');
  }
  return core;
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = window.setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (val) => {
        window.clearTimeout(id);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(id);
        reject(err);
      },
    );
  });
}

async function createTransportInstance(
  transportKind: TransportKind,
  wispUrl: string,
): Promise<ProxyTransport> {
  if (transportKind === 'libcurl') {
    const libcurlUrl: string = '/libcurl/index.mjs';
    const mod = (await import(/* @vite-ignore */ libcurlUrl)) as {
      default?: new (opts: { wisp: string }) => ProxyTransport;
      LibcurlClient?: new (opts: { wisp: string }) => ProxyTransport;
    };
    const LibcurlCtor = mod.default ?? mod.LibcurlClient;
    if (!LibcurlCtor) {
      throw new Error('libcurl トランスポートが見つかりません。');
    }
    const instance = new LibcurlCtor({ wisp: wispUrl });
    await withTimeout(instance.init(), 6500, `libcurl (${wispUrl}) の初期化がタイムアウトしました。`);
    return instance;
  }

  const epoxyUrl: string = '/epoxy/index.mjs';
  const mod = (await import(/* @vite-ignore */ epoxyUrl)) as {
    default: new (opts: { wisp: string }) => ProxyTransport;
  };
  const EpoxyCtor = mod.default;
  if (!EpoxyCtor) {
    throw new Error('Epoxy トランスポートが見つかりません。');
  }
  const instance = new EpoxyCtor({ wisp: wispUrl });
  await withTimeout(instance.init(), 6500, `Epoxy (${wispUrl}) の初期化がタイムアウトしました。`);
  return instance;
}

async function registerProxyServiceWorker(): Promise<ServiceWorker> {
  if (!('serviceWorker' in navigator)) {
    throw new Error('このブラウザは Service Worker に対応していません。');
  }

  const registration = await navigator.serviceWorker.register('/sw.js', {
    scope: '/',
    updateViaCache: 'none',
  });

  await navigator.serviceWorker.ready;

  const activeWorker =
    registration.active ??
    navigator.serviceWorker.controller ??
    registration.waiting ??
    registration.installing;

  if (!activeWorker) {
    throw new Error('Service Worker を起動できませんでした。');
  }

  if (activeWorker.state !== 'activated') {
    await new Promise<void>((resolve, reject) => {
      const timeoutId = window.setTimeout(() => {
        reject(new Error('Service Worker の有効化がタイムアウトしました。'));
      }, 10000);

      const onStateChange = () => {
        if (activeWorker.state === 'activated') {
          window.clearTimeout(timeoutId);
          activeWorker.removeEventListener('statechange', onStateChange);
          resolve();
        } else if (activeWorker.state === 'redundant') {
          window.clearTimeout(timeoutId);
          activeWorker.removeEventListener('statechange', onStateChange);
          reject(new Error('Service Worker が無効化されました。'));
        }
      };

      activeWorker.addEventListener('statechange', onStateChange);
    });
  }

  return activeWorker;
}

const wispProbeCache = new Map<string, { ok: boolean; expiresAt: number }>();

export interface WispTestResult {
  ok: boolean;
  latencyMs?: number;
  error?: string;
}

export function testWispConnection(wispUrl: string, timeoutMs = 4000): Promise<WispTestResult> {
  return new Promise<WispTestResult>((resolve) => {
    let settled = false;
    let ws: WebSocket | null = null;
    const startedAt = performance.now();

    const finish = (result: WispTestResult) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      wispProbeCache.set(wispUrl, {
        ok: result.ok,
        expiresAt: Date.now() + (result.ok ? 60_000 : 15_000),
      });
      if (ws) {
        try {
          ws.onopen = null;
          ws.onerror = null;
          ws.onclose = null;
          if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
            ws.close(1000);
          }
        } catch {
          // ignore close errors
        }
      }
      resolve(result);
    };

    const timer = window.setTimeout(
      () => finish({ ok: false, error: 'タイムアウトしました（接続先が応答しません）' }),
      timeoutMs,
    );

    try {
      ws = new WebSocket(wispUrl);
      ws.onopen = () =>
        finish({ ok: true, latencyMs: Math.max(1, Math.round(performance.now() - startedAt)) });
      ws.onerror = () =>
        finish({ ok: false, error: '接続に失敗しました（ネットワーク制限またはサーバー非対応）' });
      ws.onclose = (ev) =>
        finish({
          ok: false,
          error: ev.code ? `切断されました（code: ${ev.code}）` : 'WebSocket が閉じられました',
        });
    } catch (err) {
      finish({ ok: false, error: err instanceof Error ? err.message : '接続エラー' });
    }
  });
}

function probeWispWebSocket(wispUrl: string, timeoutMs = 2500): Promise<boolean> {
  const cached = wispProbeCache.get(wispUrl);
  if (cached && cached.expiresAt > Date.now()) {
    return Promise.resolve(cached.ok);
  }
  return testWispConnection(wispUrl, timeoutMs).then((res) => res.ok);
}

export interface EnsureFallbackResult {
  controller: Controller;
  transport: TransportKind;
  wispUrl: string;
  label: string;
  fellBack: boolean;
}

export class ScramjetManager {
  private controller: Controller | null = null;
  private initPromise: Promise<Controller> | null = null;
  private activeWispUrl = '';
  private activeTransport: TransportKind = 'epoxy';

  getCurrentTransport(): { transport: TransportKind; wispUrl: string } {
    return { transport: this.activeTransport, wispUrl: this.activeWispUrl };
  }

  async ensureReady(transportKind: TransportKind, wispUrl: string): Promise<Controller> {
    if (this.controller && this.controller.isReady) {
      if (this.activeWispUrl !== wispUrl || this.activeTransport !== transportKind) {
        await this.switchTransport(transportKind, wispUrl);
      }
      return this.controller;
    }

    if (this.initPromise) {
      const ctrl = await this.initPromise;
      if (this.activeWispUrl !== wispUrl || this.activeTransport !== transportKind) {
        await this.switchTransport(transportKind, wispUrl);
      }
      return ctrl;
    }

    this.initPromise = (async () => {
      try {
        const core = ensureScramjetCoreLoaded();
        const { Controller: ControllerCtor } = getControllerGlobal();
        const [serviceworker, transport] = await Promise.all([
          registerProxyServiceWorker(),
          createTransportInstance(transportKind, wispUrl),
        ]);

        const baseFlags = core.defaultConfig?.flags;
        const controller = new ControllerCtor({
          serviceworker,
          transport,
          config: {
            prefix: '/~/sj/',
            scramjetPath: '/scramjet/scramjet.js',
            injectPath: '/controller/controller.inject.js',
            wasmPath: '/scramjet/scramjet.wasm',
            virtualWasmPath: 'scramjet.wasm.js',
          },
          scramjetConfig: baseFlags
            ? {
                flags: {
                  ...baseFlags,
                  captureErrors: true,
                  cleanErrors: true,
                  allowFailedIntercepts: true,
                },
              }
            : undefined,
        });

        await controller.wait();
        this.controller = controller;
        this.activeWispUrl = wispUrl;
        this.activeTransport = transportKind;
        return controller;
      } catch (err) {
        this.initPromise = null;
        throw err;
      }
    })();

    return this.initPromise;
  }

  async ensureReadyWithFallback(
    candidates: ConnectionCandidate[],
  ): Promise<EnsureFallbackResult> {
    let lastError: unknown = null;
    const probeResults = new Map<string, boolean>();
    const shouldProbe = candidates.length > 1;
    let reachableCount = 0;

    for (let i = 0; i < candidates.length; i += 1) {
      const c = candidates[i];
      if (shouldProbe) {
        let reachable = probeResults.get(c.wispUrl);
        if (reachable === undefined) {
          reachable = await probeWispWebSocket(c.wispUrl);
          probeResults.set(c.wispUrl, reachable);
        }
        if (!reachable) {
          lastError = new Error(`Wisp サーバーに接続できませんでした (${c.wispUrl})。`);
          continue;
        }
        reachableCount += 1;
      }

      try {
        const controller = await this.ensureReady(c.transport, c.wispUrl);
        return {
          controller,
          transport: c.transport,
          wispUrl: c.wispUrl,
          label: c.label,
          fellBack: i > 0,
        };
      } catch (err) {
        lastError = err;
        // Continue to next candidate
      }
    }

    if (shouldProbe && reachableCount === 0) {
      throw new Error(
        'Wisp サーバーに接続できませんでした。Vercel では内蔵 Wisp が動作しないため、設定 → Wisp サーバーで「公開Wisp」または Render の Wisp URL を指定してください。',
      );
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('すべての接続候補で初期化に失敗しました。');
  }

  async switchTransport(transportKind: TransportKind, wispUrl: string): Promise<void> {
    const nextTransport = await createTransportInstance(transportKind, wispUrl);
    if (this.controller) {
      this.controller.setTransport(nextTransport);
    }
    this.activeWispUrl = wispUrl;
    this.activeTransport = transportKind;
  }

  async clearCookies(): Promise<void> {
    if (this.controller) {
      this.controller.cookieJar.clear();
      await this.controller.persistCookies();
      await this.controller.propagateCookieSync([], { clear: true });
    } else {
      await new Promise<void>((resolve) => {
        const req = indexedDB.deleteDatabase('__scramjet_controller');
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
        req.onblocked = () => resolve();
      });
    }
  }

  async attachFrame(
    iframe: HTMLIFrameElement,
    callbacks: {
      onUrlChange: (url: string) => void;
      onOpenNewTab: (url: string) => void;
    },
  ): Promise<Frame> {
    if (!this.controller) {
      throw new Error('Scramjet コントローラーがまだ初期化されていません。');
    }

    const utils = await import('@mercuryworkshop/scramjet-utils');
    const plugins = [
      new utils.UrlWatcherPlugin((nextUrl) => {
        if (nextUrl) callbacks.onUrlChange(nextUrl);
      }),
      new utils.EventHandlerPlugin(),
      new utils.LinkHandlerPlugin((nextUrl) => {
        if (nextUrl) callbacks.onOpenNewTab(nextUrl);
      }),
      new utils.CatchEscapedLinksPlugin((targetUrl) => {
        return `${window.location.origin}/?url=${encodeURIComponent(targetUrl.toString())}`;
      }),
    ];

    return this.controller.createFrame(iframe, { plugins });
  }
}

export const scramjetManager = new ScramjetManager();
