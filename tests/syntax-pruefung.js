#!/usr/bin/env node
// JavaScript-Syntaxpruefung: alle .js-Dateien (node --check) und jeder
// eingebettete <script>-Block der HTML-Seiten (als Funktion kompiliert, nicht
// ausgefuehrt). Zusaetzlich: Jede Seite traegt eine Content-Security-Policy
// vor dem ersten Skript, und kein Code ruft localStorage.clear() auf.
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const WURZEL = process.env.APP_ROOT || path.join(__dirname, '..');
const fehler = [];
let n = 0;

const alle = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    if (['node_modules', '.git', 'test-results', 'playwright-report', '.mutation-tmp'].includes(e.name)) return [];
    const p = path.join(dir, e.name);
    return e.isDirectory() ? alle(p) : [p];
});
const dateien = alle(WURZEL);

for (const p of dateien.filter(p => p.endsWith('.js') && !p.endsWith('.min.js'))) {
    const r = spawnSync(process.execPath, ['--check', p], { encoding: 'utf8' });
    n++;
    if (r.status !== 0) fehler.push(`${path.relative(WURZEL, p)}: ${r.stderr.split('\n').slice(0, 4).join(' ')}`);
}
for (const p of dateien.filter(p => p.endsWith('.html'))) {
    const rel = path.relative(WURZEL, p);
    const html = fs.readFileSync(p, 'utf8');
    for (const [i, m] of [...html.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/g)].entries()) {
        if (/\bsrc=/.test(m[1] || '')) continue;
        n++;
        try { new Function(m[2]); } catch (e) { fehler.push(`${rel} <script> ${i + 1}: ${e.message}`); }
    }
    const csp = html.search(/<meta http-equiv="Content-Security-Policy"/);
    const skript = html.search(/<script[\s>]/);
    if (csp < 0) fehler.push(`${rel}: keine Content-Security-Policy`);
    else if (skript >= 0 && csp > skript) fehler.push(`${rel}: CSP steht nach dem ersten Skript`);
    if (/localStorage\.clear\(/.test(html)) fehler.push(`${rel}: localStorage.clear()`);
}
if (fehler.length) { console.error('FEHLER:\n  - ' + fehler.join('\n  - ')); process.exit(1); }
console.log(`OK — Syntax: ${n} Dateien/Skriptbloecke, CSP auf allen Seiten.`);
