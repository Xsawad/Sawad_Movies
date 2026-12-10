#!/usr/bin/env python3
# ============================================================
#  UNIFIED PLAYER — سورس واحد يجمع 6 مواقع
#  CimaWbas + Shoffree + Shooflive + AloyTV + Akwams + AlwanLive
#  التشغيل: python sswdd.py
#  افتح:    http://127.0.0.1:8080
#
#  v1.1 — إصلاحات (2026-12-10):
#   • max_page كان مثبتًا على 1 في shof/shool/aloy/akw → زر «المزيد» لا يعمل.
#   • shof_resolve كان يجرب 4 سيرفرات بتسلسل (حتى 100 ثانية) → صار بالتوازي بمهلة 9 ث.
#   • بروكسي m3u8 لم يكن يعيد كتابة URI="..." داخل #EXT-X-KEY/#EXT-X-MAP (فشل البث المشفّر).
#   • aloy_resolve كان يرسل Referer خاطئًا (/{slug}/ بدل /watch/{slug}/).
#   • akw_resolve كان يبني رابطًا مزدوج الشرطة (//watch).
#   • /api/list كان يرمي 500 عند page غير رقمي.
#   • alwan_channels: تعبير نمطي أكثر تحملًا لمسافات app.js.
# ============================================================

import html as html_lib
import json
import re
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

SSL_CTX = ssl.create_default_context()
SSL_CTX.check_hostname = False
SSL_CTX.verify_mode = ssl.CERT_NONE

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
      "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36")

# ---------------- كاش ----------------
_CACHE = OrderedDict()
_CACHE_TTL = 900

def cache_get(k):
    if k in _CACHE:
        v, t = _CACHE[k]
        if time.time() - t < _CACHE_TTL:
            return v
        del _CACHE[k]
    return None

def cache_set(k, v):
    _CACHE[k] = (v, time.time())
    if len(_CACHE) > 500:
        _CACHE.popitem(last=False)

# ---------------- HTTP ----------------
def http_get(url, referer=None, timeout=25):
    c = cache_get("t:" + url)
    if c: return c
    last = None
    for _ in range(3):
        try:
            safe = urllib.parse.quote(url, safe=":/?&=%#")
            h = {"User-Agent": UA, "Accept-Language": "ar,en;q=0.9"}
            if referer: h["Referer"] = referer
            req = urllib.request.Request(safe, headers=h)
            data = urllib.request.urlopen(req, timeout=timeout, context=SSL_CTX).read().decode("utf-8", "ignore")
            cache_set("t:" + url, data)
            return data
        except Exception as e:
            last = e
            time.sleep(0.3)
    raise last

def http_get_full(url, referer=None, timeout=25):
    """مثل http_get لكن يعيد (النص، الهيدرز) — لقراءة X-WP-TotalPages."""
    h = {"User-Agent": UA, "Accept-Language": "ar,en;q=0.9"}
    if referer: h["Referer"] = referer
    safe = urllib.parse.quote(url, safe=":/?&=%#")
    req = urllib.request.Request(safe, headers=h)
    with urllib.request.urlopen(req, timeout=timeout, context=SSL_CTX) as resp:
        return resp.read().decode("utf-8", "ignore"), resp.headers

def wp_total_pages(headers, default=1):
    try:
        return max(1, int(headers.get("X-WP-TotalPages") or default))
    except Exception:
        return default

def http_post(url, referer, data, timeout=25):
    encoded = urllib.parse.urlencode(data).encode("utf-8")
    req = urllib.request.Request(url, data=encoded, headers={
        "User-Agent": UA, "Referer": referer,
        "X-Requested-With": "XMLHttpRequest",
        "Content-Type": "application/x-www-form-urlencoded",
    }, method="POST")
    return urllib.request.urlopen(req, timeout=timeout, context=SSL_CTX).read().decode("utf-8", "ignore")

def fetch_json(url, referer=None):
    c = cache_get("j:" + url)
    if c: return c
    data = json.loads(http_get(url, referer))
    cache_set("j:" + url, data)
    return data

# ============================================================
#  CimaWbas
# ============================================================
CIMA_BASE = "https://cimawbas.sbs"
CIMA_CATS = [
    ("online-movies3", "أفلام أونلاين"),
    ("indian-movies1", "هندية"),
    ("turkish-movies", "تركية"),
]

def cima_categories():
    return [{"slug": s, "label": l} for s, l in CIMA_CATS]

def cima_list(cat, page=1):
    url = f"{CIMA_BASE}/category.php?cat={cat}&page={page}"
    raw = http_get(url, referer=CIMA_BASE + "/")
    items, seen = [], set()
    for m in re.finditer(r'<a[^>]+href=["\']([^"\']*watch\.php\?vid=([a-f0-9]+)[^"\']*)["\'][^>]*>(.*?)</a>', raw, re.I | re.S):
        vid = m.group(2)
        if vid in seen: continue
        seen.add(vid)
        inner = m.group(3)
        tm = re.search(r'title=["\']([^"\']+)["\']', inner) or re.search(r'alt=["\']([^"\']+)["\']', inner)
        title = tm.group(1) if tm else f"فيلم {vid}"
        im = re.search(r'<img[^>]+src=["\']([^"\']+)["\']', inner)
        items.append({"id": vid, "title": html_lib.unescape(title)[:150],
                      "poster": im.group(1) if im else "", "type": "movie"})
    pages = [int(p) for p in re.findall(r'page=(\d+)', raw)]
    return {"items": items, "max_page": max(pages, default=1)}

