#!/usr/bin/env python3
"""Recolecta noticias públicas (RSS/Atom) de criptomonedas y escribe data/news.json.
Solo biblioteca estándar. Nunca inventa datos: cada noticia viene de un feed real."""
import json, re, sys, html, hashlib, time, unicodedata, difflib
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
    "ENA": "Ethena", "ZRO": "LayerZero",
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
    # LayerZero (ZRO). "LayerZero" / "Layer Zero" es distintivo; "ZRO" solo en mayúsculas
    # (o "$ZRO") y nunca como subcadena.
    if re.search(r"\blayer[\s-]?zero\b", text, re.I) or re.search(r"\$ZRO\b|\bZRO\b", text):
        tags.append("ZRO")
    return tags

# ===================== Sentimiento (alcista / bajista / neutral) =====================
def _norm(s):
    s = unicodedata.normalize("NFD", s or "")
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    return s.lower().replace("’", "'").replace("‘", "'")

# Sentimiento por palabras y frases (inglés y español), sin dependencias.
# Peso = fuerza de la señal: 2 fuerte, 1.5 moderada, 1 normal, 0.5 débil.
# Umbral: |alcista - bajista| >= 1 para no ser neutral; señales mixtas casi iguales -> neutral.
PCT_UP = r"(?:\+\s?\d+(?:[.,]\d+)? ?%|\b(?:up|gains?|rose|rises?|jumps?|surges?|soars?|climbs?|rall(?:y|ies)|sube|subio|suben|gana|avanza)\s+(?:(?:more|over|nearly|about|around|almost|mas|cerca|casi|alrededor|aproximadamente|un|de|del|el|a|by)\s+){0,3}\d)"
PCT_DOWN = r"(?:(?<![\w+.%\d])-\s?\d+(?:[.,]\d+)? ?%|\b(?:down|falls?|fell|drops?|dropped|declines?|declined|slips?|slipped|slides?|slid|plunges?|plunged|sinks?|sank|cae|cayo|caen|baja|bajo|retrocede|retrocedio|pierde)\s+(?:(?:more|over|nearly|about|around|almost|mas|cerca|casi|alrededor|aproximadamente|un|de|del|el|a|by)\s+){0,3}\d)"

