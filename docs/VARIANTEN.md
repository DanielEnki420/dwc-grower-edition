# HTML-Varianten der DWC Grower Edition (Stand 4.12.2026)

Alle drei Seiten bleiben erhalten. Entfernt wurde keine.

| Datei | Funktionsumfang | Datenbestand | Sicherheitsstand | Abweichungen |
|---|---|---|---|---|
| `index.html` (v1.8, Hauptversion) | Rechner, Phase/Woche automatisch aus Grow-Daten, Ernte-Countdown nach Sorten-Blütedauer, Tagebuch, EC-Nachfüllrechner, Gemini-Assistent, optionale Statistik, 6 Sprachen | `brands.js` eingebettet (geprüft mit `tools/brands-einbetten.js --pruefen`) | CSP (Gemini und Statistik-Server), DOM statt `innerHTML` für Nutzer- und KI-Daten, Schlüssel nur in der Sitzung und im Header, Speicher-Wrapper mit Sicherung | Referenzversion |
| `dwc_grower_edition.html` (v1.6, ältere Fassung) | Rechner mit manueller Phase und Woche (Zahlenfeld), Tagebuch, EC-Nachfüllrechner, Gemini-Assistent, 6 Sprachen; **keine** automatische Phase/Woche, **keine** Statistik | `brands.js` eingebettet, aktuell | gleiche Härtung wie `index.html`; CSP ohne Statistik-Domain; geladene Phase, Woche und Volumen werden geprüft | Funktionsstand v1.6 (Hinweis „Neu in Version 1.6“), Kopfzeile zeigt „v1.7.1“. Fachlich wurde nichts nachgezogen. |
| `nutrients_library.html` | Nährstoff-Bibliothek: 14 Marken, Wochenpläne, Volumen-Rechner, 6 Sprachen | `brands.js` eingebettet, aktuell | CSP mit `connect-src 'none'` (keinerlei Netzwerkzugriffe); Speicherzugriffe mit Fehlerhinweis; Sprache und Volumen geprüft | stellt Repo-Daten teils per `innerHTML` dar. Abgesichert durch die Markup-Prüfung in `tests/daten-struktur.js`. |

Gemeinsame Basis: Alle drei Seiten betten dieselbe `brands.js` ein. `tests/brands-belege.js` bricht ab, sobald eine Seite veraltet ist.

Offene Frage an den Maintainer: ob `dwc_grower_edition.html` weiter gepflegt oder als Archiv gekennzeichnet werden soll. Diese Härtung ändert daran nichts.
