#!/usr/bin/env node
// Kleiner statischer Server fuer die Browser-Tests (ohne Abhaengigkeiten).
// Liefert APP_ROOT aus (Standard: Repo-Wurzel). Die Mutationstests setzen
// APP_ROOT auf eine veraenderte Kopie der Seiten.
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(process.env.APP_ROOT || path.join(__dirname, '..', '..'));
const PORT = parseInt(process.env.PORT || '5517', 10);
const TYP = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png',
              '.jpeg': 'image/jpeg', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json' };
http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const datei = path.join(ROOT, p === '/' ? 'index.html' : p);
    if (!datei.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end(); }
    fs.readFile(datei, (err, buf) => {
        if (err) { res.writeHead(404); return res.end('not found'); }
        res.writeHead(200, { 'Content-Type': TYP[path.extname(datei)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
        res.end(buf);
    });
}).listen(PORT, '127.0.0.1', () => console.log(`serving ${ROOT} on http://127.0.0.1:${PORT}`));
