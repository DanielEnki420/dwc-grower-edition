#!/usr/bin/env node
// Regressionstests fuer den Mutations-Runner (Dez. 2026): Nur ein echter
// Testfehlschlag darf als "erkannt" zaehlen. Zeitlimit, Signale, Startfehler,
// Abstuerze, Infrastrukturfehler und nicht ausgefuehrte Tests werden getrennt
// ausgewiesen. Teil 1 mit synthetischen Ergebnissen, Teil 2 mit echten
// Kindprozessen.
const { spawnSync } = require('child_process');
const { klassifiziere, bewerte } = require('./mutation/lauf.js');
const fehler = [];
const gleich = (ist, soll, text) => { if (ist !== soll) fehler.push(`${text}: "${ist}" statt "${soll}"`); };
const k = (r, art = 'node', bericht = null) => klassifiziere(Object.assign({ status: null, signal: null, stdout: '', stderr: '' }, r), art, bericht).klasse;

// ── Teil 1: synthetisch ──
gleich(k({ status: 0 }), 'bestanden', 'Node Exit 0');
gleich(k({ status: 1, stderr: 'FEHLER:\n  - Wert falsch' }), 'rot', 'Node Exit 1 mit Fehlerzeile');
gleich(k({ status: 1, stderr: '\nFEHLGESCHLAGEN: 3 unbelegte Produkte' }), 'rot', 'Node FEHLGESCHLAGEN');
gleich(k({ status: 1, stderr: 'TypeError: x is not a function\n    at Object.<anonymous>' }), 'absturz', 'Node Exit 1 ohne Testbefund (Absturz)');
gleich(k({ status: 2, stderr: 'FEHLER: irgendwas' }), 'absturz', 'Node Exit 2 ist kein Testfehlschlag');
gleich(k({ status: 1, stdout: 'Hinweis: FEHLERFREI' }), 'absturz', 'Wort im Text ist keine Fehlerzeile');
gleich(k({ error: { code: 'ETIMEDOUT' }, signal: 'SIGTERM' }), 'zeitueberschreitung', 'Zeitlimit');
gleich(k({ error: { code: 'ENOENT' } }), 'startfehler', 'Programm fehlt');
gleich(k({ signal: 'SIGKILL' }), 'signal', 'durch Signal beendet');
gleich(k({ signal: 'SIGSEGV' }, 'browser', { stats: { unexpected: 3 } }), 'signal', 'Signal hat Vorrang vor Bericht');

const B = (stats, errors = []) => ({ stats: Object.assign({ expected: 0, unexpected: 0, flaky: 0, skipped: 0 }, stats), errors });
gleich(k({ status: 1 }, 'browser', null), 'infrastruktur', 'Browser ohne Bericht');
gleich(k({ status: 1 }, 'browser', { kaputt: true }), 'infrastruktur', 'Browser mit unbrauchbarem Bericht');
gleich(k({ status: 1 }, 'browser', B({}, [{ message: 'Error: No tests found' }])), 'nicht_ausgefuehrt', 'Filter ohne Treffer');
gleich(k({ status: 1 }, 'browser', B({}, [{ message: 'Error: Timed out waiting 60000ms from config.webServer.' }])), 'infrastruktur', 'Webserver startet nicht');
gleich(k({ status: 1 }, 'browser', B({ unexpected: 2 }, [{ message: 'Error: Process from config.webServer exited early.' }])), 'infrastruktur', 'globaler Fehler trotz roter Tests');
gleich(k({ status: 0 }, 'browser', B({ skipped: 4 })), 'nicht_ausgefuehrt', 'nur uebersprungene Tests');
gleich(k({ status: 1 }, 'browser', B({ expected: 3, unexpected: 1 })), 'rot', 'Browser: echter Testfehlschlag');
gleich(k({ status: 0 }, 'browser', B({ expected: 5 })), 'bestanden', 'Browser gruen');
gleich(k({ status: 1 }, 'browser', B({ expected: 5 })), 'infrastruktur', 'Browser Exit 1 ohne roten Test');
gleich(k({ status: 0 }, 'browser', B({ expected: 2, unexpected: 1 })), 'infrastruktur', 'Browser Exit 0 trotz rotem Test');

gleich(bewerte(['bestanden', 'rot'], false), 'erkannt', 'bewerte: rot');
gleich(bewerte(['zeitueberschreitung', 'rot'], false), 'erkannt', 'bewerte: spaeter echter Fehlschlag');
gleich(bewerte(['zeitueberschreitung'], false), 'zeitueberschreitung', 'bewerte: Zeitlimit ist nicht erkannt');
gleich(bewerte(['absturz', 'bestanden'], false), 'absturz', 'bewerte: Absturz ist nicht erkannt');
gleich(bewerte(['nicht_ausgefuehrt'], true), 'nicht_ausgefuehrt', 'bewerte: nicht ausgefuehrt auch bei wirkungsgleich');
gleich(bewerte(['bestanden'], false), 'UEBERLEBT', 'bewerte: ueberlebt');
gleich(bewerte(['bestanden'], true), 'wirkungsgleich', 'bewerte: wirkungsgleich');

// ── Teil 2: echte Kindprozesse ──
const lauf = (code, opt = {}) => spawnSync(process.execPath, ['-e', code], Object.assign({ encoding: 'utf8' }, opt));
gleich(k(lauf("console.error('FEHLER:\\n  - x'); process.exit(1)")), 'rot', 'echt: Testfehlschlag');
gleich(k(lauf('process.exit(0)')), 'bestanden', 'echt: gruen');
gleich(k(lauf("throw new Error('kaputt')")), 'absturz', 'echt: unbehandelte Ausnahme');
gleich(k(lauf('process.exit(3)')), 'absturz', 'echt: Exit 3');
gleich(k(lauf('setTimeout(() => {}, 10000)', { timeout: 300 })), 'zeitueberschreitung', 'echt: Zeitlimit');
gleich(k(lauf("process.kill(process.pid, 'SIGKILL')")), 'signal', 'echt: SIGKILL');
gleich(k(spawnSync('/gibt/es/nicht/programm', [], { encoding: 'utf8' })), 'startfehler', 'echt: Programm fehlt');

if (fehler.length) { console.error('FEHLER:\n  - ' + fehler.join('\n  - ')); process.exit(1); }
console.log('OK — Mutations-Runner: nur echte Testfehlschlaege zaehlen als erkannt (34 Faelle).');
