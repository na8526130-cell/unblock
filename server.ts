import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response } from 'express';
import { server as wisp } from '@mercuryworkshop/wisp-js/server';
import { createApiApp } from './api-app.js';
import { createApp as mountGmusicApp } from './gmusic-server.js';
import { registerAbemaRoutes } from './abema-server.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Configure Wisp server with strict SSRF & abuse protections
wisp.options.allow_direct_ip = false;
wisp.options.allow_private_ips = false;
wisp.options.allow_loopback_ips = false;
wisp.options.allow_udp_streams = false;
wisp.options.allow_tcp_streams = true;
wisp.options.port_whitelist = [80, 443];
wisp.options.parse_real_ip = true;
wisp.options.parse_real_ip_from = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];
wisp.options.stream_limit_per_host = 64;
wisp.options.stream_limit_total = 512;

function getExpectedHosts(req: http.IncomingMessage): Set<string> {
  const hosts = new Set<string>();
  const forwardedHost = req.headers['x-forwarded-host'];
  const hostHeader = req.headers.host;

  if (typeof forwardedHost === 'string') {
    for (const part of forwardedHost.split(',')) {
      const trimmed = part.trim().toLowerCase();
      if (trimmed) hosts.add(trimmed);
    }
  }
  if (typeof hostHeader === 'string') {
    const trimmed = hostHeader.trim().toLowerCase();
    if (trimmed) hosts.add(trimmed);
  }
  return hosts;
}

function isAllowedUpgradeOrigin(req: http.IncomingMessage): boolean {
  const originHeader = req.headers.origin;
  if (!originHeader || typeof originHeader !== 'string') {
    return true;
  }

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(originHeader);
  } catch {
    return false;
  }

  if (parsedOrigin.protocol !== 'http:' && parsedOrigin.protocol !== 'https:') {
    return false;
  }

  const expectedHosts = getExpectedHosts(req);
  if (expectedHosts.size === 0) return false;

  const originHost = parsedOrigin.host.toLowerCase();
  const originHostname = parsedOrigin.hostname.toLowerCase();
  const originFull = parsedOrigin.origin.toLowerCase();

  const configuredOrigins = (process.env.ALLOWED_WISP_ORIGINS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (configuredOrigins.includes('*')) {
    return true;
  }
  for (const allowed of configuredOrigins) {
    const normalized = allowed.replace(/\/+$/, '');
    if (normalized === originFull || normalized === originHost || normalized === originHostname) {
      return true;
    }
  }

  for (const expected of expectedHosts) {
    if (originHost === expected) return true;
    const expectedHostname = expected.split(':')[0];
    if (
      originHostname === expectedHostname &&
      (expectedHostname === 'localhost' || expectedHostname === '127.0.0.1')
    ) {
      return true;
    }
  }

  return false;
}

function resolvePackageDist(pkgRelativePath: string): string {
  return path.resolve(__dirname, 'node_modules', pkgRelativePath);
}

function setWasmMime(res: Response, filePath: string): void {
  if (filePath.endsWith('.wasm')) {
    res.setHeader('Content-Type', 'application/wasm');
  } else if (filePath.endsWith('.mjs') || filePath.endsWith('.js')) {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  }
}

async function createApp(): Promise<void> {
  // Base Express app includes exact original 海斗サービス (kaito-tube / kaito-nico / iptv) routes
  const app = createApiApp();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const httpServer = http.createServer(app);

  // Mount original kaito-abema backend under /api/abema/*
  try {
    registerAbemaRoutes(app);
  } catch (err) {
    console.error('[Server] Failed to mount kaito-abema backend:', err);
  }

  // Mount original kaito-music backend (WebSocket uses noServer so /wisp/ stays isolated)
  let gmusicWss: {
    handleUpgrade: (
      request: http.IncomingMessage,
      socket: import('node:stream').Duplex,
      head: Buffer,
      cb: (ws: unknown) => void,
    ) => void;
    emit: (event: string, ...args: unknown[]) => boolean;
  } | null = null;

  try {
    const mounted = await mountGmusicApp({
      existingApp: app,
      server: httpServer,
      attachWs: true,
      skipStatic: true,
      skipHealth: true,
    });
    gmusicWss = mounted.wss ?? null;
  } catch (err) {
    console.error('[Server] Failed to mount kaito-music backend:', err);
  }

  // Serve kaito-music static assets explicitly from public/assets
  app.use('/assets', express.static(path.resolve(__dirname, 'public', 'assets')));

  const scramjetDist = resolvePackageDist('@mercuryworkshop/scramjet/dist');
  const controllerDist = resolvePackageDist('@mercuryworkshop/scramjet-controller/dist');
  const epoxyDist = resolvePackageDist('@mercuryworkshop/epoxy-transport/dist');
  const libcurlDist = resolvePackageDist('@mercuryworkshop/libcurl-transport/dist');

  // Dedicated Scramjet health endpoint (outside /api/:action catch-all)
  app.get('/scramjet-health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      wispPath: '/wisp/',
      transports: {
        epoxy: fs.existsSync(path.join(epoxyDist, 'index.mjs')),
        libcurl: fs.existsSync(path.join(libcurlDist, 'index.mjs')),
      },
      scramjetReady:
        fs.existsSync(path.join(scramjetDist, 'scramjet.js')) &&
        fs.existsSync(path.join(scramjetDist, 'scramjet.wasm')) &&
        fs.existsSync(path.join(controllerDist, 'controller.api.js')) &&
        fs.existsSync(path.join(controllerDist, 'controller.sw.js')),
    });
  });

  // Serve Scramjet core, controller, and proxy transports
  app.use(
    '/scramjet',
    express.static(scramjetDist, {
      setHeaders: setWasmMime,
      maxAge: IS_PROD ? '1d' : 0,
    }),
  );
  app.use(
    '/controller',
    express.static(controllerDist, {
      setHeaders: setWasmMime,
      maxAge: IS_PROD ? '1d' : 0,
    }),
  );
  app.use(
    '/epoxy',
    express.static(epoxyDist, {
      setHeaders: setWasmMime,
      maxAge: IS_PROD ? '1d' : 0,
    }),
  );
  app.use(
    '/libcurl',
    express.static(libcurlDist, {
      setHeaders: setWasmMime,
      maxAge: IS_PROD ? '1d' : 0,
    }),
  );

  // Serve Service Worker with explicit root scope header and no aggressive caching
  app.get('/sw.js', (_req: Request, res: Response) => {
    const swPath = path.resolve(__dirname, IS_PROD ? 'dist/sw.js' : 'public/sw.js');
    if (!fs.existsSync(swPath)) {
      res.status(404).send('Service worker not found');
      return;
    }
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Service-Worker-Allowed', '/');
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.sendFile(swPath);
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/wisp/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Route /wisp/* to Wisp tunnel and other WebSocket upgrades to kaito-music WSS
  httpServer.on('upgrade', (req, socket, head) => {
    const rawUrl = req.url || '';
    let pathname = '';
    try {
      pathname = new URL(rawUrl, 'http://localhost').pathname;
    } catch {
      socket.destroy();
      return;
    }

    if (pathname.startsWith('/wisp/')) {
      if (!isAllowedUpgradeOrigin(req)) {
        socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }
      wisp.routeRequest(req, socket, head);
      return;
    }

    if (gmusicWss) {
      gmusicWss.handleUpgrade(req, socket, head, (ws) => {
        gmusicWss?.emit('connection', ws, req);
      });
    }
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`kaito server listening on http://localhost:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
