import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import WebSocket, { WebSocketServer } from 'ws';
import type { RawData } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const DEFAULT_TARGET_WS_URL = 'wss://kjvpn.kjfbtech.xyz:8443';
const ALLOWED_PATH = normalizePath(process.env.ALLOWED_PATH || '/vless');
const TARGET_WS_URL = normalizeTargetUrl(process.env.TARGET_WS_URL);
const IS_PROD = process.env.NODE_ENV === 'production';

function normalizePath(raw: string): string {
  const unquoted = raw.trim().replace(/^['"]+|['"]+$/g, '');
  const trimmed = unquoted.split('?')[0] || '/vless';
  const withSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withSlash.length > 1 ? withSlash.replace(/\/+$/, '') : withSlash;
}

function normalizeTargetUrl(raw?: string): string {
  const cleaned = (raw || '').trim().replace(/^['"]+|['"]+$/g, '').replace(/\/+$/, '');
  if (!cleaned) return DEFAULT_TARGET_WS_URL;

  let candidate = cleaned;
  if (/^https:\/\//i.test(candidate)) {
    candidate = candidate.replace(/^https:\/\//i, 'wss://');
  } else if (/^http:\/\//i.test(candidate)) {
    candidate = candidate.replace(/^http:\/\//i, 'ws://');
  } else if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(candidate)) {
    candidate = `wss://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    const hasValidHost =
      Boolean(parsed.hostname) &&
      parsed.hostname.includes('.') &&
      !parsed.hostname.includes('_') &&
      !/^my[-.]/i.test(parsed.hostname);
    if ((parsed.protocol !== 'wss:' && parsed.protocol !== 'ws:') || !hasValidHost) {
      console.warn(
        `TARGET_WS_URL non valide (${cleaned}), repli sur ${DEFAULT_TARGET_WS_URL}`
      );
      return DEFAULT_TARGET_WS_URL;
    }
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    console.warn(`TARGET_WS_URL invalide, repli sur ${DEFAULT_TARGET_WS_URL}`);
    return DEFAULT_TARGET_WS_URL;
  }
}

function attachWsRelay(server: http.Server): void {
  const wsOptions = {
    perMessageDeflate: false,
    maxPayload: 100 * 1024 * 1024,
    skipUTF8Validation: true,
  };

  const wss = new WebSocketServer({
    noServer: true,
    ...wsOptions,
  });

  const devHmrWss = !IS_PROD
    ? new WebSocketServer({
        noServer: true,
        handleProtocols: (protocols) => (protocols.has('vite-hmr') ? 'vite-hmr' : false),
      })
    : null;

  if (devHmrWss) {
    devHmrWss.on('connection', (ws: WebSocket) => {
      try {
        ws.send(JSON.stringify({ type: 'connected' }));
      } catch {
        // ignore send errors
      }
      ws.on('error', () => {
        // ignore dev-only socket errors
      });
    });
  }

  wss.on('connection', (clientWs: WebSocket) => {
    const upstreamUrl = `${TARGET_WS_URL}${ALLOWED_PATH}`;
    const targetWs = new WebSocket(upstreamUrl, wsOptions);
    const pending: Array<{ data: RawData; isBinary: boolean }> = [];
    let closed = false;

    const cleanup = () => {
      if (closed) return;
      closed = true;
      pending.length = 0;
      try {
        if (
          clientWs.readyState === WebSocket.OPEN ||
          clientWs.readyState === WebSocket.CONNECTING
        ) {
          clientWs.close();
        }
      } catch {
        // ignore close errors
      }
      try {
        if (
          targetWs.readyState === WebSocket.OPEN ||
          targetWs.readyState === WebSocket.CONNECTING
        ) {
          targetWs.close();
        }
      } catch {
        // ignore close errors
      }
    };

    targetWs.on('open', () => {
      for (const frame of pending) {
        if (targetWs.readyState === WebSocket.OPEN) {
          targetWs.send(frame.data, { binary: frame.isBinary });
        }
      }
      pending.length = 0;
    });

    targetWs.on('message', (data: RawData, isBinary: boolean) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(data, { binary: isBinary });
      }
    });

    clientWs.on('message', (data: RawData, isBinary: boolean) => {
      if (targetWs.readyState === WebSocket.OPEN) {
        targetWs.send(data, { binary: isBinary });
      } else if (targetWs.readyState === WebSocket.CONNECTING) {
        pending.push({ data, isBinary });
      }
    });

    targetWs.on('error', cleanup);
    targetWs.on('close', cleanup);
    clientWs.on('error', cleanup);
    clientWs.on('close', cleanup);
  });

  server.on('upgrade', (req, socket, head) => {
    const reqPath = normalizePath(req.url || '/');
    if (reqPath === ALLOWED_PATH) {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
      return;
    }

    const wsProto = String(req.headers['sec-websocket-protocol'] || '');
    if (devHmrWss && wsProto.includes('vite-hmr')) {
      devHmrWss.handleUpgrade(req, socket, head, (ws) => {
        devHmrWss.emit('connection', ws, req);
      });
      return;
    }

    socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
    socket.destroy();
  });
}

async function start(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');

  app.get('/healthz', (_req, res) => {
    res.type('text/plain').status(200).send('OK\n');
  });

  const server = http.createServer(app);
  attachWsRelay(server);

  const distDir = path.join(__dirname, 'dist');
  const distIndex = path.join(distDir, 'index.html');

  if (IS_PROD && fs.existsSync(distIndex)) {
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (normalizePath(req.path) === ALLOWED_PATH) {
        res.status(426).type('text/plain').send('WebSocket upgrade required\n');
        return;
      }
      res.sendFile(distIndex);
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    // In Vite 8 middlewareMode with ws disabled, @vite/client defaults hmrPort to 24678,
    // which fails on Cloud Run (port 443 only). Point the dev-only client socket to the
    // current origin so devHmrWss responds 101 cleanly without console errors.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const patched = result.code
          .replace(/const hmrPort = 24678;/, 'const hmrPort = null;')
          .replace(
            /const socketHost = `\$\{null \|\| importMetaUrl\.hostname\}:\$\{hmrPort \|\| importMetaUrl\.port\}\$\{"\/"\}`;/,
            'const socketHost = `${importMetaUrl.host}/`;'
          );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.status(200).send(patched);
      } catch {
        next();
      }
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, HOST, () => {
    console.log(
      `KJVPN server ready on http://${HOST}:${PORT} (WS relay: ${ALLOWED_PATH} -> ${TARGET_WS_URL}${ALLOWED_PATH})`
    );
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err instanceof Error ? err.message : err);
  process.exit(1);
});