BULL = [
    # inglés
    (r"surg(e|es|ed|ing)(?! como)", 2), (r"soar(s|ed|ing)?", 2), (r"skyrocket\w*", 2),
    (r"jump(s|ed|ing)?", 1.5), (r"rall(y|ies|ied|ying)", 1.5), (r"rocket(s|ed|ing)?", 1.5),
    (r"ris(e|es|en|ing)", 1), (r"rose", 1), (r"gain(s|ed|ing)?", 1), (r"climb(s|ed|ing)?", 1),
    (r"breakouts?", 1.5), (r"breaks? (out|above|through)", 1.5), (r"breaking higher", 1.5),
    (r"all[- ]time highs?", 2), (r"ath", 2), (r"record highs?", 2),
    (r"(new|multi[- ]?(year|month|week)|\d+[- ](year|month|week)) highs?", 1.5),
    (r"inflows?", 1.5), (r"approv(al|als|e|es|ed)", 1), (r"greenlight(s|ed)?", 1),
    (r"bullish(ness)?", 2), (r"rebound(s|ed|ing)?", 1), (r"recover(s|ed|y|ies|ing)?", 1),
    (r"bounce(s|d)?( back)?", 1), (r"reclaims?|reclaimed|reclaiming", 1), (r"outperform\w*", 1), (r"accumulat(e|es|ed|ion|ing)", 1),
    (r"buys? the dip", 1), (r"buying (streak|spree)", 1),
    (r"pump(s|ed|ing)?", 1), (r"outpac(e|es|ed|ing)", 1), (r"outrun\w*", 1), (r"leads? the market", 1),
    (r"extends? (its )?(gains|rally)", 1), (r"upside", 1), (r"optimis(m|tic)", 1),
    (r"(return|returns|back) to (the )?green", 1.5),
    (r"invest(s|ed|ments?|ing)?(?!igat|ors?)", 0.5), (r"launch(es|ed|ing)?", 0.5), (r"partnerships?|partners with", 0.5), (r"adoption", 1), (r"bucks?( the| broader| wider)?\s*\w* ?(downtrend|sell[- ]?off|selloff|decline|slump|trend)", 1),
    # español
    (r"sube|suben|subio|subieron|subida|subidas|subiendo", 1.5), (r"al alza", 1.5), (r"dispar(a|an|o|aron|arse|ada|ado)", 2),
    (r"repunt(a|an|o|e|es|aron|ando)", 1.5), (r"rebota|rebotan|rebote|reboto", 1), (r"maxim[oa]s?( historicos?)?", 1.5),
    (r"alcistas?", 2), (r"recuper(a|an|o|acion|arse|ando)", 1), (r"ganancias?", 1), (r"gana|ganan", 1),
    (r"aprobacion|aprueba|aprobo", 1), (r"acumulacion|acumula", 1), (r"entradas", 1), (r"en (verde|positivo)", 1),
    (r"optimis(mo|ta)", 1),
    (r"invertir|invertira|invierte|invirtio|inversion|inversiones", 0.5), (r"lanz(a|an|o|ara|amiento|amientos)", 0.5),
    (r"alianza|alianzas", 0.5), (r"adopcion", 1),
]
BEAR = [
    # inglés
    (r"drop(s|ped|ping)?", 1.5), (r"fall(s|ing)?", 1.5), (r"fell", 1.5), (r"plung(e|es|ed|ing)", 2),
    (r"crash(es|ed|ing)?", 2), (r"slump(s|ed|ing)?", 1.5), (r"sink(s|ing)?", 1.5), (r"sank", 1.5),
    (r"tumbl(e|es|ed|ing)", 1.5), (r"declin(e|es|ed|ing)", 1.5), (r"dump(s|ed|ing)?", 2), (r"tank(s|ed|ing)?", 2),
    (r"plummet\w*", 2), (r"collaps(e|es|ed|ing)", 2), (r"nosedive\w*", 2), (r"sell[- ]?offs?", 2),
    (r"outflows?", 1.5), (r"hack(s|ed|ers|ing)?", 2), (r"exploit(s|ed)?", 2), (r"stolen", 1.5),
    (r"lawsuits?", 1.5), (r"sued", 1.5), (r"sues", 1.5), (r"ban(s|ned|ning)?", 1.5),
    (r"liquidat(ion|ions|ed)", 1), (r"delist(s|ed|ing)?", 2), (r"bearish(ness)?", 2),
    (r"losses", 1), (r"underwater", 1.5), (r"downside", 1), (r"downturn", 1.5), (r"breakdown", 1.5),
    (r"sell(s|ing)?", 0.5), (r"fear|fears|panic", 0.5),
    (r"all[- ]time lows?", 2), (r"record lows?", 2), (r"(new|multi[- ]?(year|month|week)|\d+[- ](year|month|week)) lows?", 1.5),
    (r"slide(s|d)?|sliding|slid", 1.5), (r"slip(s|ped|ping)?", 1.5), (r"fizzl(e|es|ed|ing)", 1), (r"descent", 1.5),
    (r"stumbl(e|es|ed|ing)", 1), (r"retreat(s|ed|ing)?", 1), (r"crumbl\w*", 1),
    (r"give[sn]? back|giving back|gave back", 1), (r"bloodbath", 2), (r"headwinds?", 1),
    (r"struggl(e|es|ed|ing)", 1), (r"weak(ness|ens|ened)?", 1), (r"pullback", 1), (r"correction", 1),
    # español
    (r"cae|caen|cayo|cayeron|caida|caidas|cayendo|caera", 1.5), (r"desplom(a|an|o|e|es|aron|andose)", 2),
    (r"baja|bajan|bajo un|bajada|a la baja", 1), (r"perdida|perdidas", 1.5), (r"bajistas?", 2),
    (r"hackeo|hackeado|hackearon|hackeos", 2), (r"hunde|hunden|hundio|hundimiento", 2),
    (r"retroced(e|en|io|iendo)|retroceso", 1.5), (r"derrumb(a|an|e|o)", 2), (r"descenso", 1.5),
    (r"venta masiva|ventas masivas|ola de ventas|presion vendedora|presion bajista", 1.5), (r"vendedores", 0.5),
    (r"demanda judicial|demandas? colectivas?", 1.5), (r"prohibicion|prohibe|prohibio", 1.5),
    (r"liquidacion|liquidaciones|liquidado|liquidados", 1), (r"minimos?( de \w+ anos)?", 1.5),
    (r"debilidad|debil", 1), (r"deslista\w*|eliminacion de listado", 2), (r"temor(es)?|miedo|panico", 0.5),
    (r"corrige|correccion", 1), (r"cede|ceden|cedio", 1), (r"vientos en contra", 1), (r"en rojo", 1),
    (r"robad[oa]s?|robo", 1.5),
    (r"compromised?", 1.5), (r"breach(es|ed)?", 1.5), (r"drain(s|ed|ing)?", 1.5),
    (r"outages?", 1.5), (r"halt(s|ed|ing)?", 1), (r"reject(s|ed|ion|ions)?", 1.5),
    (r"delay(s|ed|ing)?", 1), (r"crackdowns?", 1.5),
]

