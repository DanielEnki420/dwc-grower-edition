// Gemeinsame Helfer fuer die Browser-Tests.
// - Jede Anfrage, die nicht an den lokalen Testserver geht, wird abgefangen,
//   protokolliert und abgebrochen. Gemini-Antworten kommen nur aus Mocks.
// - Konsolenausgaben und Seitenfehler werden gesammelt.
const { test: base, expect } = require('@playwright/test');

// Gefaelschter Schluessel im Gemini-Format - niemals ein echter.
const FAKE_KEY = 'AIzaTEST_fake_key_0000000000000000000000';
const SEITEN = ['index.html', 'dwc_grower_edition.html'];
// Das Fenster "Neu in Version ..." erscheint 500 ms nach dem Laden und wuerde
// Klicks abfangen (Wettlauf, in CI beobachtet) - fuer Klick-Tests als gesehen markieren.
const NEU_GESEHEN = { 'index.html': { dwc_neu_gesehen: '1.8' }, 'dwc_grower_edition.html': { dwc_neu_gesehen: '1.6' } };


const test = base.extend({
    netz: async ({ page }, use) => {
        const extern = [];
        const gemini = { handler: null, anfragen: [] };
        await page.route(url => !/^https?:\/\/127\.0\.0\.1(:\d+)?\//.test(url.toString()), async route => {
            const req = route.request();
            const u = req.url();
            extern.push({ url: u, method: req.method(), headers: req.headers() });
            if (u.startsWith('https://generativelanguage.googleapis.com/') && gemini.handler) {
                gemini.anfragen.push({ url: u, headers: req.headers(), body: req.postData() });
                return gemini.handler(route, req);
            }
            return route.abort('blockedbyclient');
        });
        await use({ extern, gemini });
    },
    protokoll: async ({ page }, use) => {
        const konsole = [], fehler = [];
        page.on('console', m => konsole.push({ typ: m.type(), text: m.text() }));
        page.on('pageerror', e => fehler.push(String(e && e.stack || e)));
        await use({ konsole, fehler });
    },
});

// Seite mit vorbereitetem Speicher laden (synthetische Fixtures).
async function ladeMit(page, seite, speicher = {}, session = {}) {
    await page.addInitScript(([s, ss]) => {
        if (sessionStorage.getItem('__fixture_geladen')) return;   // nur beim ersten Laden
        for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
        for (const [k, v] of Object.entries(ss)) sessionStorage.setItem(k, v);
        sessionStorage.setItem('__fixture_geladen', '1');
    }, [speicher, session]);
    await page.goto('/' + seite);
    await page.waitForFunction(() => document.readyState === 'complete');
}

async function alleSpeicherwerte(page) {
    return page.evaluate(() => {
        const l = {}, s = {};
        for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); l[k] = localStorage.getItem(k); }
        for (let i = 0; i < sessionStorage.length; i++) { const k = sessionStorage.key(i); s[k] = sessionStorage.getItem(k); }
        return { local: l, session: s };
    });
}

const geminiOk = text => route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }),
});

module.exports = { test, expect, FAKE_KEY, SEITEN, NEU_GESEHEN, ladeMit, alleSpeicherwerte, geminiOk };
