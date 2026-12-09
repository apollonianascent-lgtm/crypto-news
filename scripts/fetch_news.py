#!/usr/bin/env python3
"""Recolecta noticias públicas (RSS/Atom) de criptomonedas y escribe data/news.json.
Solo biblioteca estándar. Nunca inventa datos: cada noticia viene de un feed real."""
import json, re, sys, html, hashlib, time
import urllib.request, urllib.parse
import xml.etree.ElementTree as ET
from datetime import datetime, timezone, timedelta
from email.utils import parsedate_to_datetime
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "data" / "news.json"
UA = "Mozilla/5.0"
KEEP_DAYS = 30
CAP_PER_COIN = 150

COINS = {
    "ZEC": "Zcash", "BTC": "Bitcoin", "MON": "Monad",
    "ALGO": "Algorand", "SOL": "Solana", "GRASS": "Grass",
    "ENA": "Ethena",
}

# Contexto cripto exigido para nombres ambiguos
CRYPTO_CTX = re.compile(
    r"crypto|cripto|token|blockchain|network|red\b|airdrop|depin|mainnet|testnet|layer|evm|"
    r"staking|defi|coin|\bmon\b|\bgrass\b.*\b(ai|bandwidth|wynd)|getgrass|solana|validator|"
    r"binance|coinbase|okx|bybit|upbit|exchange|listing|price|precio|ecosystem|ecosistema|nft", re.I)

NOISE = re.compile(r"^convert\b|\bconvertir\b|live price|price today|precio (hoy|en vivo)|tipo de cambio|exchange rate|"
                   r"price (live|chart)|\bto (usd|eur|brl|zar|inr)\b|cómo comprar|how to buy|calculadora|calculator", re.I)
NOT_GRASS = re.compile(r"league|court|wimbledon|tennis|lawn|fescue|turf|golf|cricket|football|soccer|pitch|valley|carp\b|trailer|plane\b|garden|weed|cannabis|marijuana|franchise|season", re.I)

def coin_tags(text, strict_ctx=True):
    tags = []
    if NOISE.search(text): return tags
    if re.search(r"\bzcash\b|\bZEC\b|\$ZEC\b|\bzec\b", text, re.I) and (re.search(r"zcash", text, re.I) or re.search(r"\bZEC\b", text)):
        tags.append("ZEC")
    if re.search(r"\bbitcoin\b|\bBTC\b|\$BTC\b", text, re.I) and not re.search(r"\bbitcoin (cash|sv)\b", text, re.I):
        tags.append("BTC")
    if re.search(r"\bmonad\b", text, re.I) and (re.search(r"\bMonad\b", text) or re.search(r"\bMON\b", text)) \
       and CRYPTO_CTX.search(text.replace("Monad", " ")) :
        tags.append("MON")
    elif re.search(r"\$MON\b", text):
        tags.append("MON")
    if re.search(r"\balgorand\b|\bALGO\b|\$ALGO\b", text, re.I) and (re.search(r"algorand", text, re.I) or re.search(r"\bALGO\b", text)):
        tags.append("ALGO")
    if re.search(r"\bsolana\b|\bSOL\b|\$SOL\b", text, re.I) and (re.search(r"solana", text, re.I) or re.search(r"\bSOL\b", text)):
        tags.append("SOL")
    if not NOT_GRASS.search(text) and (re.search(r"\$GRASS\b|\bGRASS\b|\bgetgrass\b", text) or (
        re.search(r"\bGrass\b", text) and re.search(r"crypto|cripto|token|airdrop|depin|blockchain|getgrass|solana|binance|coinbase|staking", text, re.I))):
        tags.append("GRASS")
    # Ethena (ENA / dólar sintético USDe). "ENA" solo en mayúsculas y con contexto cripto;
    # nunca como subcadena (evita "HyENA", "arena", "escena"...).
    if re.search(r"\bethena\b", text, re.I) or re.search(r"(?<![A-Za-z])s?USDe\b", text):
        tags.append("ENA")
    elif re.search(r"\$ENA\b|\bENA\b", text) and (re.search(r"\$ENA\b", text) or
            re.search(r"crypto|cripto|token|stablecoin|synthetic dollar|defi|airdrop|unlock|buyback|binance|coinbase|bybit|okx|upbit|exchange|listing|price|precio", text, re.I)):
        tags.append("ENA")
    return tags

