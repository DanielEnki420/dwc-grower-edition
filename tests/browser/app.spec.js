// Laden, Konsolenfehler, Rechner, Darstellung (Desktop und Mobil laufen als
// eigene Playwright-Projekte, siehe playwright.config.js).
const { test, expect, SEITEN, ladeMit } = require('./helpers');

for (const seite of [...SEITEN, 'nutrients_library.html']) {
    test(`${seite}: laedt ohne JavaScript-Fehler und ohne externe Anfragen`, async ({ page, netz, protokoll }) => {
        await ladeMit(page, seite);
        await page.waitForTimeout(800);   // Neuigkeiten-Dialog erscheint nach 500 ms
        expect(protokoll.fehler).toEqual([]);
        expect(protokoll.konsole.filter(m => m.typ === 'error').map(m => m.text)).toEqual([]);
        expect(netz.extern.map(e => e.url)).toEqual([]);
    });

    test(`${seite}: kein waagrechtes Scrollen der Seite`, async ({ page }) => {
        await ladeMit(page, seite, { dwc_neu_gesehen: '1.8' });
        const breite = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
        expect(breite[0]).toBeLessThanOrEqual(breite[1] + 1);
    });
}

for (const seite of SEITEN) {
    test(`${seite}: Rechner zeigt Mengen passend zu Volumen und speichert sie`, async ({ page }) => {
        await ladeMit(page, seite, { dwc_phase_auto: '0' });
        await page.selectOption('#brand-select', 'hesi');
        await page.selectOption('#phase', 'wuchs');
        if (await page.locator('select#week').count()) await page.selectOption('#week', '2'); else await page.fill('#week', '2');   // v1.6: Zahlenfeld
        await page.fill('#vol', '10');
        const werte10 = await page.locator('#results .res-val').allTextContents();
        await page.fill('#vol', '20');
        const werte20 = await page.locator('#results .res-val').allTextContents();
        expect(werte10.length).toBeGreaterThan(0);
        const zahl = s => parseFloat(s);
        werte10.forEach((w, i) => { if (/ml|g$/.test(w)) expect(zahl(werte20[i])).toBeCloseTo(zahl(w) * 2, 1); });
        for (const w of werte20) expect(w).not.toMatch(/NaN|Infinity|undefined/);
    });

    test(`${seite}: ungueltige Eingaben (leer, negativ, riesig) erzeugen kein NaN/Infinity`, async ({ page }) => {
        await ladeMit(page, seite);
        for (const v of ['', '-10', '1e308', '0']) {
            await page.fill('#vol', v);
            const t = await page.locator('#results').innerText();
            expect(t).not.toMatch(/NaN|Infinity|undefined/);
        }
        for (const id of ['#ph_input', '#ec_input', '#temp_input', '#orp_input']) await page.fill(id, '-3');
        expect(await page.locator('#status_advice').innerText()).not.toMatch(/NaN|undefined/);
    });
}

test('nutrients_library.html: gesperrter Speicher und manipulierte Einstellungen legen die Seite nicht lahm', async ({ page, protokoll }) => {
    await page.addInitScript(() => {
        Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new DOMException('denied', 'SecurityError'); } });
    });
    await page.goto('/nutrients_library.html');
    await expect(page.locator('#mainContent table')).toBeVisible();
    await expect(page.locator('#speicher-meldung')).toBeVisible();
    expect(protokoll.fehler).toEqual([]);
});

test('nutrients_library.html: ungueltige Sprache/Volumen aus dem Speicher werden verworfen', async ({ page, protokoll }) => {
    await ladeMit(page, 'nutrients_library.html', { 'nl-lang': 'xx<img src=x onerror=window.__xss=1>', 'nl-volume': '1e308', 'nl-week': '-4' });
    await expect(page.locator('#mainContent table')).toBeVisible();
    expect(await page.locator('#mainContent').innerText()).not.toMatch(/NaN|Infinity|undefined/);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    expect(protokoll.fehler).toEqual([]);
});
