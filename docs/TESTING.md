# Tests – DWC Grower Edition

Die App selbst braucht nichts außer einem Browser. Die Tests brauchen Node.js (22 oder neuer) und eine Entwicklungsabhängigkeit: `@playwright/test`, fest auf 1.65.2 gesetzt, mit Lockfile.

```bash
npm ci
npx playwright install chromium   # einmalig
npm test                 # alle Node-Tests (Unit, Regression, Daten, Syntax, Secret-Scan)
npm run test:browser     # Playwright: Desktop-Chromium + Pixel-7-Emulation
npm run test:mutation    # Mutationstests (~5 Min.)
npm run check:secrets    # Secret-Scan inkl. ganzer Git-Historie
```

## Was geprüft wird

| Datei | Art | Prüft |
|---|---|---|
| `tests/brands-belege.js` | Daten/Regression | Dosierungen gegen Herstellerangaben (Stichwerte), Grenzen, eingebettete Kopien aktuell |
| `tests/phase-auto.js`, `ernte-countdown.js`, `wasserwechsel-tage.js` | Regression | Phase/Woche aus Daten, Countdown, Wasserwechsel in Kalendertagen |
| `tests/einheit-sicherheit.js` | Unit | Speicher-Wrapper (Fehler, Sperre, Sicherung beschädigter Daten), Schlüssel-Migration, Fehlerklassen, Schwärzen, Modellnamen |
| `tests/daten-struktur.js` | Daten | Struktur von `brands.js`, doppelte Schlüssel, Markup in Texten, Quellenstatus |
| `tests/syntax-pruefung.js` | Syntax/Sicherheit | jeder Skriptblock parsebar; CSP auf allen Seiten; kein `localStorage.clear()`; kein `?key=` |
| `tests/geheimnis-scan.js` | Secret-Scan | Muster echter Zugangsdaten in allen Dateien (`--historie`: in jedem Commit) |
| `tests/browser/*.spec.js` | Browser/Sicherheit | XSS-Nutzlasten, Gemini (gemockt), Speicherfehler, beschädigte Daten, Grenzwerte, Bedienung |
| `tests/mutation/` | Mutation | baut 20 bekannte Fehler in eine Kopie ein und prüft, ob die Tests sie finden |
| `tests/mutation-klassifizierung.js` | Regression | Bewertung des Mutations-Runners (nur echte Testfehlschläge zählen) |

## Regeln für die Tests

- **Isolierte Browser-Kontexte:** Jeder Test startet mit leerem Speicher, echte Browserdaten werden nie benutzt.
- **Keine echten Schlüssel, keine kostenpflichtigen Aufrufe:** Nur der gefälschte Schlüssel `AIzaTEST_…`. Alle Anfragen an Google werden abgefangen und gemockt, alle anderen externen Anfragen abgebrochen.
- **Uhr:** Zeitüberschreitungen werden mit der Playwright-Uhr simuliert, nicht abgewartet.
- **Nichts wird übersprungen:** Kein Test ist deaktiviert, es gibt kein `continue-on-error`.

## Mutationstests

**Was als „gefunden“ zählt:** Eine Mutation gilt nur dann als gefunden, wenn eine Prüfung tatsächlich lief und mit einem echten Testfehlschlag endete:
- **Node-Test:** Exit-Code 1 und eine `FEHLER`- oder `FEHLGESCHLAGEN`-Zeile in der Ausgabe.
- **Playwright:** Laut JSON-Bericht wurde mindestens ein Test ausgeführt und mindestens einer ist fehlgeschlagen, ohne globalen Fehler.

Getrennt ausgewiesen werden und **nie** als gefunden zählen:
- Zeitüberschreitung, Prozesssignal, Startfehler,
- Absturz (ein anderer Exit ohne Testbefund),
- Infrastrukturfehler (Bericht fehlt, Webserver startet nicht),
- nicht ausgeführte Tests (Filter ohne Treffer, nur übersprungene Tests).

Vor den Mutationen läuft jede Prüfung einmal gegen den unveränderten Code (Kontrolllauf). Ist sie dort nicht grün, bricht der Runner ab. Die Regeln selbst prüft `tests/mutation-klassifizierung.js` (34 Fälle, teils mit echten Kindprozessen).

