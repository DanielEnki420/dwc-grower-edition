#!/usr/bin/env node
// Mutationstests: prueft, ob die Tests echte Fehler erkennen (Dez. 2026).
//
// Jede Mutation baut einen bekannten Fehler in eine KOPIE des Repos ein
// (.mutation-tmp/, das Original bleibt unberuehrt) und fuehrt nur die
// zugehoerigen Pruefungen aus.
//
// "Erkannt" zaehlt eine Mutation NUR, wenn eine Pruefung tatsaechlich lief und
// mit einem Testfehlschlag endete:
//   - Node-Test: Exit-Code 1 UND eine Fehlerzeile (FEHLER/FEHLGESCHLAGEN) in der Ausgabe
//   - Playwright: Exit-Code 1, mindestens ein Test ausgefuehrt, mindestens ein
//     unerwartetes Ergebnis, keine globalen Fehler (Webserver, Konfiguration)
// Alles andere wird getrennt ausgewiesen und gilt NICHT als erkannt:
//   zeitueberschreitung, signal, startfehler, absturz (Exit ohne Testbefund),
//   nicht_ausgefuehrt (0 Tests), infrastruktur (Report fehlt/kaputt, Webserver ...).
// Vorher laeuft jede Pruefung einmal gegen den unveraenderten Code
// (Kontrolllauf). Ist sie dort nicht gruen, wird abgebrochen.
//   node tests/mutation/lauf.js            # alle
//   node tests/mutation/lauf.js M03 M07    # nur diese
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const REPO = path.join(__dirname, '..', '..');
const TMP = path.join(REPO, '.mutation-tmp');
const AUSLASSEN = new Set(['node_modules', '.git', '.mutation-tmp', 'test-results', 'playwright-report']);
const ZEITLIMIT_MS = Number(process.env.MUTATION_TIMEOUT_MS) || 600000;
const FEHLERZEILE = /^\s*(FEHLER|FEHLGESCHLAGEN)\b/m;

// ── Klassifizierung (ohne Seiteneffekte, getestet in tests/mutation-klassifizierung.js) ──
// r: Ergebnis von spawnSync; art: 'node' | 'browser'; bericht: geparster
// Playwright-JSON-Bericht oder null.
function klassifiziere(r, art, bericht) {
    if (r.error && (r.error.code === 'ETIMEDOUT')) return { klasse: 'zeitueberschreitung', grund: `nach ${ZEITLIMIT_MS} ms abgebrochen` };
    if (r.error) return { klasse: 'startfehler', grund: String(r.error.code || r.error.message) };
    if (r.signal) return { klasse: 'signal', grund: r.signal };
    const text = (r.stdout || '') + (r.stderr || '');
    if (art === 'node') {
        if (r.status === 0) return { klasse: 'bestanden' };
        if (r.status === 1 && FEHLERZEILE.test(text)) return { klasse: 'rot' };
        return { klasse: 'absturz', grund: `Exit ${r.status} ohne Testbefund` };
    }
    if (!bericht || typeof bericht !== 'object' || !bericht.stats) return { klasse: 'infrastruktur', grund: 'kein lesbarer Playwright-Bericht' };
    const st = bericht.stats;
    const gelaufen = (st.expected || 0) + (st.unexpected || 0) + (st.flaky || 0);
    if ((bericht.errors || []).some(e => /No tests found/i.test(e.message || ''))) return { klasse: 'nicht_ausgefuehrt', grund: 'Filter passt auf keinen Test' };
    if ((bericht.errors || []).length) return { klasse: 'infrastruktur', grund: String(bericht.errors[0].message || '').split('\n')[0].slice(0, 120) };
    if (gelaufen === 0) return { klasse: 'nicht_ausgefuehrt', grund: `0 Tests ausgefuehrt (${st.skipped || 0} uebersprungen)` };
    if (r.status === 0 && !st.unexpected) return { klasse: 'bestanden' };
    if (r.status === 1 && st.unexpected > 0) return { klasse: 'rot' };
    return { klasse: 'infrastruktur', grund: `Exit ${r.status}, ${st.unexpected || 0} unerwartete Ergebnisse` };
}

// Ergebnis einer Mutation aus den Klassen ihrer Pruefungen.
function bewerte(klassen, wirkungsgleich) {
    if (klassen.includes('rot')) return 'erkannt';
    const problem = klassen.find(k => k !== 'bestanden');
    if (problem) return problem;                       // nie als erkannt gezaehlt
    return wirkungsgleich ? 'wirkungsgleich' : 'UEBERLEBT';
}

