import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { requireAuth } from './src/middleware/auth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '15mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Google Sheets Proxy Routes (uses client-side OAuth access token via X-Google-Token)
app.get('/api/sheets/metadata', requireAuth, async (req, res) => {
  try {
    const googleToken = req.headers['x-google-token'];
    const spreadsheetId = req.query.spreadsheetId;
    if (typeof googleToken !== 'string' || !googleToken) {
      return res.status(401).json({
        error: 'يرجى تسجيل الدخول بحساب Google لمنح صلاحية الوصول إلى Google Sheets.',
      });
    }
    if (
      typeof spreadsheetId !== 'string' ||
      !/^[a-zA-Z0-9_-]{10,120}$/.test(spreadsheetId)
    ) {
      return res.status(400).json({ error: 'معرف ملف Google Sheets غير صالح.' });
    }

    const r = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=properties.title,sheets.properties`,
      { headers: { Authorization: `Bearer ${googleToken}` } }
    );
    const data = await r.json();
    if (!r.ok) {
      return res.status(r.status).json({
        error: data?.error?.message || 'تعذر قراءة بيانات جدول Google Sheets.',
      });
    }
    res.json(data);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/sheets/values', requireAuth, async (req, res) => {
  try {
    const googleToken = req.headers['x-google-token'];
    const spreadsheetId = req.query.spreadsheetId;
    const range = req.query.range;
    if (typeof googleToken !== 'string' || !googleToken) {
      return res.status(401).json({
        error: 'يرجى إعادة تسجيل الدخول بحساب Google للوصول إلى Google Sheets.',
      });
    }
    if (
      typeof spreadsheetId !== 'string' ||
      !/^[a-zA-Z0-9_-]{10,120}$/.test(spreadsheetId) ||
      typeof range !== 'string' ||
      !range.trim()
    ) {
      return res.status(400).json({ error: 'معرف الجدول أو اسم الورقة غير صالح.' });
    }

    const r = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}`,
      { headers: { Authorization: `Bearer ${googleToken}` } }
    );
    const data = await r.json();
    if (!r.ok) {
      return res.status(r.status).json({
        error: data?.error?.message || 'تعذر قراءة الصفوف من Google Sheets.',
      });
    }
    res.json(data);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/sheets/export', requireAuth, async (req, res) => {
  try {
    const googleToken = req.headers['x-google-token'];
    if (typeof googleToken !== 'string' || !googleToken) {
      return res.status(401).json({
        error:
          'يرجى إعادة تسجيل الدخول بحساب Google لتصدير البيانات إلى Google Sheets.',
      });
    }
    const { title, headers, rows, spreadsheetId, sheetTitle } = req.body;
    if (!Array.isArray(headers) || !Array.isArray(rows)) {
      return res.status(400).json({ error: 'بيانات التصدير غير صالحة.' });
    }

    let targetSpreadsheetId =
      typeof spreadsheetId === 'string' && spreadsheetId.trim()
        ? spreadsheetId.trim()
        : '';
    const targetSheet =
      typeof sheetTitle === 'string' && sheetTitle.trim()
        ? sheetTitle.trim()
        : 'البيانات';

    if (!targetSpreadsheetId) {
      const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${googleToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          properties: {
            title:
              title || `تقرير المتجر الذكي - ${new Date().toISOString().slice(0, 10)}`,
          },
          sheets: [{ properties: { title: targetSheet } }],
        }),
      });
      const created = await createRes.json();
      if (!createRes.ok) {
        return res.status(createRes.status).json({
          error: created?.error?.message || 'تعذر إنشاء جدول Google Sheets جديد.',
        });
      }
      targetSpreadsheetId = created.spreadsheetId;
    } else if (!/^[a-zA-Z0-9_-]{10,120}$/.test(targetSpreadsheetId)) {
      return res.status(400).json({ error: 'معرف ملف Google Sheets غير صالح.' });
    }

    const values = [headers, ...rows];
    const updateRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(targetSpreadsheetId)}/values/${encodeURIComponent(`${targetSheet}!A1`)}?valueInputOption=USER_ENTERED`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${googleToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ values }),
      }
    );
    const updated = await updateRes.json();
    if (!updateRes.ok) {
      return res.status(updateRes.status).json({
        error: updated?.error?.message || 'تعذر كتابة البيانات إلى Google Sheets.',
      });
    }

    res.json({
      spreadsheetId: targetSpreadsheetId,
      spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${targetSpreadsheetId}`,
      updatedRows: updated.updatedRows ?? values.length,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

async function startServer() {
  const port = 3000;
  const isProd = process.env.NODE_ENV === 'production';
  const httpServer = http.createServer(app);

  if (!isProd) {
    const hmrDisabled =
      process.env.DISABLE_HMR === 'true' ||
      Boolean(process.env.K_SERVICE) ||
      Boolean(process.env.APP_URL);

    if (hmrDisabled) {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript').send(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
export class ErrorOverlay {}
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return \`\${pathname}?\${queryToInject}\${search ? '&' + search.slice(1) : ''}\${hash || ''}\`;
}
`);
      });
    }

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server: httpServer },
        ws: hmrDisabled ? (false as const) : undefined,
        watch: hmrDisabled ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