def cima_resolve(vid):
    url = f"{CIMA_BASE}/watch.php?vid={vid}"
    try:
        raw = http_get(url, referer=CIMA_BASE + "/")
    except Exception as e:
        return {"ok": False, "error": str(e), "sources": []}
    vids = list(dict.fromkeys(re.findall(r'https?://[^\s"\'<>]+\.(?:m3u8|mp4)[^\s"\'<>]*', raw)))
    if not vids:
        pm = re.search(r'pm_video_data\s*=\s*\{([^}]+)\}', raw)
        if pm:
            vids = re.findall(r'https?://[^\s"\'<>]+', pm.group(1))
    if not vids:
        return {"ok": False, "error": "لا يوجد فيديو مباشر", "sources": []}
    return {"ok": True, "sources": [
        {"url": v, "label": "HLS" if ".m3u8" in v else "MP4",
         "type": "hls" if ".m3u8" in v else "mp4", "referer": CIMA_BASE + "/"}
        for v in vids
    ]}

# ============================================================
#  Shoffree
# ============================================================
SHOF_BASE = "https://shoffree.cc"
SHOF_KEY = "b3ad5e429ee8fc4f4d0654dbd214e851"

def shof_categories(is_series):
    sec = "series" if is_series else "movies"
    try:
        raw = http_get(f"{SHOF_BASE}/{sec}")
    except Exception:
        return []
    rx = re.compile(rf'<a[^>]+href=["\']{re.escape(SHOF_BASE)}/{sec}/([^"\'/]+)["\'][^>]*>([^<]+)</a>', re.I)
    out, seen = [], set()
    for m in rx.finditer(raw):
        slug, label = m.group(1).strip(), html_lib.unescape(m.group(2).strip())
        if slug and not slug.isdigit() and slug != "page" and slug not in seen:
            seen.add(slug)
            out.append({"slug": slug, "label": label})
    return out

def shof_list(is_series, cat="", page=1):
    sec = "series" if is_series else "movies"
    base = f"{SHOF_BASE}/{sec}/{cat}" if cat else f"{SHOF_BASE}/{sec}"
    url = base if page <= 1 else f"{base}/page/{page}"
    try:
        raw = http_get(url)
    except Exception as e:
        return {"items": [], "error": str(e)}
    seg = "serie" if is_series else "movie"
    items, seen = [], set()
    anchor_rx = re.compile(rf'<a[^>]+href=["\']({re.escape(SHOF_BASE)}/{seg}/[^"\'#?]+)["\'][^>]*>(.*?)</a>', re.I | re.S)
    for m in anchor_rx.finditer(raw):
        u = m.group(1).strip()
        if u in seen: continue
        seen.add(u)
        inner = m.group(2)
        im = re.search(r'data-src=["\']([^"\']+)["\']', inner) or re.search(r'src=["\'](https?://[^"\']+)["\']', inner)
        tm = re.search(r'alt=["\']([^"\']+)["\']', inner) or re.search(r'title=["\']([^"\']+)["\']', m.group(0))
        title = html_lib.unescape(tm.group(1).strip()) if tm else u.rsplit("/", 1)[-1]
        items.append({"id": u, "title": title, "poster": im.group(1) if im else "",
                      "type": "series" if is_series else "movie"})
    pages = [int(x) for x in re.findall(r'/page/(\d+)', raw)]
    return {"items": items, "max_page": max(pages, default=1)}

def shof_resolve(target_id):
    t = target_id.strip()
    if t.startswith("movie/"):
        mid = t[len("movie/"):]
        sources_url, referer = f"{SHOF_BASE}/streem/sources/movie/{mid}", f"{SHOF_BASE}/streem/watch/movie/{mid}"
    elif t.startswith("serie/"):
        rest = t[len("serie/"):]
        sources_url, referer = f"{SHOF_BASE}/streem/sources/serie/{rest}", f"{SHOF_BASE}/streem/watch/serie/{rest}"
    else:
        try:
            page = http_get(t)
        except Exception as e:
            return {"ok": False, "error": str(e), "sources": []}
        sm = re.search(rf'{re.escape(SHOF_BASE)}/streem/watch/(serie/\d+/\d+|movie/\d+)', page)
        if not sm:
            return {"ok": False, "error": "لم أجد streem", "sources": []}
        path = sm.group(1)
        sources_url, referer = f"{SHOF_BASE}/streem/sources/{path}", f"{SHOF_BASE}/streem/watch/{path}"
    def _try(srv):
        try:
            data = json.loads(http_post(sources_url, referer, {"key": SHOF_KEY, "server": str(srv)}, timeout=9))
        except Exception:
            return None
        if str(data.get("server_status", "")).lower() != "online":
            return None
        parsed = []
        for item in (data.get("sources") or []):
            file_url = (item.get("file") or "").strip()
            if not file_url: continue
            is_hls = ".m3u8" in file_url.lower() or "mpegurl" in (item.get("type") or "").lower()
            parsed.append({"url": file_url, "label": (item.get("label") or "").strip() or ("HLS" if is_hls else "MP4"),
                           "type": "hls" if is_hls else "mp4", "referer": referer})
        return parsed or None

    # كل السيرفرات بالتوازي — أول سيرفر يعيد مصادر يفوز
    with ThreadPoolExecutor(max_workers=4) as pool:
        for parsed in pool.map(_try, range(1, 5)):
            if parsed:
                return {"ok": True, "sources": parsed}
    return {"ok": False, "error": "كل السيرفرات offline", "sources": []}

# ============================================================
#  Shooflive
# ============================================================
SHOOL_BASE = "https://shooflive.watch"
SHOOL_API = f"{SHOOL_BASE}/wp-json/wp/v2"

def shool_categories(kind="movies"):
    try:
        data = fetch_json(f"{SHOOL_API}/categories?per_page=60&orderby=count&order=desc")
    except Exception:
        return []
    return [{"slug": str(c["id"]), "label": html_lib.unescape(c["name"])} for c in data if c.get("count", 0) > 0]

