# Noticias Cripto

Sitio estático con noticias públicas de **Zcash, Bitcoin, Monad, Algorand, Solana y Grass**.
Cada noticia muestra fuente, enlace al artículo original y fecha. Se actualiza solo cada hora con GitHub Actions y se publica en GitHub Pages.

**Sitio:** https://apollonianascent-lgtm.github.io/crypto-news/

- `scripts/fetch_news.py` — recolecta RSS/Atom (CoinTelegraph, Decrypt, The Block, etc.) y Google Noticias por moneda; deduplica por enlace; conserva 30 días (máx. 150 por moneda) en `data/news.json`.
- `docs/` — interfaz y datos publicados (Pages desde `main` / `docs`) (HTML/CSS/JS puro).
- `workflow-pending/update.yml` — flujo de GitHub Actions (cron horario + `workflow_dispatch`); debe copiarse a `.github/workflows/update.yml` (ver abajo).

Para cambiar monedas o fuentes, edita `COINS`, `QUERIES` y `OUTLETS` en `scripts/fetch_news.py`.

## Activar la actualización horaria
El token usado para crear el repo no podía subir archivos a `.github/workflows/`. Para activarla: en GitHub → *Add file → Create new file*, nombre `.github/workflows/update.yml`, pega el contenido de `workflow-pending/update.yml` y haz commit. Luego *Actions → Actualizar noticias → Run workflow*.
