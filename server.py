#!/usr/bin/env python3
"""
PocketDeck - Standalone LAN Bridge & Web Server.

Serves the web panel UI over LAN and runs the standalone Windows backend in-process.
"""
import argparse
import base64
import ctypes
import http.client
import json
import math
import mimetypes
import os
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
import unicodedata
import urllib.parse
import urllib.request
import uuid
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

import core_agent

ROOT = Path(__file__).resolve().parent
WWW = ROOT / 'www-compat'
PC_DIR = ROOT / 'pc'
DATA_DIR = ROOT / 'data'
ICON_PATH = DATA_DIR / 'app.ico'
BRIDGE_JS = ROOT / 'iphone-bridge.js'
WEB_CFG_PATH = ROOT / 'web-config.json'
_OLD_AI_HOLIDAYS_PATH = Path(os.environ.get('APPDATA') or Path.home()) / 'PhoneBox' / 'ai-holidays.json'
AI_HOLIDAYS_PATH = core_agent.APP_DATA_DIR / 'ai-holidays.json'
if not AI_HOLIDAYS_PATH.is_file() and _OLD_AI_HOLIDAYS_PATH.is_file():
    try:
        AI_HOLIDAYS_PATH.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(_OLD_AI_HOLIDAYS_PATH, AI_HOLIDAYS_PATH)
    except Exception:
        pass

CORE = core_agent.StandaloneCore()


class _AudioGuid(ctypes.Structure):
    _fields_ = [
        ('Data1', ctypes.c_ulong),
        ('Data2', ctypes.c_ushort),
        ('Data3', ctypes.c_ushort),
        ('Data4', ctypes.c_ubyte * 8),
    ]

    @classmethod
    def from_str(cls, s):
        u = uuid.UUID(s)
        g = cls()
        g.Data1, g.Data2, g.Data3 = u.time_low, u.time_mid, u.time_hi_version
        for i, b in enumerate(u.bytes[8:]):
            g.Data4[i] = b
        return g


class _LocalAudioSpectrum:
    """Reads live Windows output peak levels via Core Audio IAudioMeterInformation."""

    def __init__(self):
        self._lock = threading.Lock()
        self._meter = None
        self._get_peak = None
        self._get_ch_peaks = None
        self._com_init = False
        self._hist = [0.0] * 48
        self._prev_lvl = 0.0
        self._last_at = 0.0
        self._cached = [0] * 48

    @staticmethod
    def _vtbl_fn(ptr, index, restype, *argtypes):
        vtbl = ctypes.cast(
            ctypes.cast(ptr, ctypes.POINTER(ctypes.c_void_p))[0],
            ctypes.POINTER(ctypes.c_void_p),
        )
        return ctypes.WINFUNCTYPE(restype, ctypes.c_void_p, *argtypes)(vtbl[index])

    def _init_meter(self):
        if sys.platform != 'win32':
            return False
        try:
            ole32 = ctypes.oledll.ole32
            if not self._com_init:
                try:
                    ole32.CoInitializeEx(None, 0)
                except Exception:
                    pass
                self._com_init = True
            clsid_enum = _AudioGuid.from_str('{BCDE0395-E52F-467C-8E3D-C4579291692E}')
            iid_enum = _AudioGuid.from_str('{A95664D2-9614-4F35-A746-DE8DB63617E6}')
            iid_meter = _AudioGuid.from_str('{C02216F6-8C67-4B5B-9D00-D008E73E0064}')

            enum_ptr = ctypes.c_void_p()
            hr = ole32.CoCreateInstance(
                ctypes.byref(clsid_enum), None, 1,
                ctypes.byref(iid_enum), ctypes.byref(enum_ptr),
            )
            if hr != 0 or not enum_ptr.value:
                return False

            dev_ptr = ctypes.c_void_p()
            get_default = self._vtbl_fn(
                enum_ptr, 4, ctypes.HRESULT, ctypes.c_uint, ctypes.c_uint, ctypes.POINTER(ctypes.c_void_p)
            )
            hr = get_default(enum_ptr, 0, 0, ctypes.byref(dev_ptr))
            if hr != 0 or not dev_ptr.value:
                return False

            meter_ptr = ctypes.c_void_p()
            activate = self._vtbl_fn(
                dev_ptr, 3, ctypes.HRESULT,
                ctypes.POINTER(_AudioGuid), ctypes.c_uint, ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p)
            )
            hr = activate(dev_ptr, ctypes.byref(iid_meter), 23, None, ctypes.byref(meter_ptr))
            if hr != 0 or not meter_ptr.value:
                return False

            self._meter = meter_ptr
            self._get_peak = self._vtbl_fn(meter_ptr, 3, ctypes.HRESULT, ctypes.POINTER(ctypes.c_float))
            self._get_ch_peaks = self._vtbl_fn(
                meter_ptr, 5, ctypes.HRESULT, ctypes.c_uint, ctypes.POINTER(ctypes.c_float)
            )
            return True
        except Exception:
            self._meter = None
            return False

    def sample(self):
        with self._lock:
            now = time.monotonic()
            if now - self._last_at < 0.025:
                return list(self._cached)
            self._last_at = now

            if not self._meter and not self._init_meter():
                return [0] * 48

            peak_val = ctypes.c_float(0.0)
            try:
                hr = self._get_peak(self._meter, ctypes.byref(peak_val))
                if hr != 0:
                    raise OSError('GetPeakValue failed')
            except Exception:
                self._meter = None
                if not self._init_meter():
                    return [0] * 48
                try:
                    self._get_peak(self._meter, ctypes.byref(peak_val))
                except Exception:
                    return [0] * 48

            peak = max(0.0, min(1.0, float(peak_val.value)))
            ch_arr = (ctypes.c_float * 2)(peak, peak)
            try:
                if self._get_ch_peaks(self._meter, 2, ch_arr) == 0:
                    left = max(0.0, min(1.0, float(ch_arr[0])))
                    right = max(0.0, min(1.0, float(ch_arr[1])))
                else:
                    left = right = peak
            except Exception:
                left = right = peak

            if peak < 0.002:
                lvl = 0.0
                l_lvl = 0.0
                r_lvl = 0.0
            else:
                lvl = min(100.0, (peak ** 0.52) * 118.0)
                l_lvl = min(100.0, (left ** 0.52) * 118.0)
                r_lvl = min(100.0, (right ** 0.52) * 118.0)

            delta = max(0.0, lvl - self._prev_lvl)
            self._prev_lvl = self._prev_lvl * 0.45 + lvl * 0.55

            self._hist.pop(0)
            self._hist.append(lvl)

            bands = []
            for i in range(48):
                if lvl <= 0.5:
                    v = self._cached[i] * 0.45
                    bands.append(int(v) if v >= 1.5 else 0)
                    continue
                # Symmetrical wave fed by recent real audio history + L/R channel energy + beat transient
                dist = abs(i - 23.5) / 23.5
                h_idx = max(0, min(47, 47 - int(dist * 18)))
                ch_lvl = l_lvl if i < 24 else r_lvl
                env = 1.0 - 0.38 * (dist ** 1.4)
                pulse = 0.55 * ch_lvl + 0.45 * self._hist[h_idx]
                beat_boost = delta * (1.15 - dist * 0.7)
                ripple = 0.88 + 0.12 * math.sin(i * 0.9 + now * 10.0)
                val = max(0.0, min(100.0, (pulse * env + beat_boost) * ripple))
                bands.append(int(round(val)))

            self._cached = bands
            return bands