def shool_list(kind="movies", page=1, per_page=24, search="", cat=""):
    params = {"page": page, "per_page": per_page, "_embed": "wp:featuredmedia"}
    if search: params["search"] = search
    if cat: params["categories"] = cat
    url = f"{SHOOL_API}/{kind}?{urllib.parse.urlencode(params)}"
    try:
        raw, headers = http_get_full(url)
        data = json.loads(raw)
        max_page = wp_total_pages(headers)
    except Exception as e:
        return {"items": [], "error": str(e)}
    items = []
    for it in data:
        items.append({
            "id": it.get("slug"),
            "title": html_lib.unescape((it.get("title") or {}).get("rendered", "")),
            "poster": (it.get("_embedded", {}).get("wp:featuredmedia", [{}])[0].get("source_url", "")),
            "type": "series" if kind == "episodes" else "movie"
        })
    return {"items": items, "max_page": max_page}

EMBED_PATTERNS = {
    "ok.ru": r"ok\.ru/videoembed/",
    "vk.com": r"vk\.com/video_ext",
    "dailymotion": r"dailymotion\.com/",
    "youtube": r"(?:youtube\.com/embed/|youtu\.be/)",
    "vimeo": r"vimeo\.com/",
    "streamtape": r"streamtape\.com/",
    "mixdrop": r"mixdrop\.",
    "voe": r"voe\.",
    "streamwish": r"streamwish\.",
    "vidhide": r"vidhide",
    "filemoon": r"filemoon",
}

SKIP_HOSTS = ["shooflive", "fonts.", "api.w.org", "googleapis", "gstatic",
              "google-analytics", "googletagmanager", "facebook", "twitter",
              "telegram", "whatsapp", "jsdelivr", "plyr", "jquery", "wp.com", "gravatar"]

def shool_resolve(kind, slug):
    page_url = f"{SHOOL_BASE}/{kind}/{slug}/"
    try:
        raw = http_get(page_url)
    except Exception as e:
        return {"ok": False, "error": str(e), "sources": []}
    iframes = re.findall(r'<iframe[^>]+src=["\']([^"\']+)["\']', raw, re.I)
    data_urls = re.findall(r'data-(?:src|url|video|iframe)=["\']([^"\']+)["\']', raw, re.I)
    servers = []
    for u in iframes + data_urls:
        u = html_lib.unescape(u).strip()
        if not u.startswith("http"): continue
        if any(x in u for x in SKIP_HOSTS): continue
        host = "other"
        for name, pat in EMBED_PATTERNS.items():
            if re.search(pat, u): host = name; break
        servers.append({"url": u, "label": host, "type": "iframe"})
    return {"ok": True, "sources": servers[:20]}

# ============================================================
#  AloyTV
# ============================================================
ALOY_BASE = "https://aloytv.co"
ALOY_API = f"{ALOY_BASE}/wp-json/wp/v2"

def aloy_categories():
    try:
        data = fetch_json(f"{ALOY_API}/categories?per_page=50")
    except Exception:
        return []
    return [{"slug": str(c["id"]), "label": html_lib.unescape(c["name"])} for c in data if c.get("count", 0) > 0]

def aloy_list(page=1, per_page=20, search="", cat=""):
    p = {"page": page, "per_page": per_page, "_embed": "wp:featuredmedia"}
    if search: p["search"] = search
    if cat: p["categories"] = cat
    url = f"{ALOY_API}/posts?{urllib.parse.urlencode(p)}"
    try:
        raw, headers = http_get_full(url)
        data = json.loads(raw)
        max_page = wp_total_pages(headers)
    except Exception as e:
        return {"items": [], "error": str(e)}
    items = []
    for it in data:
        items.append({
            "id": it.get("slug"),
            "title": html_lib.unescape((it.get("title") or {}).get("rendered", "")),
            "poster": (it.get("_embedded", {}).get("wp:featuredmedia", [{}])[0].get("source_url", "")),
            "type": "movie"
        })
    return {"items": items, "max_page": max_page}

def aloy_resolve(slug):
    servers_url = f"{ALOY_BASE}/watch/{slug}/servers/"
    try:
        raw = http_get(servers_url, referer=f"{ALOY_BASE}/watch/{slug}/")
    except Exception as e:
        return {"ok": False, "error": str(e), "sources": []}
    urls = set(re.findall(r'https?://(?!aloytv\.co|fonts\.|api\.w\.org)[^\s"\'<>\\]+', raw))
    servers = [{"url": u, "label": "iframe", "type": "iframe"} for u in urls][:15]
    for s in servers:
        if "ok.ru" in s["url"]:
            try:
                ok_raw = http_get(s["url"], referer=s["url"])
                m = re.search(r'data-options="([^"]+)"', ok_raw)
                if m:
                    d = json.loads(html_lib.unescape(m.group(1)))
                    meta = d.get("flashvars", {}).get("metadata")
                    if isinstance(meta, str): meta = json.loads(meta)
                    if isinstance(meta, dict):
                        mp4 = [{"url": v.get("url"), "label": v.get("name", "mp4"), "type": "mp4", "referer": s["url"]}
                               for v in meta.get("videos", []) if v.get("url")]
                        hls = meta.get("hlsManifestUrl", "")
                        if mp4 or hls:
                            out = mp4[:]
                            if hls: out.append({"url": hls, "label": "HLS", "type": "hls", "referer": s["url"]})
                            return {"ok": True, "sources": out}
            except Exception:
                continue
    return {"ok": True, "sources": servers}

# ============================================================
#  Akwams
# ============================================================
AKW_BASE = "https://akwams.org"

def akw_categories(is_series):
    sec = "series" if is_series else "movies"
    try:
        raw = http_get(f"{AKW_BASE}/{sec}")
    except Exception:
        return []
    out, seen = [], set()
    for m in re.finditer(rf'href=["\']({re.escape(AKW_BASE)}/category/[^"\']+)["\'][^>]*>([^<]+)<', raw, re.I):
        u = m.group(1).strip()
        label = html_lib.unescape(m.group(2).strip())
        if u in seen or not label: continue
        is_ser = "مسلسلات" in label or "انمي" in label or "رمضان" in label
        if is_series and not is_ser: continue
        if not is_series and is_ser and "افلام" not in label: continue
        seen.add(u)
        out.append({"slug": u, "label": label})
    return out

