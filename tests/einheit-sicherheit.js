#!/usr/bin/env node
// Unit-Tests fuer Speicher-Modul und Gemini-Hilfsfunktionen (Dez. 2026).
// Die Funktionen werden direkt aus beiden App-Seiten gelesen - geprueft wird
// genau der Code, der im Browser laeuft. Kein Netz, keine echten Schluessel.
const fs = require('fs'), path = require('path');
const WURZEL = process.env.APP_ROOT || path.join(__dirname, '..');
const fehler = [];
const ok = (bed, text) => { if (!bed) fehler.push(text); };

const FUNKTIONEN = ['lsHolen', 'speicherMeldung', 'lsLesen', 'lsSchreiben', 'lsEntfernen', 'ohneSchluessel', 'lsSichern', 'lsLesenJSON',
                    'schluesselSchwaerzen', 'geminiFehlerText', 'notizZahl'];

function laden(seite, umgebung) {
    const html = fs.readFileSync(path.join(WURZEL, seite), 'utf8');
    const teile = [];
    for (const name of FUNKTIONEN) {
        const m = html.match(new RegExp('\\nfunction ' + name + '\\([\\s\\S]*?\\n}'));
        if (!m) { fehler.push(`${seite}: ${name}() fehlt`); continue; }
        teile.push(m[0]);
    }
    for (const k of ['SICHERUNG', 'MODELL_NAME']) {
        const m = html.match(new RegExp('\\nconst ' + k + ' = [^\\n]*'));
        if (!m) fehler.push(`${seite}: ${k} fehlt`); else teile.push(m[0]);
    }
    const code = 'const speicherGesperrt = {};\n' + teile.join('\n') +
        '\nreturn { ' + FUNKTIONEN.join(', ') + ', speicherGesperrt, MODELL_NAME };';
    return new Function('window', 'document', 'navigator', 'T', code)(umgebung.window, umgebung.document, {}, umgebung.T);
}

function speicher({ voll = false } = {}) {
    const m = new Map();
    return {
        _m: m,
        get length() { return m.size; },
        key: i => [...m.keys()][i] ?? null,
        getItem: k => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => { if (voll) { const e = new Error('Quota'); e.name = 'QuotaExceededError'; throw e; } m.set(k, String(v)); },
        removeItem: k => m.delete(k),
    };
}
function umgebung(ls) {
    const box = { hidden: true, texte: [], replaceChildren() { this.texte = []; }, appendChild(e) { if (e.textContent) this.texte.push(e.textContent); } };
    const document = {
        getElementById: id => (id === 'speicher-meldung' ? box : null),
        createElement: () => ({ textContent: '', setAttribute() {}, addEventListener() {} }),
    };
    const T = {
        speicher_fehler: 'FEHLER', speicher_gesperrt: 'GESPERRT', kopieren: 'K', kopiert: 'K2',
        speicher_beschaedigt: k => 'BESCHAEDIGT ' + k, speicher_beschaedigt_gesperrt: k => 'BESCHAEDIGT-GESPERRT ' + k,
        gemini_err_key: 'KEY', gemini_err_rate: 'RATE', gemini_err_server: s => 'SERVER ' + s, gemini_error: 'FEHLER:',
    };
    const window = {};
    Object.defineProperty(window, 'localStorage', { get() { if (ls === 'gesperrt') throw new Error('SecurityError'); return ls; } });
    return { window, document, T, box };
}

