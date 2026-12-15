import html as html_lib
import http.client
import json
import os
import re
import socketserver
import ssl
import subprocess
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None


wecima_API_BASE = 'https://wecima.bar/api.php'
wecima_API_HEADERS = {'User-Agent': 'okhttp/4.12.0', 'X-App-Key': 'sv_x9k2m7p4q8n3r6t1w5y0z', 'X-App-Sig': '0de08ec6cd0526dcc699041ed8e6dfb3', 'X-App-Chk': 'cebe2159', 'X-Device-ID': '3b29c9ef4e872d8a', 'X-Device-Name': 'Samsung SM-S901B'}
wecima_HOST = '127.0.0.1'
wecima_PORT = 8089
wecima_SSL_CTX = ssl.create_default_context()

def wecima_api_get(params: dict) -> dict | list:
    qs = urllib.parse.urlencode(params)
    url = f'{wecima_API_BASE}?{qs}'
    req = urllib.request.Request(url, headers=wecima_API_HEADERS, method='GET')
    with urllib.request.urlopen(req, timeout=18, context=wecima_SSL_CTX) as resp:
        raw = resp.read().decode('utf-8', errors='ignore')
        return json.loads(raw)

def wecima_normalize_post(p: dict) -> dict:
    is_series = bool(p.get('series_slug') or p.get('season_slug'))
    return {'id': p.get('id'), 'realid': p.get('realid') or p.get('id'), 'title': p.get('title') or '', 'thumbnail': p.get('thumbnail') or '', 'year': p.get('release-year') or '', 'is_series': is_series, 'series_slug': p.get('series_slug') or '', 'season_slug': p.get('season_slug') or '', 'meta': p.get('meta') or {}}

class wecima_WeCimaBarHandler(BaseHTTPRequestHandler):

    def log_message(self, fmt, *args):
        pass

    def _send_json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(parsed.query)
        if parsed.path == '/':
            body = HTML_PAGE.encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        try:
            if parsed.path == '/api/categories':
                return self._send_json(wecima_api_get({'action': 'categories'}))
            if parsed.path == '/api/posts':
                params = {'action': 'posts', 'page': qs.get('page', ['1'])[0], 'per_page': '20'}
                if qs.get('search', [''])[0].strip():
                    params['search'] = qs['search'][0].strip()
                elif qs.get('category', [''])[0].strip():
                    params['category'] = qs['category'][0].strip()
                else:
                    params['type'] = 'all'
                data = wecima_api_get(params)
                posts = [wecima_normalize_post(p) for p in data.get('posts') or []]
                return self._send_json({'posts': posts, 'total': data.get('total', len(posts)), 'total_pages': data.get('total_pages', 1), 'page': data.get('page', 1)})
            if parsed.path == '/api/detail':
                pid = qs.get('id', [''])[0]
                data = wecima_api_get({'action': 'posts', 'id': pid})
                arr = data.get('posts') or []
                post = wecima_normalize_post(arr[0]) if arr else {}
                seasons = []
                if post.get('series_slug'):
                    seasons = wecima_api_get({'action': 'seasons', 'series_slug': post['series_slug']})
                    if not isinstance(seasons, list):
                        seasons = []
                return self._send_json({'post': post, 'seasons': seasons})
            if parsed.path == '/api/episodes':
                slug = qs.get('season_slug', [''])[0]
                data = wecima_api_get({'action': 'posts', 'season_slug': slug, 'page': '1', 'per_page': '100'})
                eps = [wecima_normalize_post(p) for p in data.get('posts') or []]
                eps.sort(key=lambda x: int(str((x.get('meta') or {}).get('number') or '0') or 0))
                return self._send_json(eps)
            if parsed.path == '/api/stream':
                rid = qs.get('realid', [''])[0]
                return self._send_json(wecima_api_get({'action': 'stream', 'realid': rid}))
            if parsed.path == '/proxy':
                target = qs.get('url', [''])[0]
                ua = qs.get('ua', [''])[0] or wecima_API_HEADERS['User-Agent']
                if not target.startswith('http'):
                    self.send_error(400)
                    return
                headers = {'User-Agent': ua}
                if 'Range' in self.headers:
                    headers['Range'] = self.headers['Range']
                req = urllib.request.Request(target, headers=headers)
                with urllib.request.urlopen(req, timeout=25, context=wecima_SSL_CTX) as resp:
                    ctype = resp.headers.get('Content-Type', 'application/octet-stream')
                    if 'mpegurl' in ctype.lower() or '.m3u8' in target.lower():
                        text = resp.read().decode('utf-8', errors='ignore')
                        rewritten = []
                        for line in text.splitlines():
                            s = line.strip()
                            if s and (not s.startswith('#')):
                                abs_u = urllib.parse.urljoin(target, s)
                                rewritten.append(f'/proxy?url={urllib.parse.quote(abs_u, safe='')}&ua={urllib.parse.quote(ua, safe='')}')
                            else:
                                rewritten.append(line)
                        out = '\n'.join(rewritten).encode('utf-8')
                        self.send_response(200)
                        self.send_header('Content-Type', 'application/vnd.apple.mpegurl')
                        self.send_header('Content-Length', str(len(out)))
                        self.end_headers()
                        self.wfile.write(out)
                        return
                    self.send_response(resp.status)
                    for h in ('Content-Type', 'Content-Length', 'Content-Range', 'Accept-Ranges'):
                        v = resp.headers.get(h)
                        if v:
                            self.send_header(h, v)
                    self.end_headers()
                    while True:
                        chunk = resp.read(65536)
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                return
        except urllib.error.HTTPError as e:
            self.send_error(e.code, str(e))
            return
        except Exception as e:
            self._send_json({'error': str(e)}, 500)
            return
        self.send_error(404)


hackers_iq_HOST = '127.0.0.1'
hackers_iq_PORT = 8092
hackers_iq_API_BASE = 'https://wecima.bar/api.php'
hackers_iq_API_HEADERS = {'User-Agent': 'okhttp/4.12.0', 'X-App-Key': 'sv_x9k2m7p4q8n3r6t1w5y0z', 'X-App-Sig': '0de08ec6cd0526dcc699041ed8e6dfb3', 'X-App-Chk': 'cebe2159', 'X-Device-ID': '3b29c9ef4e872d8a', 'X-Device-Name': 'Samsung SM-S901B'}
hackers_iq_SSL_CTX = ssl.create_default_context()
hackers_iq__CACHE: OrderedDict[str, tuple[object, float]] = OrderedDict()
hackers_iq__CACHE_LOCK = threading.Lock()
hackers_iq_CACHE_TTL = 900

def hackers_iq_cache_get(key: str):
    with hackers_iq__CACHE_LOCK:
        entry = hackers_iq__CACHE.get(key)
        if entry is None:
            return None
        val, ts = entry
        if time.time() - ts < hackers_iq_CACHE_TTL:
            hackers_iq__CACHE.move_to_end(key)
            return val
        del hackers_iq__CACHE[key]
        return None

def hackers_iq_cache_set(key: str, val: object) -> None:
    with hackers_iq__CACHE_LOCK:
        hackers_iq__CACHE[key] = (val, time.time())
        hackers_iq__CACHE.move_to_end(key)
        if len(hackers_iq__CACHE) > 800:
            hackers_iq__CACHE.popitem(last=False)

def hackers_iq_api_get(params: dict, use_cache: bool=True):
    qs = urllib.parse.urlencode(params)
    cache_key = f'api:{qs}'
    if use_cache:
        cached = hackers_iq_cache_get(cache_key)
        if cached is not None:
            return cached
    url = f'{hackers_iq_API_BASE}?{qs}'
    req = urllib.request.Request(url, headers=hackers_iq_API_HEADERS, method='GET')
    with urllib.request.urlopen(req, timeout=18, context=hackers_iq_SSL_CTX) as resp:
        data = json.loads(resp.read().decode('utf-8', errors='ignore'))
        if use_cache:
            hackers_iq_cache_set(cache_key, data)
        return data

def hackers_iq_normalize_post(p: dict) -> dict:
    meta = p.get('meta') or {}
    series_slug = p.get('series_slug') or p.get('serienameslug') or ''
    season_slug = p.get('season_slug') or ''
    is_series = bool(series_slug or season_slug or p.get('series_info'))
    thumb = p.get('thumbnail') or meta.get('poster') or ''
    if not thumb and isinstance(p.get('series_info'), dict):
        thumb = p['series_info'].get('thumbnail') or ''
    return {'id': p.get('id'), 'realid': p.get('realid') or p.get('id'), 'title': p.get('title') or '', 'thumbnail': thumb, 'year': p.get('release-year') or meta.get('year') or '', 'is_series': is_series, 'series_slug': series_slug, 'season_slug': season_slug, 'story': p.get('story') or meta.get('story') or '', 'meta': meta}

def hackers_iq_deduplicate_posts(posts: list[dict]) -> list[dict]:
    seen: set[str] = set()
    unique: list[dict] = []
    for p in posts:
        if p['is_series'] and p['series_slug']:
            key = f's:{p['series_slug']}'
        elif p['is_series'] and p['season_slug']:
            key = f'sn:{p['season_slug']}'
        else:
            key = f'id:{p['id']}'
        if key in seen:
            continue
        seen.add(key)
        unique.append(p)
    return unique

def hackers_iq_is_series_category(cat_name: str) -> bool:
    c = urllib.parse.unquote_plus(cat_name or '')
    return any((k in c for k in ('مسلسلات', 'رمضان', 'برامج', 'عروض')))