_LOCAL_SPECTRUM = _LocalAudioSpectrum()

TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2',
}

IOS_HEAD_INJECT = """
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="PocketDeck">
<link rel="icon" href="/favicon.ico">
<link rel="stylesheet" href="/custom-theme.css">
<style>
  html, body {
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
    overscroll-behavior: none;
    touch-action: manipulation;
  }
  #pager {
    overflow-x: hidden !important;
    scroll-snap-type: none !important;
  }
</style>
<script>window.__pbHostName = {HOST_JSON};</script>
<script src="/iphone-bridge.js"></script>
"""


def detect_web_device(ua, client_ip):
    ua = ua or ''
    ip_clean = ''.join(ch for ch in (client_ip or '') if ch.isalnum())

    if 'iPhone' in ua:
        kind, prefix = 'iPhone', 'ios'
    elif 'iPad' in ua:
        kind, prefix = 'iPad', 'ipad'
    elif 'Android' in ua:
        kind, prefix = 'Android', 'and'
    else:
        kind, prefix = 'PC Web', 'pc'

    os_ver = ''
    m_ios = re.search(r'OS (\d+[_\.]\d+(?:[_\.]\d+)?)', ua)
    m_and = re.search(r'Android (\d+(?:\.\d+)?)', ua)
    if kind in ('iPhone', 'iPad') and m_ios:
        os_ver = 'iOS ' + m_ios.group(1).replace('_', '.')
    elif kind == 'Android' and m_and:
        os_ver = 'Android ' + m_and.group(1)
    elif 'Windows' in ua:
        os_ver = 'Windows'

    browser = ''
    if 'Edg/' in ua or 'EdgiOS/' in ua:
        browser = 'Edge'
    elif 'CriOS/' in ua or ('Chrome/' in ua and 'Edg/' not in ua):
        browser = 'Chrome'
    elif 'Safari/' in ua and kind in ('iPhone', 'iPad'):
        browser = 'Safari'
    elif 'Firefox/' in ua or 'FxiOS/' in ua:
        browser = 'Firefox'

    parts = [kind]
    if os_ver and os_ver != kind:
        parts.append(os_ver)
    if browser:
        parts.append(browser)
    if client_ip:
        parts.append(client_ip)

    model = ' | '.join(parts)[:40]
    dev_id = (prefix + ip_clean)[:32] or 'webdevice'
    return dev_id, model


def get_lan_ips():
    primary = None
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(('8.8.8.8', 80))
        ip = s.getsockname()[0]
        s.close()
        if not ip.startswith(('127.', '169.254.')):
            primary = ip
    except OSError:
        pass

    others = set()
    try:
        hostname = socket.gethostname()
        for info in socket.getaddrinfo(hostname, None, socket.AF_INET):
            ip = info[4][0]
            if not ip.startswith(('127.', '169.254.')) and ip != primary:
                others.add(ip)
    except OSError:
        pass

    # Prefer standard private LAN ranges (192.168.*, 10.*, 172.16-31.*) before virtual/other IPs
    def priority(ip):
        if ip.startswith('192.168.'):
            return (0, ip)
        if ip.startswith('10.'):
            return (1, ip)
        parts = ip.split('.')
        if len(parts) == 4 and parts[0] == '172' and 16 <= int(parts[1]) <= 31:
            return (2, ip)
        return (3, ip)

    result = ([primary] if primary else []) + sorted(others, key=priority)
    return result


def load_web_cfg():
    try:
        data = json.loads(WEB_CFG_PATH.read_text(encoding='utf-8'))
        if isinstance(data, dict):
            page_bar = data.get('pageBar')
            if page_bar not in ('dots', 'auto', 'bar'):
                page_bar = 'dots'
            bar_side = data.get('pageBarSide')
            if bar_side not in ('bottom', 'left', 'right'):
                bar_side = 'bottom'
            custom_widgets = data.get('customWidgets')
            if not isinstance(custom_widgets, dict):
                custom_widgets = {}
            return {
                'rotateSec': max(0, int(data.get('rotateSec', 0))),
                'lang': str(data.get('lang') or 'auto'),
                'pageBar': page_bar,
                'pageBarSide': bar_side,
                'lunarDate': bool(data.get('lunarDate', False)),
                'customWidgets': custom_widgets,
            }
    except Exception:
        pass
    return {'rotateSec': 0, 'lang': 'auto', 'pageBar': 'dots', 'pageBarSide': 'bottom', 'lunarDate': False, 'customWidgets': {}}


def save_web_cfg(data):
    cur = load_web_cfg()
    if 'rotateSec' in data:
        cur['rotateSec'] = max(0, int(data.get('rotateSec', 0)))
    if 'lang' in data and isinstance(data['lang'], str):
        cur['lang'] = data['lang'] or 'auto'
    if data.get('pageBar') in ('dots', 'auto', 'bar'):
        cur['pageBar'] = data['pageBar']
    if data.get('pageBarSide') in ('bottom', 'left', 'right'):
        cur['pageBarSide'] = data['pageBarSide']
    if 'lunarDate' in data:
        cur['lunarDate'] = bool(data.get('lunarDate'))
    if 'customWidgets' in data and isinstance(data['customWidgets'], dict):
        cur['customWidgets'] = data['customWidgets']
    WEB_CFG_PATH.write_text(json.dumps(cur, indent=2) + '\n', encoding='utf-8')
    return cur


CUSTOM_WIDGET_TYPES = {'lyric-song', 'timer-stopwatch'}

REMOVED_WIDGET_TYPES = {
    'lyrics', 'github', 'progress', 'air', 'sun', 'topprocs', 'volume',
    'steam', 'steam-activity', 'steam-library', 'label', 'battery', 'pcswitch',
    'batteries', 'push', 'feeds', 'moon', 'chargecare', 'pagebuttons',
    'app-volume', 'device-volume', 'audio-balance', 'external-mixer',
    'audio-inputs', 'audio-outputs', 'audio-ducking', 'media-sources',
    'media-sleep', 'power-plans', 'power-controls', 'project-launcher',
    'window-layouts', 'snippets', 'display-profiles', 'focus-profile',
    'meeting-profile', 'task-runner', 'dev-servers', 'services',
    'workflow-runner', 'script-pad', 'soundboard', 'radio', 'audio-routing',
    'midi-pad', 'osc-pad', 'timer', 'stopwatch', 'gauge', 'agenda',
}

_HOLIDAYS_CACHE = {}


def load_ai_holidays_cfg():
    try:
        data = json.loads(AI_HOLIDAYS_PATH.read_text(encoding='utf-8'))
        if isinstance(data, dict):
            return {
                'apiKey': str(data.get('apiKey') or '').strip(),
                'baseUrl': str(data.get('baseUrl') or '').strip(),
                'model': str(data.get('model') or '').strip(),
            }
    except Exception:
        pass
    return {'apiKey': '', 'baseUrl': '', 'model': ''}


def save_ai_holidays_cfg(data):
    cur = {
        'apiKey': str((data or {}).get('apiKey') or '').strip(),
        'baseUrl': str((data or {}).get('baseUrl') or '').strip(),
        'model': str((data or {}).get('model') or '').strip(),
    }
    AI_HOLIDAYS_PATH.parent.mkdir(parents=True, exist_ok=True)
    AI_HOLIDAYS_PATH.write_text(json.dumps(cur, indent=2) + '\n', encoding='utf-8')
    return cur