| ID | Eingebauter Fehler | Gefunden von |
|---|---|---|
| M01 | Tagebuch per `innerHTML` | Browser: Stored XSS |
| M02 | KI-Antwort nicht maskiert | Browser: KI-Antwort |
| M03 | Schlüssel als `?key=` | Browser: nie in der URL |
| M04 | Schlüssel dauerhaft in `localStorage` | Browser |
| M05 | Speicherfehler als Erfolg gemeldet | Unit |
| M06 | Beschädigte Daten ohne Sicherung | Unit |
| M07 | Volumenprüfung entfernt | Browser |
| M08 | Prüfung geladener Tagebuchdaten entfernt | Browser (seit Dez. 2026 mit Zählung der angezeigten Einträge) |
| M09 | Gespeicherte Sprache überschrieben | Browser |
| M10 | Referenzdosis verfälscht | `brands-belege.js` |
| M11 | Wochenberechnung um eins verschoben | `phase-auto.js` |
| M12 | Doppelter Schlüssel in den Daten | `daten-struktur.js` |
| M13 | Anzeige nach dem Speichern nicht aktualisiert | Browser |
| M14 | Zeitlimit entfernt | Browser |
| M15 | CSP entfernt | `syntax-pruefung.js` |
| M16 | `localStorage.clear()` | `syntax-pruefung.js` |
| M17 | Echter Schlüssel im Code | `geheimnis-scan.js` |
| M18 | Modellnamen-Filter der Liste entfernt | **wirkungsgleich** (siehe unten) |
| M19 | Löschen meldet ungeprüften Erfolg (`removeItem` nicht verifiziert) | Unit |
| M20 | Sicherung beschädigter Daten behält API-Schlüssel | Unit |

Ergebnis vom 4.12.2026 (zweiter Durchgang mit verschärftem Runner): **19 von 20 gefunden, 1 wirkungsgleich, 0 überlebt, 0 nicht auswertbar.** M08 hatte im ersten Lauf überlebt. Der Test wurde verschärft und findet ihn jetzt.

**Warum M18 wirkungsgleich ist:** `askGemini()` prüft den Modellnamen ein zweites Mal, bevor er in die URL kommt. Ein ungültiger Name führt zum Standardmodell. Der Filter in `detectGeminiModel()` ist eine zusätzliche Schicht. Ohne ihn bleibt das beobachtbare Verhalten gleich, deshalb kann kein Test ihn allein erkennen. `MODELL_NAME` selbst prüft der Unit-Test.

## Datenqualität

`npm run check:daten` zählt den Quellenstatus der 140 Produkte in `brands.js`:

| Status | Anzahl | Bedeutung |
|---|---|---|
| belegt | 121 | Herstellerquelle genannt und abgeglichen |
| eingestellt | 2 | Produkt vom Hersteller eingestellt |
| ungeeignet | 17 | laut Hersteller nicht für DWC (sichtbar, aber gesperrt) |
| fraglich / ungeprüft | 0 / 0 | |

„Belegt“ heißt: Herstellerangabe. Eine wissenschaftliche Validierung ist das nicht. Strukturell gültige Daten sind damit nicht automatisch fachlich richtig, denn die Belegtests prüfen nur Stichwerte.

## Getestete Umgebungen

- Chromium (Playwright 1.65.2): Desktop und Pixel-7-Emulation.
- Lokal unter macOS sowie als Datei (`file://`).
- **Nicht getestet:** Safari/WebKit, Firefox und echte Mobilgeräte.

## GitHub Actions

`.github/workflows/ci.yml` läuft bei jedem Push und Pull Request:
- Syntax, Daten, Secret-Scan mit Historie, Node-Tests und Browser-Tests, danach die Mutationstests.
- Rechte: nur `contents: read`.
- Die Actions sind per Commit-SHA gepinnt.

Hinweis: Die Ergebnisse oben stammen aus lokalen Läufen. Ein Lauf auf GitHub steht aus, bis der Branch gepusht ist.

## GitHub Pages

`tests/`, `docs/`, `package.json` und `.github/` liegen im Repo und werden damit von GitHub Pages mit ausgeliefert. Sie enthalten keine Geheimnisse (Secret-Scan) und werden von der App nicht geladen.