def hackers_iq_fetch_bulk_posts(media_type: str, category: str, search: str, ui_page: int) -> dict:
    pages_per_ui = 3
    start_page = (ui_page - 1) * pages_per_ui + 1
    clean_cat = urllib.parse.unquote_plus(category or '')
    if search:
        with ThreadPoolExecutor(max_workers=2) as pool:
            f_ser = pool.submit(hackers_iq_api_get, {'action': 'posts', 'search': search, 'type': 'series', 'page': str(ui_page), 'per_page': '50'})
            f_all = pool.submit(hackers_iq_api_get, {'action': 'posts', 'search': search, 'page': str(ui_page), 'per_page': '50'})
            res_ser, res_all = (f_ser.result(), f_all.result())
        raw = [hackers_iq_normalize_post(p) for p in (res_ser.get('posts') or []) + (res_all.get('posts') or [])]
        return {'posts': hackers_iq_deduplicate_posts(raw), 'total': max(int(res_ser.get('total') or 0), int(res_all.get('total') or 0)), 'total_pages': max(int(res_ser.get('total_pages') or 1), int(res_all.get('total_pages') or 1)), 'page': ui_page}
    if media_type == 'all' and (not clean_cat):
        with ThreadPoolExecutor(max_workers=4) as pool:
            f_m1 = pool.submit(hackers_iq_api_get, {'action': 'posts', 'page': str(ui_page * 2 - 1), 'per_page': '40', 'type': 'movies'})
            f_m2 = pool.submit(hackers_iq_api_get, {'action': 'posts', 'page': str(ui_page * 2), 'per_page': '40', 'type': 'movies'})
            f_s1 = pool.submit(hackers_iq_api_get, {'action': 'posts', 'page': str(ui_page * 2 - 1), 'per_page': '40', 'type': 'series'})
            f_s2 = pool.submit(hackers_iq_api_get, {'action': 'posts', 'page': str(ui_page * 2), 'per_page': '40', 'type': 'series'})
            rm1, rm2, rs1, rs2 = (f_m1.result(), f_m2.result(), f_s1.result(), f_s2.result())
        m_list = [hackers_iq_normalize_post(x) for x in (rm1.get('posts') or []) + (rm2.get('posts') or [])]
        s_list = [hackers_iq_normalize_post(x) for x in (rs1.get('posts') or []) + (rs2.get('posts') or [])]
        interleaved: list[dict] = []
        for i in range(max(len(m_list), len(s_list))):
            if i < len(m_list):
                interleaved.append(m_list[i])
            if i < len(s_list):
                interleaved.append(s_list[i])
        total = int(rm1.get('total') or 0) + int(rs1.get('total') or 0)
        tp = max(int(rm1.get('total_pages') or 1), int(rs1.get('total_pages') or 1)) // 2
        return {'posts': hackers_iq_deduplicate_posts(interleaved), 'total': total, 'total_pages': max(1, tp), 'page': ui_page}

    def fetch_one(p_num: int):
        params = {'action': 'posts', 'page': str(p_num), 'per_page': '50'}
        if clean_cat:
            params['category'] = clean_cat
            if hackers_iq_is_series_category(clean_cat):
                params['type'] = 'series'
        elif media_type == 'movie':
            params['type'] = 'movies'
        elif media_type == 'series':
            params['type'] = 'series'
        return hackers_iq_api_get(params)
    with ThreadPoolExecutor(max_workers=3) as pool:
        results = list(pool.map(fetch_one, range(start_page, start_page + pages_per_ui)))
    raw_posts: list[dict] = []
    total = int(results[0].get('total') or 0) if results else 0
    tp = int(results[0].get('total_pages') or 1) if results else 1
    for res in results:
        for p in res.get('posts') or []:
            raw_posts.append(hackers_iq_normalize_post(p))
    return {'posts': hackers_iq_deduplicate_posts(raw_posts), 'total': total, 'total_pages': max(1, (tp + pages_per_ui - 1) // pages_per_ui), 'page': ui_page}

def hackers_iq_warmup_cache() -> None:
    try:
        with ThreadPoolExecutor(max_workers=4) as pool:
            pool.submit(hackers_iq_api_get, {'action': 'categories'})
            pool.submit(hackers_iq_fetch_bulk_posts, 'all', '', '', 1)
            pool.submit(hackers_iq_fetch_bulk_posts, 'movie', '', '', 1)
            pool.submit(hackers_iq_fetch_bulk_posts, 'series', '', '', 1)
    except Exception:
        pass

class hackers_iq_HackersIQHandler(BaseHTTPRequestHandler):

    def log_message(self, fmt, *args):
        pass

    def _send_json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(parsed.query)
        if parsed.path == '/':
            body = HTML_PAGE.encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        try:
            if parsed.path == '/api/categories':
                return self._send_json(hackers_iq_api_get({'action': 'categories'}))
            if parsed.path == '/api/posts':
                ui_page = max(1, int(qs.get('page', ['1'])[0]))
                mtype = qs.get('type', ['all'])[0]
                cat = qs.get('category', [''])[0].strip()
                search = qs.get('search', [''])[0].strip()
                return self._send_json(hackers_iq_fetch_bulk_posts(mtype, cat, search, ui_page))
            if parsed.path == '/api/detail':
                pid = qs.get('id', [''])[0]
                data = hackers_iq_api_get({'action': 'posts', 'id': pid})
                arr = data.get('posts') or []
                post = hackers_iq_normalize_post(arr[0]) if arr else {}
                seasons = []
                if post.get('series_slug'):
                    seasons = hackers_iq_api_get({'action': 'seasons', 'series_slug': post['series_slug']})
                    if not isinstance(seasons, list):
                        seasons = []
                return self._send_json({'post': post, 'seasons': seasons})
            if parsed.path == '/api/episodes':
                slug = qs.get('season_slug', [''])[0]
                first = hackers_iq_api_get({'action': 'posts', 'season_slug': slug, 'page': '1', 'per_page': '100'})
                raw_eps = list(first.get('posts') or [])
                tp = int(first.get('total_pages') or 1)
                if tp > 1:
                    with ThreadPoolExecutor(max_workers=6) as pool:
                        more = list(pool.map(lambda p: hackers_iq_api_get({'action': 'posts', 'season_slug': slug, 'page': str(p), 'per_page': '100'}), range(2, min(tp + 1, 12))))
                    for m in more:
                        raw_eps.extend(m.get('posts') or [])
                eps = [hackers_iq_normalize_post(p) for p in raw_eps]
                eps.sort(key=lambda x: int(str((x.get('meta') or {}).get('number') or '0') or 0))
                return self._send_json(eps)
            if parsed.path == '/api/all-seasons-episodes':
                series_slug = qs.get('series_slug', [''])[0]
                seasons = hackers_iq_api_get({'action': 'seasons', 'series_slug': series_slug})
                if not isinstance(seasons, list):
                    seasons = []

                def fetch_season_all(s_obj: dict):
                    s_slug = s_obj.get('slug') or s_obj.get('season_slug') or ''
                    s_name = s_obj.get('name') or s_obj.get('title') or s_slug
                    first = hackers_iq_api_get({'action': 'posts', 'season_slug': s_slug, 'page': '1', 'per_page': '100'})
                    raw_eps = list(first.get('posts') or [])
                    tp = int(first.get('total_pages') or 1)
                    if tp > 1:
                        with ThreadPoolExecutor(max_workers=4) as p2:
                            more = list(p2.map(lambda p: hackers_iq_api_get({'action': 'posts', 'season_slug': s_slug, 'page': str(p), 'per_page': '100'}), range(2, min(tp + 1, 10))))
                        for m in more:
                            raw_eps.extend(m.get('posts') or [])
                    eps = [hackers_iq_normalize_post(p) for p in raw_eps]
                    eps.sort(key=lambda x: int(str((x.get('meta') or {}).get('number') or '0') or 0))
                    for e in eps:
                        e['season_label'] = s_name
                    return eps
                all_eps: list[dict] = []
                with ThreadPoolExecutor(max_workers=8) as pool:
                    for chunk in pool.map(fetch_season_all, seasons):
                        all_eps.extend(chunk)
                return self._send_json(all_eps)
            if parsed.path == '/api/stream':
                rid = qs.get('realid', [''])[0]
                return self._send_json(hackers_iq_api_get({'action': 'stream', 'realid': rid}, use_cache=False))
            if parsed.path == '/api/bulk-streams':
                ids = [x.strip() for x in qs.get('ids', [''])[0].split(',') if x.strip()][:50]

                def fetch_s(rid: str):
                    try:
                        d = hackers_iq_api_get({'action': 'stream', 'realid': rid}, use_cache=False)
                        return {'realid': rid, 'url': d.get('url', '')}
                    except Exception:
                        return {'realid': rid, 'url': ''}
                with ThreadPoolExecutor(max_workers=8) as pool:
                    out = list(pool.map(fetch_s, ids))
                return self._send_json(out)
            if parsed.path == '/img-proxy':
                target = qs.get('url', [''])[0]
                if not target.startswith('http'):
                    self.send_error(400)
                    return
                cached_img = hackers_iq_cache_get(f'img:{target}')
                if cached_img is not None:
                    ctype, data = cached_img
                else:
                    req = urllib.request.Request(target, headers={'User-Agent': hackers_iq_API_HEADERS['User-Agent']})
                    with urllib.request.urlopen(req, timeout=10, context=hackers_iq_SSL_CTX) as resp:
                        ctype = resp.headers.get('Content-Type', 'image/jpeg')
                        data = resp.read()
                    hackers_iq_cache_set(f'img:{target}', (ctype, data))
                self.send_response(200)
                self.send_header('Content-Type', ctype)
                self.send_header('Cache-Control', 'public, max-age=86400')
                self.send_header('Content-Length', str(len(data)))
                self.end_headers()
                self.wfile.write(data)
                return
            if parsed.path == '/download':
                target = qs.get('url', [''])[0]
                title = qs.get('title', ['video'])[0]
                ua = qs.get('ua', [''])[0] or hackers_iq_API_HEADERS['User-Agent']
                if not target.startswith('http'):
                    self.send_error(400)
                    return
                safe_name = ''.join((ch if ch.isalnum() or ch in ' _-' else '_' for ch in title)).strip()[:60] or 'video'
                ext = '.m3u8' if '.m3u8' in target.lower() else '.mp4'
                req = urllib.request.Request(target, headers={'User-Agent': ua})
                with urllib.request.urlopen(req, timeout=30, context=hackers_iq_SSL_CTX) as resp:
                    self.send_response(200)
                    self.send_header('Content-Type', resp.headers.get('Content-Type', 'application/octet-stream'))
                    if resp.headers.get('Content-Length'):
                        self.send_header('Content-Length', resp.headers.get('Content-Length'))
                    self.send_header('Content-Disposition', f'attachment; filename="{safe_name}{ext}"')
                    self.end_headers()
                    while True:
                        chunk = resp.read(65536)
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                return
            if parsed.path == '/proxy':
                target = qs.get('url', [''])[0]
                ua = qs.get('ua', [''])[0] or hackers_iq_API_HEADERS['User-Agent']
                if not target.startswith('http'):
                    self.send_error(400)
                    return
                headers = {'User-Agent': ua}
                if 'Range' in self.headers:
                    headers['Range'] = self.headers['Range']
                req = urllib.request.Request(target, headers=headers)
                with urllib.request.urlopen(req, timeout=25, context=hackers_iq_SSL_CTX) as resp:
                    ctype = resp.headers.get('Content-Type', 'application/octet-stream')
                    if 'mpegurl' in ctype.lower() or '.m3u8' in target.lower():
                        text = resp.read().decode('utf-8', errors='ignore')
                        rewritten = []
                        for line in text.splitlines():
                            s = line.strip()
                            if s and (not s.startswith('#')):
                                abs_u = urllib.parse.urljoin(target, s)
                                rewritten.append(f'/proxy?url={urllib.parse.quote(abs_u, safe='')}&ua={urllib.parse.quote(ua, safe='')}')
                            else:
                                rewritten.append(line)
                        out = '\n'.join(rewritten).encode('utf-8')
                        self.send_response(200)
                        self.send_header('Content-Type', 'application/vnd.apple.mpegurl')
                        self.send_header('Content-Length', str(len(out)))
                        self.end_headers()
                        self.wfile.write(out)
                        return
                    self.send_response(resp.status)
                    for h in ('Content-Type', 'Content-Length', 'Content-Range', 'Accept-Ranges'):
                        v = resp.headers.get(h)
                        if v:
                            self.send_header(h, v)
                    self.end_headers()
                    while True:
                        chunk = resp.read(65536)
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                return
        except urllib.error.HTTPError as e:
            self.send_error(e.code, str(e))
            return
        except Exception as e:
            self._send_json({'error': str(e)}, 500)
            return
        self.send_error(404)


akwam_BASE_URL = 'https://akwams.org'
akwam_WEB_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'
akwam_HOST = '0.0.0.0'
akwam_PORT = 8091
akwam_SSL_CTX = ssl.create_default_context()

def akwam_http_get(url: str, referer: str=akwam_BASE_URL, timeout: int=25) -> str:
    safe_url = urllib.parse.quote(url, safe=':/?&=%#')
    cmd = ['curl', '-sSL', '--compressed', '--http1.1', '--max-time', str(timeout), '-A', akwam_WEB_UA, '-H', 'Accept-Language: ar,en;q=0.9', '-e', referer, safe_url]
    try:
        out = subprocess.check_output(cmd, timeout=timeout + 3)
        return out.decode('utf-8', errors='ignore')
    except FileNotFoundError:
        req = urllib.request.Request(safe_url, headers={'User-Agent': akwam_WEB_UA, 'Referer': referer, 'Accept-Language': 'ar,en;q=0.9'})
        with urllib.request.urlopen(req, timeout=timeout, context=akwam_SSL_CTX) as resp:
            return resp.read().decode('utf-8', errors='ignore')

def akwam_unpack_js(p: str, a: int, c: int, k: list[str]) -> str:
    alphabet = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'

    def encode_base(n: int, base: int) -> str:
        if n == 0:
            return '0'
        res = []
        while n:
            res.append(alphabet[n % base])
            n //= base
        return ''.join(reversed(res))
    mapping = {}
    for i in range(c - 1, -1, -1):
        key = encode_base(i, a) if a <= 36 else str(i)
        if a > 36:
            first = '' if i < a else encode_base(i // a, a)
            rem = i % a
            second = chr(rem + 29) if rem > 35 else alphabet[rem]
            key = first + second
        mapping[key] = k[i] if i < len(k) and k[i] else key
    return re.sub('\\b\\w+\\b', lambda m: mapping.get(m.group(0), m.group(0)), p)

def akwam_parse_categories(raw_html: str, section: str) -> list[dict]:
    cats = []
    seen = set()
    for m in re.finditer(f"""href=["']({re.escape(akwam_BASE_URL)}/category/[^"']+)["'][^>]*>([^<]+)<""", raw_html, re.I):
        u = m.group(1).strip()
        label = html_lib.unescape(m.group(2).strip())
        if not label or u in seen:
            continue
        is_ser = 'مسلسلات' in label or 'انمي' in label or 'رمضان' in label or ('/series' in u)
        if section == 'series' and (not is_ser):
            continue
        if section == 'movies' and is_ser and ('افلام' not in label):
            continue
        seen.add(u)
        cats.append({'url': u, 'label': label})
    return cats

def akwam_parse_cards(raw_html: str) -> list[dict]:
    items = []
    seen = set()
    blocks = re.split('<div[^>]*class=["\'][^"\']*entry-box[^"\']*["\'][^>]*>', raw_html, flags=re.I)
    for blk in blocks[1:]:
        chunk = blk[:2500]
        am = re.search(f"""href=["']({re.escape(akwam_BASE_URL)}/[^"'#?]+)["']""", chunk, re.I)
        if not am:
            continue
        url = am.group(1).strip()
        if '/category/' in url or '/actor/' in url or url in seen:
            continue
        seen.add(url)
        im = re.search('data-src=["\']([^"\']+)["\']', chunk, re.I) or re.search('<img[^>]+src=["\'](https?://[^"\']+)["\']', chunk, re.I)
        poster = im.group(1).strip() if im else ''
        tm = re.search('class=["\'][^"\']*entry-title[^"\']*["\'][^>]*>.*?<a[^>]*>([^<]+)<', chunk, re.I | re.S) or re.search('alt=["\']([^"\']+)["\']', chunk, re.I)
        title = html_lib.unescape(tm.group(1).strip()) if tm else url.rstrip('/').rsplit('/', 1)[-1]
        is_series = '/series/' in url or 'مسلسل' in title
        items.append({'id': url, 'title': title, 'poster': poster, 'type': 'series' if is_series else 'movie'})
    return items

def akwam_get_series_episodes(series_url: str) -> list[dict]:
    raw = akwam_http_get(series_url)
    eps = []
    seen = set()
    for m in re.finditer(f"""href=["']({re.escape(akwam_BASE_URL)}/[^"'#?]+)["'][^>]*>(.*?)</a>""", raw, re.I | re.S):
        u = m.group(1).strip()
        if '/series/' in u or '/category/' in u or '/actor/' in u or (u in seen):
            continue
        txt = html_lib.unescape(re.sub('<[^>]+>|\\s+', ' ', m.group(2)).strip())
        if 'حلقة' in txt or 'الحلقة' in txt or 'episode' in u.lower() or ('الحلقة' in urllib.parse.unquote(u)):
            seen.add(u)
            nm = re.search('(\\d+)', txt) or re.search('(\\d+)', urllib.parse.unquote(u))
            ep_num = int(nm.group(1)) if nm else len(eps) + 1
            eps.append({'num': ep_num, 'title': txt or f'الحلقة {ep_num}', 'id': u})
    eps.sort(key=lambda x: x['num'])
    return eps

def akwam_extract_mxdrop_mp4(embed_url: str) -> tuple[str, str] | None:
    raw = akwam_http_get(embed_url, referer=akwam_BASE_URL)
    for sm in re.finditer('<script[^>]*>([\\s\\S]*?)</script>', raw, re.I):
        sc = sm.group(1)
        if 'eval(function(p,a,c,k,e,d)' not in sc:
            continue
        pm = re.search("return p\\}\\('((?:\\\\.|[^'\\\\])*)'\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)\\s*,\\s*'((?:\\\\.|[^'\\\\])*)'\\.split\\('\\|'\\)", sc)
        if not pm:
            continue
        p_str = pm.group(1).replace("\\'", "'").replace('\\\\', '\\')
        a = int(pm.group(2))
        c = int(pm.group(3))
        k = pm.group(4).split('|')
        unpacked = akwam_unpack_js(p_str, a, c, k)
        wm = re.search('wurl\\s*=\\s*["\']([^"\']+)["\']', unpacked)
        if wm:
            u = wm.group(1).strip()
            if u.startswith('//'):
                u = 'https:' + u
            return (u, 'https://mxdrop.click/')
    return None

def akwam_resolve_stream(item_url: str) -> dict:
    clean = item_url.rstrip('/')
    watch_url = f'{clean}//watch'
    raw = akwam_http_get(watch_url, referer=item_url)
    mix_urls = list(dict.fromkeys(re.findall('["\'](https?://(?:mixdrop|mxdrop)\\.[^"\']+/e/[^"\']+)["\']', raw, re.I)))
    if not mix_urls:
        return {'ok': False, 'error': 'لم يتم العثور على سيرفر Mixdrop'}
    sources = []
    for idx, eu in enumerate(mix_urls[:3]):
        res = akwam_extract_mxdrop_mp4(eu)
        if res:
            mp4_url, ref = res
            sources.append({'url': mp4_url, 'label': f'سيرفر {idx + 1} (MP4)', 'referer': ref})
    if not sources:
        return {'ok': False, 'error': 'تعذر استخراج رابط MP4 من سيرفرات Mixdrop'}
    return {'ok': True, 'sources': sources}

class akwam_AkwamsHandler(BaseHTTPRequestHandler):

    def log_message(self, fmt, *args):
        pass

    def _send_json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(parsed.query)
        if parsed.path == '/':
            body = HTML_PAGE.encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        try:
            if parsed.path == '/api/categories':
                sec = 'series' if qs.get('type', ['movies'])[0] == 'series' else 'movies'
                return self._send_json(akwam_parse_categories(akwam_http_get(f'{akwam_BASE_URL}/{sec}'), sec))
            if parsed.path == '/api/list':
                sec = 'series' if qs.get('type', ['movies'])[0] == 'series' else 'movies'
                cat = qs.get('cat', [''])[0].strip()
                page = int(qs.get('page', ['1'])[0] or '1')
                base = cat.rstrip('/') if cat else f'{akwam_BASE_URL}/{sec}'
                url = base if page <= 1 else f'{base}/page/{page}/'
                return self._send_json(akwam_parse_cards(akwam_http_get(url)))
            if parsed.path == '/api/search':
                q = qs.get('q', [''])[0].strip()
                raw = akwam_http_get(f'{akwam_BASE_URL}/?s={urllib.parse.quote(q)}')
                return self._send_json(akwam_parse_cards(raw))
            if parsed.path == '/api/episodes':
                return self._send_json(akwam_get_series_episodes(qs.get('url', [''])[0]))
            if parsed.path == '/api/resolve':
                return self._send_json(akwam_resolve_stream(qs.get('url', [''])[0]))
            if parsed.path == '/proxy':
                target = qs.get('url', [''])[0]
                ref = qs.get('ref', ['https://mxdrop.click/'])[0] or 'https://mxdrop.click/'
                if not target.startswith('http'):
                    self.send_error(400)
                    return
                headers = {'User-Agent': akwam_WEB_UA, 'Referer': ref}
                if 'Range' in self.headers:
                    headers['Range'] = self.headers['Range']
                req = urllib.request.Request(target, headers=headers)
                with urllib.request.urlopen(req, timeout=25, context=akwam_SSL_CTX) as resp:
                    self.send_response(resp.status)
                    for h in ('Content-Type', 'Content-Length', 'Content-Range', 'Accept-Ranges'):
                        v = resp.headers.get(h)
                        if v:
                            self.send_header(h, v)
                    self.end_headers()
                    while True:
                        chunk = resp.read(65536)
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                return
        except urllib.error.HTTPError as e:
            self.send_error(e.code, str(e))
            return
        except Exception as e:
            self._send_json({'error': str(e)}, 500)
            return
        self.send_error(404)


aloytv_BASE = 'https://aloytv.co'
aloytv_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'

def aloytv_fetch_text(url, referer=f'{aloytv_BASE}/'):
    last_err = None
    for _ in range(3):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': aloytv_UA, 'Referer': referer})
            return urllib.request.urlopen(req, timeout=20).read().decode('utf-8', 'ignore')
        except Exception as e:
            last_err = e
    raise last_err

def aloytv_resolve_stream(slug):
    servers_url = f'{aloytv_BASE}/watch/{slug}/servers/'
    page_html = aloytv_fetch_text(servers_url, referer=f'{aloytv_BASE}/{slug}/')
    urls = sorted(set(re.findall('https?://(?!aloytv\\.co|fonts\\.|api\\.w\\.org|wp-statistics|bvtpk\\.com|tagivi\\.com|static\\.cloudflareinsights)[^\\s\\"\'<>\\\\]+', page_html)))
    servers = [u for u in urls if not u.endswith('aloytv.app/') and (not u.endswith('aloytv.blog/')) and (not u.endswith('aloytv.tech/'))]
    ok_links = [s for s in servers if 'ok.ru/videoembed/' in s]
    for ok_url in ok_links:
        try:
            ok_html = aloytv_fetch_text(ok_url, referer=ok_url)
            m = re.search('data-options="([^"]+)"', ok_html)
            if not m:
                continue
            data = json.loads(html.unescape(m.group(1)))
            meta = data.get('flashvars', {}).get('metadata')
            if isinstance(meta, str):
                meta = json.loads(meta)
            if not isinstance(meta, dict):
                continue
            mp4s = [{'quality': v.get('name', 'mp4'), 'url': v.get('url')} for v in meta.get('videos', []) if v.get('url')]
            hls = meta.get('hlsManifestUrl', '')
            if mp4s or hls:
                return {'mode': 'direct', 'hls': hls, 'mp4': mp4s, 'servers': servers}
        except Exception:
            continue
    return {'mode': 'no_direct', 'hls': '', 'mp4': [], 'servers': servers}

class aloytv_Handler(http.server.BaseHTTPRequestHandler):

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == '/':
            body = HTML_PAGE.encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif parsed.path == '/api/resolve':
            qs = urllib.parse.parse_qs(parsed.query)
            slug = qs.get('slug', [''])[0]
            try:
                res = aloytv_resolve_stream(slug)
            except Exception as e:
                res = {'mode': 'error', 'error': str(e)}
            body = json.dumps(res, ensure_ascii=False).encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        else:
            self.send_response(404)
            self.end_headers()

    def log_message(self, format, *args):
        pass


myseed_BASE_URL = 'https://m.myseed.tv'
myseed_GATEWAY_REFERER = 'https://d.myseed.tv/'
myseed_WEB_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'
myseed_HOST = '0.0.0.0'
myseed_PORT = 8090
myseed_SSL_CTX = ssl.create_default_context()
myseed_MOVIE_CATEGORIES = [{'slug': 'arabic-movies/', 'label': 'أفلام عربية'}, {'slug': 'foreign-movies/', 'label': 'أفلام أجنبية'}, {'slug': 'turkish-movies/', 'label': 'أفلام تركية'}, {'slug': 'indian-movies/', 'label': 'أفلام هندية'}, {'slug': 'asian-movies/', 'label': 'أفلام آسيوية'}, {'slug': 'netflix/netflix-movies/', 'label': 'أفلام نتفليكس'}, {'slug': 'animation-movies/', 'label': 'أفلام أنيميشن'}, {'slug': 'dubbed-movies/', 'label': 'أفلام مدبلجة'}, {'slug': 'افلام-كلاسيكيه/', 'label': 'أفلام كلاسيكية'}, {'slug': 'مسرحيات-عربي/', 'label': 'مسرحيات عربية'}]
myseed_SERIES_CATEGORIES = [{'slug': 'arabic-series/', 'label': 'مسلسلات عربية'}, {'slug': 'foreign-series/', 'label': 'مسلسلات أجنبية'}, {'slug': 'turkish-series/', 'label': 'مسلسلات تركية'}, {'slug': 'مسلسلات-مصريه/', 'label': 'مسلسلات مصرية'}, {'slug': 'مسلسلات-كوريه/', 'label': 'مسلسلات كورية'}, {'slug': 'مسلسلات-هندية/', 'label': 'مسلسلات هندية'}, {'slug': 'netflix/netflix-series/', 'label': 'مسلسلات نتفليكس'}, {'slug': 'cartoon-series/', 'label': 'مسلسلات كرتون'}, {'slug': 'dubbed-series/', 'label': 'مسلسلات مدبلجة'}, {'slug': 'مسلسلات-رمضان/ramadan-series-2026/', 'label': 'رمضان 2026'}, {'slug': 'مسلسلات-رمضان/ramadan-series-2025/', 'label': 'رمضان 2025'}, {'slug': 'مسلسلات-رمضان/ramadan-series-2024/', 'label': 'رمضان 2024'}, {'slug': 'مسلسلات-رمضان/ramadan-series-2023/', 'label': 'رمضان 2023'}, {'slug': 'برامج-تلفزيونية/', 'label': 'برامج تلفزيونية'}, {'slug': 'wwe-shows/', 'label': 'مصارعة'}]

def myseed_http_get(url: str, referer: str=myseed_BASE_URL, timeout: int=30, cookie_file: str | None=None) -> str:
    safe_url = urllib.parse.quote(url, safe=':/?&=%#')
    cmd = ['curl', '-sSL', '--compressed', '--http1.1', '--max-time', str(timeout), '-A', myseed_WEB_UA, '-H', 'Accept-Language: ar,en;q=0.9', '-e', referer]
    if cookie_file:
        cmd.extend(['-c', cookie_file, '-b', cookie_file])
    cmd.append(safe_url)
    last_err = None
    for _ in range(2):
        try:
            out = subprocess.check_output(cmd, timeout=timeout + 3)
            return out.decode('utf-8', errors='ignore')
        except FileNotFoundError:
            req = urllib.request.Request(safe_url, headers={'User-Agent': myseed_WEB_UA, 'Referer': referer, 'Accept-Language': 'ar,en;q=0.9'})
            with urllib.request.urlopen(req, timeout=timeout, context=myseed_SSL_CTX) as resp:
                return resp.read().decode('utf-8', errors='ignore')
        except Exception as e:
            last_err = e
    raise last_err

def myseed_parse_catalog_cards(raw_html: str, is_series: bool) -> list[dict]:
    if not raw_html:
        return []
    card_rx = re.compile(f"""<a[^>]+href=["']({re.escape(myseed_BASE_URL)}/[^"'<>]+/)["'][^>]*title=["']([^"']+)["'][^>]*class=["'][^"']*movie__block[^"']*["'][^>]*>(.*?)</a>""", re.IGNORECASE | re.DOTALL)
    data_src_rx = re.compile('data-src=["\']([^"\']+)["\']', re.IGNORECASE)
    src_rx = re.compile('src=["\'](https?://[^"\']+)["\']', re.IGNORECASE)
    year_rx = re.compile('\\b(19\\d{2}|20\\d{2})\\b')
    seen = set()
    items = []
    for m in card_rx.finditer(raw_html):
        url = m.group(1).strip()
        if '/category/' in url or '/find/' in url or url in seen:
            continue
        seen.add(url)
        title = html_lib.unescape(m.group(2).strip())
        inner = m.group(3)
        pm = data_src_rx.search(inner) or src_rx.search(inner)
        poster = pm.group(1).strip() if pm else ''
        ym = year_rx.search(title)
        items.append({'id': url, 'title': title, 'poster': poster, 'year': ym.group(1) if ym else '', 'type': 'series' if is_series else 'movie'})
    return items

def myseed_load_list(is_series: bool, cat_slug: str, page: int) -> list[dict]:
    slug = cat_slug.strip().lstrip('/')
    if not slug:
        cats = ['arabic-series/', 'foreign-series/', 'turkish-series/', 'مسلسلات-كوريه/', 'مسلسلات-رمضان/ramadan-series-2026/'] if is_series else ['arabic-movies/', 'foreign-movies/', 'turkish-movies/', 'indian-movies/', 'asian-movies/']

        def fetch_one(s: str) -> list[dict]:
            u = f'{myseed_BASE_URL}/category/{s}' if page <= 1 else f'{myseed_BASE_URL}/category/{s}page/{page}/'
            try:
                return myseed_parse_catalog_cards(myseed_http_get(u), is_series)
            except Exception:
                return []
        with ThreadPoolExecutor(max_workers=5) as ex:
            chunks = list(ex.map(fetch_one, cats))
        merged, seen = ([], set())
        max_len = max((len(c) for c in chunks), default=0)
        for i in range(max_len):
            for c in chunks:
                if i < len(c) and c[i]['id'] not in seen:
                    seen.add(c[i]['id'])
                    merged.append(c[i])
        return merged
    if not slug.endswith('/'):
        slug += '/'
    u = f'{myseed_BASE_URL}/category/{slug}' if page <= 1 else f'{myseed_BASE_URL}/category/{slug}page/{page}/'
    return myseed_parse_catalog_cards(myseed_http_get(u), is_series)

def myseed_extract_meta(raw_html: str, prop: str) -> str:
    rx = re.compile(f"""<meta[^>]+(?:property|name)=["']{re.escape(prop)}["'][^>]+content=["']([^"']+)["']""", re.IGNORECASE)
    m = rx.search(raw_html)
    return html_lib.unescape(m.group(1).strip()) if m else ''

def myseed_get_series_detail(url: str) -> dict:
    clean = url.rstrip('/')
    raw = myseed_http_get(f'{clean}/')
    plot = myseed_extract_meta(raw, 'og:description') or 'لا يوجد وصف متاح'
    thumb = myseed_extract_meta(raw, 'og:image')
    title = myseed_extract_meta(raw, 'og:title')
    m_prefix = re.search(f'{re.escape(myseed_BASE_URL)}/(.+?)-s\\d+-eps\\d+', f'{clean}/', re.I)
    slug_prefix = m_prefix.group(1) if m_prefix else None

    def parse_eps(season_html: str) -> list[dict]:
        seen = set()
        eps = []
        cont = re.search('episodes__list[^>]*>(.*?)</ul>', season_html, re.I | re.S)
        if cont:
            for m in re.finditer(f"""<a[^>]+href=["']({re.escape(myseed_BASE_URL)}/[^"'<>]+)["'][^>]*>(.*?)</a>""", cont.group(1), re.I | re.S):
                ep_url = m.group(1).strip().rstrip('/')
                if ep_url.endswith('/watch') or ep_url.endswith('/download') or ep_url in seen:
                    continue
                seen.add(ep_url)
                inner = m.group(2)
                nm = re.search('epi__num[^>]*>.*?(\\d+)', inner, re.I | re.S) or re.search('(?:eps|episode|الحلقة)-?(\\d+)', ep_url, re.I)
                ep_num = int(nm.group(1)) if nm else len(eps) + 1
                eps.append({'num': ep_num, 'title': f'الحلقة {ep_num}', 'id': f'{ep_url}/watch/'})
        if not eps:
            for m in re.finditer(f"""<a[^>]+href=["']({re.escape(myseed_BASE_URL)}/[^"'<>]+eps\\d+/?)["'][^>]*>""", season_html, re.I):
                ep_url = m.group(1).strip().rstrip('/')
                if ep_url.endswith('/watch') or ep_url.endswith('/download') or ep_url in seen:
                    continue
                if slug_prefix and slug_prefix.lower() not in ep_url.lower():
                    continue
                seen.add(ep_url)
                nm = re.search('eps(\\d+)', ep_url, re.I)
                ep_num = int(nm.group(1)) if nm else len(eps) + 1
                eps.append({'num': ep_num, 'title': f'الحلقة {ep_num}', 'id': f'{ep_url}/watch/'})
        eps.sort(key=lambda x: x['num'])
        return eps
    season_urls = list(dict.fromkeys(re.findall(f"""data-url=["']({re.escape(myseed_BASE_URL)}/selary/[^"']+)["']""", raw, re.I)))
    seasons = {}
    if len(season_urls) > 1:
        with ThreadPoolExecutor(max_workers=4) as ex:
            fetched = list(ex.map(lambda u: (u, myseed_http_get(u)), season_urls))
        for idx, (_, s_html) in enumerate(fetched, 1):
            eps = parse_eps(s_html)
            if eps:
                seasons[str(idx)] = eps
    if not seasons:
        eps = parse_eps(raw)
        seasons['1'] = eps if eps else [{'num': 1, 'title': 'الحلقة 1', 'id': f'{clean}/watch/'}]
    return {'title': title, 'plot': plot, 'poster': thumb, 'seasons': seasons}

def myseed_resolve_stream(watch_or_post_url: str) -> dict:
    clean = watch_or_post_url.strip().rstrip('/')
    watch_url = f'{clean}/' if clean.endswith('/watch') else f'{clean}/watch/'
    fd, cfile = tempfile.mkstemp(prefix='ms_c_', suffix='.txt')
    os.close(fd)
    try:
        watch_html = myseed_http_get(watch_url, cookie_file=cfile)
        vm = re.search('(/vids\\.php\\?t=[a-f0-9]+)', watch_html, re.I)
        if not vm:
            return {'ok': False, 'error': 'لم يتم العثور على vids.php'}
        vids_html = myseed_http_get(f'{myseed_BASE_URL}{vm.group(1)}', referer=watch_url, cookie_file=cfile)
        gm = re.search('(https://d\\.myseed\\.tv/player-gateway\\.php[^"\'<> ]+)', vids_html, re.I)
        if not gm:
            return {'ok': False, 'error': 'لم يتم العثور على player-gateway'}
        gateway_url = gm.group(1).replace('&amp;', '&')
        gateway_html = myseed_http_get(gateway_url, referer=f'{myseed_BASE_URL}/', cookie_file=cfile)
        sm = re.search('<source[^>]+src=["\']([^"\']+)["\']', gateway_html, re.I) or re.search('(https?://[^\\s"\'<>]+\\.(?:mp4|m3u8)[^\\s"\'<>]*)', gateway_html, re.I)
        if not sm:
            return {'ok': False, 'error': 'لم يتم العثور على رابط الفيديو داخل المشغل'}
        stream_url = sm.group(1).strip()
        is_hls = '.m3u8' in stream_url.lower()
        return {'ok': True, 'url': stream_url, 'type': 'hls' if is_hls else 'mp4', 'referer': myseed_GATEWAY_REFERER}
    finally:
        try:
            os.remove(cfile)
        except OSError:
            pass

class myseed_MySeedHandler(BaseHTTPRequestHandler):

    def log_message(self, fmt, *args):
        pass

    def _send_json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(parsed.query)
        if parsed.path == '/':
            body = HTML_PAGE.encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        try:
            if parsed.path == '/api/categories':
                t = qs.get('type', ['movie'])[0]
                return self._send_json(myseed_SERIES_CATEGORIES if t == 'series' else myseed_MOVIE_CATEGORIES)
            if parsed.path == '/api/list':
                t = qs.get('type', ['movie'])[0]
                cat = qs.get('cat', [''])[0]
                page = int(qs.get('page', ['1'])[0] or '1')
                return self._send_json(myseed_load_list(t == 'series', cat, page))
            if parsed.path == '/api/search':
                t = qs.get('type', ['movie'])[0]
                q = qs.get('q', [''])[0].strip()
                st = 'series' if t == 'series' else 'movies'
                raw = myseed_http_get(f'{myseed_BASE_URL}/find/?word={urllib.parse.quote(q)}&type={st}')
                return self._send_json(myseed_parse_catalog_cards(raw, t == 'series'))
            if parsed.path == '/api/series':
                return self._send_json(myseed_get_series_detail(qs.get('url', [''])[0]))
            if parsed.path == '/api/resolve':
                return self._send_json(myseed_resolve_stream(qs.get('url', [''])[0]))
            if parsed.path == '/proxy':
                target = qs.get('url', [''])[0]
                ref = qs.get('ref', [myseed_GATEWAY_REFERER])[0] or myseed_GATEWAY_REFERER
                if not target.startswith('http'):
                    self.send_error(400)
                    return
                headers = {'User-Agent': myseed_WEB_UA, 'Referer': ref}
                if 'Range' in self.headers:
                    headers['Range'] = self.headers['Range']
                req = urllib.request.Request(target, headers=headers)
                with urllib.request.urlopen(req, timeout=25, context=myseed_SSL_CTX) as resp:
                    ctype = resp.headers.get('Content-Type', 'application/octet-stream')
                    if 'mpegurl' in ctype.lower() or '.m3u8' in target.lower():
                        text = resp.read().decode('utf-8', errors='ignore')
                        rewritten = []
                        for line in text.splitlines():
                            s = line.strip()
                            if s and (not s.startswith('#')):
                                abs_u = urllib.parse.urljoin(target, s)
                                rewritten.append(f'/proxy?url={urllib.parse.quote(abs_u, safe='')}&ref={urllib.parse.quote(ref, safe='')}')
                            else:
                                rewritten.append(line)
                        out = '\n'.join(rewritten).encode('utf-8')
                        self.send_response(200)
                        self.send_header('Content-Type', 'application/vnd.apple.mpegurl')
                        self.send_header('Content-Length', str(len(out)))
                        self.end_headers()
                        self.wfile.write(out)
                        return
                    self.send_response(resp.status)
                    for h in ('Content-Type', 'Content-Length', 'Content-Range', 'Accept-Ranges'):
                        v = resp.headers.get(h)
                        if v:
                            self.send_header(h, v)
                    self.end_headers()
                    while True:
                        chunk = resp.read(65536)
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                return
        except urllib.error.HTTPError as e:
            self.send_error(e.code, str(e))
            return
        except Exception as e:
            self._send_json({'error': str(e)}, 500)
            return
        self.send_error(404)


sswdd_SSL_CTX = ssl.create_default_context()
sswdd_SSL_CTX.check_hostname = False
sswdd_SSL_CTX.verify_mode = ssl.CERT_NONE
sswdd_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
sswdd__CACHE = OrderedDict()
sswdd__CACHE_TTL = 900

def sswdd_cache_get(k):
    if k in sswdd__CACHE:
        v, t = sswdd__CACHE[k]
        if time.time() - t < sswdd__CACHE_TTL:
            return v
        del sswdd__CACHE[k]
    return None

def sswdd_cache_set(k, v):
    sswdd__CACHE[k] = (v, time.time())
    if len(sswdd__CACHE) > 500:
        sswdd__CACHE.popitem(last=False)

def sswdd_http_get(url, referer=None, timeout=25):
    c = sswdd_cache_get('t:' + url)
    if c:
        return c
    last = None
    for _ in range(3):
        try:
            safe = urllib.parse.quote(url, safe=':/?&=%#')
            h = {'User-Agent': sswdd_UA, 'Accept-Language': 'ar,en;q=0.9'}
            if referer:
                h['Referer'] = referer
            req = urllib.request.Request(safe, headers=h)
            data = urllib.request.urlopen(req, timeout=timeout, context=sswdd_SSL_CTX).read().decode('utf-8', 'ignore')
            sswdd_cache_set('t:' + url, data)
            return data
        except Exception as e:
            last = e
            time.sleep(0.3)
    raise last

def sswdd_http_post(url, referer, data, timeout=25):
    encoded = urllib.parse.urlencode(data).encode('utf-8')
    req = urllib.request.Request(url, data=encoded, headers={'User-Agent': sswdd_UA, 'Referer': referer, 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/x-www-form-urlencoded'}, method='POST')
    return urllib.request.urlopen(req, timeout=timeout, context=sswdd_SSL_CTX).read().decode('utf-8', 'ignore')

def sswdd_fetch_json(url, referer=None):
    c = sswdd_cache_get('j:' + url)
    if c:
        return c
    data = json.loads(sswdd_http_get(url, referer))
    sswdd_cache_set('j:' + url, data)
    return data
sswdd_CIMA_BASE = 'https://cimawbas.sbs'
sswdd_CIMA_CATS = [('online-movies3', 'أفلام أونلاين'), ('indian-movies1', 'هندية'), ('turkish-movies', 'تركية')]

def sswdd_cima_categories():
    return [{'slug': s, 'label': l} for s, l in sswdd_CIMA_CATS]

def sswdd_cima_list(cat, page=1):
    url = f'{sswdd_CIMA_BASE}/category.php?cat={cat}&page={page}'
    raw = sswdd_http_get(url, referer=sswdd_CIMA_BASE + '/')
    items, seen = ([], set())
    for m in re.finditer('<a[^>]+href=["\\\']([^"\\\']*watch\\.php\\?vid=([a-f0-9]+)[^"\\\']*)["\\\'][^>]*>(.*?)</a>', raw, re.I | re.S):
        vid = m.group(2)
        if vid in seen:
            continue
        seen.add(vid)
        inner = m.group(3)
        tm = re.search('title=["\\\']([^"\\\']+)["\\\']', inner) or re.search('alt=["\\\']([^"\\\']+)["\\\']', inner)
        title = tm.group(1) if tm else f'فيلم {vid}'
        im = re.search('<img[^>]+src=["\\\']([^"\\\']+)["\\\']', inner)
        items.append({'id': vid, 'title': html_lib.unescape(title)[:150], 'poster': im.group(1) if im else '', 'type': 'movie'})
    pages = [int(p) for p in re.findall('page=(\\d+)', raw)]
    return {'items': items, 'max_page': max(pages, default=1)}

def sswdd_cima_resolve(vid):
    url = f'{sswdd_CIMA_BASE}/watch.php?vid={vid}'
    try:
        raw = sswdd_http_get(url, referer=sswdd_CIMA_BASE + '/')
    except Exception as e:
        return {'ok': False, 'error': str(e), 'sources': []}
    vids = list(dict.fromkeys(re.findall('https?://[^\\s"\\\'<>]+\\.(?:m3u8|mp4)[^\\s"\\\'<>]*', raw)))
    if not vids:
        pm = re.search('pm_video_data\\s*=\\s*\\{([^}]+)\\}', raw)
        if pm:
            vids = re.findall('https?://[^\\s"\\\'<>]+', pm.group(1))
    if not vids:
        return {'ok': False, 'error': 'لا يوجد فيديو مباشر', 'sources': []}
    return {'ok': True, 'sources': [{'url': v, 'label': 'HLS' if '.m3u8' in v else 'MP4', 'type': 'hls' if '.m3u8' in v else 'mp4', 'referer': sswdd_CIMA_BASE + '/'} for v in vids]}
sswdd_SHOF_BASE = 'https://shoffree.cc'
sswdd_SHOF_KEY = 'b3ad5e429ee8fc4f4d0654dbd214e851'

def sswdd_shof_categories(is_series):
    sec = 'series' if is_series else 'movies'
    try:
        raw = sswdd_http_get(f'{sswdd_SHOF_BASE}/{sec}')
    except Exception:
        return []
    rx = re.compile(f"""<a[^>]+href=["\\']{re.escape(sswdd_SHOF_BASE)}/{sec}/([^"\\'/]+)["\\'][^>]*>([^<]+)</a>""", re.I)
    out, seen = ([], set())
    for m in rx.finditer(raw):
        slug, label = (m.group(1).strip(), html_lib.unescape(m.group(2).strip()))
        if slug and (not slug.isdigit()) and (slug != 'page') and (slug not in seen):
            seen.add(slug)
            out.append({'slug': slug, 'label': label})
    return out

def sswdd_shof_list(is_series, cat='', page=1):
    sec = 'series' if is_series else 'movies'
    base = f'{sswdd_SHOF_BASE}/{sec}/{cat}' if cat else f'{sswdd_SHOF_BASE}/{sec}'
    url = base if page <= 1 else f'{base}/page/{page}'
    try:
        raw = sswdd_http_get(url)
    except Exception as e:
        return {'items': [], 'error': str(e)}
    seg = 'serie' if is_series else 'movie'
    items, seen = ([], set())
    anchor_rx = re.compile(f"""<a[^>]+href=["\\']({re.escape(sswdd_SHOF_BASE)}/{seg}/[^"\\'#?]+)["\\'][^>]*>(.*?)</a>""", re.I | re.S)
    for m in anchor_rx.finditer(raw):
        u = m.group(1).strip()
        if u in seen:
            continue
        seen.add(u)
        inner = m.group(2)
        im = re.search('data-src=["\\\']([^"\\\']+)["\\\']', inner) or re.search('src=["\\\'](https?://[^"\\\']+)["\\\']', inner)
        tm = re.search('alt=["\\\']([^"\\\']+)["\\\']', inner) or re.search('title=["\\\']([^"\\\']+)["\\\']', m.group(0))
        title = html_lib.unescape(tm.group(1).strip()) if tm else u.rsplit('/', 1)[-1]
        items.append({'id': u, 'title': title, 'poster': im.group(1) if im else '', 'type': 'series' if is_series else 'movie'})
    return {'items': items, 'max_page': 1}

def sswdd_shof_resolve(target_id):
    t = target_id.strip()
    if t.startswith('movie/'):
        mid = t[len('movie/'):]
        sources_url, referer = (f'{sswdd_SHOF_BASE}/streem/sources/movie/{mid}', f'{sswdd_SHOF_BASE}/streem/watch/movie/{mid}')
    elif t.startswith('serie/'):
        rest = t[len('serie/'):]
        sources_url, referer = (f'{sswdd_SHOF_BASE}/streem/sources/serie/{rest}', f'{sswdd_SHOF_BASE}/streem/watch/serie/{rest}')
    else:
        try:
            page = sswdd_http_get(t)
        except Exception as e:
            return {'ok': False, 'error': str(e), 'sources': []}
        sm = re.search(f'{re.escape(sswdd_SHOF_BASE)}/streem/watch/(serie/\\d+/\\d+|movie/\\d+)', page)
        if not sm:
            return {'ok': False, 'error': 'لم أجد streem', 'sources': []}
        path = sm.group(1)
        sources_url, referer = (f'{sswdd_SHOF_BASE}/streem/sources/{path}', f'{sswdd_SHOF_BASE}/streem/watch/{path}')
    for srv in range(1, 5):
        try:
            raw = sswdd_http_post(sources_url, referer, {'key': sswdd_SHOF_KEY, 'server': str(srv)})
            data = json.loads(raw)
        except Exception:
            continue
        if str(data.get('server_status', '')).lower() != 'online':
            continue
        parsed = []
        for item in data.get('sources') or []:
            file_url = (item.get('file') or '').strip()
            if not file_url:
                continue
            is_hls = '.m3u8' in file_url.lower() or 'mpegurl' in (item.get('type') or '').lower()
            parsed.append({'url': file_url, 'label': (item.get('label') or '').strip() or ('HLS' if is_hls else 'MP4'), 'type': 'hls' if is_hls else 'mp4', 'referer': referer})
        if parsed:
            return {'ok': True, 'sources': parsed}
    return {'ok': False, 'error': 'كل السيرفرات offline', 'sources': []}
sswdd_SHOOL_BASE = 'https://shooflive.watch'
sswdd_SHOOL_API = f'{sswdd_SHOOL_BASE}/wp-json/wp/v2'

def sswdd_shool_categories(kind='movies'):
    try:
        data = sswdd_fetch_json(f'{sswdd_SHOOL_API}/categories?per_page=60&orderby=count&order=desc')
    except Exception:
        return []
    return [{'slug': str(c['id']), 'label': html_lib.unescape(c['name'])} for c in data if c.get('count', 0) > 0]

def sswdd_shool_list(kind='movies', page=1, per_page=24, search='', cat=''):
    params = {'page': page, 'per_page': per_page, '_embed': 'wp:featuredmedia'}
    if search:
        params['search'] = search
    if cat:
        params['categories'] = cat
    url = f'{sswdd_SHOOL_API}/{kind}?{urllib.parse.urlencode(params)}'
    try:
        data = sswdd_fetch_json(url)
    except Exception as e:
        return {'items': [], 'error': str(e)}
    items = []
    for it in data:
        items.append({'id': it.get('slug'), 'title': html_lib.unescape((it.get('title') or {}).get('rendered', '')), 'poster': it.get('_embedded', {}).get('wp:featuredmedia', [{}])[0].get('source_url', ''), 'type': 'series' if kind == 'episodes' else 'movie'})
    return {'items': items, 'max_page': 1}
sswdd_EMBED_PATTERNS = {'ok.ru': 'ok\\.ru/videoembed/(\\d+)', 'vk.com': 'vk\\.com/video_ext\\.php', 'dailymotion': 'dailymotion\\.com/', 'youtube': '(?:youtube\\.com/embed/|youtu\\.be/)', 'vimeo': 'vimeo\\.com/', 'streamtape': 'streamtape\\.com/', 'mixdrop': 'mixdrop\\.(?:co|to|ch|bi)/', 'voe': 'voe\\.(?:sx|com)/', 'streamwish': 'streamwish\\.(?:com|to)/', 'vidhide': 'vidhide', 'filemoon': 'filemoon', 'lulustream': 'lulustream\\.com/'}
sswdd_SKIP_HOSTS = ['shooflive', 'fonts.', 'api.w.org', 'googleapis', 'gstatic', 'google-analytics', 'googletagmanager', 'facebook', 'twitter', 'telegram', 'whatsapp', 'jsdelivr', 'plyr', 'jquery', 'wp.com', 'gravatar']

def sswdd_shool_resolve(kind, slug):
    page_url = f'{sswdd_SHOOL_BASE}/{kind}/{slug}/'
    try:
        raw = sswdd_http_get(page_url)
    except Exception as e:
        return {'ok': False, 'error': str(e), 'sources': []}
    iframes = re.findall('<iframe[^>]+src=["\\\']([^"\\\']+)["\\\']', raw, re.I)
    data_urls = re.findall('data-(?:src|url|video|iframe)=["\\\']([^"\\\']+)["\\\']', raw, re.I)
    servers = []
    for u in iframes + data_urls:
        u = html_lib.unescape(u).strip()
        if not u.startswith('http'):
            continue
        if any((x in u for x in sswdd_SKIP_HOSTS)):
            continue
        host = 'other'
        for name, pat in sswdd_EMBED_PATTERNS.items():
            if re.search(pat, u):
                host = name
                break
        servers.append({'url': u, 'label': host, 'type': 'iframe'})
    return {'ok': True, 'sources': servers[:20]}
sswdd_ALOY_BASE = 'https://aloytv.co'
sswdd_ALOY_API = f'{sswdd_ALOY_BASE}/wp-json/wp/v2'

def sswdd_aloy_categories():
    try:
        data = sswdd_fetch_json(f'{sswdd_ALOY_API}/categories?per_page=50')
    except Exception:
        return []
    return [{'slug': str(c['id']), 'label': html_lib.unescape(c['name'])} for c in data if c.get('count', 0) > 0]

def sswdd_aloy_list(page=1, per_page=20, search='', cat=''):
    p = {'page': page, 'per_page': per_page, '_embed': 'wp:featuredmedia'}
    if search:
        p['search'] = search
    if cat:
        p['categories'] = cat
    url = f'{sswdd_ALOY_API}/posts?{urllib.parse.urlencode(p)}'
    try:
        data = sswdd_fetch_json(url)
    except Exception as e:
        return {'items': [], 'error': str(e)}
    items = []
    for it in data:
        items.append({'id': it.get('slug'), 'title': html_lib.unescape((it.get('title') or {}).get('rendered', '')), 'poster': it.get('_embedded', {}).get('wp:featuredmedia', [{}])[0].get('source_url', ''), 'type': 'movie'})
    return {'items': items, 'max_page': 1}

def sswdd_aloy_resolve(slug):
    servers_url = f'{sswdd_ALOY_BASE}/watch/{slug}/servers/'
    try:
        raw = sswdd_http_get(servers_url, referer=f'{sswdd_ALOY_BASE}/{slug}/')
    except Exception as e:
        return {'ok': False, 'error': str(e), 'sources': []}
    urls = set(re.findall('https?://(?!aloytv\\.co|fonts\\.|api\\.w\\.org)[^\\s"\\\'<>\\\\]+', raw))
    servers = [{'url': u, 'label': 'iframe', 'type': 'iframe'} for u in urls][:15]
    for s in servers:
        if 'ok.ru' in s['url']:
            try:
                ok_raw = sswdd_http_get(s['url'], referer=s['url'])
                m = re.search('data-options="([^"]+)"', ok_raw)
                if m:
                    d = json.loads(html_lib.unescape(m.group(1)))
                    meta = d.get('flashvars', {}).get('metadata')
                    if isinstance(meta, str):
                        meta = json.loads(meta)
                    if isinstance(meta, dict):
                        mp4 = [{'url': v.get('url'), 'label': v.get('name', 'mp4'), 'type': 'mp4', 'referer': s['url']} for v in meta.get('videos', []) if v.get('url')]
                        hls = meta.get('hlsManifestUrl', '')
                        if mp4 or hls:
                            out = mp4[:]
                            if hls:
                                out.append({'url': hls, 'label': 'HLS', 'type': 'hls', 'referer': s['url']})
                            return {'ok': True, 'sources': out}
            except Exception:
                continue
    return {'ok': True, 'sources': servers}
sswdd_AKW_BASE = 'https://akwams.org'

def sswdd_akw_categories(is_series):
    sec = 'series' if is_series else 'movies'
    try:
        raw = sswdd_http_get(f'{sswdd_AKW_BASE}/{sec}')
    except Exception:
        return []
    out, seen = ([], set())
    for m in re.finditer(f"""href=["\\']({re.escape(sswdd_AKW_BASE)}/category/[^"\\']+)["\\'][^>]*>([^<]+)<""", raw, re.I):
        u = m.group(1).strip()
        label = html_lib.unescape(m.group(2).strip())
        if u in seen or not label:
            continue
        is_ser = 'مسلسلات' in label or 'انمي' in label or 'رمضان' in label
        if is_series and (not is_ser):
            continue
        if not is_series and is_ser and ('افلام' not in label):
            continue
        seen.add(u)
        out.append({'slug': u, 'label': label})
    return out

def sswdd_akw_list(is_series, cat='', page=1):
    if cat:
        url = cat if page <= 1 else f'{cat}page/{page}/'
    else:
        url = f'{sswdd_AKW_BASE}/category/أفلام-اجنبية/' if not is_series else f'{sswdd_AKW_BASE}/category/مسلسلات/'
        if page > 1:
            url = f'{url}page/{page}/'
    try:
        raw = sswdd_http_get(url)
    except Exception as e:
        return {'items': [], 'error': str(e)}
    items, seen = ([], set())
    blocks = re.split('<div[^>]*class=["\\\'][^"\\\']*entry-box[^"\\\']*["\\\'][^>]*>', raw, flags=re.I)
    for blk in blocks[1:]:
        chunk = blk[:2500]
        am = re.search(f"""href=["\\']({re.escape(sswdd_AKW_BASE)}/[^"\\'#?]+)["\\']""", chunk, re.I)
        if not am:
            continue
        u = am.group(1).strip()
        if '/category/' in u or '/actor/' in u or u in seen:
            continue
        seen.add(u)
        im = re.search('data-src=["\\\']([^"\\\']+)["\\\']', chunk) or re.search('<img[^>]+src=["\\\'](https?://[^"\\\']+)["\\\']', chunk)
        tm = re.search('class=["\\\'][^"\\\']*entry-title[^"\\\']*["\\\'][^>]*>.*?<a[^>]*>([^<]+)<', chunk, re.I | re.S)
        title = html_lib.unescape(tm.group(1).strip()) if tm else u.rsplit('/', 1)[-1]
        items.append({'id': u, 'title': title, 'poster': im.group(1) if im else '', 'type': 'series' if '/series/' in u else 'movie'})
    return {'items': items, 'max_page': 1}

def sswdd_akw_episodes(series_url):
    try:
        raw = sswdd_http_get(series_url)
    except Exception:
        return []
    eps, seen = ([], set())
    for m in re.finditer(f"""href=["\\']({re.escape(sswdd_AKW_BASE)}/[^"\\'#?]+)["\\'][^>]*>(.*?)</a>""", raw, re.I | re.S):
        u = m.group(1).strip()
        if '/series/' in u or '/category/' in u or '/actor/' in u or (u in seen):
            continue
        txt = html_lib.unescape(re.sub('<[^>]+>|\\s+', ' ', m.group(2)).strip())
        if 'حلقة' in txt or 'الحلقة' in txt or 'episode' in u.lower() or ('الحلقة' in urllib.parse.unquote(u)):
            seen.add(u)
            nm = re.search('(\\d+)', txt) or re.search('(\\d+)', urllib.parse.unquote(u))
            eps.append({'num': int(nm.group(1)) if nm else len(eps) + 1, 'title': txt or f'الحلقة {len(eps) + 1}', 'id': u})
    eps.sort(key=lambda x: x['num'])
    return eps

def sswdd__unpack(p, a, c, k):
    abc = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'

    def enc(n, b):
        if n == 0:
            return '0'
        r = []
        while n:
            r.append(abc[n % b])
            n //= b
        return ''.join(reversed(r))
    m = {}
    for i in range(c - 1, -1, -1):
        key = enc(i, a) if a <= 36 else str(i)
        m[key] = k[i] if i < len(k) and k[i] else key
    return re.sub('\\b\\w+\\b', lambda x: m.get(x.group(0), x.group(0)), p)

def sswdd_akw_resolve(item_url):
    clean = item_url.rstrip('/')
    try:
        raw = sswdd_http_get(f'{clean}//watch', referer=item_url)
    except Exception as e:
        return {'ok': False, 'error': str(e), 'sources': []}
    mix = list(dict.fromkeys(re.findall('["\\\'](https?://(?:mixdrop|mxdrop)\\.[^"\\\']+/e/[^"\\\']+)["\\\']', raw, re.I)))
    sources = []
    for i, eu in enumerate(mix[:3]):
        try:
            em = sswdd_http_get(eu, referer=sswdd_AKW_BASE)
            for sm in re.finditer('<script[^>]*>([\\s\\S]*?)</script>', em, re.I):
                sc = sm.group(1)
                if 'eval(function(p,a,c,k,e,d)' not in sc:
                    continue
                pm = re.search("return p\\}\\('((?:\\\\.|[^'\\\\])*)'\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)\\s*,\\s*'((?:\\\\.|[^'\\\\])*)'\\.split\\('\\|'\\)", sc)
                if not pm:
                    continue
                p_str = pm.group(1).replace("\\'", "'").replace('\\\\', '\\')
                unpacked = sswdd__unpack(p_str, int(pm.group(2)), int(pm.group(3)), pm.group(4).split('|'))
                wm = re.search('wurl\\s*=\\s*["\\\']([^"\\\']+)["\\\']', unpacked)
                if wm:
                    u = wm.group(1).strip()
                    if u.startswith('//'):
                        u = 'https:' + u
                    sources.append({'url': u, 'label': f'Mixdrop {i + 1}', 'type': 'mp4', 'referer': 'https://mxdrop.click/'})
                    break
        except Exception:
            continue
    if not sources:
        return {'ok': False, 'error': 'تعذر استخراج MP4', 'sources': []}
    return {'ok': True, 'sources': sources}

class sswdd_Handler(BaseHTTPRequestHandler):

    def _send(self, body, ctype='text/html; charset=utf-8', status=200):
        if isinstance(body, str):
            body = body.encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        p = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(p.query)
        try:
            if p.path == '/':
                return self._send(HTML_PAGE)
            if p.path == '/api/cats':
                return self._cats(qs)
            if p.path == '/api/list':
                return self._list(qs)
            if p.path == '/api/resolve':
                return self._resolve(qs)
            if p.path == '/proxy':
                return self._proxy(qs)
            self._send('404', 'text/plain', 404)
        except Exception as e:
            self._send(json.dumps({'ok': False, 'error': str(e)}, ensure_ascii=False), 'application/json; charset=utf-8')

    def _cats(self, qs):
        src = qs.get('src', ['cima'])[0]
        kind = qs.get('kind', ['movies'])[0]
        if src == 'cima':
            data = sswdd_cima_categories()
        elif src == 'shof':
            data = sswdd_shof_categories(kind == 'series')
        elif src == 'shool':
            data = sswdd_shool_categories(kind)
        elif src == 'aloy':
            data = sswdd_aloy_categories()
        elif src == 'akw':
            data = sswdd_akw_categories(kind == 'series')
        else:
            data = []
        self._send(json.dumps(data, ensure_ascii=False), 'application/json; charset=utf-8')

    def _list(self, qs):
        src = qs.get('src', ['cima'])[0]
        kind = qs.get('kind', ['movies'])[0]
        page = int(qs.get('page', ['1'])[0])
        cat = qs.get('cat', [''])[0]
        q = qs.get('q', [''])[0]
        if src == 'cima':
            data = sswdd_cima_list(cat or 'online-movies3', page)
        elif src == 'shof':
            data = sswdd_shof_list(kind == 'series', cat, page)
        elif src == 'shool':
            data = sswdd_shool_list('episodes' if kind == 'episodes' else 'movies', page, 24, q, cat)
        elif src == 'aloy':
            data = sswdd_aloy_list(page, 20, q, cat)
        elif src == 'akw':
            data = sswdd_akw_list(kind == 'series', cat, page)
        else:
            data = {'items': []}
        self._send(json.dumps(data, ensure_ascii=False), 'application/json; charset=utf-8')

    def _resolve(self, qs):
        src = qs.get('src', ['cima'])[0]
        id_ = qs.get('id', [''])[0]
        kind = qs.get('kind', ['movies'])[0]
        if src == 'cima':
            data = sswdd_cima_resolve(id_)
        elif src == 'shof':
            data = sswdd_shof_resolve(id_)
        elif src == 'shool':
            data = sswdd_shool_resolve(kind, id_)
        elif src == 'aloy':
            data = sswdd_aloy_resolve(id_)
        elif src == 'akw':
            data = sswdd_akw_resolve(id_)
        else:
            data = {'ok': False, 'sources': []}
        self._send(json.dumps(data, ensure_ascii=False), 'application/json; charset=utf-8')

    def _proxy(self, qs):
        target = qs.get('url', [''])[0]
        ref = qs.get('ref', [''])[0] or sswdd_UA
        if not target.startswith('http'):
            return self._send('bad', 'text/plain', 400)
        headers = {'User-Agent': sswdd_UA, 'Referer': ref}
        if 'Range' in self.headers:
            headers['Range'] = self.headers['Range']
        req = urllib.request.Request(target, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=25, context=sswdd_SSL_CTX) as resp:
                ctype = resp.headers.get('Content-Type', '')
                if 'mpegurl' in ctype.lower() or '.m3u8' in target.lower():
                    text = resp.read().decode('utf-8', 'ignore')
                    out = []
                    for line in text.splitlines():
                        s = line.strip()
                        if s and (not s.startswith('#')):
                            abs_u = urllib.parse.urljoin(target, s)
                            out.append(f'/proxy?url={urllib.parse.quote(abs_u, safe='')}&ref={urllib.parse.quote(ref, safe='')}')
                        else:
                            out.append(line)
                    data = '\n'.join(out).encode('utf-8')
                    self.send_response(200)
                    self.send_header('Content-Type', 'application/vnd.apple.mpegurl')
                    self.send_header('Content-Length', str(len(data)))
                    self.end_headers()
                    self.wfile.write(data)
                    return
                self.send_response(resp.status)
                for h in ('Content-Type', 'Content-Length', 'Content-Range', 'Accept-Ranges'):
                    v = resp.headers.get(h)
                    if v:
                        self.send_header(h, v)
                self.end_headers()
                while True:
                    chunk = resp.read(65536)
                    if not chunk:
                        break
                    self.wfile.write(chunk)
        except Exception as e:
            self.send_error(502, str(e))

    def log_message(self, fmt, *args):
        if args and '/api/' in str(args[0]):
            print(f'[api] {args[0]}')


vodu_PORT = int(os.environ.get('PORT', '8788'))
vodu_BASE = 'https://movie.vodu.me'
vodu_MOVIEBOX_RESOLVE = 'https://pulsar-moviebox-api.onrender.com/api/moviebox/resolve'
vodu_UA = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36'
vodu_CATEGORIES = [{'id': 'home', 'name': 'الرئيسية', 'path': '/'}, {'id': '0', 'name': 'أفلام أجنبية', 'path': '/category/0'}, {'id': '1', 'name': 'مسلسلات أجنبية', 'path': '/category/1'}, {'id': '7', 'name': 'أفلام عربية', 'path': '/category/7'}, {'id': '4', 'name': 'مسلسلات عربية', 'path': '/category/4'}, {'id': '21', 'name': 'أفلام مدبلجة', 'path': '/category/21'}, {'id': '20', 'name': 'مسلسلات مدبلجة', 'path': '/category/20'}, {'id': '16', 'name': 'أفلام كرتون', 'path': '/category/16'}, {'id': '17', 'name': 'مسلسلات كرتون', 'path': '/category/17'}, {'id': '9', 'name': 'أفلام أنمي', 'path': '/category/9'}, {'id': '2', 'name': 'مسلسلات أنمي', 'path': '/category/2'}, {'id': '1022', 'name': 'أنمي عربي', 'path': '/category/1022'}, {'id': '1029', 'name': 'أنمي مدبلج إنجليزي', 'path': '/category/1029'}, {'id': '14', 'name': 'أفلام تركية', 'path': '/category/14'}, {'id': '15', 'name': 'مسلسلات تركية', 'path': '/category/15'}, {'id': '6', 'name': 'أفلام آسيوية', 'path': '/category/6'}, {'id': '5', 'name': 'مسلسلات آسيوية', 'path': '/category/5'}, {'id': '3', 'name': 'أفلام هندية', 'path': '/category/3'}, {'id': '8', 'name': 'مسلسلات هندية', 'path': '/category/8'}, {'id': '18', 'name': 'أفلام عالمية', 'path': '/category/18'}]
vodu__CACHE: dict[str, tuple[float, str]] = {}
vodu_CACHE_TTL = 180.0

def vodu_http_get(url: str, extra_headers: dict | None=None) -> bytes:
    headers = {'User-Agent': vodu_UA, 'Referer': vodu_BASE + '/', 'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8', 'Connection': 'close'}
    if extra_headers:
        headers.update(extra_headers)
    last_err = None
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=20) as resp:
                return resp.read()
        except Exception as e:
            last_err = e
            time.sleep(0.35 * (attempt + 1))
    raise last_err

def vodu_http_get_text(url: str, use_cache: bool=True) -> str:
    now = time.time()
    if use_cache and url in vodu__CACHE:
        exp, val = vodu__CACHE[url]
        if now < exp:
            return val
    txt = vodu_http_get(url).decode('utf-8', errors='replace')
    if use_cache and txt:
        vodu__CACHE[url] = (now + vodu_CACHE_TTL, txt)
    return txt

def vodu_strip_tags(s: str) -> str:
    return html_lib.unescape(re.sub('\\s+', ' ', re.sub('<[^>]+>', ' ', s))).strip()

def vodu_parse_cards(page_html: str) -> list[dict]:
    items = []
    seen = set()
    for m in re.finditer('<a[^>]+href=["\\\'](https?://movie\\.vodu\\.me/item/(\\d+))["\\\'][^>]*>(.*?)</a>', page_html, re.S | re.I):
        url, item_id, inner = (m.group(1), m.group(2), m.group(3))
        if '<img' not in inner or item_id in seen:
            continue
        img_m = re.search('<img[^>]+src=["\\\']([^"\\\']+)["\\\']', inner, re.I)
        poster = html_lib.unescape(img_m.group(1)) if img_m else ''
        p_m = re.search('<p[^>]*>(.*?)</p>', inner, re.S | re.I)
        alt_m = re.search('alt=["\\\']([^"\\\']+)["\\\']', inner, re.I)
        title = vodu_strip_tags(p_m.group(1)) if p_m else html_lib.unescape(alt_m.group(1)) if alt_m else f'Item #{item_id}'
        if not title:
            continue
        seen.add(item_id)
        items.append({'id': item_id, 'title': title, 'url': url, 'poster': poster})
    return items

def vodu_parse_home(page_html: str) -> dict:
    hero = None
    link_m = re.search('href=["\\\'](https?://movie\\.vodu\\.me/item/(\\d+))["\\\']', page_html)
    if link_m:
        h_url, h_id = (link_m.group(1), link_m.group(2))
        h_title_m = re.search('<h1[^>]*>(.*?)</h1>', page_html, re.S | re.I)
        h_img_m = re.search('<img[^>]+src=["\\\'](https://movie\\.vodu\\.me/s3/images/[^"\\\']+)["\\\']', page_html, re.I)
        hero = {'id': h_id, 'title': vodu_strip_tags(h_title_m.group(1)) if h_title_m else '', 'url': h_url, 'poster': html_lib.unescape(h_img_m.group(1)) if h_img_m else ''}
    sections = []
    cat_headers = list(re.finditer('<a[^>]+href=["\\\'](https?://movie\\.vodu\\.me/category/(\\d+))["\\\'][^>]*>(.*?)</a>', page_html, re.S | re.I))
    for idx, m in enumerate(cat_headers):
        _, cat_id, inner = (m.group(1), m.group(2), m.group(3))
        cat_name = vodu_strip_tags(inner)
        if not cat_name or len(cat_name) > 40 or 'View All' in cat_name or ('عرض' in cat_name):
            continue
        start = m.end()
        end = cat_headers[idx + 1].start() if idx + 1 < len(cat_headers) else len(page_html)
        cards = vodu_parse_cards(page_html[start:end])
        if cards:
            sections.append({'title': cat_name, 'path': f'/category/{cat_id}', 'items': cards[:18]})
    if not sections:
        sections.append({'title': 'أحدث الإضافات', 'path': '/category/0', 'items': vodu_parse_cards(page_html)[:36]})
    return {'hero': hero, 'sections': sections}

def vodu_parse_detail(item_url: str) -> dict:
    raw = vodu_http_get_text(item_url)
    h1_m = re.search('<h1[^>]*>(.*?)</h1>', raw, re.S | re.I)
    og_t_m = re.search('<meta[^>]+property=["\\\']og:title["\\\'][^>]+content=["\\\']([^"\\\']+)["\\\']', raw, re.I)
    title = vodu_strip_tags(h1_m.group(1)) if h1_m else html_lib.unescape(og_t_m.group(1)) if og_t_m else ''
    og_i_m = re.search('<meta[^>]+property=["\\\']og:image["\\\'][^>]+content=["\\\']([^"\\\']+)["\\\']', raw, re.I)
    poster = html_lib.unescape(og_i_m.group(1)) if og_i_m else ''
    if not poster:
        im = re.search('<img[^>]+src=["\\\'](https://movie\\.vodu\\.me/s3/images/[^"\\\']+)["\\\']', raw, re.I)
        if im:
            poster = html_lib.unescape(im.group(1))
    og_d_m = re.search('<meta[^>]+property=["\\\']og:description["\\\'][^>]+content=["\\\']([^"\\\']+)["\\\']', raw, re.I)
    story = html_lib.unescape(og_d_m.group(1)) if og_d_m else ''
    movie_play_m = re.search('https?://movie\\.vodu\\.me/play/(?:movie/)?\\d+', raw)
    movie_play_url = movie_play_m.group(0) if movie_play_m else ''
    if not movie_play_url:
        rel_m = re.search('href=["\\\'](/play/(?:movie/)?\\d+)["\\\']', raw)
        if rel_m:
            movie_play_url = vodu_BASE + rel_m.group(1)
    seasons = []
    season_tabs = re.findall('<button[^>]+data-season-tab=["\\\'](\\d+)["\\\'][^>]*>(.*?)</button>', raw, re.S | re.I)
    if season_tabs:
        for idx, (sid, label_html) in enumerate(season_tabs):
            sname = vodu_strip_tags(label_html) or f'الموسم {idx + 1}'
            panel_m = re.search(f"""id=["\\']seasonPanel_{sid}["\\'][^>]*>(.*?)(?=id=["\\']seasonPanel_|<footer|</main>)""", raw, re.S | re.I)
            eps = []
            if panel_m:
                for ep_m in re.finditer('<a[^>]+href=["\\\']((?:https?://movie\\.vodu\\.me)?/play/episode/\\d+)["\\\'][^>]*>(.*?)</a>', panel_m.group(1), re.S | re.I):
                    eu = urllib.parse.urljoin(vodu_BASE + '/', ep_m.group(1))
                    eps.append({'url': eu, 'title': vodu_strip_tags(ep_m.group(2)) or 'حلقة'})
            if eps:
                seasons.append({'id': sid, 'name': sname, 'episodes': eps})
    if not seasons:
        eps = []
        seen_ep = set()
        for ep_m in re.finditer('<a[^>]+href=["\\\']((?:https?://movie\\.vodu\\.me)?/play/episode/\\d+)["\\\'][^>]*>(.*?)</a>', raw, re.S | re.I):
            eu = urllib.parse.urljoin(vodu_BASE + '/', ep_m.group(1))
            if eu in seen_ep:
                continue
            seen_ep.add(eu)
            eps.append({'url': eu, 'title': vodu_strip_tags(ep_m.group(2)) or 'حلقة'})
        if eps:
            seasons.append({'id': '1', 'name': 'الحلقات', 'episodes': eps})
    return {'title': title, 'url': item_url, 'poster': poster, 'story': story, 'movie_play_url': movie_play_url, 'seasons': seasons}

def vodu_resolve_moviebox(title: str, media_type: str, season: int, episode: int, quality: str='720p') -> dict:
    clean_title = re.sub('\\(\\d{4}\\)', '', title).strip()
    payload = json.dumps({'title': clean_title, 'query': clean_title, 'type': media_type, 'season': season, 'episode': episode, 'quality': quality}).encode('utf-8')
    req = urllib.request.Request(vodu_MOVIEBOX_RESOLVE, data=payload, headers={'Content-Type': 'application/json', 'Accept': 'application/json', 'User-Agent': vodu_UA})
    with urllib.request.urlopen(req, timeout=25) as resp:
        return json.loads(resp.read().decode('utf-8', errors='replace'))

def vodu_parse_play_sources(play_url: str, title: str, media_type: str, season: int, episode: int, quality: str) -> dict:
    vodu_qualities = []
    subtitles = []
    if play_url:
        try:
            raw = vodu_http_get_text(play_url, use_cache=False)
            m = re.search('const\\s+qualitiesRaw\\s*=\\s*(\\{.*?\\});', raw, re.S)
            if m:
                q_obj = json.loads(m.group(1))
                for k, v in q_obj.items():
                    u = v.get('url', '')
                    if u:
                        vodu_qualities.append({'label': f'VODU {k}p', 'url': u})
                vodu_qualities.sort(key=lambda x: int(re.sub('\\D', '', x['label']) or '0'), reverse=True)
            for tm in re.finditer('<track[^>]+src=["\\\']([^"\\\']+)["\\\'][^>]*>', raw, re.I):
                tag = tm.group(0)
                src = html_lib.unescape(tm.group(1))
                lbl_m = re.search('label=["\\\']([^"\\\']+)["\\\']', tag, re.I)
                lang_m = re.search('srclang=["\\\']([^"\\\']+)["\\\']', tag, re.I)
                subtitles.append({'src': src, 'label': lbl_m.group(1) if lbl_m else 'Arabic', 'srclang': lang_m.group(1) if lang_m else 'ar'})
        except Exception:
            pass
    mb_url = ''
    mb_headers = {}
    mb_quality = quality
    mb_error = ''
    if title:
        try:
            mb = vodu_resolve_moviebox(title, media_type, season, episode, quality)
            if mb.get('success') and mb.get('url'):
                mb_url = mb['url']
                mb_headers = mb.get('headers') or {}
                mb_quality = mb.get('quality') or quality
            else:
                mb_error = mb.get('message') or 'Not found on MovieBox'
        except Exception as e:
            mb_error = str(e)
    return {'moviebox_url': mb_url, 'moviebox_referer': mb_headers.get('Referer', 'https://movieboxapp.in/'), 'moviebox_ua': mb_headers.get('User-Agent', vodu_UA), 'moviebox_quality': mb_quality, 'moviebox_error': mb_error, 'vodu_qualities': vodu_qualities, 'subtitles': subtitles}

class vodu_ReusableThreadingHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True

class vodu_Handler(BaseHTTPRequestHandler):

    def log_message(self, format, *args):
        pass

    def _send_json(self, obj, code=200):
        try:
            body = json.dumps(obj, ensure_ascii=False).encode('utf-8')
            self.send_response(code)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def _send_html(self, content: str):
        body = content.encode('utf-8')
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(parsed.query)
        try:
            if parsed.path == '/':
                return self._send_html(INDEX_HTML)
            if parsed.path == '/api/home':
                return self._send_json(vodu_parse_home(vodu_http_get_text(vodu_BASE + '/')))
            if parsed.path == '/api/category':
                path = qs.get('path', ['/'])[0]
                page = int(qs.get('page', ['1'])[0])
                target = urllib.parse.urljoin(vodu_BASE + '/', path.lstrip('/'))
                if page > 1:
                    sep = '&' if '?' in target else '?'
                    target = f'{target}{sep}page={page}'
                return self._send_json({'items': vodu_parse_cards(vodu_http_get_text(target)), 'page': page})
            if parsed.path == '/api/search':
                q = qs.get('q', [''])[0]
                page = int(qs.get('page', ['1'])[0])
                target = f'{vodu_BASE}/search?q={urllib.parse.quote_plus(q)}'
                if page > 1:
                    target += f'&page={page}'
                return self._send_json({'items': vodu_parse_cards(vodu_http_get_text(target)), 'page': page})
            if parsed.path == '/api/detail':
                url = qs.get('url', [''])[0]
                return self._send_json(vodu_parse_detail(url))
            if parsed.path == '/api/play':
                url = qs.get('url', [''])[0]
                title = qs.get('title', [''])[0]
                mtype = qs.get('type', ['movie'])[0]
                season = int(qs.get('season', ['1'])[0])
                episode = int(qs.get('episode', ['1'])[0])
                quality = qs.get('quality', ['720p'])[0]
                return self._send_json(vodu_parse_play_sources(url, title, mtype, season, episode, quality))
            if parsed.path == '/api/vtt':
                url = qs.get('url', [''])[0]
                vtt = vodu_http_get(url)
                self.send_response(200)
                self.send_header('Content-Type', 'text/vtt; charset=utf-8')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.send_header('Content-Length', str(len(vtt)))
                self.end_headers()
                self.wfile.write(vtt)
                return
            if parsed.path == '/api/mp4-proxy':
                target = qs.get('url', [''])[0]
                ref = qs.get('ref', ['https://movieboxapp.in/'])[0]
                ua = qs.get('ua', [vodu_UA])[0] or vodu_UA
                req_headers = {'User-Agent': ua, 'Referer': ref, 'Accept': '*/*'}
                rng = self.headers.get('Range')
                if rng:
                    req_headers['Range'] = rng
                req = urllib.request.Request(target, headers=req_headers)
                with urllib.request.urlopen(req, timeout=30) as resp:
                    self.send_response(resp.status)
                    for hname in ('Content-Type', 'Content-Length', 'Content-Range', 'Accept-Ranges'):
                        val = resp.headers.get(hname)
                        if val:
                            self.send_header(hname, val)
                    if not resp.headers.get('Accept-Ranges'):
                        self.send_header('Accept-Ranges', 'bytes')
                    self.send_header('Access-Control-Allow-Origin', '*')
                    self.end_headers()
                    while True:
                        chunk = resp.read(65536)
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                return
            self.send_error(404)
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as e:
            self._send_json({'error': str(e)}, code=500)


cimawbas_BASE = 'https://cimawbas.sbs'
cimawbas_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
cimawbas__CACHE = OrderedDict()
cimawbas__CACHE_TTL = 900

def cimawbas_cache_get(k):
    if k in cimawbas__CACHE:
        v, t = cimawbas__CACHE[k]
        if time.time() - t < cimawbas__CACHE_TTL:
            return v
        del cimawbas__CACHE[k]
    return None

def cimawbas_cache_set(k, v):
    cimawbas__CACHE[k] = (v, time.time())
    if len(cimawbas__CACHE) > 300:
        cimawbas__CACHE.popitem(last=False)
cimawbas__pw = None
cimawbas__browser = None

def cimawbas_get_browser():
    global _pw, _browser
    if cimawbas__browser is None:
        cimawbas__pw = sync_playwright().start()
        cimawbas__browser = cimawbas__pw.chromium.launch(headless=True, args=['--disable-blink-features=AutomationControlled', '--no-sandbox', '--disable-dev-shm-usage'])
    return cimawbas__browser

def cimawbas_new_page():
    ctx = cimawbas_get_browser().new_context(user_agent=cimawbas_UA, viewport={'width': 1366, 'height': 900}, extra_http_headers={'Referer': cimawbas_BASE + '/'})
    ctx.add_init_script("Object.defineProperty(navigator,'webdriver',{get:()=>undefined})")
    return (ctx, ctx.new_page())

def cimawbas_fetch_text(url, referer=f'{cimawbas_BASE}/', timeout=20):
    c = cimawbas_cache_get('t:' + url)
    if c:
        return c
    last = None
    for _ in range(3):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': cimawbas_UA, 'Referer': referer, 'Accept': 'text/html,application/json,*/*;q=0.8', 'Accept-Language': 'ar,en;q=0.9'})
            data = urllib.request.urlopen(req, timeout=timeout).read().decode('utf-8', 'ignore')
            cimawbas_cache_set('t:' + url, data)
            return data
        except Exception as e:
            last = e
            time.sleep(0.3)
    raise last

def cimawbas_extract_movies(html_text):
    if not html_text:
        return []
    movies = []
    seen = set()
    for m in re.finditer('<a[^>]+href=["\\\']([^"\\\']*watch\\.php\\?vid=([a-f0-9]+)[^"\\\']*)["\\\'][^>]*>(.*?)</a>', html_text, re.I | re.DOTALL):
        url, vid, inner = (m.group(1), m.group(2), m.group(3))
        if vid in seen:
            continue
        seen.add(vid)
        title_match = re.search('title=["\\\']([^"\\\']+)["\\\']', inner)
        if title_match:
            title = title_match.group(1)
        else:
            alt_match = re.search('alt=["\\\']([^"\\\']+)["\\\']', inner)
            if alt_match:
                title = alt_match.group(1)
            else:
                text = re.sub('<[^>]+>', '', inner).strip()
                title = text if text else f'فيلم {vid}'
        img_match = re.search('<img[^>]+src=["\\\']([^"\\\']+)["\\\']', inner)
        img = img_match.group(1) if img_match else ''
        movies.append({'vid': vid, 'url': url if url.startswith('http') else cimawbas_BASE + '/' + url.lstrip('/'), 'title': title[:150], 'image': img})
    if not movies:
        for vid in re.findall('watch\\.php\\?vid=([a-f0-9]+)', html_text):
            if vid not in seen:
                seen.add(vid)
                movies.append({'vid': vid, 'url': f'{cimawbas_BASE}/watch.php?vid={vid}', 'title': f'فيلم {vid}', 'image': ''})
    return movies

def cimawbas_fetch_category(cat='online-movies3', page=1):
    url = f'{cimawbas_BASE}/category.php?cat={cat}&page={page}'
    html_text = cimawbas_fetch_text(url)
    movies = cimawbas_extract_movies(html_text)
    pages = re.findall('page=(\\d+)', html_text)
    max_page = max([int(p) for p in pages], default=1)
    return (movies, max_page)

def cimawbas_resolve_video(vid):
    c = cimawbas_cache_get('v:' + vid)
    if c:
        return c
    url = f'{cimawbas_BASE}/watch.php?vid={vid}'
    ctx, page = cimawbas_new_page()
    videos, iframes = ([], [])
    try:

        def on_req(req):
            u = req.url
            if any((x in u.lower() for x in ['.m3u8', '.mp4', '.mpd', '/playlist'])):
                videos.append(u)
        page.on('request', on_req)
        page.goto(url, wait_until='domcontentloaded', timeout=40000)
        page.wait_for_timeout(2000)
        for sel in ['video', '.play', 'button[class*=play]', '[class*=play]', '.vjs-big-play-button', '#player', '.pm-video-player', '[data-control=play-pause]']:
            try:
                page.click(sel, timeout=800)
                page.wait_for_timeout(300)
            except:
                pass
        for _ in range(15):
            page.wait_for_timeout(500)
            if videos:
                break
        for f in page.frames:
            try:
                if f.url and f.url not in ('about:blank', url):
                    iframes.append(f.url)
            except:
                pass
        html_content = page.content()
        for m in re.findall('https?://[^\\s"\\\'<>]+\\.m3u8[^\\s"\\\'<>]*', html_content):
            videos.append(m)
        for m in re.findall('https?://[^\\s"\\\'<>]+\\.mp4[^\\s"\\\'<>]*', html_content):
            videos.append(m)
        pm_match = re.search('pm_video_data\\s*=\\s*\\{([^}]+)\\}', html_content)
        if pm_match:
            for m in re.findall('https?://[^\\s"\\\'<>]+', pm_match.group(1)):
                if any((x in m.lower() for x in ['.mp4', '.m3u8', 'video', 'stream'])):
                    videos.append(m)
    except Exception as e:
        print(f'[video] خطأ: {str(e)[:100]}')
    finally:
        ctx.close()
    videos = list(dict.fromkeys(videos))
    iframes = list(dict.fromkeys(iframes))
    data = {'videos': videos, 'iframes': iframes, 'page_url': url}
    cimawbas_cache_set('v:' + vid, data)
    print(f'[video] {vid}: {len(videos)} فيديو, {len(iframes)} إطار')
    return data

class cimawbas_Handler(http.server.BaseHTTPRequestHandler):

    def _send(self, body, ctype='text/html; charset=utf-8', status=200):
        if isinstance(body, str):
            body = body.encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(parsed.query)
        if parsed.path == '/':
            self._send(HTML_PAGE)
        elif parsed.path == '/api/category':
            cat = qs.get('cat', ['online-movies3'])[0]
            page = int(qs.get('page', ['1'])[0])
            try:
                movies, max_page = cimawbas_fetch_category(cat, page)
                self._send(json.dumps({'movies': movies, 'max_page': max_page}, ensure_ascii=False), 'application/json; charset=utf-8')
            except Exception as e:
                self._send(json.dumps({'movies': [], 'max_page': 1, 'error': str(e)}), 'application/json; charset=utf-8')
        elif parsed.path == '/api/resolve':
            vid = qs.get('vid', [''])[0]
            try:
                res = cimawbas_resolve_video(vid)
            except Exception as e:
                res = {'videos': [], 'iframes': [], 'error': str(e)}
            self._send(json.dumps(res, ensure_ascii=False), 'application/json; charset=utf-8')
        else:
            self._send('404', 'text/plain', 404)

    def log_message(self, fmt, *args):
        if args and '/api/' in str(args[0]):
            print(f'[req] {args[0]}')


shoffree_BASE_URL = 'https://shoffree.cc'
shoffree_STREEM_KEY = 'b3ad5e429ee8fc4f4d0654dbd214e851'
shoffree_WEB_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'
shoffree_HOST = '127.0.0.1'
shoffree_PORT = 8088
shoffree_SSL_CTX = ssl.create_default_context()

def shoffree_http_get(url: str, referer: str=shoffree_BASE_URL, timeout: int=18) -> str:
    req = urllib.request.Request(url, headers={'User-Agent': shoffree_WEB_UA, 'Referer': referer, 'Accept-Language': 'ar,en;q=0.9'}, method='GET')
    with urllib.request.urlopen(req, timeout=timeout, context=shoffree_SSL_CTX) as resp:
        return resp.read().decode('utf-8', errors='ignore')

def shoffree_http_post_form(url: str, referer: str, data: dict, timeout: int=18) -> str:
    encoded = urllib.parse.urlencode(data).encode('utf-8')
    req = urllib.request.Request(url, data=encoded, headers={'User-Agent': shoffree_WEB_UA, 'Referer': referer, 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/x-www-form-urlencoded'}, method='POST')
    with urllib.request.urlopen(req, timeout=timeout, context=shoffree_SSL_CTX) as resp:
        return resp.read().decode('utf-8', errors='ignore')

def shoffree_parse_categories(section: str) -> list[dict]:
    try:
        raw = shoffree_http_get(f'{shoffree_BASE_URL}/{section}')
    except Exception:
        return []
    rx = re.compile(f"""<a[^>]+href=["']{re.escape(shoffree_BASE_URL)}/{section}/([^"'/]+)["'][^>]*>([^<]+)</a>""", re.IGNORECASE)
    seen = set()
    out = []
    for m in rx.finditer(raw):
        slug = m.group(1).strip()
        label = html_lib.unescape(m.group(2).strip())
        if slug and slug.lower() != 'page' and (not slug.isdigit()) and label and (slug not in seen):
            seen.add(slug)
            out.append({'slug': slug, 'label': label})
    return out

def shoffree_parse_catalog_cards(raw_html: str, is_series: bool) -> list[dict]:
    if not raw_html:
        return []
    seg = 'serie' if is_series else 'movie'
    anchor_rx = re.compile(f"""<a[^>]+href=["']({re.escape(shoffree_BASE_URL)}/{seg}/[^"'#?]+)["'][^>]*>(.*?)</a>""", re.IGNORECASE | re.DOTALL)
    data_src_rx = re.compile('data-src=["\']([^"\']+)["\']', re.IGNORECASE)
    src_rx = re.compile('src=["\'](https?://[^"\']+)["\']', re.IGNORECASE)
    alt_rx = re.compile('alt=["\']([^"\']+)["\']', re.IGNORECASE)
    title_rx = re.compile('title=["\']([^"\']+)["\']', re.IGNORECASE)
    year_rx = re.compile('\\((\\d{4})\\)')
    seen = set()
    items = []
    for m in anchor_rx.finditer(raw_html):
        url = m.group(1).strip()
        if url in seen:
            continue
        seen.add(url)
        block = m.group(0)
        inner = m.group(2)
        poster = ''
        pm = data_src_rx.search(inner) or src_rx.search(inner)
        if pm:
            poster = pm.group(1).strip()
        raw_title = ''
        am = alt_rx.search(inner)
        if am:
            raw_title = am.group(1).strip()
        else:
            tm = title_rx.search(block)
            if tm:
                raw_title = tm.group(1).strip()
                for prefix in ('مشاهدة وتحميل فيلم ', 'مشاهدة وتحميل مسلسل '):
                    if raw_title.startswith(prefix):
                        raw_title = raw_title[len(prefix):]
                if raw_title.endswith(' مترجم'):
                    raw_title = raw_title[:-6]
                raw_title = raw_title.strip()
        if not raw_title:
            raw_title = url.rstrip('/').rsplit('/', 1)[-1]
        clean_title = html_lib.unescape(raw_title)
        ym = year_rx.search(clean_title)
        items.append({'id': url, 'title': clean_title, 'poster': poster, 'year': ym.group(1) if ym else '', 'type': 'series' if is_series else 'movie'})
    return items

def shoffree_extract_meta(raw_html: str, prop: str) -> str:
    rx = re.compile(f"""<meta[^>]+(?:property|name)=["']{re.escape(prop)}["'][^>]+content=["']([^"']+)["']""", re.IGNORECASE)
    m = rx.search(raw_html)
    return html_lib.unescape(m.group(1).strip()) if m else ''

def shoffree_get_series_detail(url: str) -> dict:
    raw = shoffree_http_get(url)
    plot = shoffree_extract_meta(raw, 'og:description') or 'لا يوجد وصف متاح'
    thumb = shoffree_extract_meta(raw, 'og:image')
    title = shoffree_extract_meta(raw, 'og:title')

    def extract_eps(season_html: str) -> list[dict]:
        ep_rx = re.compile(f"""<a[^>]+href=["']({re.escape(shoffree_BASE_URL)}/watch/[^"'#?]+)["'][^>]*>(.*?)</a>""", re.IGNORECASE | re.DOTALL)
        seen = set()
        eps = []
        for m in ep_rx.finditer(season_html):
            ep_url = m.group(1).strip()
            if ep_url in seen:
                continue
            seen.add(ep_url)
            txt = html_lib.unescape(re.sub('\\s+', ' ', re.sub('<[^>]+>', ' ', m.group(2))).strip())
            num_m = re.search('episode-(\\d+)', ep_url, re.I) or re.search('الحلقة\\s*(\\d+)', txt)
            ep_num = int(num_m.group(1)) if num_m else len(eps) + 1
            eps.append({'num': ep_num, 'title': f'الحلقة {ep_num}', 'id': ep_url})
        eps.sort(key=lambda x: x['num'])
        return eps
    seasons = {}
    prefix_m = re.search(f'{re.escape(shoffree_BASE_URL)}/serie/(.+?)-s\\d+', url, re.I)
    if prefix_m:
        prefix = re.escape(prefix_m.group(1))
        for sm in re.finditer(f"""({re.escape(shoffree_BASE_URL)}/serie/{prefix}-s(\\d+)[^"'<> ]*)""", raw, re.I):
            s_url = sm.group(1).strip()
            s_num = int(sm.group(2))
            seasons.setdefault(s_num, s_url)
    cur_m = re.search('-s(\\d+)', url, re.I)
    cur_s = int(cur_m.group(1)) if cur_m else 1
    seasons.setdefault(cur_s, url)
    season_eps = {}
    for s_num in sorted(seasons.keys()):
        s_url = seasons[s_num]
        s_html = raw if s_url == url else shoffree_http_get(s_url)
        eps = extract_eps(s_html)
        if eps:
            season_eps[str(s_num)] = eps
    return {'title': title, 'plot': plot, 'poster': thumb, 'seasons': season_eps}

def shoffree_resolve_sources_endpoint(target_id: str) -> tuple[str, str] | None:
    t = target_id.strip()
    if t.startswith('movie/'):
        mid = t[len('movie/'):]
        return (f'{shoffree_BASE_URL}/streem/sources/movie/{mid}', f'{shoffree_BASE_URL}/streem/watch/movie/{mid}')
    if t.startswith('serie/'):
        rest = t[len('serie/'):]
        return (f'{shoffree_BASE_URL}/streem/sources/serie/{rest}', f'{shoffree_BASE_URL}/streem/watch/serie/{rest}')
    if '/movie/' in t.lower():
        movie_html = shoffree_http_get(t)
        dl_m = re.search(f'{re.escape(shoffree_BASE_URL)}/download/movie/(\\d+)', movie_html, re.I)
        if dl_m:
            mid = dl_m.group(1)
            return (f'{shoffree_BASE_URL}/streem/sources/movie/{mid}', f'{shoffree_BASE_URL}/streem/watch/movie/{mid}')
        wm = re.search(f"""href=["']({re.escape(shoffree_BASE_URL)}/watch/[^"'#?]+)["']""", movie_html, re.I)
        watch_url = wm.group(1).strip() if wm else t.replace('/movie/', '/watch/')
    else:
        watch_url = t
    watch_html = shoffree_http_get(watch_url)
    sm = re.search(f'{re.escape(shoffree_BASE_URL)}/streem/watch/(serie/\\d+/\\d+|movie/\\d+)', watch_html, re.I)
    if sm:
        path = sm.group(1)
        return (f'{shoffree_BASE_URL}/streem/sources/{path}', f'{shoffree_BASE_URL}/streem/watch/{path}')
    dm = re.search(f'{re.escape(shoffree_BASE_URL)}/download/(serie/\\d+/\\d+|movie/\\d+)', watch_html, re.I)
    if dm:
        path = dm.group(1)
        return (f'{shoffree_BASE_URL}/streem/sources/{path}', f'{shoffree_BASE_URL}/streem/watch/{path}')
    return None

def shoffree_resolve_sources(target_id: str) -> dict:
    ep = shoffree_resolve_sources_endpoint(target_id)
    if not ep:
        return {'ok': False, 'error': 'لم يتم العثور على رابط السيرفر', 'sources': []}
    sources_url, referer_url = ep
    for srv in range(1, 5):
        try:
            raw = shoffree_http_post_form(sources_url, referer_url, {'key': shoffree_STREEM_KEY, 'server': str(srv)})
            data = json.loads(raw)
        except Exception:
            continue
        if str(data.get('server_status', '')).lower() != 'online':
            continue
        arr = data.get('sources') or []
        parsed = []
        for item in arr:
            file_url = (item.get('file') or '').strip()
            if not file_url:
                continue
            label = (item.get('label') or '').strip()
            raw_type = (item.get('type') or '').lower()
            is_hls = 'mpegurl' in raw_type or 'hls' in raw_type or '.m3u8' in file_url.lower() or ('/m3u8/' in file_url.lower())
            hm = re.search('(\\d{3,4})p', label)
            height = int(hm.group(1)) if hm else 0
            parsed.append({'url': file_url, 'label': label or (f'{height}p' if height else 'HLS' if is_hls else 'MP4'), 'height': height, 'type': 'hls' if is_hls else 'mp4', 'referer': referer_url})
        if parsed:
            parsed.sort(key=lambda x: (0 if x['type'] == 'mp4' else 1, -x['height']))
            return {'ok': True, 'server': srv, 'referer': referer_url, 'sources': parsed}
    return {'ok': False, 'error': 'السيرفرات غير متاحة حالياً', 'sources': []}

class shoffree_ShoffreeHandler(BaseHTTPRequestHandler):

    def log_message(self, fmt, *args):
        pass

    def _send_json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(parsed.query)
        if parsed.path == '/':
            body = HTML_PAGE.encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if parsed.path == '/api/categories':
            t = qs.get('type', ['movie'])[0]
            sec = 'series' if t == 'series' else 'movies'
            return self._send_json(shoffree_parse_categories(sec))
        if parsed.path == '/api/list':
            t = qs.get('type', ['movie'])[0]
            cat = qs.get('cat', [''])[0].strip()
            page = int(qs.get('page', ['1'])[0] or '1')
            sec = 'series' if t == 'series' else 'movies'
            base = f'{shoffree_BASE_URL}/{sec}/{cat}' if cat else f'{shoffree_BASE_URL}/{sec}'
            url = base if page <= 1 else f'{base}/page/{page}'
            raw = shoffree_http_get(url)
            return self._send_json(shoffree_parse_catalog_cards(raw, t == 'series'))
        if parsed.path == '/api/search':
            t = qs.get('type', ['movie'])[0]
            q = qs.get('q', [''])[0].strip()
            raw = shoffree_http_get(f'{shoffree_BASE_URL}/search?query={urllib.parse.quote(q)}')
            return self._send_json(shoffree_parse_catalog_cards(raw, t == 'series'))
        if parsed.path == '/api/series':
            url = qs.get('url', [''])[0]
            return self._send_json(shoffree_get_series_detail(url))
        if parsed.path == '/api/resolve':
            tid = qs.get('id', [''])[0]
            return self._send_json(shoffree_resolve_sources(tid))
        if parsed.path == '/proxy':
            target = qs.get('url', [''])[0]
            ref = qs.get('ref', [shoffree_BASE_URL])[0] or shoffree_BASE_URL
            if not target.startswith('http'):
                self.send_error(400)
                return
            headers = {'User-Agent': shoffree_WEB_UA, 'Referer': ref}
            if 'Range' in self.headers:
                headers['Range'] = self.headers['Range']
            req = urllib.request.Request(target, headers=headers)
            try:
                with urllib.request.urlopen(req, timeout=25, context=shoffree_SSL_CTX) as resp:
                    ctype = resp.headers.get('Content-Type', 'application/octet-stream')
                    if 'mpegurl' in ctype.lower() or '.m3u8' in target.lower():
                        text = resp.read().decode('utf-8', errors='ignore')
                        rewritten = []
                        for line in text.splitlines():
                            s = line.strip()
                            if s and (not s.startswith('#')):
                                abs_u = urllib.parse.urljoin(target, s)
                                rewritten.append(f'/proxy?url={urllib.parse.quote(abs_u, safe='')}&ref={urllib.parse.quote(ref, safe='')}')
                            else:
                                rewritten.append(line)
                        out = '\n'.join(rewritten).encode('utf-8')
                        self.send_response(200)
                        self.send_header('Content-Type', 'application/vnd.apple.mpegurl')
                        self.send_header('Content-Length', str(len(out)))
                        self.end_headers()
                        self.wfile.write(out)
                        return
                    self.send_response(resp.status)
                    for h in ('Content-Type', 'Content-Length', 'Content-Range', 'Accept-Ranges'):
                        v = resp.headers.get(h)
                        if v:
                            self.send_header(h, v)
                    self.end_headers()
                    while True:
                        chunk = resp.read(65536)
                        if not chunk:
                            break
                        self.wfile.write(chunk)
            except urllib.error.HTTPError as e:
                self.send_error(e.code, str(e))
            except Exception as e:
                self.send_error(502, str(e))
            return
        self.send_error(404)


shooflive_BASE = 'https://shooflive.watch'
shooflive_API = f'{shooflive_BASE}/wp-json/wp/v2'
shooflive_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
shooflive__CACHE = OrderedDict()
shooflive__CACHE_TTL = 900

def shooflive_cache_get(k):
    if k in shooflive__CACHE:
        v, t = shooflive__CACHE[k]
        if time.time() - t < shooflive__CACHE_TTL:
            return v
        del shooflive__CACHE[k]
    return None

def shooflive_cache_set(k, v):
    shooflive__CACHE[k] = (v, time.time())
    if len(shooflive__CACHE) > 400:
        shooflive__CACHE.popitem(last=False)

def shooflive_fetch_text(url, referer=f'{shooflive_BASE}/', timeout=25):
    c = shooflive_cache_get('t:' + url)
    if c:
        return c
    last = None
    for _ in range(3):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': shooflive_UA, 'Referer': referer, 'Accept': 'text/html,application/json,*/*;q=0.8', 'Accept-Language': 'ar,en;q=0.9'})
            data = urllib.request.urlopen(req, timeout=timeout).read().decode('utf-8', 'ignore')
            shooflive_cache_set('t:' + url, data)
            return data
        except Exception as e:
            last = e
            time.sleep(0.3)
    raise last

def shooflive_fetch_json(url):
    c = shooflive_cache_get('j:' + url)
    if c:
        return c
    data = json.loads(shooflive_fetch_text(url))
    shooflive_cache_set('j:' + url, data)
    return data
shooflive_EMBED_PATTERNS = {'ok.ru': 'ok\\.ru/videoembed/(\\d+)', 'vk.com': 'vk\\.com/video_ext\\.php\\?oid=(-?\\d+)&id=(\\d+)', 'dailymotion': 'dailymotion\\.com/(?:embed/)?video/([a-zA-Z0-9]+)', 'youtube': '(?:youtube\\.com/embed/|youtu\\.be/|youtube\\.com/watch\\?v=)([a-zA-Z0-9_-]{11})', 'vimeo': 'vimeo\\.com/(?:video/)?(\\d+)', 'streamtape': 'streamtape\\.com/(?:e|v)/([a-zA-Z0-9]+)', 'doodstream': 'dood\\.(?:so|watch|stream|sh|pm|ws)/(?:e|d)/([a-zA-Z0-9]+)', 'mixdrop': 'mixdrop\\.(?:co|to|ch|bi)/([a-zA-Z0-9]+)', 'mp4upload': 'mp4upload\\.com/(?:embed-)?([a-zA-Z0-9]+)', 'filemoon': 'filemoon\\.(?:sx|to)/(?:e/)?([a-zA-Z0-9]+)', 'voe': 'voe\\.(?:sx|com)/([a-zA-Z0-9]+)', 'streamwish': 'streamwish\\.(?:com|to)/(?:e/)?([a-zA-Z0-9]+)', 'vidhide': 'vidhide(?:pro|plus)?\\.(?:com|net)/(?:e/)?([a-zA-Z0-9]+)', 'lulustream': 'lulustream\\.com/(?:e/)?([a-zA-Z0-9]+)', 'embedrise': 'embedrise\\.com/([a-zA-Z0-9]+)', 'hglink': 'hglink\\.to/(?:e/)?([a-zA-Z0-9]+)', 'sendvid': 'sendvid\\.com/([a-zA-Z0-9]+)', 'upstream': 'upstream\\.to/(?:e/)?([a-zA-Z0-9]+)'}
shooflive_SKIP_HOSTS = ['shooflive.watch', 'shooflive.net', 'fonts.', 'api.w.org', 'wp-statistics', 'bvtpk.com', 'tagivi.com', 'static.cloudflareinsights', 'googleapis.com', 'gstatic.com', 'google-analytics', 'googletagmanager', 'facebook', 'twitter', 't.me', 'telegram', 'whatsapp', 'cdn.jsdelivr', 'cdn.plyr.io', 'jquery', 'w.org', 'wp.com', 'gravatar', 'googlesyndication', 'doubleclick', 'adsystem']

def shooflive_extract_iframes(text):
    if not text:
        return []
    iframes = re.findall('<iframe[^>]+src=["\\\']([^"\\\']+)["\\\']', text, re.I)
    data_urls = re.findall('data-(?:src|url|video|iframe|link|embed)=["\\\']([^"\\\']+)["\\\']', text, re.I)
    all_urls = re.findall('https?://[^\\s"\\\'<>\\\\]+', text)
    out = []
    for u in iframes + data_urls + all_urls:
        u = html.unescape(u).strip()
        if not u or u in out:
            continue
        if any((s in u for s in shooflive_SKIP_HOSTS)):
            continue
        if not u.startswith('http'):
            continue
        out.append(u)
    return out

def shooflive_try_ok_ru(url):
    try:
        t = shooflive_fetch_text(url, referer=url)
        m = re.search('data-options="([^"]+)"', t)
        if not m:
            return None
        d = json.loads(html.unescape(m.group(1)))
        meta = d.get('flashvars', {}).get('metadata')
        if isinstance(meta, str):
            meta = json.loads(meta)
        if not isinstance(meta, dict):
            return None
        mp4 = [{'quality': v.get('name', 'mp4'), 'url': v.get('url')} for v in meta.get('videos', []) if v.get('url')]
        hls = meta.get('hlsManifestUrl', '')
        if mp4 or hls:
            return {'mp4': mp4, 'hls': hls}
    except Exception:
        pass
    return None

def shooflive_try_direct(url):
    try:
        t = shooflive_fetch_text(url, referer=url)
        mp4 = re.findall('https?://[^\\s"\\\'<>\\\\]+\\.mp4[^\\s"\\\'<>\\\\]*', t)
        m3u8 = re.findall('https?://[^\\s"\\\'<>\\\\]+\\.m3u8[^\\s"\\\'<>\\\\]*', t)
        if mp4 or m3u8:
            return {'mp4': [{'quality': 'auto', 'url': u} for u in mp4], 'hls': m3u8[0] if m3u8 else ''}
    except Exception:
        pass
    return None

def shooflive_try_vk(url):
    try:
        t = shooflive_fetch_text(url, referer=url)
        m = re.search('url(\\d{3,4})["\\\']?\\s*[:=]\\s*["\\\']([^"\\\']+\\.mp4[^"\\\']*)', t)
        if m:
            return {'mp4': [{'quality': m.group(1), 'url': m.group(2)}], 'hls': ''}
    except Exception:
        pass
    return None

def shooflive_resolve_content(kind, slug):
    page_url = f'{shooflive_BASE}/{kind}/{slug}/'
    try:
        page_html = shooflive_fetch_text(page_url)
    except Exception as e:
        return {'mode': 'error', 'error': str(e), 'servers': [], 'mp4': [], 'hls': ''}
    embeds = list(dict.fromkeys(shooflive_extract_iframes(page_html)))
    classified = []
    for u in embeds:
        for name, pattern in shooflive_EMBED_PATTERNS.items():
            if re.search(pattern, u):
                classified.append({'host': name, 'url': u})
                break
        else:
            classified.append({'host': 'other', 'url': u})
    for host in ('ok.ru', 'vk.com'):
        for item in classified:
            if item['host'] != host:
                continue
            r = shooflive_try_ok_ru(item['url']) if host == 'ok.ru' else shooflive_try_vk(item['url'])
            if r and (r['mp4'] or r['hls']):
                return {'mode': 'direct', 'host': host, 'servers': classified, **r}
    for item in classified:
        if item['host'] in ('dailymotion', 'youtube', 'vimeo'):
            continue
        r = shooflive_try_direct(item['url'])
        if r and (r['mp4'] or r['hls']):
            return {'mode': 'direct', 'host': item['host'], 'servers': classified, **r}
    return {'mode': 'no_direct', 'hls': '', 'mp4': [], 'servers': classified, 'note': 'لا يوجد سيرفر مباشر — استخدم قائمة السيرفرات'}

def shooflive_api_list(kind, page=1, per_page=24, search='', cat=''):
    params = {'page': page, 'per_page': per_page, '_embed': 'wp:featuredmedia'}
    if search:
        params['search'] = search
    if cat:
        params['categories'] = cat
    qs = urllib.parse.urlencode(params)
    url = f'{shooflive_API}/{kind}?{qs}'
    try:
        data = shooflive_fetch_json(url)
        return {'items': data, 'total_pages': 1 if len(data) < per_page else 999}
    except Exception as e:
        return {'items': [], 'error': str(e)}

class shooflive_Handler(http.server.BaseHTTPRequestHandler):

    def _send(self, body, ctype='text/html; charset=utf-8', status=200):
        if isinstance(body, str):
            body = body.encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == '/':
            self._send(HTML_PAGE)
        elif parsed.path == '/api/resolve':
            qs = urllib.parse.parse_qs(parsed.query)
            kind = qs.get('kind', ['movies'])[0]
            slug = qs.get('slug', [''])[0]
            try:
                res = shooflive_resolve_content(kind, slug)
            except Exception as e:
                res = {'mode': 'error', 'error': str(e), 'servers': [], 'mp4': [], 'hls': ''}
            self._send(json.dumps(res, ensure_ascii=False), 'application/json; charset=utf-8')
        else:
            self._send('404', 'text/plain', 404)

    def log_message(self, fmt, *args):
        if args and '/api/' in str(args[0]):
            print(f'[api] {args[0]}')

SERVICES = {
    "wecima": "wecima_WeCimaBarHandler",
    "hackers-iq": "hackers_iq_HackersIQHandler",
    "akwam": "akwam_AkwamsHandler",
    "aloytv": "aloytv_Handler",
    "myseed": "myseed_MySeedHandler",
    "sswdd": "sswdd_Handler",
    "vodu": "vodu_Handler",
    "cimawbas": "cimawbas_Handler",
    "shoffree": "shoffree_ShoffreeHandler",
    "shooflive": "shooflive_Handler",
}

BASE_PREFIX = "/api/iraq-golden"
GATEWAY_PORT = int(os.environ.get("PORT", "2005"))


def _server_ips():
    ips = []
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ips.append(s.getsockname()[0])
        s.close()
    except Exception:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if ip not in ips and not ip.startswith("127."):
                ips.append(ip)
    except Exception:
        pass
    return ips


def _flush_head(w, state):
    if state["flushed"]:
        return
    state["flushed"] = True
    code = state["status"]
    reason = http.client.responses.get(code, "OK")
    head = "HTTP/1.1 %d %s\r\n" % (code, reason)
    for k, v in state["headers"]:
        head += "%s: %s\r\n" % (k, v)
    head += "Connection: close\r\n\r\n"
    w.write(head.encode("latin-1", "ignore"))


class _BodyStream:
    def __init__(self, w, state):
        self._w = w
        self._state = state

    def write(self, b):
        if not self._state["flushed"]:
            _flush_head(self._w, self._state)
        self._w.write(b)

    def flush(self):
        self._w.flush()


def run_service(handler_cls, service_path, gateway_self):
    state = {"status": 200, "headers": [], "flushed": False}

    class Shim(handler_cls):
        def __init__(self2):
            self2.path = service_path
            self2.headers = gateway_self.headers
            self2.wfile = _BodyStream(gateway_self.wfile, state)

        def send_response(self2, code, *a, **k):
            state["status"] = code

        def send_header(self2, k, v):
            state["headers"].append((str(k), str(v)))

        def end_headers(self2):
            _flush_head(gateway_self.wfile, state)

        def send_error(self2, code, msg=None, *a, **k):
            state["status"] = code
            state["headers"] = [("Content-Type", "application/json; charset=utf-8"), ("Access-Control-Allow-Origin", "*")]
            _flush_head(gateway_self.wfile, state)
            gateway_self.wfile.write(json.dumps({"error": msg or http.client.responses.get(code, ""), "code": code}, ensure_ascii=False).encode("utf-8"))

    shim = Shim()
    shim.do_GET()


def _send_raw_json(gateway_self, code, obj):
    body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
    head = "HTTP/1.1 %d %s\r\nContent-Type: application/json; charset=utf-8\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: %d\r\nConnection: close\r\n\r\n" % (code, http.client.responses.get(code, "OK"), len(body))
    gateway_self.wfile.write(head.encode("latin-1") + body)


class IraqGoldenGateway(BaseHTTPRequestHandler):
    server_version = "IraqGolden/1.0"

    def log_message(self, fmt, *args):
        pass

    def do_GET(self):
        self.close_connection = True
        try:
            parts = urllib.parse.urlsplit(self.path)
            path = parts.path
            if path.rstrip("/") in ("", BASE_PREFIX):
                return _send_raw_json(self, 200, {
                    "name": "IRAQ GOLDEN API",
                    "usage": "GET " + BASE_PREFIX + "/{service}/{endpoint}",
                    "services": list(SERVICES),
                })
            if path == BASE_PREFIX + "/services":
                return _send_raw_json(self, 200, {"services": [{"name": s} for s in SERVICES]})
            m = re.match(r"^" + re.escape(BASE_PREFIX) + r"/([^/]+)(/.*)?$", path)
            if not m:
                return _send_raw_json(self, 404, {"error": "not found", "usage": "GET " + BASE_PREFIX + "/{service}/{endpoint}", "services": list(SERVICES)})
            svc = m.group(1).lower()
            rest = m.group(2) or "/"
            conf = SERVICES.get(svc)
            if conf is None:
                return _send_raw_json(self, 404, {"error": "unknown service: " + svc, "services": list(SERVICES)})
            if rest == "/":
                return _send_raw_json(self, 200, {
                    "service": svc,
                    "usage": "GET " + BASE_PREFIX + "/" + svc + "/api/{endpoint}",
                    "endpoints_hint": ["categories", "list", "search", "series", "detail", "episodes", "stream", "resolve", "proxy"],
                })
            handler_cls = globals().get(conf)
            if handler_cls is None:
                return _send_raw_json(self, 500, {"error": "service handler missing", "service": svc})
            service_path = rest + (("?" + parts.query) if parts.query else "")
            try:
                run_service(handler_cls, service_path, self)
            except (BrokenPipeError, ConnectionResetError):
                pass
            except Exception as e:
                _send_raw_json(self, 502, {"error": str(e)})
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as e:
            try:
                _send_raw_json(self, 500, {"error": str(e)})
            except Exception:
                pass


if __name__ == "__main__":
    server = ThreadingHTTPServer(("0.0.0.0", GATEWAY_PORT), IraqGoldenGateway)
    server.daemon_threads = True
    print("=" * 60, flush=True)
    print("  IRAQ GOLDEN API", flush=True)
    print("=" * 60, flush=True)
    print("  الـ API:       http://127.0.0.1:%d%s/" % (GATEWAY_PORT, BASE_PREFIX), flush=True)
    for ip in _server_ips():
        print("  الـ API خارجياً:  http://%s:%d%s/" % (ip, GATEWAY_PORT, BASE_PREFIX), flush=True)
    print("=" * 60, flush=True)
    print("  للتشغيل الدائم على VPS:", flush=True)
    print("  nohup python3 iraq_golden_api.py > golden.log 2>&1 &", flush=True)
    print("=" * 60, flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("متوقف.", flush=True)