def _detect_ai_provider(api_key, base_url='', model=''):
    k = (api_key or '').strip()
    bu = (base_url or '').strip().rstrip('/')
    md = (model or '').strip()
    if bu:
        if 'deepseek.com' in bu.lower():
            return 'deepseek', (bu if bu.endswith('/v1') else f'{bu}/v1'), md or 'deepseek-chat'
        return 'custom', bu, md or 'gpt-4o-mini'
    if k.startswith('AIza'):
        return 'gemini', 'https://generativelanguage.googleapis.com/v1beta', md or 'gemini-2.5-flash'
    if k.startswith('sk-ant-'):
        return 'anthropic', 'https://api.anthropic.com/v1', md or 'claude-3-5-haiku-latest'
    if k.startswith('gsk_'):
        return 'groq', 'https://api.groq.com/openai/v1', md or 'llama-3.3-70b-versatile'
    if k.startswith('sk-or-'):
        return 'openrouter', 'https://openrouter.ai/api/v1', md or 'openai/gpt-4o-mini'
    return 'openai', 'https://api.openai.com/v1', md or 'gpt-4o-mini'


def _extract_json_array(text):
    if not text:
        return None
    s = text.strip()
    if s.startswith('```'):
        s = re.sub(r'^```[a-zA-Z0-9_-]*\s*', '', s)
        s = re.sub(r'\s*```$', '', s)
    l = s.find('[')
    r = s.rfind(']')
    if l != -1 and r > l:
        try:
            return json.loads(s[l:r + 1])
        except Exception:
            return None
    return None


def _query_ai_holidays(api_key, base_url, model, country='VN', count=5, lang='vi'):
    import datetime as _dt
    today = _dt.date.today()
    today_str = today.isoformat()
    provider, url_base, model_name = _detect_ai_provider(api_key, base_url, model)
    region_desc = 'Vietnam (both official holidays, Vietnamese commemorative/traditional days, international observances celebrated in VN like 10/12 Human Rights Day, and Vietnamese Lunar holidays converted to exact solar dates)' if country == 'VN' else 'International / Global holidays and major UN/world commemorative days'
    lang_desc = 'Vietnamese' if lang == 'vi' else 'English'
    prompt = (
        f"Today is {today_str}. List the next {count} upcoming holidays, traditional festivals, or notable commemorative/observance days "
        f"for {region_desc}, starting from {today_str} (inclusive) in chronological order.\n"
        f"Write the \"name\" in {lang_desc}. For lunar holidays include \"lunar\" like \"1/1 ÂL\" (or null for solar).\n"
        f"Return ONLY a raw JSON array of objects with exact keys: "
        f"[{{\"date\":\"YYYY-MM-DD\",\"name\":\"...\",\"lunar\":null,\"icon\":\"🎉\"}}]"
    )

    raw_text = ''
    if provider == 'gemini':
        endpoint = f"{url_base}/models/{urllib.parse.quote(model_name)}:generateContent?key={urllib.parse.quote(api_key)}"
        payload = json.dumps({
            'contents': [{'parts': [{'text': prompt}]}],
            'generationConfig': {'temperature': 0.1, 'responseMimeType': 'application/json'},
        }).encode('utf-8')
        req = urllib.request.Request(endpoint, data=payload, headers={'Content-Type': 'application/json'}, method='POST')
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read().decode('utf-8'))
        cands = data.get('candidates') or []
        if cands:
            parts = (cands[0].get('content') or {}).get('parts') or []
            raw_text = ''.join(p.get('text', '') for p in parts if isinstance(p, dict))
    elif provider == 'anthropic':
        endpoint = f"{url_base}/messages"
        payload = json.dumps({
            'model': model_name,
            'max_tokens': 800,
            'temperature': 0.1,
            'messages': [{'role': 'user', 'content': prompt}],
        }).encode('utf-8')
        req = urllib.request.Request(
            endpoint,
            data=payload,
            headers={'Content-Type': 'application/json', 'x-api-key': api_key, 'anthropic-version': '2023-06-01'},
            method='POST',
        )
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read().decode('utf-8'))
        content = data.get('content') or []
        raw_text = ''.join(c.get('text', '') for c in content if isinstance(c, dict))
    else:
        endpoint = f"{url_base}/chat/completions"
        payload = json.dumps({
            'model': model_name,
            'temperature': 0.1,
            'messages': [{'role': 'user', 'content': prompt}],
        }).encode('utf-8')
        req = urllib.request.Request(
            endpoint,
            data=payload,
            headers={'Content-Type': 'application/json', 'Authorization': f'Bearer {api_key}'},
            method='POST',
        )
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read().decode('utf-8'))
        choices = data.get('choices') or []
        if choices:
            raw_text = ((choices[0].get('message') or {}).get('content') or '')

    arr = _extract_json_array(raw_text)
    items = []
    if isinstance(arr, list):
        for it in arr:
            if not isinstance(it, dict):
                continue
            ds = str(it.get('date') or '').strip()
            nm = str(it.get('name') or '').strip()
            if not ds or not nm:
                continue
            try:
                d_obj = _dt.date.fromisoformat(ds)
            except Exception:
                continue
            diff = (d_obj - today).days
            if diff < 0:
                continue
            items.append({
                'date': ds,
                'days': diff,
                'name': nm,
                'lunar': str(it.get('lunar')).strip() if it.get('lunar') else None,
                'icon': str(it.get('icon') or '📅').strip() or '📅',
            })
        items.sort(key=lambda x: x['days'])
        items = items[:count]
    return provider, model_name, items


def fetch_ai_holidays(country='VN', count=5, lang='vi', force_refresh=False):
    import datetime as _dt
    import hashlib as _hl
    country = (country or 'VN').upper()
    try:
        count = max(1, min(10, int(count or 5)))
    except Exception:
        count = 5
    lang = 'vi' if str(lang or '').lower().startswith('vi') or country == 'VN' else 'en'
    ai = load_ai_holidays_cfg()
    api_key = ai.get('apiKey', '')
    base_url = ai.get('baseUrl', '')
    model = ai.get('model', '')
    if not api_key:
        return {'source': 'offline', 'items': []}

    today_str = _dt.date.today().isoformat()
    key_hash = _hl.sha256(f"{api_key}|{base_url}|{model}".encode('utf-8')).hexdigest()[:12]
    cache_key = (today_str, country, count, lang, key_hash)
    if not force_refresh and cache_key in _HOLIDAYS_CACHE:
        return _HOLIDAYS_CACHE[cache_key]

    try:
        provider, model_name, items = _query_ai_holidays(api_key, base_url, model, country, count, lang)
        if items:
            out = {'source': 'ai', 'provider': provider, 'model': model_name, 'items': items}
            _HOLIDAYS_CACHE[cache_key] = out
            return out
    except Exception as e:
        return {'source': 'offline', 'error': str(e), 'items': []}

    return {'source': 'offline', 'items': []}


