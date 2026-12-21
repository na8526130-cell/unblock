import type { ProxyTransport } from '@mercuryworkshop/proxy-transports';
import type { ScramjetConfig } from '@mercuryworkshop/scramjet';
import type { Controller, Frame } from '@mercuryworkshop/scramjet-controller';
import type { TransportKind } from '../types/browser';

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
    await instance.init();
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
  await instance.init();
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

export class ScramjetManager {
  private controller: Controller | null = null;
  private initPromise: Promise<Controller> | null = null;
  private activeWispUrl = '';
  private activeTransport: TransportKind = 'epoxy';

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