# (nombre, url, etiquetas forzadas o None)
OUTLETS = [
    ("Cointelegraph", "https://cointelegraph.com/rss", None),
    ("Decrypt", "https://decrypt.co/feed", None),
    ("The Block", "https://www.theblock.co/rss.xml", None),
    ("CryptoSlate", "https://cryptoslate.com/feed/", None),
    ("BeInCrypto", "https://beincrypto.com/feed/", None),
    ("Bitcoin.com News", "https://news.bitcoin.com/feed/", None),
    ("NewsBTC", "https://www.newsbtc.com/feed/", None),
    ("U.Today", "https://u.today/rss", None),
    ("CryptoNews", "https://cryptonews.com/news/feed/", None),
    ("CryptoPotato", "https://cryptopotato.com/feed/", None),
    ("AMBCrypto", "https://ambcrypto.com/feed/", None),
    ("Electric Coin Company", "https://electriccoin.co/feed/", ["ZEC"]),
    ("Zcash (z.cash)", "https://z.cash/feed/", ["ZEC"]),
    ("Zcash Foundation", "https://zfnd.org/feed/", ["ZEC"]),
    ("Algorand (Medium)", "https://medium.com/feed/algorand", ["ALGO"]),
    ("Solana Labs (Medium)", "https://medium.com/feed/solana-labs", ["SOL"]),
    ("Bitcoin.org", "https://bitcoin.org/en/rss/blog.xml", ["BTC"]),
    ("Bitcoin Core", "https://bitcoincore.org/en/rss.xml", ["BTC"]),
]

FORCED = {n for n, _, f in OUTLETS if f}

# Búsquedas de Google News por moneda: (consulta, coin, hl, gl, ceid)
GN = []
QUERIES = {
    "ZEC": ["Zcash", "Zcash ZEC"],
    "BTC": ["Bitcoin"],
    "MON": ["Monad blockchain", "Monad MON crypto"],
    "ALGO": ["Algorand", "Algorand ALGO"],
    "SOL": ["Solana", "Solana SOL crypto"],
    "GRASS": ["Grass crypto", "Grass network GRASS token", "Grass DePIN", "GRASS airdrop", "Grass token Wynd"],
    "ENA": ["Ethena", "Ethena USDe", "\"ENA token\" Ethena", "\"$ENA\" Ethena"],
}
for coin, qs in QUERIES.items():
    for q in qs:
        for hl, gl, ceid in (("es-419", "US", "US:es-419"), ("en-US", "US", "US:en")):
            GN.append((q, coin, hl, gl, ceid))

