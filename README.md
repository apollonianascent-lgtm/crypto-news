# Crypto News

Static site with public news about **Zcash, Bitcoin, Monad, Algorand, Solana, Grass, Ethena and LayerZero**.
Each news item shows its source, a link to the original article and its date. It updates itself every hour with GitHub Actions and is published on GitHub Pages.

**Site:** https://apollonianascent-lgtm.github.io/crypto-news/

- `scripts/fetch_news.py` — collects RSS/Atom feeds (Cointelegraph, Decrypt, The Block, etc.) and Google News per coin; deduplicates by link; keeps 30 days (max. 150 per coin) in `docs/data/news.json`. Each item has a `sentiment` field (`bullish`, `bearish` or `neutral`) from a keyword/phrase classifier (English and Spanish) that is recomputed on every run. On the site, bullish cards get a green outline and bearish cards a red one.
- `docs/` — interface (3D coin header with a static fallback) and published data. GitHub Pages from the `main` branch, `/docs` folder. The interface is in English; the news items themselves can be in English or Spanish.
- `.github/workflows/update.yml` — automatic (hourly cron) and manual (`workflow_dispatch`) updates. It commits `docs/data/news.json` and requests a Pages rebuild.

To change coins or sources, edit `COINS`, `QUERIES` and `OUTLETS` in `scripts/fetch_news.py`.
