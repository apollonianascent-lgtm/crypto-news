# Noticias Cripto

Sitio estático con noticias públicas de **Zcash, Bitcoin, Monad, Algorand, Solana, Grass y Ethena**.
Cada noticia muestra fuente, enlace al artículo original y fecha. Se actualiza solo cada hora con GitHub Actions y se publica en GitHub Pages.

**Sitio:** https://apollonianascent-lgtm.github.io/crypto-news/

- `scripts/fetch_news.py` — recolecta RSS/Atom (CoinTelegraph, Decrypt, The Block, etc.) y Google Noticias por moneda; deduplica por enlace; conserva 30 días (máx. 150 por moneda) en `docs/data/news.json`.
- `docs/` — interfaz (cabecera 3D con monedas y alternativa estática) y datos publicados. GitHub Pages desde la rama `main`, carpeta `/docs`.
- `.github/workflows/update.yml` — actualización automática (cron horario) y manual (`workflow_dispatch`). Hace commit de `docs/data/news.json` y pide la republicación de Pages.

Para cambiar monedas o fuentes, edita `COINS`, `QUERIES` y `OUTLETS` en `scripts/fetch_news.py`.