def get(url, tries=2):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/rss+xml, application/xml, text/xml, */*"})
            with urllib.request.urlopen(req, timeout=25) as r:
                return r.read()
        except Exception as e:
            last = e; time.sleep(1.5)
    raise last

def strip(s):
    s = re.sub(r"<[^>]+>", " ", html.unescape(s or ""))
    return re.sub(r"\s+", " ", s).strip()

def parse_date(s):
    if not s: return None
    s = s.strip()
    try:
        d = parsedate_to_datetime(s)
    except Exception:
        try: d = datetime.fromisoformat(s.replace("Z", "+00:00"))
        except Exception: return None
    if d.tzinfo is None: d = d.replace(tzinfo=timezone.utc)
    return d.astimezone(timezone.utc)

def local(tag): return tag.rsplit("}", 1)[-1]

def parse_feed(data):
    root = ET.fromstring(data)
    out = []
    for el in root.iter():
        if local(el.tag) not in ("item", "entry"): continue
        f = {}
        for c in el:
            n = local(c.tag)
            if n == "link":
                f.setdefault("link", c.get("href") or (c.text or "").strip())
                if c.get("href") and c.get("rel") == "alternate": f["link"] = c.get("href")
            elif n in ("title", "description", "summary", "content", "encoded"):
                f.setdefault(n, c.text or "")
            elif n in ("pubDate", "published", "updated", "date"):
                f.setdefault("date", c.text)
            elif n == "source":
                f["source"] = (c.text or "").strip(); f["source_url"] = c.get("url")
        out.append(f)
    return out

def norm_title(t): return re.sub(r"[^a-z0-9áéíóúñü]+", " ", t.lower()).strip()

def collect():
    items, report = [], {}
    cutoff = datetime.now(timezone.utc) - timedelta(days=KEEP_DAYS)

    def do_outlet(o):
        name, url, forced = o
        try:
            entries = parse_feed(get(url))
        except Exception as e:
            return o, None, str(e)
        res = []
        for f in entries:
            link, title = (f.get("link") or "").strip(), strip(f.get("title"))
            d = parse_date(f.get("date"))
            if not link or not title or not d: continue
            body = strip(f.get("description") or f.get("summary") or f.get("encoded") or "")[:600]
            tags = list(forced) if forced else coin_tags(title + " . " + body)
            if not forced and "BTC" in tags and not re.search(r"bitcoin|btc", title, re.I):
                tags.remove("BTC")  # BTC solo si aparece en el título
            if tags: res.append(dict(title=title, url=link, source=name, published=d, coins=tags, lang="en"))
        return o, res, None

    def do_gn(q):
        query, coin, hl, gl, ceid = q
        url = "https://news.google.com/rss/search?" + urllib.parse.urlencode(
            {"q": query + " when:30d", "hl": hl, "gl": gl, "ceid": ceid})
        try:
            entries = parse_feed(get(url))
        except Exception as e:
            return q, None, str(e)
        res = []
        for f in entries:
            link, title = (f.get("link") or "").strip(), strip(f.get("title"))
            d = parse_date(f.get("date")); src = f.get("source") or "Google News"
            if not link or not title or not d: continue
            if src and title.endswith(" - " + src): title = title[: -len(src) - 3].strip()
            tags = coin_tags(title)
            if coin not in tags: continue
            res.append(dict(title=title, url=link, source=src, published=d, coins=tags, lang=hl.split("-")[0]))
        return q, res, None

    with ThreadPoolExecutor(6) as ex:
        for o, res, err in ex.map(do_outlet, OUTLETS):
            report[o[0]] = (len(res) if res is not None else f"ERROR {err}")
            for r in res or []: items.append(r)
        for q, res, err in ex.map(do_gn, GN):
            key = f"GoogleNews[{q[0]}|{q[2]}]"
            report[key] = (len(res) if res is not None else f"ERROR {err}")
            for r in res or []: items.append(r)
    return items, report

def main():
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(days=KEEP_DAYS)
    old = []
    if OUT.exists():
        try: old = json.loads(OUT.read_text("utf-8")).get("items", [])
        except Exception: old = []
    new, report = collect()
    ok = sum(1 for v in report.values() if isinstance(v, int))
    print(f"Feeds OK: {ok}/{len(report)}")
    for k, v in report.items(): print(f"  {k}: {v}")
    if ok == 0:
        print("Ningún feed respondió; se conserva news.json existente."); sys.exit(0 if old else 1)

    merged = {}
    def add(it):
        # clave: enlace; segunda clave: fuente + título normalizado
        k1 = it["url"].split("#")[0]
        k2 = (it["source"].lower(), norm_title(it["title"]))
        if k1 in merged["_u"] or k2 in merged["_t"]:
            ex = merged["_u"].get(k1) or merged["_t"].get(k2)
            ex["coins"] = sorted(set(ex["coins"]) | set(it["coins"]), key=list(COINS).index)
            return
        merged["_u"][k1] = it; merged["_t"][k2] = it
    merged["_u"], merged["_t"] = {}, {}
    for o in old:
        o["published"] = parse_date(o["published"])
        if o["source"] not in FORCED:  # revalidar con las reglas actuales
            o["coins"] = coin_tags(o["title"])
            if not o["coins"]: continue
        if o["published"] and o["published"] >= cutoff: add(o)
    for n in new:
        if n["published"] >= cutoff and n["published"] <= now + timedelta(hours=2): add(n)
    items = sorted(merged["_u"].values(), key=lambda x: x["published"], reverse=True)

    # tope por moneda
    counts = {c: 0 for c in COINS}; kept = []
    for it in items:
        keep = False
        for c in it["coins"]:
            if counts[c] < CAP_PER_COIN: keep = True
        if keep:
            for c in it["coins"]: counts[c] += 1
            kept.append(it)
    out_items = [dict(
        id=hashlib.sha1(i["url"].encode()).hexdigest()[:12], title=i["title"], url=i["url"],
        source=i["source"], published=i["published"].strftime("%Y-%m-%dT%H:%M:%SZ"),
        coins=i["coins"], lang=i.get("lang", "en")) for i in kept]
    per = {c: sum(1 for i in out_items if c in i["coins"]) for c in COINS}
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps(dict(
        updated=now.strftime("%Y-%m-%dT%H:%M:%SZ"), coins=COINS, counts=per,
        items=out_items), ensure_ascii=False, indent=1) + "\n", "utf-8")
    print(f"Escritas {len(out_items)} noticias:", per)

if __name__ == "__main__":
    main()
