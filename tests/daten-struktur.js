#!/usr/bin/env node
// Strukturpruefung der Duengerdaten (Dez. 2026).
//
// Ergaenzt die Belegpruefung um das, was sie nicht sieht:
//  - doppelte Schluessel (JSON.parse und JS-Objekte behalten still den letzten),
//  - Zahlen, die nicht endlich oder negativ sind,
//  - doppelte Produkte (Coco: gleicher Name in ueberlappenden Wochen),
//  - Markup in Texten, das ueber innerHTML Code ausfuehren koennte
//    (erlaubt sind nur <strong>, <b>, <em>, <i>, <br>).
// Am Ende ein Bericht ueber den Quellenstatus. Eine bestandene Pruefung
// heisst "strukturell gueltig" - NICHT "fachlich richtig".
const fs = require('fs'), path = require('path');
const WURZEL = process.env.APP_ROOT || path.join(__dirname, '..');
const KONFIG = require('./daten-konfig.js');
const fehler = [];
const f = t => fehler.push(t);

// ── JSON mit Erkennung doppelter Schluessel ──────────────────────────────────
function parseStreng(text, wo) {
    let i = 0;
    const ws = () => { while (/\s/.test(text[i])) i++; };
    const str = () => {
        const a = i; i++;
        while (text[i] !== '"') { if (text[i] === '\\') i++; i++; if (i > text.length) throw new Error(wo + ': Zeichenkette offen'); }
        i++;
        return JSON.parse(text.slice(a, i));
    };
    const wert = pfad => {
        ws();
        const c = text[i];
        if (c === '{') {
            i++; const o = {}; ws();
            if (text[i] === '}') { i++; return o; }
            for (;;) {
                ws(); const k = str(); ws();
                if (text[i++] !== ':') throw new Error(`${wo}: ':' erwartet bei ${pfad}`);
                if (Object.prototype.hasOwnProperty.call(o, k)) f(`${wo}: doppelter Schluessel "${k}" in ${pfad || '(Wurzel)'}`);
                o[k] = wert(pfad ? pfad + '.' + k : k); ws();
                if (text[i] === ',') { i++; continue; }
                if (text[i] === '}') { i++; return o; }
                throw new Error(`${wo}: ',' oder '}' erwartet bei ${pfad}`);
            }
        }
        if (c === '[') {
            i++; const a = []; ws();
            if (text[i] === ']') { i++; return a; }
            for (;;) {
                a.push(wert(`${pfad}[${a.length}]`)); ws();
                if (text[i] === ',') { i++; continue; }
                if (text[i] === ']') { i++; return a; }
                throw new Error(`${wo}: ',' oder ']' erwartet bei ${pfad}`);
            }
        }
        if (c === '"') return str();
        const m = /^(-?\d+(\.\d+)?([eE][+-]?\d+)?|true|false|null)/.exec(text.slice(i));
        if (!m) throw new Error(`${wo}: unerwartetes Zeichen bei ${pfad}`);
        i += m[0].length;
        return JSON.parse(m[0]);
    };
    const v = wert('');
    ws();
    if (i !== text.length) throw new Error(wo + ': Text nach dem Objekt');
    return v;
}

// ── allgemeine Pruefungen ────────────────────────────────────────────────────
const ERLAUBT = /^(strong|b|em|i|br)$/i;
function durchlaufen(x, pfad, wo) {
    if (typeof x === 'number') {
        if (!Number.isFinite(x)) f(`${wo}: ${pfad} ist keine endliche Zahl`);
        else if (x < 0) f(`${wo}: ${pfad} ist negativ (${x})`);
    } else if (typeof x === 'string') {
        for (const m of x.matchAll(/<\/?([a-zA-Z][a-zA-Z0-9]*)([^>]*)>/g)) {
            if (!ERLAUBT.test(m[1]) || /\S/.test(m[2].replace(/\/$/, ''))) f(`${wo}: ${pfad} enthaelt nicht erlaubtes Markup ${m[0].slice(0, 40)}`);
        }
        // Event-Attribute (onerror=...) fallen oben als Attribut im Tag auf; hier nur URL-Schemata.
        if (/javascript:|vbscript:|data:text\/html/i.test(x)) f(`${wo}: ${pfad} enthaelt verdaechtiges URL-Schema`);
    } else if (Array.isArray(x)) x.forEach((y, j) => durchlaufen(y, `${pfad}[${j}]`, wo));
    else if (x && typeof x === 'object') for (const [k, y] of Object.entries(x)) durchlaufen(y, pfad ? `${pfad}.${k}` : k, wo);
}

const daten = {};
for (const q of KONFIG.quellen) {
    const src = fs.readFileSync(path.join(WURZEL, q.datei), 'utf8');
    const a = src.indexOf(q.anfang), b = src.indexOf(q.ende, a);
    if (a < 0 || b < 0) { f(`${q.datei}: Datenblock nicht gefunden`); continue; }
    const text = src.slice(a + q.anfang.length, b).trim().replace(/;$/, '');
    try { daten[q.datei] = parseStreng(text, q.datei); }
    catch (e) { f(e.message); continue; }
    durchlaufen(daten[q.datei], '', q.datei);
}
const bericht = KONFIG.pruefen(daten, f);

console.log(KONFIG.titel);
for (const z of bericht) console.log('  ' + z);
if (fehler.length) {
    console.error(`\nFEHLER (${fehler.length}):\n  - ` + fehler.slice(0, 50).join('\n  - '));
    process.exit(1);
}
console.log('\nOK — Datenstruktur gueltig (strukturell; fachliche Richtigkeit pruefen die Belegtests nur stichprobenartig).');
