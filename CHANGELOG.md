# Changelog – DWC Grower Edition

Ältere Versionen (bis v1.8) sind in der Git-Historie beschrieben.

## [Unveröffentlicht] – Qualitäts- und Sicherheitshärtung (Dez. 2026)

Branch `fix/quality-security-hardening`. Keine neuen Funktionen, **keine geänderten Dosierungen oder fachlichen Empfehlungen**.

### Nachbesserung nach unabhängiger Gegenprüfung
- **Löschen und Migration des Schlüssels:** Fehler werden nicht mehr verschluckt. „Gelöscht“ erscheint nur, wenn der Schlüssel nachweislich aus `sessionStorage` und dem dauerhaften Speicher entfernt ist. Sonst kommt eine Warnung mit dem Hinweis, die Website-Daten zu löschen. Eine gescheiterte Migration wird gemeldet statt als Erfolg angezeigt.
- **Sicherungskopien** beschädigter Daten enthalten keinen API-Schlüssel mehr. `AIza…`-Schlüssel werden geschwärzt.
- **Mutations-Runner:** Nur echte Testfehlschläge zählen als „gefunden“. Zeitüberschreitung, Signal, Startfehler, Absturz, Infrastrukturfehler und nicht ausgeführte Tests werden getrennt ausgewiesen, und vor den Mutationen läuft ein Kontrolllauf. Dazu kommen Regressionstests für den Runner und für fehlschlagende `removeItem`-Aufrufe.

### Sicherheit
- **Stored XSS behoben:** Tagebuch-Einträge, Ergebnisse und Messwerte wurden per `innerHTML` eingefügt. Ein manipulierter Eintrag im Speicher konnte so Code ausführen. Jetzt werden sie als DOM-Knoten mit `textContent` aufgebaut. Gelöscht wird über eine Closure statt über eine ID im `onclick`-Attribut.
- **KI-Antworten** gelten als nicht vertrauenswürdig. Sie werden vollständig maskiert, danach wird nur minimales Markdown (fett, Zeilenumbruch) angewendet.
- **Gemini-Schlüssel:**
  - Nur noch in `sessionStorage` (Fallback: Arbeitsspeicher), nicht mehr dauerhaft in `localStorage`.
  - Nur im Header `x-goog-api-key`, nicht mehr als `?key=` in der URL.
  - Neuer Knopf „Schlüssel löschen“.
  - Ein alter Schlüssel in `localStorage` wird einmalig in die Sitzung übernommen. Danach wird **nur dieser eine Eintrag** entfernt.
  - In Fehlermeldungen wird der Schlüssel geschwärzt.
- **Gemini-Anfragen:**
  - Zeitlimit von 60 s (Modellliste 15 s).
  - Verständliche Meldungen für ungültigen Schlüssel (400/401/403), Rate-Limit (429), Serverfehler (5xx), Zeitüberschreitung, Netzwerkfehler und kaputte Antworten.
  - Modellnamen aus der API werden geprüft, bevor sie in die URL kommen.
- **Content-Security-Policy** auf allen drei Seiten, dazu `referrer: no-referrer` und `rel="noopener noreferrer"` auf externen Links. Die Bibliothek erlaubt gar keine Verbindungen (`connect-src 'none'`), die v1.6-Variante keine Statistik-Domain.

### Datenschutz und Datenverlust
- Der Speicher wird nie komplett geleert (`localStorage.clear()` gibt es nicht).
- **Beschädigte Daten** (kein JSON oder falsche Form) werden einmal unter `<schlüssel>__sicherung_<Zeit>` gesichert, nicht überschrieben, und es erscheint eine Meldung mit Kopierknopf. Scheitert die Sicherung, wird der Eintrag schreibgeschützt.
- **Speicherfehler** (voll oder gesperrt) werden sichtbar gemeldet. Es gibt keine Erfolgsmeldung bei Fehlschlag. Die Tagebuch-Eingabe bleibt stehen, wenn das Speichern scheitert.
- Ein gesperrter Speicher (z. B. strenge Privatsphäre-Einstellungen) legt den Rechner nicht mehr lahm.
- Geladene Werte werden geprüft: Sprache, Wechselintervall, Datum, Phase, Woche, Volumen. Unbekannte Felder bleiben erhalten.

### Korrektheit
- Volumen ist begrenzt (1–10 000 L). `1e308` ergab vorher „Infinity ml“, jetzt gibt es einen sichtbaren Hinweis statt NaN oder Infinity.
- v1.6-Variante: Eine ungültige gespeicherte Phase ließ die Ergebnisse leer.
- `gemini_thinking` zeigte ein wörtliches `<span>`.
- Bibliothek: unbekannte Sprache fällt auf Deutsch zurück, Volumen wird geprüft.

### Spürbare Verhaltensänderung
- Der Gemini-Schlüssel muss **nach einem Browser-Neustart neu eingegeben** werden. Das ist gewollt: Ein dauerhaft gespeicherter Klartext-Schlüssel ist auf derselben GitHub-Pages-Domain für jede Seite lesbar.

### Tests und Werkzeuge (neu, nur Entwicklung)
- Playwright-Browsertests (Chromium Desktop und Pixel-7-Emulation) mit isolierten Kontexten, gefälschten Schlüsseln und gemockter Gemini-API.
- Unit-Tests für Speicher und Schlüssel, Strukturprüfung der Daten, Secret-Scan inklusive Git-Historie, Syntax- und Sicherheitsregeln, Mutationstests.
- GitHub-Actions-Workflow mit Lese-Rechten und per SHA gepinnten Actions.
- Details: [docs/TESTING.md](docs/TESTING.md).