def akw_list(is_series, cat="", page=1):
    if cat:
        url = cat if page <= 1 else f"{cat}page/{page}/"
    else:
        url = f"{AKW_BASE}/category/أفلام-اجنبية/" if not is_series else f"{AKW_BASE}/category/مسلسلات/"
        if page > 1: url = f"{url}page/{page}/"
    try:
        raw = http_get(url)
    except Exception as e:
        return {"items": [], "error": str(e)}
    items, seen = [], set()
    blocks = re.split(r'<div[^>]*class=["\'][^"\']*entry-box[^"\']*["\'][^>]*>', raw, flags=re.I)
    for blk in blocks[1:]:
        chunk = blk[:2500]
        am = re.search(rf'href=["\']({re.escape(AKW_BASE)}/[^"\'#?]+)["\']', chunk, re.I)
        if not am: continue
        u = am.group(1).strip()
        if "/category/" in u or "/actor/" in u or u in seen: continue
        seen.add(u)
        im = re.search(r'data-src=["\']([^"\']+)["\']', chunk) or re.search(r'<img[^>]+src=["\'](https?://[^"\']+)["\']', chunk)
        tm = re.search(r'class=["\'][^"\']*entry-title[^"\']*["\'][^>]*>.*?<a[^>]*>([^<]+)<', chunk, re.I | re.S)
        title = html_lib.unescape(tm.group(1).strip()) if tm else u.rsplit("/", 1)[-1]
        items.append({"id": u, "title": title, "poster": im.group(1) if im else "",
                      "type": "series" if "/series/" in u else "movie"})
    pages = [int(x) for x in re.findall(r'/page/(\d+)', raw)]
    return {"items": items, "max_page": max(pages, default=1)}

def _unpack(p, a, c, k):
    abc = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
    def enc(n, b):
        if n == 0: return "0"
        r = []
        while n: r.append(abc[n % b]); n //= b
        return "".join(reversed(r))
    m = {}
    for i in range(c - 1, -1, -1):
        key = enc(i, a) if a <= 36 else str(i)
        m[key] = k[i] if i < len(k) and k[i] else key
    return re.sub(r"\b\w+\b", lambda x: m.get(x.group(0), x.group(0)), p)

def akw_resolve(item_url):
    clean = item_url.rstrip("/")
    try:
        raw = http_get(f"{clean}/watch", referer=item_url)
    except Exception as e:
        return {"ok": False, "error": str(e), "sources": []}
    mix = list(dict.fromkeys(re.findall(r'["\'](https?://(?:mixdrop|mxdrop)\.[^"\']+/e/[^"\']+)["\']', raw, re.I)))
    sources = []
    for i, eu in enumerate(mix[:3]):
        try:
            em = http_get(eu, referer=AKW_BASE)
            for sm in re.finditer(r"<script[^>]*>([\s\S]*?)</script>", em, re.I):
                sc = sm.group(1)
                if "eval(function(p,a,c,k,e,d)" not in sc: continue
                pm = re.search(r"return p\}\('((?:\\.|[^'\\])*)'\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*'((?:\\.|[^'\\])*)'\.split\('\|'\)", sc)
                if not pm: continue
                p_str = pm.group(1).replace("\\'", "'").replace("\\\\", "\\")
                unpacked = _unpack(p_str, int(pm.group(2)), int(pm.group(3)), pm.group(4).split("|"))
                wm = re.search(r'wurl\s*=\s*["\']([^"\']+)["\']', unpacked)
                if wm:
                    u = wm.group(1).strip()
                    if u.startswith("//"): u = "https:" + u
                    sources.append({"url": u, "label": f"Mixdrop {i+1}", "type": "mp4", "referer": "https://mxdrop.click/"})
                    break
        except Exception:
            continue
    if not sources:
        return {"ok": False, "error": "تعذر استخراج MP4", "sources": []}
    return {"ok": True, "sources": sources}

# ============================================================
#  AlwanLive — قنوات مباشرة (m3u8)
# ============================================================
ALWAN_BASE = "https://alwanlive.stream"
ALWAN_APP = f"{ALWAN_BASE}/app.js?v=20261009-PREMIUM"
ALWAN_HEADERS = {"User-Agent": UA, "Referer": ALWAN_BASE + "/", "Origin": ALWAN_BASE}

def alwan_channels():
    c = cache_get("alwan:channels")
    if c: return c
    try:
        raw = http_get(ALWAN_APP)
    except Exception as e:
        return {"items": [], "error": str(e)}

    channels = re.findall(r'id\s*:\s*(\d+)\s*,\s*name\s*:\s*["\']([^"\']+)["\']\s*,\s*url\s*:\s*["\']([^"\']+)["\']', raw)
    server_map = {}
    for cid, arr in re.findall(r'^\s*(\d+):\s*\[(.*?)\]', raw, re.M):
        server_map[int(cid)] = re.findall(r'"(https?://[^"]+)"', arr)

    items = []
    for cid_str, name, default_url in channels:
        cid = int(cid_str)
        candidates = server_map.get(cid, []) + [default_url]
        urls = list(dict.fromkeys(candidates))
        items.append({
            "id": cid,
            "title": name,
            "poster": "",
            "urls": urls,
            "type": "live",
        })
    cache_set("alwan:channels", items)
    return {"items": items, "max_page": 1}

def alwan_resolve(cid):
    try:
        data = alwan_channels()
    except Exception as e:
        return {"ok": False, "error": str(e), "sources": []}
    items = data.get("items", [])
    target = next((x for x in items if x["id"] == int(cid)), None)
    if not target:
        return {"ok": False, "error": "قناة غير موجودة", "sources": []}
    sources = []
    for idx, url in enumerate(target["urls"], 1):
        sources.append({
            "url": url,
            "label": f"سيرفر {idx}",
            "type": "hls" if ".m3u8" in url else "mp4",
            "referer": ALWAN_BASE + "/",
        })
    return {"ok": True, "sources": sources}