// ── Ausfuehrung ──
function kopieren(von, nach) {
    fs.mkdirSync(nach, { recursive: true });
    for (const e of fs.readdirSync(von, { withFileTypes: true })) {
        if (AUSLASSEN.has(e.name)) continue;
        const a = path.join(von, e.name), b = path.join(nach, e.name);
        if (e.isDirectory()) kopieren(a, b); else fs.copyFileSync(a, b);
    }
}
function arbeitskopie(ziel) {
    kopieren(REPO, ziel);
    fs.symlinkSync(path.join(REPO, 'node_modules'), path.join(ziel, 'node_modules'));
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

const name = p => (Array.isArray(p) ? p.join(' ') : p);
function pruefungAusfuehren(ziel, p, port) {
    const browser = p === 'browser' || (Array.isArray(p) && p[0] === 'browser');
    const env = Object.assign({}, process.env, { APP_ROOT: ziel, PORT: String(port), CI: '' });
    let cmd, args, berichtDatei = null;
    if (browser) {
        berichtDatei = path.join(ziel, `.bericht-${port}.json`);
        env.PLAYWRIGHT_JSON_OUTPUT_NAME = berichtDatei;
        cmd = path.join(REPO, 'node_modules', '.bin', 'playwright');
        args = ['test', '--project=desktop-chromium', '--reporter=json', '--workers=4', ...(Array.isArray(p) ? p.slice(1) : [])];
    } else {
        cmd = process.execPath;
        args = [path.join(ziel, p)];
    }
    const r = spawnSync(cmd, args, { cwd: ziel, encoding: 'utf8', env, timeout: ZEITLIMIT_MS, maxBuffer: 64 * 1024 * 1024 });
    let bericht = null;
    if (berichtDatei) { try { bericht = JSON.parse(fs.readFileSync(berichtDatei, 'utf8')); } catch (e) { bericht = null; } }
    return Object.assign({ pruefung: name(p) }, klassifiziere(r, browser ? 'browser' : 'node', bericht));
}

function main() {
    const MUTATIONEN = require('./mutationen.js');
    const wahl = process.argv.slice(2);
    const liste = MUTATIONEN.filter(x => !wahl.length || wahl.includes(x.id));
    fs.rmSync(TMP, { recursive: true, force: true });
    let port = 5600;

    // Kontrolllauf: jede benutzte Pruefung muss am unveraenderten Code gruen sein.
    const kontrolle = path.join(TMP, '_kontrolle');
    arbeitskopie(kontrolle);
    const gesehen = new Map();
    for (const m of liste) for (const p of m.pruefungen) if (!gesehen.has(name(p))) gesehen.set(name(p), p);
    const kaputt = [];
    for (const [n, p] of gesehen) {
        const e = pruefungAusfuehren(kontrolle, p, port++);
        if (e.klasse !== 'bestanden') kaputt.push(`${n}: ${e.klasse}${e.grund ? ' (' + e.grund + ')' : ''}`);
    }
    fs.rmSync(kontrolle, { recursive: true, force: true });
    if (kaputt.length) {
        console.error('ABBRUCH — Kontrolllauf am unveraenderten Code nicht gruen (Infrastruktur oder Testfehler):\n  - ' + kaputt.join('\n  - '));
        fs.rmSync(TMP, { recursive: true, force: true });
        process.exit(2);
    }
    console.log(`Kontrolllauf: ${gesehen.size} Pruefungen am unveraenderten Code gruen.\n`);

    const ergebnisse = [];
    for (const m of liste) {
        const ziel = path.join(TMP, m.id);
        arbeitskopie(ziel);
        let status, detail;
        try {
            anwenden(ziel, m);
            const einzeln = [];
            for (const p of m.pruefungen) {
                const e = pruefungAusfuehren(ziel, p, port++);
                einzeln.push(e);
                if (e.klasse === 'rot') break;
            }
            status = bewerte(einzeln.map(e => e.klasse), !!m.wirkungsgleich);
            const rot = einzeln.find(e => e.klasse === 'rot');
            const anders = einzeln.filter(e => e.klasse !== 'rot' && e.klasse !== 'bestanden');
            detail = rot ? `von ${rot.pruefung}` : anders.map(e => `${e.pruefung}: ${e.klasse} (${e.grund})`).join('; ');
        } catch (err) { status = 'nicht_anwendbar'; detail = err.message; }
        if (status === 'wirkungsgleich') detail = m.wirkungsgleich;
        ergebnisse.push({ id: m.id, status });
        const zeichen = status === 'erkannt' ? '✔' : status === 'wirkungsgleich' ? '≈' : '✘';
        console.log(`${zeichen} ${m.id} ${m.name}: ${status}${detail ? ' – ' + detail : ''}`);
        fs.rmSync(ziel, { recursive: true, force: true });
    }
    fs.rmSync(TMP, { recursive: true, force: true });
    const zahl = s => ergebnisse.filter(e => e.status === s).length;
    const schlecht = ergebnisse.filter(e => e.status !== 'erkannt' && e.status !== 'wirkungsgleich');
    console.log(`\n${zahl('erkannt')} von ${ergebnisse.length} Mutationen erkannt, ${zahl('wirkungsgleich')} wirkungsgleich (begruendet), ` +
        `${zahl('UEBERLEBT')} ueberlebt, ${schlecht.length - zahl('UEBERLEBT')} nicht auswertbar (Zeitlimit/Signal/Start/Absturz/Infrastruktur/nicht ausgefuehrt/nicht anwendbar).`);
    process.exit(schlecht.length ? 1 : 0);
}

module.exports = { klassifiziere, bewerte, FEHLERZEILE };
if (require.main === module) main();