# Frases compuestas: se evalúan primero y su texto se borra para no contarlo otra vez.
# Peso positivo = alcista, negativo = bajista, 0 = solo neutraliza la frase.
PHRASES = [
    # porcentajes con signo / dirección
    # negación de algo alcista -> bajista
    (r"\b(fails?|failed|failing|unable|struggl(e|es|ed|ing)|stalls?|stalled) to (rally|rise|recover|rebound|break( out| above)?|gain|climb|sustain)", -1.5),
    (r"\b(no|sin) (logra|consigue|puede|pudo|logro|consiguio) (repuntar|subir|recuperar(se)?|rebotar|mantener(se)?)", -1.5),
    (r"\b(stops?|stopped|halts?|halted|ends?|ended) (the |its )?(rally|surge|gains)", -1.5),
    (r"\b\w* ?(gains|rally|rebote|repunte|subida) (aren'?t|are not|isn'?t|is not) guaranteed", -1),
    (r"\bpierde (impulso|fuerza|terreno)", -1),
    (r"\b(loses?|lost|losing) (momentum|steam|ground|gains)", -1),
    (r"\b(frena|frenan|freno|frenaron|limita|limitan)\w* (el |la |los )?(rebote|repunte|subida|alza|rally)", -1.5),
    (r"\bbreakout attempts? (fizzles|fails|failed|stalls)\w*", -1.5),
    (r"\b(cede|ceden|cedio|give[sn]? back|giving back|gave back|given back) (\w+ ){0,3}?(ganancias|gains|rally|rallies)", -2),
    # negación de algo bajista -> alcista / neutraliza
    (r"\bout of (a |the |its )?(slump|downturn|rut|red)", 1.5),
    (r"\b(avoid|avoids|avoided|escape|escapes|escaped|dodg(e|es|ed)) (a |the )?(\$\d+ )?(crash|collapse|sell[- ]?off|drop|dump)", 0),
    (r"\b(evitar|evita|evitara|evitaran) (una |la |el |un )?(\$?\d+ ?\$? )?(caida|crash|desplome)", 0),
    (r"\bno (cae|caera|bajo|bajara)\b", 1),
    (r"\b(not|isn't|is not|won't|will not) (crash|collapse|fall|drop)", 1),
    # desafiar una caída -> alcista
    (r"\bdef(y|ies|ied|ying) (\w+ ){0,3}?(sell[- ]?off|selloff|carnage|crash|drop|decline|downturn|slump)", 1.5),
    (r"\bdesafi\w+ (\w+ ){0,3}?(caida|tendencia bajista|venta)", 1.5),
    # usos no financieros: se neutralizan
    (r"\bsubida de (los )?tipos( de interes)?|\brate hikes?", 0),
    (r"\bgana\w* (atencion|impulso|terreno en la conversacion)|\bgains? (attention|traction)", 0),
    (r"\bdrops? (\w+ )?data\b", 0),
    (r"\bexposure drops?", 0),
    (PCT_UP, 1.5),
    (PCT_DOWN, -1.5),
    (r"\bcapitulation (signals?|bottom)", 0),
    (r"\btrap(s|ped|ping)?\b|\batrap\w*", -1),
    (r"\bai investment|\binvestment principal|\bshipping partner|\bwatch launch\w*", 0),
]