def test_ai_holidays_key(api_key, base_url='', model=''):
    k = str(api_key or '').strip()
    if not k:
        return {'ok': False, 'error': 'API key is empty'}
    provider, _, model_name = _detect_ai_provider(k, base_url, model)
    try:
        provider, model_name, items = _query_ai_holidays(k, base_url, model, 'VN', 3, 'vi')
        if not items:
            return {'ok': False, 'provider': provider, 'model': model_name, 'error': 'Model returned empty or invalid JSON'}
        return {'ok': True, 'provider': provider, 'model': model_name, 'count': len(items), 'sample': items[0]}
    except urllib.error.HTTPError as e:
        detail = ''
        try:
            detail = e.read().decode('utf-8', errors='replace')[:220]
        except Exception:
            pass
        return {'ok': False, 'provider': provider, 'model': model_name, 'error': f"HTTP {e.code}: {detail or e.reason}"}
    except Exception as e:
        return {'ok': False, 'provider': provider, 'model': model_name, 'error': str(e)}

TIMER_STOPWATCH_WIDGET_DEF = {
    'type': 'timer-stopwatch',
    'category': 'Time',
    'name': 'Timer & Stopwatch',
    'icon': '⏱️',
    'desc': 'All-in-one countdown timer (presets + custom) and stopwatch with laps.',
    'w': 4,
    'h': 4,
    'minW': 3,
    'minH': 2,
    'options': [
        {'key': 'mode', 'label': 'Default mode', 'type': 'select', 'default': 'countdown', 'choices': [['countdown', 'Countdown timer'], ['stopwatch', 'Stopwatch']]},
        {'key': 'presets', 'label': 'Countdown presets in minutes (one per line)', 'type': 'lines', 'default': ['1', '3', '5', '10', '15', '25']},
    ],
}

LYRIC_SONG_WIDGET_DEF = {
    'type': 'lyric-song',
    'category': 'Computer',
    'name': 'Lyric song',
    'icon': '🎤',
    'desc': 'Displays synced or plain lyrics for the currently playing track (cleans YouTube titles automatically).',
    'w': 4,
    'h': 6,
    'minW': 3,
    'minH': 2,
    'options': [
        {'key': 'sync', 'label': 'Auto-scroll & highlight active line', 'type': 'bool', 'default': True},
        {'key': 'offset', 'label': 'Timing offset (ms)', 'type': 'number', 'default': 0, 'min': -5000, 'max': 5000},
    ],
}

_LYRICS_CACHE = {}


def _clean_track_text(raw):
    s = unicodedata.normalize('NFC', str(raw or '').strip())
    if not s:
        return ''
    s = re.split(r'\s*[\|｜]\s*', s)[0]
    s = re.sub(r'[\(\[\{][^)\]\}]*(?:official|mv|video|lyric|audio|live|remix|cover|trend|hot|hd|4k|prod\.|feat\.|ft\.)[^)\]\}]*[\)\]\}]', '', s, flags=re.I)
    s = re.sub(r'\b(?:official\s*(?:mv|music\s*video|video|audio)|lyric\s*video|mv\s*official)\b', '', s, flags=re.I)
    s = re.sub(r'\s+', ' ', s).strip(' -–—·')
    return s


def _http_json_get(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'PocketDeck/1.0'})
    with urllib.request.urlopen(req, timeout=8) as resp:
        return json.loads(resp.read().decode('utf-8'))


def fetch_song_lyrics(title, artist, dur_ms=0):
    clean_title = _clean_track_text(title)
    clean_artist = _clean_track_text(artist)
    if not clean_title:
        return {'found': False, 'synced': '', 'plain': '', 'track': '', 'artist': ''}

    query_title = clean_title
    query_artist = clean_artist
    if ' - ' in clean_title:
        parts = [p.strip() for p in clean_title.split(' - ', 1)]
        if parts[0]:
            query_title = parts[0]
            if len(parts) > 1 and parts[1]:
                query_artist = parts[1]

    cache_key = (query_title.lower(), query_artist.lower())
    now = time.time()
    cached = _LYRICS_CACHE.get(cache_key)
    if cached and now - cached['ts'] < 900:
        return cached['data']

    synced = ''
    plain = ''
    matched_title = query_title
    matched_artist = query_artist

    if query_title and query_artist:
        try:
            params = {'track_name': query_title, 'artist_name': query_artist}
            if dur_ms and int(dur_ms) > 0:
                params['duration'] = str(int(int(dur_ms) / 1000))
            res = _http_json_get('https://lrclib.net/api/get?' + urllib.parse.urlencode(params))
            if isinstance(res, dict) and (res.get('syncedLyrics') or res.get('plainLyrics')):
                synced = res.get('syncedLyrics') or ''
                plain = res.get('plainLyrics') or ''
                matched_title = res.get('trackName') or query_title
                matched_artist = res.get('artistName') or query_artist
        except Exception:
            pass

    if not synced and not plain:
        queries = []
        if query_title and query_artist:
            queries.append({'q': f'{query_title} {query_artist}'})
        queries.append({'track_name': query_title})
        queries.append({'q': query_title})
        for qparams in queries:
            try:
                arr = _http_json_get('https://lrclib.net/api/search?' + urllib.parse.urlencode(qparams))
                if isinstance(arr, list) and arr:
                    best = next((x for x in arr if isinstance(x, dict) and x.get('syncedLyrics')), None) or next((x for x in arr if isinstance(x, dict) and x.get('plainLyrics')), None)
                    if best:
                        synced = best.get('syncedLyrics') or ''
                        plain = best.get('plainLyrics') or ''
                        matched_title = best.get('trackName') or query_title
                        matched_artist = best.get('artistName') or query_artist
                        break
            except Exception:
                pass

    if not synced and not plain and query_title and query_artist:
        try:
            u = 'https://api.lyrics.ovh/v1/' + urllib.parse.quote(query_artist) + '/' + urllib.parse.quote(query_title)
            res = _http_json_get(u)
            if isinstance(res, dict) and res.get('lyrics'):
                plain = str(res['lyrics']).strip()
        except Exception:
            pass

    data = {
        'found': bool(synced or plain),
        'synced': synced,
        'plain': plain,
        'track': matched_title,
        'artist': matched_artist,
    }
    if len(_LYRICS_CACHE) > 50:
        _LYRICS_CACHE.clear()
    _LYRICS_CACHE[cache_key] = {'ts': now, 'data': data}
    return data


class _SYSTEM_POWER_STATUS(ctypes.Structure):
    _fields_ = [
        ('ACLineStatus', ctypes.c_byte),
        ('BatteryFlag', ctypes.c_byte),
        ('BatteryLifePercent', ctypes.c_byte),
        ('SystemStatusFlag', ctypes.c_byte),
        ('BatteryLifeTime', ctypes.c_ulong),
        ('BatteryFullLifeTime', ctypes.c_ulong),
    ]


def get_pc_battery():
    try:
        st = _SYSTEM_POWER_STATUS()
        if ctypes.windll.kernel32.GetSystemPowerStatus(ctypes.byref(st)):
            pct = st.BatteryLifePercent & 0xFF
            if 0 <= pct <= 100 and (st.BatteryFlag & 128) == 0:
                return {'percent': pct, 'plugged': st.ACLineStatus == 1}
    except Exception:
        pass
    return None


_ICON_256_CACHE = {}


