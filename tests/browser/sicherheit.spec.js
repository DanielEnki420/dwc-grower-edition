// Sicherheits-Regressionstests: XSS / HTML-Injection.
// Geprueft wird der tatsaechliche Zustand: ob eingeschleuster Code lief
// (window.__xss), ob Markup entstanden ist und ob der Text unveraendert
// sichtbar bleibt - nicht bloss, ob ein Element existiert.
const { test, expect, SEITEN, ladeMit, FAKE_KEY, alleSpeicherwerte, NEU_GESEHEN } = require('./helpers');

const NUTZLAST = [
    '<img src=x onerror="window.__xss=(window.__xss||0)+1">',
    '<svg onload="window.__xss=(window.__xss||0)+1"></svg>',
    '"><script>window.__xss=(window.__xss||0)+1</script>',
    '<a href="javascript:window.__xss=1" id="boese">klick</a>',
];
const NORMAL = 'Wurzeln weiß 🌱 <3 & pH > 6 "ok" – Ünïcödé\nzweite Zeile';

async function keinXss(page) {
    await page.waitForTimeout(150);   // onerror/onload laufen asynchron
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
}

for (const seite of SEITEN) {
    test.describe(seite, () => {
        test('Tagebuch: Eingabe wird als Text gespeichert und angezeigt (kein Stored XSS)', async ({ page, netz }) => {
            await ladeMit(page, seite);
            for (const p of NUTZLAST) {
                await page.fill('#new-note', p);
                await page.evaluate(() => addNote());
            }
            await keinXss(page);
            const liste = page.locator('#notes-list');
            for (const p of NUTZLAST) await expect(liste).toContainText(p);
            expect(await liste.locator('img, svg, script, a#boese').count()).toBe(0);
            // nach dem Neuladen genauso
            await page.reload();
            await keinXss(page);
            for (const p of NUTZLAST) await expect(page.locator('#notes-list')).toContainText(p);
            expect(await page.locator('#notes-list img, #notes-list svg, #notes-list script').count()).toBe(0);
        });

        test('Tagebuch: Sonderzeichen, Unicode und Zeilenumbrueche bleiben erhalten', async ({ page }) => {
            await ladeMit(page, seite);
            await page.fill('#new-note', NORMAL);
            await page.evaluate(() => addNote());
            const text = await page.locator('#notes-list .note-text').first().evaluate(e => e.innerText);
            expect(text).toBe(NORMAL);
            const gespeichert = await page.evaluate(() => JSON.parse(localStorage.getItem('dwc_notes_v2'))[0].text);
            expect(gespeichert).toBe(NORMAL);
        });

        test('Tagebuch: manipulierte gespeicherte Eintraege (Text, Datum, ID, Messwerte) fuehren keinen Code aus', async ({ page }) => {
            const boese = [
                { id: '1);window.__xss=1;//', text: 'id-Angriff', date: '1.1.2026' },
                { id: 2, text: NUTZLAST[0], date: NUTZLAST[1], ph: '<img src=x onerror="window.__xss=1">', ec: '"><svg onload=window.__xss=1>' },
                { id: 3, text: 42, date: null },
                'kein Objekt',
                null,
            ];
            await ladeMit(page, seite, { dwc_notes_v2: JSON.stringify(boese), ...NEU_GESEHEN[seite] });
            await keinXss(page);
            expect(await page.locator('#notes-list img, #notes-list svg, #notes-list script').count()).toBe(0);
            await expect(page.locator('#notes-list')).toContainText('id-Angriff');
            // Unbrauchbare Eintraege (kein Objekt, null) werden ausgeblendet,
            // das Original vorher einmal gesichert.
            await expect(page.locator('#notes-list .note-item')).toHaveCount(3);
            const sp = await alleSpeicherwerte(page);
            expect(Object.keys(sp.local).filter(k => k.startsWith('dwc_notes_v2__sicherung_')).length).toBe(1);
            // Loeschen ueber die Schaltflaeche darf keinen Code aus der ID ausfuehren
            await page.locator('#notes-list .note-item', { hasText: 'id-Angriff' }).locator('.note-delete').click();
            await keinXss(page);
        });

        test('KI-Antwort wird als nicht vertrauenswuerdiger Text behandelt', async ({ page, netz }) => {
            netz.gemini.handler = (route, req) => {
                if (req.url().includes(':generateContent')) return route.fulfill({ status: 200, contentType: 'application/json',
                    body: JSON.stringify({ candidates: [{ content: { parts: [{ text: '**fett** ' + NUTZLAST.join(' ') }] } }] }) });
                return route.fulfill({ status: 200, contentType: 'application/json',
                    body: JSON.stringify({ models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }] }) });
            };
            await ladeMit(page, seite);
            await page.evaluate(k => { document.getElementById('gemini-api-key').value = k; saveGeminiKey(); }, FAKE_KEY);
            await page.fill('#gemini-input', 'Frage <img src=x onerror="window.__xss=1">');
            await page.evaluate(() => askGemini());
            await expect(page.locator('#gemini-chat .gmsg-bot').last()).toContainText(NUTZLAST[0]);
            await keinXss(page);
            expect(await page.locator('#gemini-chat img, #gemini-chat svg, #gemini-chat script, #gemini-chat a').count()).toBe(0);
            // vorgesehene Formatierung bleibt: **fett** wird <b>
            expect(await page.locator('#gemini-chat .gmsg-bot b').last().textContent()).toBe('fett');
        });

        test('URL-Parameter und Fragment werden nicht in die Seite uebernommen (Reflected/DOM XSS)', async ({ page }) => {
            const p = encodeURIComponent('<img src=x onerror="window.__xss=1">');
            await page.goto(`/${seite}?q=${p}&lang=${p}&key=${p}#${p}`);
            await keinXss(page);
            expect(await page.locator('body img[src="x"]').count()).toBe(0);
        });

        test('Manipulierte Einstellungen im Speicher (Sprache, Marke, Wasser) werden verworfen', async ({ page, protokoll }) => {
            await ladeMit(page, seite, {
                dwc_lang: '<img src=x onerror=window.__xss=1>',
                dwc_brand: '__proto__',
                dwc_phase: '<svg onload=window.__xss=1>',
                dwc_week: '1e9',
                dwc_vol: '-5',
                dwc_water: JSON.stringify({ interval: '<img src=x onerror=window.__xss=1>', lastChange: 'kein Datum' }),
            });
            await keinXss(page);
            expect(protokoll.fehler).toEqual([]);
            await expect(page.locator('#results .res-item').first()).toBeVisible();
        });
    });
}
