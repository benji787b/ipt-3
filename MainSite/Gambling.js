(() => {
    const api = "https://api.coinpaprika.com/v1"; // Free-Plan: kein API-Key nötig
    const CACHE_KEY = "home_charts_v1";
    const CACHE_MS = 5 * 60 * 1000; // 5 Min. -> spart Calls (Free-Plan: 20'000/Monat)
    const GREEN = "#4ade80", RED = "#ef4444";
    const chf = new Intl.NumberFormat("de-CH", { style: "currency", currency: "CHF" });

    // Demo-Daten, falls die API nicht erreichbar ist
    const DEMO = {
        "btc-bitcoin":       { price: 63800, change: 0,  series: [60000, 61500, 60800, 63000, 62500, 64000, 63800] },
        "eth-ethereum":      { price: 3420,  change: 0,  series: [3200, 3150, 3300, 3280, 3400, 3350, 3420] },
        "bnb-binance-coin":  { price: 600,   change: 0,  series: [580, 560, 590, 570, 595, 585, 600] }
    };

    const boxes = [...document.querySelectorAll(".kurs-box[data-coin]")];
    const status = document.getElementById("kursStatus");

    async function getJson(url) {
        const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
    }

    // 7 Tage Verlauf (Historie gibt es im Free-Plan nur in USD/BTC)
    async function history(id) {
        const iso = new Date(Date.now() - 7 * 864e5).toISOString().replace(/\.\d+Z$/, "Z");
        let error = new Error("Keine Chartdaten");
        for (const interval of ["6h", "1d"]) {
            try {
                const start = interval === "1d" ? iso.slice(0, 10) : iso;
                const data = await getJson(`${api}/tickers/${id}/historical?start=${start}&interval=${interval}&limit=400&quote=usd`);
                const s = data
                    .map(t => ({ t: Date.parse(t.timestamp), p: t.price }))
                    .filter(d => Number.isFinite(d.t) && Number.isFinite(d.p) && d.p > 0)
                    .sort((a, b) => a.t - b.t);
                if (s.length >= 2) return s;
            } catch (e) { error = e; }
        }
        throw error;
    }

    async function loadCoin(id) {
        const [ticker, hist] = await Promise.all([getJson(`${api}/tickers/${id}?quotes=CHF`), history(id)]);
        const q = ticker.quotes.CHF;
        const factor = q.price / hist[hist.length - 1].p; // USD-Verlauf auf aktuellen CHF-Preis skalieren
        return { price: q.price, change: q.percent_change_24h, series: hist.map(d => d.p * factor) };
    }

    function render(box, d) {
        const s = d.series, n = s.length, W = 200, H = 100, P = 6;
        const lo = Math.min(...s), hi = Math.max(...s);
        const x = i => P + i * (W - 2 * P) / (n - 1);
        const y = v => H - P - (v - lo) / (hi - lo || 1) * (H - 2 * P);
        const up = s[n - 1] >= s[0];
        const col = up ? GREEN : RED;
        const pts = s.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
        const gid = "g-" + box.dataset.coin;

        box.querySelector(".kurs-chart").innerHTML =
            `<defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">` +
            `<stop offset="0" stop-color="${col}" stop-opacity=".35"/><stop offset="1" stop-color="${col}" stop-opacity="0"/>` +
            `</linearGradient></defs>` +
            `<polygon points="${x(0).toFixed(1)},${H} ${pts} ${x(n - 1).toFixed(1)},${H}" fill="url(#${gid})" stroke="none"/>` +
            `<polyline class="${up ? "up" : "down"}" points="${pts}"/>`;

        box.querySelector("[data-price]").textContent = chf.format(d.price);
        const c = box.querySelector("[data-change]");
        if (Number.isFinite(d.change) && d.change !== 0) {
            c.textContent = `${d.change >= 0 ? "+" : ""}${d.change.toFixed(2)} %`;
            c.className = d.change >= 0 ? "up" : "down";
        } else {
            c.textContent = "";
        }
    }

    function readCache() {
        try { return JSON.parse(localStorage.getItem(CACHE_KEY)); } catch { return null; }
    }

    async function init() {
        boxes.forEach(b => render(b, DEMO[b.dataset.coin])); // sofort etwas anzeigen

        const cache = readCache();
        if (cache && Date.now() - cache.at < CACHE_MS) {
            boxes.forEach(b => cache.data[b.dataset.coin] && render(b, cache.data[b.dataset.coin]));
            status.textContent = "Live-Kurse (Coinpaprika) · 7 Tage";
            return;
        }

        const ids = boxes.map(b => b.dataset.coin);
        const results = await Promise.allSettled(ids.map(loadCoin));
        const data = { ...(cache ? cache.data : {}) };
        let ok = 0;
        results.forEach((r, i) => {
            if (r.status === "fulfilled") { data[ids[i]] = r.value; ok++; }
        });
        boxes.forEach(b => data[b.dataset.coin] && render(b, data[b.dataset.coin]));
        if (ok) {
            try { localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), data })); } catch {}
        }
        status.textContent = ok === ids.length ? "Live-Kurse (Coinpaprika) · 7 Tage"
            : ok ? "Teilweise Live-Kurse (Coinpaprika) · 7 Tage"
            : "Demo-Daten (Coinpaprika nicht erreichbar)";
    }

    init();
})();