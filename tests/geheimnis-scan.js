#!/usr/bin/env node
// Secret-Scan ohne Fremdwerkzeug (Dez. 2026).
// Durchsucht alle von Git verfolgten Dateien und - mit --historie - jede
// jemals eingecheckte Fassung nach Mustern echter Zugangsdaten. Erlaubt sind
// nur die ausdruecklich gefaelschten Test-Schluessel (AIzaTEST_...).
//   node tests/geheimnis-scan.js             # aktueller Stand
//   node tests/geheimnis-scan.js --historie  # zusaetzlich die ganze Git-Historie
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path');
const WURZEL = process.env.APP_ROOT || path.join(__dirname, '..');

const MUSTER = [
    ['Google API Key', /AIza[0-9A-Za-z_\-]{35}/g],
    ['GitHub Token', /\b(ghp|gho|ghu|ghs|ghr)_[0-9A-Za-z]{36}\b|\bgithub_pat_[0-9A-Za-z_]{60,}/g],
    ['OpenAI/Anthropic Key', /\bsk-(ant-)?[0-9A-Za-z_\-]{32,}/g],
    ['AWS Access Key', /\bAKIA[0-9A-Z]{16}\b/g],
    ['Slack Token', /\bxox[abposr]-[0-9A-Za-z-]{10,}/g],
    ['Privater Schluessel', /-----BEGIN (RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY( BLOCK)?-----/g],
    ['Schluessel in URL', /[?&](key|api_key|apikey|token|access_token)=(?!\$\{)[0-9A-Za-z_\-]{20,}/gi],
];
const ERLAUBT = t => /^AIzaTEST_/.test(t) || /[?&]key=AIzaTEST_/.test(t);
const BINAER = /\.(png|jpe?g|gif|ico|pdf|zip|woff2?)$/i;

const funde = [];
function pruefe(text, wo) {
    for (const [name, re] of MUSTER) {
        for (const m of text.matchAll(re)) {
            if (ERLAUBT(m[0])) continue;
            funde.push(`${wo}: ${name} (${m[0].slice(0, 8)}…)`);
        }
    }
}

const git = args => execFileSync('git', args, { cwd: WURZEL, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
// Dateisystem statt "git ls-files": so werden auch neue, noch nicht
// eingecheckte Dateien und Kopien ohne .git (Mutationstests) geprueft.
const AUSLASSEN = new Set(['node_modules', '.git', '.mutation-tmp', 'test-results', 'playwright-report']);
const alle = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    if (AUSLASSEN.has(e.name)) return [];
    const p = path.join(dir, e.name);
    return e.isDirectory() ? alle(p) : [path.relative(WURZEL, p)];
});
const dateien = alle(WURZEL).filter(d => !BINAER.test(d));
for (const d of dateien) {
    const p = path.join(WURZEL, d);
    if (fs.existsSync(p) && fs.statSync(p).isFile()) pruefe(fs.readFileSync(p, 'utf8'), d);
}
let historie = 'nicht geprueft';
if (process.argv.includes('--historie')) {
    const log = git(['log', '--all', '-p', '--no-color', '--no-ext-diff', '--', '.', ':(exclude)*.png', ':(exclude)*.jpeg', ':(exclude)*.jpg']);
    let commit = '';
    for (const zeile of log.split('\n')) {
        if (zeile.startsWith('commit ')) { commit = zeile.slice(7, 15); continue; }
        if (zeile.startsWith('+') && !zeile.startsWith('+++')) pruefe(zeile, `Historie ${commit}`);
    }
    historie = `${git(['rev-list', '--all', '--count']).trim()} Commits geprueft`;
}
if (funde.length) {
    console.error('FEHLER — moegliche Zugangsdaten gefunden:\n  - ' + [...new Set(funde)].join('\n  - '));
    process.exit(1);
}
console.log(`OK — keine Zugangsdaten gefunden (${dateien.length} Dateien; Historie: ${historie}).`);