for (const seite of ['index.html', 'dwc_grower_edition.html']) {
    // 1. gueltiges JSON: Wert zurueck, keine Sicherung, keine Meldung
    {
        const ls = speicher(); ls.setItem('a', '[1,2]');
        const u = umgebung(ls), f = laden(seite, u);
        const v = f.lsLesenJSON('a', Array.isArray, []);
        ok(JSON.stringify(v) === '[1,2]', `${seite}: gueltiges JSON nicht gelesen`);
        ok(ls._m.size === 1 && u.box.hidden, `${seite}: gueltiges JSON erzeugte Sicherung/Meldung`);
    }
    // 2. kaputtes JSON: genau eine Sicherung mit Originalinhalt, Meldung, Standardwert
    for (const roh of ['{kaputt', '{"kein":"array"}', 'null']) {
        const ls = speicher(); ls.setItem('a', roh);
        const u = umgebung(ls), f = laden(seite, u);
        const v = f.lsLesenJSON('a', Array.isArray, ['std']);
        f.lsLesenJSON('a', Array.isArray, ['std']);
        const sich = [...ls._m.entries()].filter(([k]) => k.startsWith('a__sicherung_'));
        ok(v[0] === 'std', `${seite}: ${roh} -> kein Standardwert`);
        ok(sich.length === 1 && sich[0][1] === roh, `${seite}: ${roh} -> ${sich.length} Sicherungen statt 1 mit Original`);
        ok(!u.box.hidden && /BESCHAEDIGT a/.test(u.box.texte.join()), `${seite}: ${roh} -> keine Meldung`);
        ok(ls.getItem('a') === roh, `${seite}: ${roh} -> Original beim Lesen veraendert`);
        ok(f.lsSchreiben('a', '[]') === true, `${seite}: nach Sicherung muss Schreiben wieder gehen`);
    }
    // 3. Sicherung unmoeglich (Speicher voll): Schluessel wird schreibgeschuetzt
    {
        const ls = speicher(); ls._m.set('a', '{kaputt');
        const u = umgebung(ls); const f = laden(seite, u);
        const voll = Object.assign(ls, { setItem: () => { throw new Error('Quota'); } });
        f.lsLesenJSON('a', Array.isArray, []);
        ok(f.speicherGesperrt.a === true, `${seite}: ohne Sicherung nicht gesperrt`);
        ok(f.lsSchreiben('a', '[]') === false && voll.getItem('a') === '{kaputt', `${seite}: Original trotz fehlender Sicherung ueberschrieben`);
        ok(/BESCHAEDIGT-GESPERRT/.test(u.box.texte.join()), `${seite}: Sperre nicht gemeldet`);
    }
    // 4. Schreibfehler wird gemeldet und als false zurueckgegeben
    {
        const u = umgebung(speicher({ voll: true })), f = laden(seite, u);
        ok(f.lsSchreiben('x', '1') === false, `${seite}: Schreibfehler liefert nicht false`);
        ok(u.box.texte.includes('FEHLER'), `${seite}: Schreibfehler nicht gemeldet`);
    }
    // 5. gesperrter Speicher: lesen liefert null, Meldung, kein Absturz
    {
        const u = umgebung('gesperrt'), f = laden(seite, u);
        ok(f.lsLesen('x') === null && f.lsSchreiben('x', 1) === false, `${seite}: gesperrter Speicher falsch behandelt`);
        ok(u.box.texte.includes('GESPERRT'), `${seite}: gesperrter Speicher nicht gemeldet`);
    }
    // 6. Schluessel schwaerzen
    {
        const f = laden(seite, umgebung(speicher()));
        const k = 'AIzaTEST_fake_key_0000000000000000000000';
        const t = f.schluesselSchwaerzen(`Key ${k} und AIzaSyANDERER_schluessel_1234567890 ungueltig`, k);
        ok(!t.includes(k) && !t.includes('AIzaSy'), `${seite}: Schluessel nicht geschwaerzt: ${t}`);
    }
    // 7. Fehlertexte nach HTTP-Status
    {
        const f = laden(seite, umgebung(speicher()));
        const k = 'AIzaTEST_fake_key_0000000000000000000000';
        const fall = (st, msg) => f.geminiFehlerText(st, { error: { message: msg } }, k);
        ok(fall(400, 'API key not valid. Please pass a valid API key.') === 'KEY', `${seite}: 400/API key`);
        ok(fall(401, 'x') === 'KEY' && fall(403, 'x') === 'KEY', `${seite}: 401/403`);
        ok(fall(429, 'x') === 'RATE', `${seite}: 429`);
        ok(fall(503, 'x') === 'SERVER 503', `${seite}: 503`);
        const r = fall(404, `Modell fehlt ${k}`);
        ok(/404/.test(r) && !r.includes(k), `${seite}: 404 ohne Status oder mit Schluessel: ${r}`);
        ok(/HTTP 400/.test(f.geminiFehlerText(400, null, k)), `${seite}: 400 ohne Antwortkoerper`);
    }
    // 8. Modellnamen fuer den URL-Pfad
    {
        const f = laden(seite, umgebung(speicher()));
        for (const n of ['gemini-2.5-flash', 'gemini-1.5-pro-002']) ok(f.MODELL_NAME.test(n), `${seite}: ${n} abgelehnt`);
        for (const n of ['../evil', 'a?b', 'x/y', '', 'A B', 'gemini:generate']) ok(!f.MODELL_NAME.test(n), `${seite}: "${n}" angenommen`);
    }
    // 10. Entfernen: Erfolg nur, wenn der Wert nachweislich weg ist
    {
        const ls = speicher(); ls.setItem('k', 'AIzaTEST_x');
        const f = laden(seite, umgebung(ls));
        ok(f.lsEntfernen('k') === true && ls.getItem('k') === null, `${seite}: normales Entfernen`);
        ok(f.lsEntfernen('gibtsnicht') === true, `${seite}: Entfernen eines fehlenden Eintrags`);
        const wirft = speicher(); wirft.setItem('k', 'v'); wirft.removeItem = () => { throw new Error('SecurityError'); };
        ok(laden(seite, umgebung(wirft)).lsEntfernen('k') === false, `${seite}: removeItem wirft -> trotzdem Erfolg`);
        const stumm = speicher(); stumm.setItem('k', 'v'); stumm.removeItem = () => {};
        ok(laden(seite, umgebung(stumm)).lsEntfernen('k') === false, `${seite}: removeItem ohne Wirkung -> trotzdem Erfolg`);
        ok(laden(seite, umgebung('gesperrt')).lsEntfernen('k') === false, `${seite}: gesperrter Speicher -> trotzdem Erfolg`);
    }
    // 11. Sicherungen beschaedigter Daten enthalten keinen API-Schluessel
    {
        const k = 'AIzaTEST_fake_key_0000000000000000000000';
        const roh = `{"text":"${k}", kaputt`;
        const ls = speicher(); ls.setItem('a', roh);
        const u = umgebung(ls), f = laden(seite, u);
        f.lsLesenJSON('a', Array.isArray, []);
        const sich = [...ls._m.entries()].filter(([x]) => x.startsWith('a__sicherung_'));
        ok(sich.length === 1 && !sich[0][1].includes(k) && sich[0][1].includes('kaputt'), `${seite}: Sicherung enthaelt den Schluessel`);
        ok(f.ohneSchluessel('x AIzaSyABCDEFGHIJKLMNOP y') === 'x *** y', `${seite}: ohneSchluessel`);
    }
    // 9. Messwerte im Tagebuch
    {
        const f = laden(seite, umgebung(speicher()));
        ok(f.notizZahl('5.8') === 5.8 && f.notizZahl(null) === null && f.notizZahl('<img>') === null && f.notizZahl('') === null, `${seite}: notizZahl`);
    }
}

if (fehler.length) { console.error('FEHLER:\n  - ' + fehler.join('\n  - ')); process.exit(1); }
console.log('OK — Speicher-Modul und Gemini-Hilfen: 11 Faelle je Seite, 2 Seiten.');