def _extract_icon_256_png(target_path):
    ps_script = r"""
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

public static class ShellIcon256 {
    [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b")]
    interface IShellItemImageFactory {
        [PreserveSig]
        int GetImage(SIZE size, int flags, out IntPtr phbm);
    }
    [StructLayout(LayoutKind.Sequential)]
    public struct SIZE { public int cx; public int cy; }
    [StructLayout(LayoutKind.Sequential)]
    public struct BITMAP {
        public int bmType; public int bmWidth; public int bmHeight;
        public int bmWidthBytes; public ushort bmPlanes; public ushort bmBitsPixel;
        public IntPtr bmBits;
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    static extern int SHCreateItemFromParsingName(string pszPath, IntPtr pbc, ref Guid riid, out IShellItemImageFactory ppv);

    [DllImport("gdi32.dll")]
    static extern int GetObject(IntPtr hObject, int nCount, out BITMAP lpObject);

    [DllImport("gdi32.dll")]
    static extern bool DeleteObject(IntPtr hObject);

    public static string ExtractBase64(string path) {
        Guid g = new Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b");
        IShellItemImageFactory factory;
        int hr = SHCreateItemFromParsingName(path, IntPtr.Zero, ref g, out factory);
        if (hr != 0 || factory == null) return "";
        IntPtr hbm = IntPtr.Zero;
        SIZE sz = new SIZE { cx = 256, cy = 256 };
        hr = factory.GetImage(sz, 0x0, out hbm);
        if (hr != 0 || hbm == IntPtr.Zero) {
            Marshal.ReleaseComObject(factory);
            return "";
        }
        try {
            BITMAP bm;
            if (GetObject(hbm, Marshal.SizeOf(typeof(BITMAP)), out bm) != 0 && bm.bmBits != IntPtr.Zero && bm.bmBitsPixel == 32) {
                using (Bitmap bmp = new Bitmap(bm.bmWidth, bm.bmHeight, bm.bmWidthBytes, PixelFormat.Format32bppArgb, bm.bmBits)) {
                    using (var ms = new System.IO.MemoryStream()) {
                        bmp.Save(ms, ImageFormat.Png);
                        return Convert.ToBase64String(ms.ToArray());
                    }
                }
            }
            using (Bitmap bmp = Image.FromHbitmap(hbm)) {
                using (var ms = new System.IO.MemoryStream()) {
                    bmp.Save(ms, ImageFormat.Png);
                    return Convert.ToBase64String(ms.ToArray());
                }
            }
        } finally {
            DeleteObject(hbm);
            Marshal.ReleaseComObject(factory);
        }
    }
}
'@
[ShellIcon256]::ExtractBase64($env:PB_ICON_TARGET)
"""
    try:
        env = dict(os.environ)
        env['PB_ICON_TARGET'] = target_path
        b64 = subprocess.check_output(
            ['powershell', '-NoProfile', '-Command', ps_script],
            env=env,
            timeout=15,
            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
        ).decode('ascii', errors='ignore').strip()
        if b64:
            return base64.b64decode(b64)
    except Exception:
        pass
    return None


def get_hd_shortcut_icon(shortcut_id):
    if not shortcut_id:
        return None
    if shortcut_id in _ICON_256_CACHE:
        return _ICON_256_CACHE[shortcut_id]
    target = None
    try:
        sc = CORE.settings.find_shortcut(shortcut_id)
        if isinstance(sc, dict):
            if sc.get('iconUpload'):
                _ICON_256_CACHE[shortcut_id] = None
                return None
            cmd = str(sc.get('cmd') or '').strip()
            args = str(sc.get('args') or '').strip()
            if cmd.lower() == 'explorer.exe' and args.lower().startswith('shell:appsfolder\\'):
                target = args
            elif cmd.lower().startswith('shell:appsfolder\\'):
                target = cmd
            elif cmd and not cmd.startswith(('builtin:', 'http://', 'https://', 'ms-')):
                resolved = shutil.which(cmd) or (cmd if Path(cmd).is_file() else None)
                if resolved:
                    target = resolved
    except Exception:
        target = None

    png_bytes = _extract_icon_256_png(target) if target else None
    if len(_ICON_256_CACHE) > 100:
        _ICON_256_CACHE.clear()
    _ICON_256_CACHE[shortcut_id] = png_bytes
    return png_bytes


def scan_installed_apps():
    ps_script = r"""
$ErrorActionPreference = 'SilentlyContinue'
$sh = New-Object -ComObject WScript.Shell
$seen = @{}
$list = New-Object System.Collections.Generic.List[object]
$dirs = @(
  "$env:ProgramData\Microsoft\Windows\Start Menu\Programs",
  "$env:APPDATA\Microsoft\Windows\Start Menu\Programs"
)
foreach ($d in $dirs) {
  if (Test-Path $d) {
    Get-ChildItem -Path $d -Filter '*.lnk' -Recurse | ForEach-Object {
      $bn = $_.BaseName
      if ($bn -match 'Uninstall|Gỡ cài đặt|Readme|Help|Manual|Website|Documentation') { return }
      $sc = $sh.CreateShortcut($_.FullName)
      $tp = $sc.TargetPath
      if ($tp -and $tp -match '\.exe$' -and (Test-Path $tp)) {
        $k = $bn.ToLowerInvariant()
        if (-not $seen.ContainsKey($k)) {
          $seen[$k] = $true
          $list.Add([PSCustomObject]@{ name = $bn; cmd = $tp; args = [string]$sc.Arguments; source = 'exe' })
        }
      }
    }
  }
}
Get-StartApps | ForEach-Object {
  $bn = $_.Name
  if (-not $bn -or $bn -match 'Uninstall|Gỡ cài đặt|Readme|Help') { return }
  $k = $bn.ToLowerInvariant()
  if (-not $seen.ContainsKey($k) -and $_.AppID) {
    $seen[$k] = $true
    $list.Add([PSCustomObject]@{ name = $bn; cmd = 'explorer.exe'; args = ('shell:AppsFolder\' + $_.AppID); source = 'store' })
  }
}
$list | Sort-Object name | ConvertTo-Json -Compress
"""
    try:
        out = subprocess.check_output(
            ['powershell', '-NoProfile', '-Command', '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; ' + ps_script],
            timeout=15,
            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
        ).decode('utf-8', errors='replace').strip()
        if not out:
            return []
        parsed = json.loads(out)
        if isinstance(parsed, dict):
            return [parsed]
        return parsed if isinstance(parsed, list) else []
    except Exception:
        return []


def sync_agent_language(lang):
    if not isinstance(lang, str) or not lang:
        return
    try:
        cfg, ver = CORE.settings.get_settings()
        disp = cfg.setdefault('display', {})
        if not isinstance(disp, dict) or disp.get('language') == lang:
            return
        disp['language'] = lang
        CORE.settings.put_settings(cfg, expected_version=ver)
    except Exception:
        pass