NEG = re.compile(r"\b(not|no|never|without|hardly|barely|isn't|aren't|wasn't|don't|doesn't|didn't|won't|cannot|can't|"
                 r"fails?|failed|unable|stops?|stopped|nunca|sin|tampoco|deja de|dejo de)\b(?:\W+\w+){0,2}\W*$")

def _compile(lst):
    return [(re.compile(r"(?<!\w)(?:" + p + r")(?!\w)"), w) for p, w in lst]
_B, _S = _compile(BULL), _compile(BEAR)
_P = [(re.compile(p), w) for p, w in PHRASES]

def sentiment_scores(text):
    t = _norm(text)
    pos = neg = 0.0
    for rx, w in _P:
        for m in list(rx.finditer(t)):
            if w > 0: pos += w
            else: neg += -w
            t = t[:m.start()] + " " * (m.end() - m.start()) + t[m.end():]
    hits = []
    for pol, lst in ((1, _B), (-1, _S)):
        for rx, w in lst:
            for m in rx.finditer(t):
                hits.append((m.start(), m.end(), pol, w))
    hits.sort(key=lambda h: (h[0], -(h[1] - h[0])))
    used_end = -1
    for s, e, pol, w in hits:
        if s < used_end: continue            # solapado con un término ya contado
        used_end = e
        if NEG.search(t[max(0, s - 40):s]): pol = -pol   # negación previa invierte
        if pol > 0: pos += w
        else: neg += w
    return pos, neg

def sentiment(title, summary=""):
    """Devuelve 'bullish', 'bearish' o 'neutral'. El título pesa completo; el resumen, si existe, a la mitad."""
    pos, neg = sentiment_scores(title)
    if summary:
        p2, n2 = sentiment_scores(summary)
        pos += 0.5 * p2; neg += 0.5 * n2
    diff = pos - neg
    if abs(diff) < 1: return "neutral"      # sin señal o señales mixtas casi iguales
    return "bullish" if diff > 0 else "bearish"
# =====================================================================================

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
    "ZRO": ["LayerZero", "LayerZero ZRO", "\"ZRO token\" LayerZero", "\"$ZRO\" LayerZero"],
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

# ===================== Deduplicación =====================

from urllib.parse import urlsplit, parse_qsl, urlencode

def _strip_acc(s):
    s = unicodedata.normalize("NFD", s)
    return "".join(c for c in s if unicodedata.category(c) != "Mn")

AGGREGATORS = {"cryptonews.net", "news.google.com", "google news"}

def dedup_title(title, source=""):
    t = title or ""
    if source and t.endswith(" - " + source): t = t[: -len(source) - 3]
    t = re.sub(r"^\s*[A-Z]{2,6}USD\s*[-–—:]\s*", "", t)          # "BTCUSD - ..." (mx.advfn)
    t = re.sub(r"(\.\.\.|…)\s*$", "", t)                              # truncated titles
    t = _strip_acc(t).lower().replace("'", "").replace("’", "")
    t = re.sub(r"(?<=\d)[.,](?=\d{3}\b)", "", t)                      # 50.000 / 50,000 -> 50000
    t = re.sub(r"(?<=\d),(?=\d)", ".", t)                             # 5,52 -> 5.52
    return re.sub(r"[^a-z0-9.]+", " ", t).strip()

def _nums(t):
    return frozenset(x.strip(".") for x in re.findall(r"\d[\d.]*", t))

def _toks(t):
    return frozenset(w for w in t.split() if len(w) > 1)

def norm_url(u):
    p = urlsplit((u or "").split("#")[0].strip())
    host = p.netloc.lower()
    if host.startswith("www."): host = host[4:]
    q = [(k, v) for k, v in parse_qsl(p.query) if not re.match(r"^(utm_|fbclid|gclid|ref|oc$|cmpid)", k, re.I)]
    return host + (p.path.rstrip("/") or "") + ("?" + urlencode(sorted(q)) if q else "")

def _is_direct(it):
    return "news.google.com" not in urlsplit(it["url"]).netloc

