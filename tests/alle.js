#!/usr/bin/env node
// Fuehrt alle Node-Tests in tests/ nacheinander aus (ohne Browser-Tests).
// Exit 1, sobald einer fehlschlaegt - nichts wird uebersprungen.
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const DIR = __dirname;
const AUSNAHMEN = new Set(['alle.js', 'daten-konfig.js']);
const tests = fs.readdirSync(DIR).filter(f => f.endsWith('.js') && !AUSNAHMEN.has(f)).sort();
let rot = 0;
for (const t of tests) {
    const r = spawnSync(process.execPath, [path.join(DIR, t)], { encoding: 'utf8', env: process.env });
    const zeile = ((r.stdout || '') + (r.stderr || '')).trim().split('\n').pop();
    console.log(`${r.status === 0 ? '✔' : '✘'} ${t}: ${zeile}`);
    if (r.status !== 0) { rot++; console.log((r.stdout || '') + (r.stderr || '')); }
}
console.log(`\n${tests.length - rot} von ${tests.length} Node-Testdateien bestanden.`);
process.exit(rot ? 1 : 0);