# ============================================================
#  الواجهة
# ============================================================
HTML_PAGE = r"""<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>UNIFIED PLAYER</title>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800;900&display=swap" rel="stylesheet"/>
<link rel="stylesheet" href="https://cdn.plyr.io/3.7.8/plyr.css"/>
<script src="https://cdn.jsdelivr.net/npm/hls.js@1.5.15/dist/hls.min.js"></script>
<script src="https://cdn.plyr.io/3.7.8/plyr.polyfilled.js"></script>
<style>
:root{--bg:#0a0e14;--surface:#141a24;--surface2:#1c2430;--surface3:#26303e;
--border:rgba(255,255,255,.08);--text:#f0f4f8;--muted:#94a3b8;
--red:#ef4444;--red2:#dc2626;--cyan:#06b6d4;--cyan2:#0891b2;--cyan3:#22d3ee;
--plyr-color-main:#ef4444}
*{box-sizing:border-box;margin:0;padding:0}
html,body{font-family:"Cairo",sans-serif;
background:radial-gradient(900px 600px at 90% -10%,rgba(239,68,68,.15),transparent 60%),
radial-gradient(900px 600px at -10% 110%,rgba(6,182,212,.15),transparent 60%),var(--bg);
color:var(--text);min-height:100vh}
button,input,select{font-family:inherit}
.container{max-width:1400px;margin:0 auto;padding:18px}
.topbar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;
padding:16px 22px;background:linear-gradient(135deg,rgba(239,68,68,.08),rgba(6,182,212,.08));
border:1px solid var(--border);border-radius:18px;margin-bottom:18px}
.brand{display:flex;align-items:center;gap:14px}
.logo{width:48px;height:48px;border-radius:14px;background:linear-gradient(135deg,var(--red),var(--cyan));
display:grid;place-items:center;font-weight:900;font-size:1.4rem;color:#fff}
.brand h1{font-size:1.3rem;background:linear-gradient(90deg,var(--red),var(--cyan3));
-webkit-background-clip:text;-webkit-text-fill-color:transparent;font-weight:900}
.brand p{font-size:.78rem;color:var(--muted);margin-top:2px}
.pill{padding:5px 14px;border-radius:999px;font-size:.76rem;font-weight:700;
background:var(--surface2);border:1px solid var(--border);color:var(--muted)}
.pill.red{background:rgba(239,68,68,.15);border-color:rgba(239,68,68,.4);color:var(--red)}
.pill.cyan{background:rgba(6,182,212,.15);border-color:rgba(6,182,212,.4);color:var(--cyan3)}
.srcbar{display:flex;gap:8px;margin-bottom:14px;flex-wrap:wrap}
.src-tab{padding:10px 18px;border-radius:10px;border:1px solid var(--border);
background:var(--surface2);color:var(--muted);cursor:pointer;font-weight:800;font-size:.88rem;transition:.2s}
.src-tab.active{background:linear-gradient(135deg,var(--red),var(--red2));color:#fff;border-color:var(--red)}
.src-tab:hover{transform:translateY(-1px)}
.tabs{display:flex;gap:8px;margin-bottom:14px;flex-wrap:wrap}
.tab{padding:8px 16px;border-radius:8px;border:1px solid var(--border);
background:var(--surface2);color:var(--muted);cursor:pointer;font-weight:700;font-size:.82rem}
.tab.active{background:var(--cyan);color:#0a0e14;border-color:var(--cyan)}
.controls{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:20px}
.search-input{flex:1;min-width:220px;padding:12px 16px;border-radius:12px;border:1px solid var(--border);
background:var(--surface);color:var(--text);outline:none;font-size:.92rem}
.search-input:focus{border-color:var(--cyan);box-shadow:0 0 0 3px rgba(6,182,212,.15)}
.cat-select{padding:12px 16px;border-radius:12px;border:1px solid var(--border);
background:var(--surface2);color:var(--text);font-weight:700;max-width:260px;cursor:pointer}
.btn-primary{padding:12px 26px;border-radius:12px;border:0;
background:linear-gradient(135deg,var(--red),var(--red2));color:#fff;font-weight:800;cursor:pointer}
.player-card{display:none;background:var(--surface);border:1px solid var(--border);
border-radius:18px;overflow:hidden;margin-bottom:22px;box-shadow:0 8px 40px rgba(0,0,0,.4)}
.player-card.show{display:block}
.stage{position:relative;width:100%;aspect-ratio:16/9;background:#000}
.stage .plyr,.stage video,.stage iframe{width:100%;height:100%;border:0}
.player-bar{padding:14px 18px;display:flex;flex-wrap:wrap;justify-content:space-between;
align-items:center;gap:12px;border-top:1px solid var(--border);background:var(--surface2)}
.now-title{font-size:1.05rem;font-weight:800}
.stream-info{font-size:.82rem;color:var(--muted);margin-top:4px;display:block}
.btn-ghost{background:var(--surface3);border:1px solid var(--border);color:var(--text);
padding:9px 16px;border-radius:10px;font-weight:700;cursor:pointer;font-size:.85rem}
.btn-ghost:hover{background:var(--red);border-color:var(--red);color:#fff}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:16px}
.card{background:var(--surface);border:1px solid var(--border);border-radius:16px;overflow:hidden;
cursor:pointer;text-align:right;color:var(--text);padding:0;transition:.25s}
.card:hover{transform:translateY(-5px);border-color:var(--red);box-shadow:0 12px 32px rgba(239,68,68,.25)}
.thumb{width:100%;aspect-ratio:16/10;background:var(--surface);overflow:hidden;display:grid;place-items:center}
.thumb img{width:100%;height:100%;object-fit:cover;display:block}
.thumb .live-badge{font-size:2rem}
.card-body{padding:12px 14px}
.card-title{font-size:.9rem;font-weight:700;line-height:1.4;display:-webkit-box;
-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:38px}
.servers-box{display:none;padding:16px 18px;background:var(--surface);border-top:1px solid var(--border)}
.servers-box.show{display:block}
.servers-box h4{margin:0 0 14px;font-size:.95rem;
background:linear-gradient(90deg,var(--red),var(--cyan));
-webkit-background-clip:text;-webkit-text-fill-color:transparent;font-weight:800}
.server-row{display:flex;gap:8px;align-items:center;margin-bottom:10px;flex-wrap:wrap;padding:10px;
background:var(--surface2);border:1px solid var(--border);border-radius:10px}
.server-url{flex:1;min-width:220px;background:var(--bg);border:1px solid var(--border);border-radius:8px;
padding:8px 12px;font-family:monospace;font-size:.72rem;direction:ltr;text-align:left;
color:var(--cyan3);word-break:break-all}
.copy-btn{background:linear-gradient(135deg,var(--cyan),var(--cyan2));color:#0a0e14;border:0;
padding:7px 14px;border-radius:8px;font-size:.78rem;font-weight:800;cursor:pointer}
.open-btn{background:var(--surface3);color:var(--text);border:1px solid var(--border);
padding:7px 14px;border-radius:8px;font-size:.78rem;font-weight:700;text-decoration:none}
.toast{position:fixed;bottom:26px;left:50%;transform:translateX(-50%) translateY(120px);
background:linear-gradient(135deg,var(--red),var(--red2));color:#fff;padding:13px 26px;
border-radius:10px;font-size:.9rem;font-weight:700;transition:.35s;z-index:999}
.toast.show{transform:translateX(-50%) translateY(0)}
.toast.cyan{background:linear-gradient(135deg,var(--cyan),var(--cyan2));color:#0a0e14}
.spinner{width:22px;height:22px;border:3px solid var(--surface3);border-top-color:var(--red);
border-radius:50%;animation:spin .8s linear infinite;display:inline-block;vertical-align:middle}
@keyframes spin{to{transform:rotate(360deg)}}
.empty{text-align:center;padding:60px 20px;color:var(--muted)}
</style>
</head>
<body>
<div class="container">
  <header class="topbar">
    <div class="brand">
      <div class="logo">U</div>
      <div><h1>UNIFIED PLAYER</h1><p>6 مواقع • سورس واحد • مشغل مباشر</p></div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;">
      <span class="pill red" id="statusPill">● جاهز</span>
      <span class="pill cyan">Plyr + HLS</span>
    </div>
  </header>

  <div class="srcbar" id="srcbar"></div>
  <div class="tabs" id="kindTabs"></div>

  <div class="controls" id="controls">
    <input class="search-input" id="searchInput" placeholder="🔍 ابحث..."/>
    <select class="cat-select" id="catSelect"><option value="">📁 الكل</option></select>
    <button class="btn-primary" id="searchBtn">🔍 بحث</button>
  </div>

  <section class="player-card" id="playerCard">
    <div class="stage" id="stage"></div>
    <div class="player-bar">
      <div style="flex:1;min-width:200px;">
        <h2 class="now-title" id="nowTitle">—</h2>
        <span class="stream-info" id="streamInfo">—</span>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn-ghost" id="copyMainBtn" style="display:none;">📋 نسخ</button>
        <button class="btn-ghost" id="serversBtn" style="display:none;">📡 السيرفرات</button>
        <button class="btn-ghost" id="closeBtn">✕ إغلاق</button>
      </div>
    </div>
    <div class="servers-box" id="serversBox"></div>
  </section>

  <div class="grid" id="grid"></div>
</div>
<div class="toast" id="toast"></div>

<script>
let src="cima", kind="movies", page=1, cat="", q="";
let plyr=null, hls=null, curUrl="";

const $=id=>document.getElementById(id);
const grid=$("grid"),statusPill=$("statusPill"),srcbar=$("srcbar"),kindTabs=$("kindTabs");
const playerCard=$("playerCard"),stage=$("stage"),nowTitle=$("nowTitle"),streamInfo=$("streamInfo");
const closeBtn=$("closeBtn"),serversBtn=$("serversBtn"),serversBox=$("serversBox");
const copyMainBtn=$("copyMainBtn"),searchInput=$("searchInput"),searchBtn=$("searchBtn"),catSelect=$("catSelect");
const controls=$("controls");

const SOURCES=[
  {id:"cima", label:"CimaWbas"},
  {id:"shof", label:"Shoffree"},
  {id:"shool", label:"Shooflive"},
  {id:"aloy", label:"AloyTV"},
  {id:"akw", label:"Akwams"},
  {id:"alwan", label:"AlwanLive 📺"},
];

function renderSrcbar(){
  srcbar.innerHTML=SOURCES.map(s=>`<button class="src-tab ${s.id===src?'active':''}" onclick="switchSrc('${s.id}')">${s.label}</button>`).join('');
}
function renderKindTabs(){
  let tabs=[];
  if(src==="cima") tabs=[];
  else if(src==="shof") tabs=[["movies","أفلام"],["series","مسلسلات"]];
  else if(src==="shool") tabs=[["movies","أفلام"],["episodes","حلقات"]];
  else if(src==="aloy") tabs=[["movies","أفلام"]];
  else if(src==="akw") tabs=[["movies","أفلام"],["series","مسلسلات"]];
  else if(src==="alwan") tabs=[["live","📺 قنوات مباشرة"]];
  kindTabs.innerHTML=tabs.map(([k,l])=>`<button class="tab ${k===kind?'active':''}" onclick="switchKind('${k}')">${l}</button>`).join('');
}

function toast(m,c){
  const t=$("toast");t.textContent=m;t.className="toast show"+(c?" cyan":"");
  clearTimeout(t._tm);t._tm=setTimeout(()=>t.classList.remove("show"),2200);
}
function copy(txt){
  navigator.clipboard.writeText(txt).then(()=>toast("✅ نسخ",true)).catch(()=>{
    const ta=document.createElement("textarea");ta.value=txt;document.body.appendChild(ta);
    ta.select();document.execCommand("copy");document.body.removeChild(ta);toast("✅ نسخ",true);
  });
}

function cleanup(){
  if(hls){hls.destroy();hls=null;}
  if(plyr){plyr.destroy();plyr=null;}
  stage.innerHTML="";
  serversBox.classList.remove("show");serversBox.innerHTML="";
  serversBtn.style.display="none";copyMainBtn.style.display="none";curUrl="";
}

async function loadCats(){
  catSelect.innerHTML='<option value="">📁 الكل</option>';
  if(src==="alwan"){catSelect.style.display="none";searchInput.placeholder="🔍 ابحث في القنوات...";return;}
  catSelect.style.display="inline-block";searchInput.placeholder="🔍 ابحث...";
  try{
    const r=await fetch(`/api/cats?src=${src}&kind=${kind}`);
    const cats=await r.json();
    cats.forEach(c=>{
      const o=document.createElement("option");o.value=c.slug;o.textContent="📁 "+c.label;
      catSelect.appendChild(o);
    });
  }catch(e){}
}

async function loadList(){
  grid.innerHTML="";
  statusPill.innerHTML='<span class="spinner" style="width:12px;height:12px;border-width:2px;"></span> تحميل...';
  try{
    const url=`/api/list?src=${src}&kind=${kind}&page=${page}&cat=${encodeURIComponent(cat)}&q=${encodeURIComponent(q)}`;
    const data=await (await fetch(url)).json();
    statusPill.textContent="● متصل";
    let items=data.items||[];
    if(src==="alwan" && q){
      items=items.filter(x=>x.title.includes(q));
    }
    if(!items.length){
      grid.innerHTML='<div class="empty">😕 لا نتائج</div>';return;
    }
    items.forEach(m=>{
      const b=document.createElement("button");b.className="card";
      const thumb=m.poster?`<img src="${m.poster}" loading="lazy"/>`:(m.type==="live"?`<span class="live-badge">📺</span>`:"");
      b.innerHTML=`<div class="thumb">${thumb}</div><div class="card-body"><div class="card-title">${m.title}</div></div>`;
      b.onclick=()=>playItem(m);
      grid.appendChild(b);
    });
  }catch(e){
    statusPill.textContent="● خطأ";
    grid.innerHTML='<div class="empty">❌ خطأ في التحميل</div>';
    console.error(e);
  }
}

function switchSrc(s){
  src=s; kind=(s==="alwan")?"live":"movies";
  page=1;cat="";q="";searchInput.value="";
  renderSrcbar();renderKindTabs();
  loadCats().then(loadList);
}
function switchKind(k){
  kind=k;page=1;cat="";q="";searchInput.value="";
  renderKindTabs();loadCats().then(loadList);
}

function renderServers(list){
  if(!list||!list.length){serversBtn.style.display="none";return;}
  serversBtn.style.display="inline-block";
  serversBox.innerHTML='<h4>📡 السيرفرات</h4>';
  list.forEach(s=>{
    const row=document.createElement("div");row.className="server-row";
    row.innerHTML=`
      <span class="copy-btn" style="background:var(--surface3);color:var(--text)">${s.label||'srv'}</span>
      <span class="server-url">${s.url}</span>
      <button class="copy-btn">📋 نسخ</button>
      <a class="open-btn" href="${s.url}" target="_blank">▶ فتح</a>`;
    row.querySelector(".copy-btn:last-of-type").onclick=()=>copy(s.url);
    serversBox.appendChild(row);
  });
}

async function playItem(m){
  cleanup();
  playerCard.classList.add("show");
  playerCard.scrollIntoView({behavior:"smooth",block:"start"});
  nowTitle.textContent=m.title;
  streamInfo.innerHTML='<span class="spinner" style="width:12px;height:12px;border-width:2px;"></span> جاري الاستخراج...';

  let endpoint=`/api/resolve?src=${src}`;
  if(src==="cima") endpoint+=`&id=${encodeURIComponent(m.id)}`;
  else if(src==="shof") endpoint+=`&id=${encodeURIComponent(m.id)}`;
  else if(src==="shool") endpoint+=`&kind=${kind}&id=${encodeURIComponent(m.id)}`;
  else if(src==="aloy") endpoint+=`&id=${encodeURIComponent(m.id)}`;
  else if(src==="akw") endpoint+=`&id=${encodeURIComponent(m.id)}`;
  else if(src==="alwan") endpoint+=`&id=${encodeURIComponent(m.id)}`;

  try{
    const data=await (await fetch(endpoint)).json();
    renderServers(data.sources);
    if(!data.ok || !data.sources || !data.sources.length){
      streamInfo.textContent="❌ "+(data.error||"لا يوجد مصدر");
      return;
    }
    const first=data.sources[0];
    const v=document.createElement("video");v.playsInline=true;v.controls=true;
    stage.appendChild(v);
    curUrl=first.url;
    copyMainBtn.style.display="inline-block";
    copyMainBtn.onclick=()=>copy(first.url);

    const proxied=(u,ref)=>`/proxy?url=${encodeURIComponent(u)}&ref=${encodeURIComponent(ref||'')}`;

    if(first.type==="hls" && window.Hls && Hls.isSupported()){
      hls=new Hls();
      hls.loadSource(proxied(first.url, first.referer));
      hls.attachMedia(v);
      hls.on(Hls.Events.MANIFEST_PARSED,()=>{plyr=new Plyr(v,{autoplay:true});});
      streamInfo.innerHTML=`✅ مباشر — ${first.label||"HLS"}`;
    } else {
      v.src=proxied(first.url, first.referer);
      plyr=new Plyr(v,{autoplay:true});
      streamInfo.innerHTML=`✅ يعمل — ${first.label||first.type}`;
    }
  }catch(e){
    streamInfo.textContent="❌ خطأ في الاتصال";
    console.error(e);
  }
}

closeBtn.onclick=()=>{cleanup();playerCard.classList.remove("show");};
serversBtn.onclick=()=>serversBox.classList.toggle("show");
searchBtn.onclick=()=>{q=searchInput.value.trim();page=1;loadList();};
searchInput.addEventListener("keydown",e=>{if(e.key==="Enter"){q=searchInput.value.trim();page=1;loadList();}});
catSelect.onchange=()=>{cat=catSelect.value;page=1;loadList();};

renderSrcbar();renderKindTabs();loadCats().then(loadList);
</script>
</body>
</html>
"""