def _src_key(s):
    s = (s or "").lower().strip()
    return s[4:] if s.startswith("www.") else s

NEAR_DAYS = 3
TRUNC_MIN = 30

def _near(a, b):
    """a, b: dicts with _nt, _nums, _toks, published. Returns True if same story."""
    ta, tb = a["_nt"], b["_nt"]
    if not ta or not tb: return False
    if ta == tb: return abs(a["published"] - b["published"]) <= timedelta(days=14)
    if abs(a["published"] - b["published"]) > timedelta(days=NEAR_DAYS): return False
    if a["_nums"] != b["_nums"]: return False
    if a["_pairs"] and b["_pairs"] and a["_pairs"] != b["_pairs"]: return False   # ZEC/ARS vs ZEC/VES
    # truncated title that is the start of a longer one
    short, long_ = (ta, tb) if len(ta) <= len(tb) else (tb, ta)
    if (a["_trunc"] or b["_trunc"]) and len(short) >= TRUNC_MIN and long_.startswith(short[:len(short) - 2]):
        return True
    la, lb = len(ta), len(tb)
    if min(la, lb) / max(la, lb) < 0.7: return False
    ja, jb = a["_toks"], b["_toks"]
    jac = len(ja & jb) / max(1, len(ja | jb))
    if jac >= 0.8: return True
    if jac < 0.6: return False
    return difflib.SequenceMatcher(None, ta, tb).ratio() >= 0.88

def prepare(it):
    it["_nt"] = dedup_title(it["title"], it.get("source", ""))
    it["_nums"] = _nums(it["_nt"])
    it["_toks"] = _toks(it["_nt"])
    it["_pairs"] = frozenset(x.lower() for x in re.findall(r"\b[A-Za-z]{2,6}/[A-Za-z]{2,6}\b", it["title"]))
    it["_trunc"] = bool(re.search(r"(\.\.\.|…)\s*$", it["title"]))
    it["_nu"] = norm_url(it["url"])
    return it

def dedupe(items, coin_order, log=None):
    """Collapse duplicates. Preference: direct link > original outlet > earliest date."""
    items = [prepare(dict(i)) for i in items]
    def pref(i):
        return (0 if _is_direct(i) else 1, 1 if _src_key(i["source"]) in AGGREGATORS else 0, i["published"])
    order = sorted(items, key=pref)
    kept = []
    by_url = {}
    for it in order:
        target = by_url.get(it["_nu"])
        if target is None:
            for k in kept:
                if _near(it, k) or any(_near(it, m) for m in k["_members"]):
                    target = k; break
        if target is None:
            it["_members"] = []; kept.append(it); by_url[it["_nu"]] = it
            continue
        if log is not None: log.append((target, it))
        target["coins"] = sorted(set(target["coins"]) | set(it["coins"]), key=coin_order.index)
        # fecha: la más reciente del grupo, para que la noticia no se hunda en la lista
        target["published"] = max(target["published"], it["published"])
        target["_members"].append(it)
        by_url[it["_nu"]] = target
    for k in kept:
        for f in ("_nt", "_nums", "_pairs", "_toks", "_trunc", "_nu", "_members"): k.pop(f, None)
    return kept
# =========================================================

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
    items = list(merged["_u"].values())
    before = len(items)
    items = dedupe(items, list(COINS))   # también limpia las noticias ya guardadas
    print(f"Deduplicación: {before} -> {len(items)} noticias")
    items.sort(key=lambda x: x["published"], reverse=True)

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
        coins=i["coins"], lang=i.get("lang", "en"),
        sentiment=sentiment(i["title"], i.get("summary", ""))) for i in kept]  # se reclasifica en cada ejecución
    per = {c: sum(1 for i in out_items if c in i["coins"]) for c in COINS}
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps(dict(
        updated=now.strftime("%Y-%m-%dT%H:%M:%SZ"), coins=COINS, counts=per,
        items=out_items), ensure_ascii=False, indent=1) + "\n", "utf-8")
    print(f"Escritas {len(out_items)} noticias:", per)
    print("Sentimiento:", {k: sum(1 for i in out_items if i["sentiment"] == k) for k in ("bullish", "bearish", "neutral")})

if __name__ == "__main__":
    main()
