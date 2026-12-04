// Persistenz: Speicherfehler, beschaedigte Daten, Wiederherstellung nach Reload.
// Alles in isolierten Kontexten mit synthetischen Daten.
const { test, expect, SEITEN, ladeMit, alleSpeicherwerte, NEU_GESEHEN } = require('./helpers');

const VOLL = () => {
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
        if (this === window.localStorage && !String(k).startsWith('__')) throw new DOMException('Quota exceeded', 'QuotaExceededError');
        return orig.call(this, k, v);
    };
};
const GESPERRT = () => {
    Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new DOMException('denied', 'SecurityError'); } });
};

for (const seite of SEITEN) {
    test.describe(seite, () => {
        test('Notiz und Einstellungen ueberstehen einen Reload', async ({ page }) => {
            await ladeMit(page, seite);
            await page.fill('#new-note', 'Reload-Test');
            await page.evaluate(() => addNote());
            await page.fill('#vol', '33');
            await page.selectOption('#water-interval', { index: 1 });
            const intervall = await page.inputValue('#water-interval');
            await page.reload();
            await expect(page.locator('#notes-list')).toContainText('Reload-Test');
            expect(await page.inputValue('#vol')).toBe('33');
            expect(await page.inputValue('#water-interval')).toBe(intervall);
        });

        test('Speicher voll: sichtbare Meldung, Eingabe bleibt erhalten, keine Erfolgsanzeige', async ({ page, protokoll }) => {
            await page.addInitScript(VOLL);
            await page.goto('/' + seite);
            await page.fill('#new-note', 'darf nicht verloren gehen');
            await page.evaluate(() => addNote());
            await expect(page.locator('#speicher-meldung')).toBeVisible();
            expect(await page.inputValue('#new-note')).toBe('darf nicht verloren gehen');
            expect(protokoll.fehler).toEqual([]);
        });

        test('Speicher gesperrt: Rechner funktioniert trotzdem, Hinweis sichtbar', async ({ page, protokoll }) => {
            await page.addInitScript(GESPERRT);
            await page.goto('/' + seite);
            await page.fill('#vol', '20');
            await expect(page.locator('#results .res-item').first()).toBeVisible();
            await expect(page.locator('#speicher-meldung')).toBeVisible();
            expect(protokoll.fehler).toEqual([]);
        });

        for (const [schluessel, roh] of [['dwc_notes_v2', '[{"id":1,"text":"halb'], ['dwc_notes_v2', '{"kein":"array"}'], ['dwc_water', '{kaputt']]) {
            test(`Beschaedigte Daten (${schluessel}: ${roh}) werden gesichert statt ueberschrieben`, async ({ page, protokoll }) => {
                await ladeMit(page, seite, { [schluessel]: roh });
                await expect(page.locator('#speicher-meldung')).toBeVisible();
                // Nutzer arbeitet weiter: neue Notiz und Wasserwechsel
                await page.fill('#new-note', 'neu');
                await page.evaluate(() => addNote());
                await page.evaluate(() => saveWaterSettings());
                const sp = await alleSpeicherwerte(page);
                const sicherungen = Object.entries(sp.local).filter(([k]) => k.startsWith(schluessel + '__sicherung_'));
                expect(sicherungen.length).toBe(1);
                expect(sicherungen[0][1]).toBe(roh);
                // nochmal laden: keine zweite Sicherung mit gleichem Inhalt
                await page.reload();
                const sp2 = await alleSpeicherwerte(page);
                expect(Object.keys(sp2.local).filter(k => k.startsWith(schluessel + '__sicherung_')).length).toBe(1);
                expect(protokoll.fehler).toEqual([]);
            });
        }

        test('Fehlende Felder und alte Notizformate werden gelesen, nicht verworfen', async ({ page }) => {
            const alt = JSON.stringify([{ id: 5, text: 'alt ohne Datum' }, { id: 6, text: 'mit Werten', date: '2.2.2026', ph: 6, ec: 1.1 }]);
            await ladeMit(page, seite, { dwc_notes_v2: alt });
            await expect(page.locator('#notes-list')).toContainText('alt ohne Datum');
            await expect(page.locator('#notes-list')).toContainText('mit Werten');
            const sp = await alleSpeicherwerte(page);
            expect(sp.local.dwc_notes_v2).toBe(alt);   // Laden schreibt nichts um
            await expect(page.locator('#speicher-meldung')).toBeHidden();
        });

        test('Loeschen einer Notiz entfernt genau diese', async ({ page }) => {
            await ladeMit(page, seite, { dwc_notes_v2: JSON.stringify([{ id: 1, text: 'A', date: 'x' }, { id: 2, text: 'B', date: 'y' }]), ...NEU_GESEHEN[seite] });
            await page.locator('#notes-list .note-item', { hasText: 'A' }).locator('.note-delete').click();
            const n = await page.evaluate(() => JSON.parse(localStorage.getItem('dwc_notes_v2')).map(x => x.text));
            expect(n).toEqual(['B']);
        });

        test('Kein pauschales localStorage.clear(): fremde Schluessel derselben Origin bleiben', async ({ page }) => {
            await ladeMit(page, seite, { 'scge-state': '{"fremd":true}', 'anderes-projekt': 'x', dwc_gemini_key: 'AIzaTEST_alt' });
            const sp = await alleSpeicherwerte(page);
            expect(sp.local['scge-state']).toBe('{"fremd":true}');
            expect(sp.local['anderes-projekt']).toBe('x');
        });
    });
}
