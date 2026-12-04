# Sicherheit / Security

## Sicherheitslücken melden

Bitte **kein öffentliches Issue** für Sicherheitslücken. Nutze auf GitHub „Report a vulnerability“ (Security → Advisories) oder schreib an [github.com/DanielEnki420](https://github.com/DanielEnki420).

Please report vulnerabilities privately via GitHub's "Report a vulnerability", not in a public issue.

## Wie die App aufgebaut ist

- Reine HTML-Dateien ohne Server. Die Seiten laufen im Browser, die Daten liegen im `localStorage` des Browsers.
- Alle drei Seiten haben eine Content-Security-Policy. Erlaubte Verbindungen:

  | Seite | Erlaubte Verbindungen |
  |---|---|
  | `index.html` | Gemini API, Statistik-Server (nur nach Opt-in) |
  | `dwc_grower_edition.html` | nur Gemini API |
  | `nutrients_library.html` | keine |

- Gespeicherte Daten und KI-Antworten werden als Text eingefügt, nie als HTML.

## Gemini-Schlüssel (Bring Your Own Key) – was die App kann und was nicht

**Was sie tut:**
- Sie speichert den Schlüssel nur für die laufende Browser-Sitzung (`sessionStorage`), nie dauerhaft.
- Sie schickt ihn nur im Header `x-goog-api-key` an `generativelanguage.googleapis.com`, nie in der URL. Er steht nicht im Tagebuch oder in anderen gespeicherten Daten (eine Exportfunktion gibt es nicht).
- Fehlermeldungen schwärzen ihn.
- „Schlüssel löschen“ entfernt ihn sofort und prüft danach, dass er wirklich weg ist. Gelingt das nicht (z. B. gesperrter Speicher), warnt die App, statt Erfolg zu melden.
- Sicherungskopien beschädigter Daten werden ohne API-Schlüssel abgelegt.
- Ein Schlüssel aus einer älteren Version (`dwc_gemini_key` in `localStorage`) wird einmal in die Sitzung übernommen und dann aus `localStorage` entfernt. Andere Daten werden dabei nicht angefasst.

**Was sie nicht kann:**
- Ein Schlüssel, den der Browser selbst benutzt, lässt sich **nicht vollständig geheim halten**. Lesen können ihn:
  - jeder mit Zugriff auf den Browser oder seine Entwicklerwerkzeuge,
  - Browser-Erweiterungen,
  - Schadcode, der auf derselben Herkunft läuft.
- Alle Projekte unter `danielenki420.github.io` teilen sich **eine Herkunft (Origin)** und damit `localStorage` und `sessionStorage`. Eine XSS-Lücke in irgendeinem dieser Projekte könnte den Sitzungsschlüssel lesen. Deshalb wird er nicht dauerhaft gespeichert.
- Empfehlung: einen eigenen Schlüssel in Google AI Studio anlegen, ihn nach Möglichkeit einschränken (API-Beschränkung, Kontingent) und bei Verdacht sofort widerrufen.

## Was an Google geht

Nur wenn du den KI-Assistenten nutzt, sendet der Browser direkt an Google:
- deine Frage,
- die Fragen und Antworten dieser Sitzung (nur im Arbeitsspeicher, nach dem Neuladen weg),
- sobald pH oder EC eingetragen ist: pH, EC, Wassertemperatur, ORP, Phase, Woche und die gewählte Düngermarke.

Das Tagebuch wird **nicht** gesendet. Das prüft ein Browsertest.

## Bekannte Grenzen

- `'unsafe-inline'` ist in der CSP nötig, weil die Seiten Inline-Skripte und `onclick`-Attribute nutzen. Die CSP begrenzt vor allem, wohin Daten gehen können.
- Das optionale Statistik-Skript (`analytics.oli-vera.eu`, eigener Server) wird ohne Subresource Integrity geladen. Ausschalten verhindert weitere Ereignisse, entlädt ein bereits geladenes Skript aber erst beim Neuladen.
- Die Düngerdaten (`brands.js`) werden in der Bibliothek teilweise per `innerHTML` dargestellt. Es sind Repo-Daten, keine Nutzereingaben, und ein Test verbietet Markup darin.
- Getestet wurde nur mit Chromium (Desktop und Pixel-7-Emulation), nicht mit Safari oder Firefox.