def check_pc_location(use_ip_fallback=False):
    ps_script = r"""
$ErrorActionPreference = 'SilentlyContinue'
$hkcu = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\location' -Name Value).Value
$hklm = (Get-ItemProperty 'HKLM:\Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\location' -Name Value).Value
$allowed = ($hkcu -eq 'Allow') -and ($hklm -ne 'Deny')
$result = @{ allowed = $allowed; hkcu = $hkcu; hklm = $hklm; lat = $null; lon = $null; status = 'checked' }
if ($allowed) {
  Add-Type -AssemblyName System.Device
  $w = New-Object System.Device.Location.GeoCoordinateWatcher('Default')
  $w.TryStart($false, [TimeSpan]::FromMilliseconds(2500)) | Out-Null
  $deadline = (Get-Date).AddMilliseconds(2500)
  while ($w.Position.Location.IsUnknown -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 150 }
  $loc = $w.Position.Location
  if (-not $loc.IsUnknown) {
    $result.lat = [Math]::Round($loc.Latitude, 4)
    $result.lon = [Math]::Round($loc.Longitude, 4)
    $result.status = 'ok'
  } else {
    $result.status = 'unavailable'
  }
  $w.Dispose()
} else {
  $result.status = 'denied'
}
$result | ConvertTo-Json -Compress
"""
    info = {'allowed': False, 'status': 'error', 'lat': None, 'lon': None, 'city': None, 'source': None}
    try:
        proc = subprocess.run(
            ['powershell', '-NoProfile', '-NonInteractive', '-Command', ps_script],
            capture_output=True, text=True, timeout=8,
        )
        if proc.returncode == 0 and proc.stdout.strip():
            parsed = json.loads(proc.stdout.strip())
            info.update(parsed)
            if info.get('lat') is not None and info.get('lon') is not None:
                info['source'] = 'windows'
                return info
    except Exception as exc:
        info['error'] = str(exc)

    if use_ip_fallback:
        try:
            with urllib.request.urlopen('http://ip-api.com/json/?fields=status,city,lat,lon', timeout=5) as r:
                d = json.loads(r.read().decode('utf-8'))
                if d.get('status') == 'success':
                    info['lat'] = round(float(d['lat']), 4)
                    info['lon'] = round(float(d['lon']), 4)
                    info['city'] = d.get('city')
                    info['source'] = 'ip'
                    info['status'] = 'ok'
        except Exception as exc:
            info['error'] = str(exc)
    return info


def search_weather_cities(query):
    q = (query or '').strip()
    if len(q) < 2:
        return []
    url = 'https://geocoding-api.open-meteo.com/v1/search?' + urllib.parse.urlencode({
        'name': q, 'count': 8, 'language': 'en', 'format': 'json',
    })
    with urllib.request.urlopen(url, timeout=6) as r:
        data = json.loads(r.read().decode('utf-8'))
    return [
        {
            'name': item.get('name', ''),
            'country': item.get('country', ''),
            'admin1': item.get('admin1', ''),
            'lat': round(float(item['latitude']), 4),
            'lon': round(float(item['longitude']), 4),
            'timezone': item.get('timezone', ''),
        }
        for item in (data.get('results') or [])
        if 'latitude' in item and 'longitude' in item
    ]


def render_index_html():
    raw = (WWW / 'index.html').read_text(encoding='utf-8')
    if WWW == WWW_COMPAT:
        raw = raw.replace("try { new Function('return ({ a: 1 })?.a ?? 1_0'); } catch (_) { runs = false; }",
                          "/* transpiled for older iOS Safari */")
        raw = raw.replace("if (window.CSS && typeof CSS.supports === 'function' && CSS.supports('font-size', '1cqw')) return;",
                          "return;")
    inject = IOS_HEAD_INJECT.replace('{HOST_JSON}', json.dumps(socket.gethostname()))
    return raw.replace('</head>', inject + '</head>', 1).encode('utf-8')