# ============================================================
#  API Router
# ============================================================
class Handler(BaseHTTPRequestHandler):
    def _send(self, body, ctype="text/html; charset=utf-8", status=200):
        if isinstance(body, str): body = body.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        p = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(p.query)
        try:
            if p.path == "/":
                return self._send(HTML_PAGE)
            if p.path == "/api/cats":
                return self._cats(qs)
            if p.path == "/api/list":
                return self._list(qs)
            if p.path == "/api/resolve":
                return self._resolve(qs)
            if p.path == "/proxy":
                return self._proxy(qs)
            self._send("404", "text/plain", 404)
        except Exception as e:
            self._send(json.dumps({"ok": False, "error": str(e)}, ensure_ascii=False),
                       "application/json; charset=utf-8")

    def _cats(self, qs):
        src = qs.get("src", ["cima"])[0]
        kind = qs.get("kind", ["movies"])[0]
        if src == "cima": data = cima_categories()
        elif src == "shof": data = shof_categories(kind == "series")
        elif src == "shool": data = shool_categories(kind)
        elif src == "aloy": data = aloy_categories()
        elif src == "akw": data = akw_categories(kind == "series")
        elif src == "alwan": data = []
        else: data = []
        self._send(json.dumps(data, ensure_ascii=False), "application/json; charset=utf-8")

    def _list(self, qs):
        src = qs.get("src", ["cima"])[0]
        kind = qs.get("kind", ["movies"])[0]
        try:
            page = max(1, min(50, int(qs.get("page", ["1"])[0])))
        except ValueError:
            page = 1
        cat = qs.get("cat", [""])[0]
        q = qs.get("q", [""])[0]
        if src == "cima": data = cima_list(cat or "online-movies3", page)
        elif src == "shof": data = shof_list(kind == "series", cat, page)
        elif src == "shool": data = shool_list("episodes" if kind == "episodes" else "movies", page, 24, q, cat)
        elif src == "aloy": data = aloy_list(page, 20, q, cat)
        elif src == "akw": data = akw_list(kind == "series", cat, page)
        elif src == "alwan": data = alwan_channels()
        else: data = {"items": []}
        self._send(json.dumps(data, ensure_ascii=False), "application/json; charset=utf-8")

    def _resolve(self, qs):
        src = qs.get("src", ["cima"])[0]
        id_ = qs.get("id", [""])[0]
        kind = qs.get("kind", ["movies"])[0]
        if src == "cima": data = cima_resolve(id_)
        elif src == "shof": data = shof_resolve(id_)
        elif src == "shool": data = shool_resolve(kind, id_)
        elif src == "aloy": data = aloy_resolve(id_)
        elif src == "akw": data = akw_resolve(id_)
        elif src == "alwan": data = alwan_resolve(id_)
        else: data = {"ok": False, "sources": []}
        self._send(json.dumps(data, ensure_ascii=False), "application/json; charset=utf-8")

    def _proxy(self, qs):
        target = qs.get("url", [""])[0]
        ref = qs.get("ref", [""])[0] or UA
        if not target.startswith("http"):
            return self._send("bad", "text/plain", 400)
        headers = {"User-Agent": UA, "Referer": ref}
        if "Origin" in ref or "alwanlive" in ref:
            headers["Origin"] = "https://alwanlive.stream"
        if "Range" in self.headers:
            headers["Range"] = self.headers["Range"]
        req = urllib.request.Request(target, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=25, context=SSL_CTX) as resp:
                ctype = resp.headers.get("Content-Type", "")
                if "mpegurl" in ctype.lower() or ".m3u8" in target.lower():
                    text = resp.read().decode("utf-8", "ignore")
                    def prox(u):
                        abs_u = urllib.parse.urljoin(target, u)
                        return f"/proxy?url={urllib.parse.quote(abs_u, safe='')}&ref={urllib.parse.quote(ref, safe='')}"
                    out = []
                    for line in text.splitlines():
                        s = line.strip()
                        if s and not s.startswith("#"):
                            out.append(prox(s))
                        elif s.startswith("#"):
                            # مفاتيح التشفير وخرائط التهيئة تحمل URI="..." — بدونها يفشل البث
                            out.append(re.sub(r'URI="([^"]+)"', lambda m: f'URI="{prox(m.group(1))}"', line))
                        else:
                            out.append(line)
                    data = "\n".join(out).encode("utf-8")
                    self.send_response(200)
                    self.send_header("Content-Type", "application/vnd.apple.mpegurl")
                    self.send_header("Content-Length", str(len(data)))
                    self.send_header("Access-Control-Allow-Origin", "*")
                    self.send_header("Cache-Control", "no-cache")
                    self.end_headers()
                    self.wfile.write(data)
                    return
                self.send_response(resp.status)
                for h in ("Content-Type", "Content-Length", "Content-Range", "Accept-Ranges"):
                    v = resp.headers.get(h)
                    if v: self.send_header(h, v)
                self.end_headers()
                while True:
                    chunk = resp.read(65536)
                    if not chunk: break
                    self.wfile.write(chunk)
        except Exception as e:
            self.send_error(502, str(e))

    def log_message(self, fmt, *args):
        if args and "/api/" in str(args[0]):
            print(f"[api] {args[0]}")


if __name__ == "__main__":
    port = 8080
    print("=" * 60)
    print(" 🔥 UNIFIED PLAYER — 6 مواقع في سورس واحد")
    print(f" 🌐 http://127.0.0.1:{port}")
    print("=" * 60)
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()