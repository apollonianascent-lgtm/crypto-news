# Noticias Cripto

Sitio estático con noticias públicas de **Zcash, Bitcoin, Monad, Algorand, Solana y Grass**.
Cada noticia muestra fuente, enlace al artículo original y fecha. La idea es que se actualice solo cada hora con GitHub Actions y se publique en GitHub Pages.

**Sitio:** https://apollonianascent-lgtm.github.io/crypto-news/

- `scripts/fetch_news.py` — recolecta RSS/Atom (CoinTelegraph, Decrypt, The Block, etc.) y Google Noticias por moneda; deduplica por enlace; conserva 30 días (máx. 150 por moneda) en `docs/data/news.json`.
- `docs/` — interfaz y datos publicados (GitHub Pages desde la rama `main`, carpeta `/docs`).
- `workflow-pending/update.yml` — flujo de GitHub Actions (cron horario + `workflow_dispatch`), todavía no instalado en `.github/workflows/update.yml`.

Para cambiar monedas o fuentes, edita `COINS`, `QUERIES` y `OUTLETS` en `scripts/fetch_news.py`.