class PocketDeckHandler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def send_bytes(self, code, ctype, data):
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(data)

    def is_local(self):
        return self.client_address[0] in ('127.0.0.1', '::1')

    def get_pc_status(self):
        return {
            'agentRunning': True,
            'agentVersion': 'Standalone 1.0',
            'standalone': True,
            'hostname': socket.gethostname(),
            'lanIps': get_lan_ips(),
            'webPort': self.server.server_port,
            'info': {'version': 'Standalone 1.0', 'host': socket.gethostname()},
        }

    def _read_body(self):
        length = int(self.headers.get('Content-Length') or 0)
        return self.rfile.read(length) if length > 0 else b''

    def _send_json(self, code, obj, version=None):
        data = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        if version is not None:
            self.send_header('X-Config-Version', str(version))
        self.end_headers()
        self.wfile.write(data)

    def _merge_web_cfg(self, target_obj, include_ai=False):
        wcfg = load_web_cfg()
        if not isinstance(target_obj, dict):
            return target_obj
        disp = target_obj.setdefault('display', {})
        if isinstance(disp, dict):
            disp['pageBar'] = wcfg['pageBar']
            disp['pageBarSide'] = wcfg['pageBarSide']
            disp['language'] = wcfg['lang']
            disp['lunarDate'] = wcfg['lunarDate']
        if include_ai:
            target_obj['aiHolidays'] = load_ai_holidays_cfg()
        cw = wcfg.get('customWidgets') or {}
        if isinstance(cw, dict) and isinstance(target_obj.get('pages'), list):
            for p in target_obj['pages']:
                if not isinstance(p, dict):
                    continue
                extras = cw.get(p.get('id'))
                if isinstance(extras, list) and extras:
                    existing = p.setdefault('widgets', [])
                    seen_ids = {w.get('id') for w in existing if isinstance(w, dict)}
                    for ew in extras:
                        if isinstance(ew, dict) and ew.get('id') not in seen_ids:
                            existing.append(ew)
        return target_obj

    def handle_standalone_api(self, api_path, parsed):
        if not self.is_local():
            CORE.track_phone(self.client_address[0], self.headers.get('User-Agent', ''))

        if api_path == '/api/stream' and self.command == 'GET':
            self.send_response(200)
            self.send_header('Content-Type', 'text/event-stream; charset=utf-8')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Connection', 'close')
            self.end_headers()
            q = CORE.register_sse()
            try:
                init_ev = f'event: state\ndata: {json.dumps(CORE.full_state(), ensure_ascii=False)}\n\n'.encode('utf-8')
                self.wfile.write(init_ev)
                self.wfile.flush()
                while True:
                    try:
                        chunk = q.get(timeout=15)
                        self.wfile.write(chunk)
                        self.wfile.flush()
                    except Exception:
                        try:
                            self.wfile.write(b': keepalive\n\n')
                            self.wfile.flush()
                        except Exception:
                            break
            except Exception:
                pass
            finally:
                CORE.unregister_sse(q)
            return

        if api_path == '/api/info':
            return self._send_json(200, {'version': 'Standalone 1.0', 'host': socket.gethostname()})

        if api_path == '/api/state' and self.command == 'GET':
            st = CORE.full_state()
            pc_bat = get_pc_battery()
            if pc_bat is not None:
                st['pcBattery'] = pc_bat
            return self._send_json(200, st)

        if api_path == '/api/config' and self.command == 'GET':
            cfg, ver = CORE.settings.to_public_config()
            self._merge_web_cfg(cfg, include_ai=False)
            return self._send_json(200, {'config': cfg, 'version': ver}, version=ver)

        if api_path == '/api/settings':
            if self.command == 'GET':
                cfg, ver = CORE.settings.get_settings()
                self._merge_web_cfg(cfg, include_ai=True)
                return self._send_json(200, cfg, version=ver)
            if self.command == 'PUT':
                body = self._read_body()
                try:
                    req_json = json.loads(body.decode('utf-8')) if body else {}
                except Exception:
                    return self._send_json(400, {'error': 'Invalid JSON'})
                if isinstance(req_json, dict):
                    patch = {}
                    disp = req_json.get('display')
                    if isinstance(disp, dict):
                        for k in ('pageBar', 'pageBarSide', 'lunarDate'):
                            if k in disp:
                                patch[k] = disp[k]
                        if isinstance(disp.get('language'), str) and disp['language']:
                            patch['lang'] = disp['language']
                    pages_list = req_json.get('pages')
                    if isinstance(pages_list, list):
                        cw = {}
                        for p in pages_list:
                            if not isinstance(p, dict) or not p.get('id'):
                                continue
                            wlist = [w for w in (p.get('widgets') or []) if isinstance(w, dict) and w.get('type') in CUSTOM_WIDGET_TYPES]
                            if wlist:
                                cw[p['id']] = wlist
                        patch['customWidgets'] = cw
                    if isinstance(req_json.get('aiHolidays'), dict):
                        save_ai_holidays_cfg(req_json.get('aiHolidays'))
                        _HOLIDAYS_CACHE.clear()
                    if patch:
                        save_web_cfg(patch)
                    req_json.pop('aiHolidays', None)
                exp_ver = self.headers.get('X-Config-Version')
                saved, ver, status = CORE.settings.put_settings(req_json, expected_version=exp_ver)
                if status == 409:
                    return self._send_json(409, {'error': 'Config version conflict', 'version': ver}, version=ver)
                if status != 200:
                    return self._send_json(status, {'error': 'Invalid settings'})
                return self._send_json(200, {'version': ver, 'display': saved.get('display', {})}, version=ver)

        if api_path == '/api/media/art' and self.command == 'GET':
            art = CORE.media.get_art()
            if not art:
                return self.send_bytes(404, 'text/plain; charset=utf-8', b'No art')
            ctype = 'image/png' if art[:4] == b'\x89PNG' else 'image/jpeg'
            return self.send_bytes(200, ctype, art)

        if api_path.startswith('/api/media/') and self.command == 'POST':
            op = api_path[len('/api/media/'):].strip('/')
            qs = urllib.parse.parse_qs(parsed.query)
            ms = int(qs.get('ms', ['0'])[0] or 0) if op == 'seek' else 0
            st = CORE.media.action(op, ms)
            return self._send_json(200, {'ok': True, 'media': st})

        if api_path == '/api/volume':
            qs = urllib.parse.parse_qs(parsed.query)
            if self.command == 'POST':
                if qs.get('op', [''])[0] == 'mute':
                    return self._send_json(200, CORE.audio.toggle_mute())
                if 'level' in qs:
                    return self._send_json(200, CORE.audio.set_level(qs['level'][0]))
            return self._send_json(200, CORE.audio.get_state())

        if api_path == '/api/run' and self.command == 'POST':
            qs = urllib.parse.parse_qs(parsed.query)
            sid = qs.get('id', [''])[0]
            ok, msg = core_agent.run_shortcut(CORE.settings.find_shortcut(sid))
            return self._send_json(200 if ok else 404, {'ok': ok, 'message': msg})

        if api_path == '/api/shortcuts/test' and self.command == 'POST':
            body = self._read_body()
            try:
                payload = json.loads(body.decode('utf-8')) if body else {}
            except Exception:
                payload = {}
            ok, msg = core_agent.run_shortcut(payload)
            return self._send_json(200 if ok else 400, {'ok': ok, 'message': msg})

        if api_path == '/api/shortcuts/icon' and self.command == 'GET':
            qs = urllib.parse.parse_qs(parsed.query)
            sid = qs.get('id', [''])[0]
            raw = CORE.settings.get_shortcut_icon(sid)
            if raw:
                return self.send_bytes(200, 'image/png', raw)
            return self.send_bytes(404, 'text/plain; charset=utf-8', b'No icon')

        if api_path == '/api/settings/shortcut-icon' and self.command == 'POST':
            qs = urllib.parse.parse_qs(parsed.query)
            sid = qs.get('id', [''])[0]
            body = self._read_body()
            ok = CORE.settings.save_shortcut_icon(sid, body)
            _ICON_256_CACHE.pop(sid, None)
            return self._send_json(200 if ok else 400, {'ok': ok})

        m_note = re.match(r'^/api/widget/([^/]+)/([^/]+)/note$', api_path)
        if m_note and self.command == 'POST':
            qs = urllib.parse.parse_qs(parsed.query)
            text = qs.get('text', [''])[0]
            exp_ver = qs.get('version', [None])[0] or None
            res, ver, status = CORE.settings.update_note(
                urllib.parse.unquote(m_note.group(1)),
                urllib.parse.unquote(m_note.group(2)),
                text,
                expected_version=exp_ver,
            )
            return self._send_json(status, res or {'error': 'Conflict' if status == 409 else 'Not found'}, version=ver)

        if api_path == '/api/phones' and self.command == 'GET':
            return self._send_json(200, {'phones': list(CORE.phones.values())})

        if api_path.startswith('/api/push/') and self.command == 'POST':
            key = urllib.parse.unquote(api_path[len('/api/push/'):])
            body = self._read_body().decode('utf-8', errors='replace')
            CORE.push_data[key] = {'value': body, 'at': int(time.time() * 1000)}
            CORE.broadcast('push', {key: CORE.push_data[key]})
            return self._send_json(200, {'ok': True})

        if api_path == '/api/notify' and self.command == 'POST':
            body = self._read_body()
            try:
                item = json.loads(body.decode('utf-8')) if body else {}
            except Exception:
                item = {'title': 'Notification', 'body': body.decode('utf-8', errors='replace')}
            item['at'] = int(time.time() * 1000)
            CORE.notifications.insert(0, item)
            CORE.notifications = CORE.notifications[:30]
            CORE.broadcast('notify', item)
            return self._send_json(200, {'ok': True})

        if api_path == '/api/processes' and self.command == 'GET':
            return self._send_json(200, {'processes': CORE.sysmon.snapshot().get('processes', [])})

        if api_path == '/api/rules/test':
            return self._send_json(200, {'ok': True, 'matched': False})

        if api_path == '/api/rules/pause' and self.command == 'POST':
            qs = urllib.parse.parse_qs(parsed.query)
            mins = int(qs.get('minutes', ['0'])[0] or 0)
            CORE.rules_paused_until = int(time.time() * 1000) + mins * 60000 if mins > 0 else 0
            return self._send_json(200, {'ok': True, 'rulesPausedUntil': CORE.rules_paused_until})

        return self._send_json(200, {'ok': True})

    def handle_request(self):
        parsed = urlparse(self.path)
        path = parsed.path
        full_target = path + (f'?{parsed.query}' if parsed.query else '')

        if path == '/web-config.json':
            return self.send_bytes(200, 'application/json; charset=utf-8',
                                   json.dumps(load_web_cfg()).encode('utf-8'))

        if path in ('/api/spectrum', '/agent/api/spectrum') and self.command == 'GET':
            bands = _LOCAL_SPECTRUM.sample()
            return self.send_bytes(200, 'application/json; charset=utf-8', json.dumps({
                'shown': True,
                'active': True,
                'fps': 30,
                'source': 'server',
                'b': bands,
            }).encode('utf-8'))

        if path == '/api/holidays/test' and self.command == 'POST':
            if not self.is_local():
                return self.send_bytes(403, 'application/json; charset=utf-8', b'{"error":"local only"}')
            try:
                length = int(self.headers.get('Content-Length') or 0)
                raw = self.rfile.read(length) if length > 0 else b'{}'
                payload = json.loads(raw.decode('utf-8')) if raw else {}
            except Exception:
                payload = {}
            res = test_ai_holidays_key(
                payload.get('apiKey', ''),
                payload.get('baseUrl', ''),
                payload.get('model', ''),
            )
            return self.send_bytes(200, 'application/json; charset=utf-8', json.dumps(res).encode('utf-8'))

        if path == '/api/web-config' and self.command == 'POST':
            if not self.is_local():
                return self.send_bytes(403, 'application/json; charset=utf-8', b'{"error":"local only"}')
            length = int(self.headers.get('Content-Length') or 0)
            raw = self.rfile.read(length) if length > 0 else b'{}'
            payload = json.loads(raw.decode('utf-8'))
            cfg = save_web_cfg(payload)
            if isinstance(payload, dict) and isinstance(payload.get('lang'), str):
                sync_agent_language(cfg['lang'])
            return self.send_bytes(200, 'application/json; charset=utf-8', json.dumps(cfg).encode('utf-8'))

        if path in ('/widgets.json', '/templates.json'):
            if not self.is_local():
                return self.send_bytes(403, 'application/json; charset=utf-8', b'{"error":"local only"}')
            f = DATA_DIR / path.lstrip('/')
            if f.is_file():
                return self.send_bytes(200, 'application/json; charset=utf-8', f.read_bytes())

        if path == '/api/lyrics-search':
            qs = urllib.parse.parse_qs(parsed.query)
            title = qs.get('title', [''])[0]
            artist = qs.get('artist', [''])[0]
            dur_ms = qs.get('durMs', ['0'])[0]
            return self.send_bytes(200, 'application/json; charset=utf-8',
                                   json.dumps(fetch_song_lyrics(title, artist, dur_ms)).encode('utf-8'))

        if path == '/api/holidays':
            qs = urllib.parse.parse_qs(parsed.query)
            country = qs.get('country', ['VN'])[0]
            count = qs.get('count', ['5'])[0]
            lang = qs.get('lang', ['vi'])[0]
            refresh = qs.get('refresh', ['0'])[0] == '1'
            return self.send_bytes(200, 'application/json; charset=utf-8',
                                   json.dumps(fetch_ai_holidays(country, count, lang, refresh)).encode('utf-8'))

        if path == '/api/pc-status':
            if not self.is_local():
                return self.send_bytes(403, 'application/json; charset=utf-8', b'{"error":"local only"}')
            return self.send_bytes(200, 'application/json; charset=utf-8',
                                   json.dumps(self.get_pc_status()).encode('utf-8'))

        if path == '/api/scan-apps':
            if not self.is_local():
                return self.send_bytes(403, 'application/json; charset=utf-8', b'{"error":"local only"}')
            return self.send_bytes(200, 'application/json; charset=utf-8',
                                   json.dumps({'apps': scan_installed_apps()}).encode('utf-8'))

        if path == '/api/pc-location':
            if not self.is_local():
                return self.send_bytes(403, 'application/json; charset=utf-8', b'{"error":"local only"}')
            qs = urllib.parse.parse_qs(parsed.query)
            fallback = qs.get('fallback', [''])[0] == 'ip'
            return self.send_bytes(200, 'application/json; charset=utf-8',
                                   json.dumps(check_pc_location(use_ip_fallback=fallback)).encode('utf-8'))

        if path == '/api/weather-search':
            if not self.is_local():
                return self.send_bytes(403, 'application/json; charset=utf-8', b'{"error":"local only"}')
            qs = urllib.parse.parse_qs(parsed.query)
            q = qs.get('q', [''])[0]
            try:
                results = search_weather_cities(q)
                return self.send_bytes(200, 'application/json; charset=utf-8',
                                       json.dumps({'results': results}).encode('utf-8'))
            except Exception as exc:
                return self.send_bytes(502, 'application/json; charset=utf-8',
                                       json.dumps({'error': str(exc), 'results': []}).encode('utf-8'))

        if path.startswith('/agent/api/update') or path.startswith('/api/update'):
            return self.send_bytes(404, 'application/json; charset=utf-8', b'{"error":"disabled"}')

        if path in ('/api/shortcuts/icon', '/agent/api/shortcuts/icon') and self.command == 'GET':
            qs = urllib.parse.parse_qs(parsed.query)
            sc_id = qs.get('id', [''])[0]
            hd_png = get_hd_shortcut_icon(sc_id)
            if hd_png:
                return self.send_bytes(200, 'image/png', hd_png)

        if path.startswith('/agent/api/'):
            return self.handle_standalone_api('/api/' + path[len('/agent/api/'):], parsed)
        if path.startswith('/api/'):
            return self.handle_standalone_api(path, parsed)

        if path == '/pc':
            self.send_response(301)
            self.send_header('Location', '/pc/')
            self.end_headers()
            return

        if path.startswith('/pc/'):
            if not self.is_local():
                return self.send_bytes(403, 'text/plain; charset=utf-8', b'PC management UI is only available on localhost.')
            rel_pc = 'index.html' if path == '/pc/' else path[len('/pc/'):]
            pc_file = (PC_DIR / rel_pc).resolve()
            if PC_DIR.resolve() in pc_file.parents and pc_file.is_file():
                ctype = TYPES.get(pc_file.suffix.lower()) or mimetypes.guess_type(pc_file.name)[0] or 'application/octet-stream'
                return self.send_bytes(200, ctype, pc_file.read_bytes())
            return self.send_bytes(404, 'text/plain; charset=utf-8', b'Not found')

        if path in ('/', '/index.html'):
            return self.send_bytes(200, 'text/html; charset=utf-8', render_index_html())
        if path == '/iphone-bridge.js':
            return self.send_bytes(200, 'text/javascript; charset=utf-8', BRIDGE_JS.read_bytes())
        if path == '/favicon.ico' and ICON_PATH.is_file():
            return self.send_bytes(200, 'image/x-icon', ICON_PATH.read_bytes())

        rel = path.lstrip('/')
        candidate = (WWW / rel).resolve()
        if WWW.resolve() in candidate.parents and candidate.is_file():
            ctype = TYPES.get(candidate.suffix.lower()) or mimetypes.guess_type(candidate.name)[0] or 'application/octet-stream'
            return self.send_bytes(200, ctype, candidate.read_bytes())

        self.send_bytes(404, 'text/plain; charset=utf-8', b'Not found')

    do_GET = do_POST = do_PUT = do_DELETE = handle_request

    def log_message(self, fmt, *args):
        pass


