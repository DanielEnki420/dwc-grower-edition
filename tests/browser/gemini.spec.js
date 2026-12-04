// Gemini-Integration: Schluessel-Lebenszyklus, Datenfluss, Fehlerbehandlung.
// Ausschliesslich gefaelschte Schluessel und gemockte Antworten - es geht keine
// einzige Anfrage an Google hinaus (alles Externe wird in helpers.js abgefangen).
const { test, expect, SEITEN, ladeMit, alleSpeicherwerte, FAKE_KEY, NEU_GESEHEN } = require('./helpers');

const MODELLE = { models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }] };
function mock(netz, generate) {
    netz.gemini.handler = (route, req) => {
        if (req.url().includes(':generateContent')) return generate(route, req);
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MODELLE) });
    };
}
const antwort = text => route => route.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }) });

async function keySetzen(page, key = FAKE_KEY) {
    await page.evaluate(k => { document.getElementById('gemini-api-key').value = k; saveGeminiKey(); }, key);
}
async function fragen(page, frage = 'Wie hoch soll der pH sein?') {
    await page.fill('#gemini-input', frage);
    // nicht auf das Promise warten: beim Zeitlimit-Test steht die Uhr still
    await page.evaluate(() => { askGemini(); });
}

for (const seite of SEITEN) {
    test.describe(seite, () => {
        test('Schluessel nie in localStorage, nie in der URL, nie in der Konsole; nur im Header', async ({ page, netz, protokoll }) => {
            mock(netz, antwort('pH 5.8'));
            await ladeMit(page, seite);
            await keySetzen(page);
            await fragen(page);
            await expect(page.locator('#gemini-chat .gmsg-bot').last()).toContainText('pH 5.8');

            const sp = await alleSpeicherwerte(page);
            for (const v of Object.values(sp.local)) expect(v).not.toContain(FAKE_KEY);
            expect(netz.gemini.anfragen.length).toBeGreaterThan(0);
            for (const a of netz.gemini.anfragen) {
                expect(a.url).not.toContain(FAKE_KEY);
                expect(a.url).not.toMatch(/[?&]key=/);
                expect(a.headers['x-goog-api-key']).toBe(FAKE_KEY);
                expect(a.body || '').not.toContain(FAKE_KEY);
            }
            for (const m of protokoll.konsole) expect(m.text).not.toContain(FAKE_KEY);
            // Seiten-URL bleibt sauber
            expect(page.url()).not.toContain(FAKE_KEY);
        });

        test('Schluessel gilt fuer die Sitzung: nach Reload noch da, in neuem Tab/Kontext nicht', async ({ page, browser, netz }) => {
            mock(netz, antwort('ok'));
            await ladeMit(page, seite);
            await keySetzen(page);
            await page.reload();
            await fragen(page);
            await expect(page.locator('#gemini-chat .gmsg-bot').last()).toContainText('ok');
            // frischer Kontext = neue Sitzung: kein Schluessel
            const ctx = await browser.newContext();
            const p2 = await ctx.newPage();
            await p2.route(u => !u.toString().startsWith('http://127.0.0.1'), r => r.abort());
            await p2.goto(page.url());
            const sp = await alleSpeicherwerte(p2);
            expect(JSON.stringify(sp)).not.toContain(FAKE_KEY);
            await ctx.close();
        });

        test('Schluessel kann ausdruecklich geloescht werden', async ({ page, netz }) => {
            mock(netz, antwort('ok'));
            await ladeMit(page, seite, NEU_GESEHEN[seite]);
            await keySetzen(page);
            await page.locator('#gemini-key-row').evaluate(e => e.style.display = 'block');
            await page.click('#gemini-key-loeschen');
            await expect(page.locator('#gemini-chat .gmsg-bot').last()).toContainText('API Key gelöscht');
            const sp = await alleSpeicherwerte(page);
            expect(JSON.stringify(sp)).not.toContain(FAKE_KEY);
            expect(await page.inputValue('#gemini-api-key')).toBe('');
            const vorher = netz.gemini.anfragen.length;
            await fragen(page);
            expect(netz.gemini.anfragen.length).toBe(vorher);   // ohne Schluessel keine Anfrage
            await expect(page.locator('#gemini-chat .gmsg-err').last()).toBeVisible();
        });

        // removeItem fuer einen Schluessel stoeren: 'wirft' (Ausnahme) oder 'stumm' (keine Wirkung)
        const stoeren = (page, schluessel, art) => page.addInitScript(([k, a]) => {
            const orig = Storage.prototype.removeItem;
            Storage.prototype.removeItem = function (x) {
                if (x === k) { if (a === 'wirft') throw new DOMException('blockiert', 'SecurityError'); return; }
                return orig.call(this, x);
            };
        }, [schluessel, art]);

        for (const art of ['wirft', 'stumm']) {
            test(`Loeschen: removeItem ${art} -> kein Erfolg gemeldet, sondern Warnung`, async ({ page, netz }) => {
                mock(netz, antwort('ok'));
                await stoeren(page, 'dwc_gemini_key_sitzung', art);
                await ladeMit(page, seite, NEU_GESEHEN[seite]);
                await keySetzen(page);
                await page.locator('#gemini-key-row').evaluate(e => e.style.display = 'block');
                await page.click('#gemini-key-loeschen');
                await expect(page.locator('#gemini-chat .gmsg-err').last()).toContainText('nicht sicher gelöscht');
                await expect(page.locator('#gemini-chat')).not.toContainText('API Key gelöscht');
            });
        }

        test('Migration: scheitert das Entfernen des alten Schluessels, wird gewarnt statt Erfolg gemeldet', async ({ page, netz }) => {
            mock(netz, antwort('ok'));
            await stoeren(page, 'dwc_gemini_key', 'wirft');
            await ladeMit(page, seite, { dwc_gemini_key: FAKE_KEY, ...NEU_GESEHEN[seite] });
            await expect(page.locator('#gemini-chat .gmsg-err').first()).toContainText('noch dauerhaft im Browser');
            await expect(page.locator('#gemini-chat')).not.toContainText('Er wurde dort entfernt');
            // auch das ausdrueckliche Loeschen meldet keinen Erfolg, solange der alte Eintrag bleibt
            await page.locator('#gemini-key-row').evaluate(e => e.style.display = 'block');
            await page.click('#gemini-key-loeschen');
            await expect(page.locator('#gemini-chat .gmsg-err').last()).toContainText('nicht sicher gelöscht');
            expect((await alleSpeicherwerte(page)).local.dwc_gemini_key).toBe(FAKE_KEY);
        });

        test('Sicherung beschaedigter Daten enthaelt keinen API-Schluessel', async ({ page }) => {
            await ladeMit(page, seite, { dwc_notes_v2: `[{"id":1,"text":"${FAKE_KEY}"` });
            const sp = await alleSpeicherwerte(page);
            const sich = Object.entries(sp.local).filter(([k]) => k.startsWith('dwc_notes_v2__sicherung_'));
            expect(sich.length).toBe(1);
            expect(sich[0][1]).not.toContain(FAKE_KEY);
        });

        test('Migration: alter Schluessel in localStorage wird entfernt, alle anderen Daten bleiben', async ({ page, netz }) => {
            mock(netz, antwort('migriert'));
            const notizen = JSON.stringify([{ id: 1, text: 'meine Notiz', date: '1.1.2026', ph: 5.8, ec: 1.2 }]);
            await ladeMit(page, seite, { dwc_gemini_key: FAKE_KEY, dwc_notes_v2: notizen, dwc_vol: '55', dwc_lang: 'en' });
            const sp = await alleSpeicherwerte(page);
            expect(sp.local.dwc_gemini_key).toBeUndefined();
            expect(sp.local.dwc_notes_v2).toBe(notizen);
            expect(sp.local.dwc_vol).toBe('55');
            expect(sp.local.dwc_lang).toBe('en');
            // fuer die laufende Sitzung weiter nutzbar
            await fragen(page);
            await expect(page.locator('#gemini-chat .gmsg-bot').last()).toContainText('migriert');
            expect(netz.gemini.anfragen.at(-1).headers['x-goog-api-key']).toBe(FAKE_KEY);
        });

        for (const [status, muster] of [[400, /schlüssel|key|chiave|clave|chave|clé/i], [403, /schlüssel|key|chiave|clave|chave|clé/i],
                                         [429, /429|limit/i], [500, /500|google|server|serveur|servidor/i]]) {
            test(`API-Fehler ${status} wird verstaendlich gemeldet und gibt den Schluessel nicht preis`, async ({ page, netz }) => {
                mock(netz, route => route.fulfill({ status, contentType: 'application/json',
                    body: JSON.stringify({ error: { code: status, message: `API key ${FAKE_KEY} not valid. <img src=x onerror=window.__xss=1>` } }) }));
                await ladeMit(page, seite);
                await keySetzen(page);
                await fragen(page);
                const err = page.locator('#gemini-chat .gmsg-err').last();
                await expect(err).toBeVisible();
                await expect(err).toContainText(muster);
                expect(await page.locator('#gemini-chat').innerText()).not.toContain(FAKE_KEY);
                expect(await page.evaluate(() => window.__xss)).toBeUndefined();
                await expect(page.locator('#gemini-send-btn')).toBeEnabled();
            });
        }

        test('Netzwerkunterbrechung wird gemeldet, Senden bleibt moeglich', async ({ page, netz }) => {
            mock(netz, route => route.abort('internetdisconnected'));
            await ladeMit(page, seite);
            await keySetzen(page);
            await fragen(page);
            await expect(page.locator('#gemini-chat .gmsg-err').last()).toBeVisible();
            await expect(page.locator('#gemini-chat .gmsg-thinking')).toHaveCount(0);
            await expect(page.locator('#gemini-send-btn')).toBeEnabled();
        });

        test('Zeitueberschreitung: haengende Anfrage wird abgebrochen und gemeldet', async ({ page, netz }) => {
            mock(netz, () => new Promise(() => {}));   // antwortet nie
            await page.clock.install();
            await ladeMit(page, seite);
            await keySetzen(page);
            await fragen(page);
            await page.clock.runFor(80000);   // 15 s Modellliste + 60 s Anfrage
            await expect(page.locator('#gemini-chat .gmsg-err').last()).toBeVisible();
            await expect(page.locator('#gemini-send-btn')).toBeEnabled();
        });

        test('Leere oder kaputte Antwort fuehrt zu einer Meldung statt zu einem Absturz', async ({ page, netz, protokoll }) => {
            mock(netz, route => route.fulfill({ status: 200, contentType: 'application/json', body: '{kaputt' }));
            await ladeMit(page, seite);
            await keySetzen(page);
            await fragen(page);
            await expect(page.locator('#gemini-chat .gmsg-err, #gemini-chat .gmsg-bot').last()).toBeVisible();
            await expect(page.locator('#gemini-chat .gmsg-thinking')).toHaveCount(0);
            expect(protokoll.fehler).toEqual([]);
        });

        test('Ohne KI-Nutzung geht keine Anfrage nach aussen; Statistik ist standardmaessig aus', async ({ page, netz }) => {
            await ladeMit(page, seite);
            await page.fill('#ph_input', '5.9');
            await page.fill('#new-note', 'lokal');
            await page.evaluate(() => addNote());
            await page.reload();
            expect(netz.extern.map(e => e.url)).toEqual([]);
        });

        test('An Gemini gehen nur Frage und die dokumentierten Kontextwerte', async ({ page, netz }) => {
            mock(netz, antwort('ok'));
            await ladeMit(page, seite, { dwc_notes_v2: JSON.stringify([{ id: 1, text: 'GEHEIME-NOTIZ', date: 'x' }]) });
            await keySetzen(page);
            await page.fill('#ph_input', '5.9');
            await fragen(page, 'FRAGE-123');
            await expect(page.locator('#gemini-chat .gmsg-bot').last()).toHaveText('ok');
            const gen = netz.gemini.anfragen.find(a => a.url.includes(':generateContent'));
            const body = JSON.parse(gen.body);
            const text = JSON.stringify(body.contents);
            expect(text).toContain('FRAGE-123');
            expect(text).toContain('5.9');
            expect(text).not.toContain('GEHEIME-NOTIZ');
            expect(gen.url).toMatch(/^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/[a-z0-9.\-]+:generateContent$/);
        });

        test('Manipulierter Modellname aus der Modellliste landet nicht im URL-Pfad', async ({ page, netz }) => {
            netz.gemini.handler = (route, req) => {
                if (req.url().includes(':generateContent')) return antwort('ok')(route);
                return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ models: [
                    { name: 'models/../../evil?x=', supportedGenerationMethods: ['generateContent'] }] }) });
            };
            await ladeMit(page, seite);
            await keySetzen(page);
            await fragen(page);
            for (const a of netz.extern) expect(a.url).toMatch(/^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models(\/[a-z0-9.\-]+:generateContent)?$/);
        });
    });
}
