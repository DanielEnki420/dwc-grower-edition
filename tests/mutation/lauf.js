#!/usr/bin/env node
// Mutationstests: prueft, ob die Tests echte Fehler erkennen (Dez. 2026).
//
// Jede Mutation baut einen bekannten Fehler in eine KOPIE des Repos ein
// (.mutation-tmp/, das Original bleibt unberuehrt) und fuehrt nur die
// zugehoerigen Pruefungen aus. Erwartet: mindestens eine schlaegt fehl
// ("erkannt"). Ueberlebt eine Mutation, ist das ein Befund - ausser sie ist
// in mutationen.js ausdruecklich als wirkungsgleich begruendet.
//   node tests/mutation/lauf.js            # alle
//   node tests/mutation/lauf.js M03 M07    # nur diese
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const REPO = path.join(__dirname, '..', '..');
const TMP = path.join(REPO, '.mutation-tmp');
const MUTATIONEN = require('./mutationen.js');
const AUSLASSEN = new Set(['node_modules', '.git', '.mutation-tmp', 'test-results', 'playwright-report']);
const wahl = process.argv.slice(2);

function kopieren(von, nach) {
    fs.mkdirSync(nach, { recursive: true });
    for (const e of fs.readdirSync(von, { withFileTypes: true })) {
        if (AUSLASSEN.has(e.name)) continue;
        const a = path.join(von, e.name), b = path.join(nach, e.name);
        if (e.isDirectory()) kopieren(a, b); else fs.copyFileSync(a, b);
    }
}

function anwenden(ziel, m) {
    for (const aend of m.aenderungen) {
        for (const datei of aend.dateien) {
            const p = path.join(ziel, datei);
            const s = fs.readFileSync(p, 'utf8');
            const re = aend.suchen instanceof RegExp ? new RegExp(aend.suchen.source, aend.suchen.flags.includes('g') ? aend.suchen.flags : aend.suchen.flags + 'g') : null;
            const anzahl = re ? (s.match(re) || []).length : s.split(aend.suchen).length - 1;
            if (anzahl !== 1) throw new Error(`${m.id}: Muster in ${datei} ${anzahl}x gefunden (erwartet 1) - Mutation passt nicht mehr zum Code`);
            fs.writeFileSync(p, re ? s.replace(re, aend.ersetzen) : s.replace(aend.suchen, () => aend.ersetzen));
        }
    }
}

function pruefen(ziel, m, port) {
    const ausgaben = [];
    for (const p of m.pruefungen) {
        const [cmd, ...args] = p === 'browser' || Array.isArray(p) && p[0] === 'browser'
            ? [path.join(REPO, 'node_modules', '.bin', 'playwright'), 'test', '--project=desktop-chromium', '--reporter=dot', '--workers=4',
               ...(Array.isArray(p) ? p.slice(1) : [])]
            : [process.execPath, path.join(ziel, p)];
        const r = spawnSync(cmd, args, { cwd: ziel, encoding: 'utf8', env: Object.assign({}, process.env, { APP_ROOT: ziel, PORT: String(port), CI: '' }), timeout: 600000 });
        ausgaben.push({ pruefung: Array.isArray(p) ? p.join(' ') : p, status: r.status, text: ((r.stdout || '') + (r.stderr || '')).trim().split('\n').slice(-3).join(' | ') });
        if (r.status !== 0) return { erkannt: true, ausgaben };
    }
    return { erkannt: false, ausgaben };
}

const ergebnisse = [];
fs.rmSync(TMP, { recursive: true, force: true });
let port = 5600;
for (const m of MUTATIONEN.filter(x => !wahl.length || wahl.includes(x.id))) {
    const ziel = path.join(TMP, m.id);
    kopieren(REPO, ziel);
    fs.symlinkSync(path.join(REPO, 'node_modules'), path.join(ziel, 'node_modules'));
    let r;
    try { anwenden(ziel, m); r = pruefen(ziel, m, port++); }
    catch (e) { r = { fehler: e.message, ausgaben: [] }; }
    const status = r.fehler ? 'NICHT ANWENDBAR' : r.erkannt ? 'erkannt' : (m.wirkungsgleich ? 'wirkungsgleich' : 'UEBERLEBT');
    ergebnisse.push({ id: m.id, name: m.name, status, detail: r.fehler || (r.ausgaben.find(a => a.status !== 0) || r.ausgaben.at(-1) || {}).pruefung });
    console.log(`${status === 'erkannt' ? '✔' : status === 'wirkungsgleich' ? '≈' : '✘'} ${m.id} ${m.name}: ${status}` +
        (r.fehler ? ` (${r.fehler})` : r.erkannt ? ` von ${ergebnisse.at(-1).detail}` : m.wirkungsgleich ? ` – ${m.wirkungsgleich}` : ''));
    fs.rmSync(ziel, { recursive: true, force: true });
}
fs.rmSync(TMP, { recursive: true, force: true });
const erkannt = ergebnisse.filter(e => e.status === 'erkannt').length;
const gleich = ergebnisse.filter(e => e.status === 'wirkungsgleich').length;
const schlecht = ergebnisse.filter(e => e.status === 'UEBERLEBT' || e.status === 'NICHT ANWENDBAR');
console.log(`\n${erkannt} von ${ergebnisse.length} Mutationen erkannt, ${gleich} wirkungsgleich (begruendet), ${schlecht.length} ueberlebt/nicht anwendbar.`);
process.exit(schlecht.length ? 1 : 0);