def main():
    parser = argparse.ArgumentParser(description='PocketDeck Standalone LAN Server')
    parser.add_argument('--port', type=int, default=8386, help='Port to listen on (default: 8386)')
    parser.add_argument('--no-browser', action='store_true', help='Do not open the PC settings page automatically')
    args = parser.parse_args()

    if not (WWW / 'index.html').is_file():
        print(f'Error: www assets not found at {WWW}', file=sys.stderr)
        sys.exit(1)

    ThreadingHTTPServer.daemon_threads = True
    srv = ThreadingHTTPServer(('0.0.0.0', args.port), PocketDeckHandler)

    pc_url = f'http://127.0.0.1:{args.port}/pc/'
    print('=== PocketDeck Standalone Server ===')
    print(f'PC Management: {pc_url}')
    if not args.no_browser:
        threading.Timer(0.4, lambda: webbrowser.open(pc_url)).start()
    print('Open one of these URLs in Safari on your iPhone (same Wi-Fi):')
    ips = get_lan_ips()
    if ips:
        for ip in ips:
            print(f'  -> http://{ip}:{args.port}/')
    else:
        print(f'  -> http://<PC-LAN-IP>:{args.port}/')
    print('Tip: In Safari tap Share -> Add to Home Screen for full-screen mode.')
    print('Press Ctrl+C to stop.')

    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print('\nStopped.')


if __name__ == '__main__':
    main()
