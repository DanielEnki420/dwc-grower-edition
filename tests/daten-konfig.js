// Konfiguration fuer tests/daten-struktur.js (DWC Grower Edition).
const STATUS = ['belegt', 'fraglich', 'eingestellt', 'ungeeignet', 'ungeprueft'];

module.exports = {
    titel: 'Datenstruktur brands.js (DWC Grower Edition)',
    quellen: [{ datei: 'brands.js', anfang: 'const MARKEN = ', ende: '\n// ── Adapter' }],
    pruefen(daten, f) {
        const M = daten['brands.js'];
        if (!M) return [];
        const zaehler = Object.fromEntries(STATUS.map(s => [s, 0]));
        let produkte = 0, ohneDatum = 0;
        for (const [mk, m] of Object.entries(M)) {
            if (typeof m.name !== 'string' || !m.name.trim()) f(`${mk}: name fehlt`);
            if (!m.produkte || typeof m.produkte !== 'object') { f(`${mk}: produkte fehlt`); continue; }
            const namen = new Set();
            for (const [pk, p] of Object.entries(m.produkte)) {
                produkte++;
                const wo = `${mk}/${pk}`;
                if (typeof p.name !== 'string' || !p.name.trim()) f(`${wo}: name fehlt`);
                else if (namen.has(p.name)) f(`${wo}: Produktname "${p.name}" doppelt in ${mk}`);
                else namen.add(p.name);
                const q = p.quelle || {};
                if (!STATUS.includes(q.status)) f(`${wo}: quelle.status "${q.status}" unbekannt`);
                else zaehler[q.status]++;
                if (q.status === 'belegt' && !(typeof q.beleg === 'string' && q.beleg.trim())) f(`${wo}: "belegt" ohne Beleg`);
                if (q.geprueft !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(q.geprueft)) f(`${wo}: quelle.geprueft "${q.geprueft}" kein Datum`);
                if (!q.geprueft) ohneDatum++;
            }
        }
        return [
            `${Object.keys(M).length} Marken, ${produkte} Produkte`,
            `Quellenstatus: ` + STATUS.map(s => `${s} ${zaehler[s]}`).join(', '),
            `ohne Pruefdatum (quelle.geprueft): ${ohneDatum}`,
            `"belegt" = Herstellerquelle genannt und abgeglichen; keine wissenschaftliche Validierung.`,
        ];
    },
};
