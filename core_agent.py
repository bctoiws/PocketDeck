#!/usr/bin/env python3
"""
Standalone Windows Core Agent for PocketDeck.
Replaces the external PhoneBoxAgent service completely with native Win32/CoreAudio/WinRT
implementations in pure Python + standard Windows APIs.
"""
import base64
import ctypes
from ctypes import POINTER, Structure, byref, c_bool, c_float, c_int, c_uint, c_ulong, c_ulonglong, c_ushort, c_void_p, c_wchar_p
import json
import os
import queue
import re
import shlex
import socket
import subprocess
import sys
import threading
import time
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

APP_DATA_DIR = Path(os.environ.get('APPDATA') or Path.home()) / 'PocketDeck'
SETTINGS_PATH = APP_DATA_DIR / 'settings.json'
ICONS_DIR = APP_DATA_DIR / 'icons'


class _Guid(Structure):
    _fields_ = [
        ('Data1', c_ulong),
        ('Data2', c_ushort),
        ('Data3', c_ushort),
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


def _vtbl_fn(ptr, index, restype, *argtypes):
    vtbl = ctypes.cast(ctypes.cast(ptr, POINTER(c_void_p))[0], POINTER(c_void_p))
    return ctypes.WINFUNCTYPE(restype, c_void_p, *argtypes)(vtbl[index])


class SettingsStore:
    """Thread-safe configuration store persisted in %APPDATA%/PocketDeck/settings.json."""

    def __init__(self, broadcaster=None):
        self._lock = threading.Lock()
        self._broadcaster = broadcaster
        APP_DATA_DIR.mkdir(parents=True, exist_ok=True)
        ICONS_DIR.mkdir(parents=True, exist_ok=True)
        self._version = str(int(time.time() * 1000))
        self._cfg = self._load_initial()

    def _load_initial(self):
        if SETTINGS_PATH.is_file():
            try:
                data = json.loads(SETTINGS_PATH.read_text(encoding='utf-8'))
                if isinstance(data, dict):
                    return data
            except Exception:
                pass
        default_cfg = {
            'display': {'pageBar': 'dots', 'pageBarSide': 'bottom', 'language': 'en', 'lunarDate': False},
            'weather': {'city': '', 'lat': None, 'lon': None, 'unit': 'c'},
            'pages': [
                {
                    'id': 'home',
                    'title': 'Home',
                    'icon': '🏠',
                    'enabled': True,
                    'widgets': [
                        {'id': 'clock-1', 'type': 'clock', 'x': 0, 'y': 0, 'w': 6, 'h': 4, 'options': {}},
                        {'id': 'media-1', 'type': 'media', 'x': 6, 'y': 0, 'w': 6, 'h': 4, 'options': {}},
                        {'id': 'stat-cpu', 'type': 'stat', 'x': 0, 'y': 4, 'w': 3, 'h': 2, 'options': {'metric': 'cpu'}},
                        {'id': 'stat-ram', 'type': 'stat', 'x': 3, 'y': 4, 'w': 3, 'h': 2, 'options': {'metric': 'ram'}},
                        {'id': 'stat-gpu', 'type': 'stat', 'x': 6, 'y': 4, 'w': 3, 'h': 2, 'options': {'metric': 'gpu'}},
                        {'id': 'stat-net', 'type': 'stat', 'x': 9, 'y': 4, 'w': 3, 'h': 2, 'options': {'metric': 'net'}},
                    ],
                }
            ],
            'shortcuts': [],
            'rules': [],
        }
        self._save_locked(default_cfg)
        return default_cfg

    def _save_locked(self, data):
        SETTINGS_PATH.parent.mkdir(parents=True, exist_ok=True)
        SETTINGS_PATH.write_text(json.dumps(data, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')

    def version(self):
        with self._lock:
            return self._version

    def get_settings(self):
        with self._lock:
            return json.loads(json.dumps(self._cfg)), self._version

    def put_settings(self, data, expected_version=None):
        if not isinstance(data, dict):
            return None, self._version, 400
        with self._lock:
            if expected_version and str(expected_version) != self._version:
                return None, self._version, 409
            self._cfg = json.loads(json.dumps(data))
            self._version = str(int(time.time() * 1000))
            self._save_locked(self._cfg)
            ver = self._version
        if self._broadcaster:
            self._broadcaster('config', {'version': ver})
        return json.loads(json.dumps(data)), ver, 200

    def to_public_config(self):
        with self._lock:
            cfg = json.loads(json.dumps(self._cfg))
            ver = self._version
        shortcuts_pub = []
        for sc in cfg.get('shortcuts') or []:
            if not isinstance(sc, dict):
                continue
            item = dict(sc)
            sid = item.get('id', '')
            icon_file = ICONS_DIR / f'{sid}.png'
            if icon_file.is_file():
                item['iconRev'] = int(icon_file.stat().st_mtime_ns // 1_000_000)
            shortcuts_pub.append(item)
        cfg['shortcuts'] = shortcuts_pub
        # Strip sensitive integration tokens from public phone config
        for k in ('obs', 'ha', 'discord', 'immich'):
            if isinstance(cfg.get(k), dict):
                cfg[k] = {x: v for x, v in cfg[k].items() if 'token' not in x.lower() and 'password' not in x.lower() and 'secret' not in x.lower()}
        return cfg, ver

    def update_note(self, page_id, widget_id, text, expected_version=None):
        with self._lock:
            if expected_version and str(expected_version) != self._version:
                return None, self._version, 409
            found = False
            for p in self._cfg.get('pages') or []:
                if p.get('id') == page_id:
                    for w in p.get('widgets') or []:
                        if w.get('id') == widget_id:
                            w.setdefault('options', {})['text'] = text
                            found = True
                            break
            if not found:
                return None, self._version, 404
            self._version = str(int(time.time() * 1000))
            self._save_locked(self._cfg)
            ver = self._version
        if self._broadcaster:
            self._broadcaster('config', {'version': ver})
        return {'ok': True, 'version': ver}, ver, 200

    def find_shortcut(self, sid):
        with self._lock:
            for sc in self._cfg.get('shortcuts') or []:
                if isinstance(sc, dict) and sc.get('id') == sid:
                    return dict(sc)
        return None

    def save_shortcut_icon(self, sid, raw_bytes):
        safe_id = re.sub(r'[^a-zA-Z0-9._-]', '_', sid or '')
        if not safe_id:
            return False
        ICONS_DIR.mkdir(parents=True, exist_ok=True)
        (ICONS_DIR / f'{safe_id}.png').write_bytes(raw_bytes)
        with self._lock:
            for sc in self._cfg.get('shortcuts') or []:
                if isinstance(sc, dict) and sc.get('id') == sid:
                    sc['iconUpload'] = True
            self._version = str(int(time.time() * 1000))
            self._save_locked(self._cfg)
            ver = self._version
        if self._broadcaster:
            self._broadcaster('config', {'version': ver})
        return True

    def get_shortcut_icon(self, sid):
        safe_id = re.sub(r'[^a-zA-Z0-9._-]', '_', sid or '')
        if not safe_id:
            return None
        icon_file = ICONS_DIR / f'{safe_id}.png'
        if icon_file.is_file():
            return icon_file.read_bytes()
        sc = self.find_shortcut(sid)
        cmd = (sc or {}).get('cmd') or ''
        if not cmd or cmd.startswith(('builtin:', 'ms-settings:', 'http://', 'https://')):
            return None
        # Attempt one-time associated icon extraction from executable
        exe = cmd.strip()
        if exe.startswith('"'):
            exe = exe.split('"', 2)[1]
        else:
            exe = exe.split()[0]
        ps = (
            "Add-Type -AssemblyName System.Drawing; "
            f"$p = (Get-Command '{exe.replace(chr(39), chr(39)*2)}' -ErrorAction SilentlyContinue).Source; "
            f"if (-not $p -and (Test-Path '{exe.replace(chr(39), chr(39)*2)}')) {{ $p = '{exe.replace(chr(39), chr(39)*2)}' }}; "
            "if ($p) { $ic = [System.Drawing.Icon]::ExtractAssociatedIcon($p); "
            f"if ($ic) {{ $ic.ToBitmap().Save('{str(icon_file).replace(chr(39), chr(39)*2)}', [System.Drawing.Imaging.ImageFormat]::Png) }} }}"
        )
        try:
            subprocess.run(['powershell', '-NoProfile', '-WindowStyle', 'Hidden', '-Command', ps],
                           timeout=4, capture_output=True)
        except Exception:
            pass
        if icon_file.is_file():
            return icon_file.read_bytes()
        return None


class AudioController:
    """Fast native Windows Master Volume & Mute control via Core Audio IAudioEndpointVolume."""

    def __init__(self):
        self._lock = threading.Lock()
        self._vol = None
        self._com_init = False

    def _init_vol(self):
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
            clsid_enum = _Guid.from_str('{BCDE0395-E52F-467C-8E3D-C4579291692E}')
            iid_enum = _Guid.from_str('{A95664D2-9614-4F35-A746-DE8DB63617E6}')
            iid_vol = _Guid.from_str('{5CDF2C82-841E-4546-9722-0CF74078229A}')

            enum_ptr = c_void_p()
            if ole32.CoCreateInstance(byref(clsid_enum), None, 1, byref(iid_enum), byref(enum_ptr)) != 0:
                return False
            dev_ptr = c_void_p()
            get_def = _vtbl_fn(enum_ptr, 4, ctypes.HRESULT, c_uint, c_uint, POINTER(c_void_p))
            if get_def(enum_ptr, 0, 0, byref(dev_ptr)) != 0:
                return False
            vol_ptr = c_void_p()
            activate = _vtbl_fn(dev_ptr, 3, ctypes.HRESULT, POINTER(_Guid), c_uint, c_void_p, POINTER(c_void_p))
            if activate(dev_ptr, byref(iid_vol), 23, None, byref(vol_ptr)) != 0:
                return False
            self._vol = vol_ptr
            return True
        except Exception:
            self._vol = None
            return False

    def get_state(self):
        with self._lock:
            if not self._vol and not self._init_vol():
                return {'level': 50, 'muted': False, 'canControl': False}
            try:
                lvl = c_float(0.0)
                muted = c_bool(False)
                # GetMasterVolumeLevelScalar = index 9, GetMute = index 15
                hr1 = _vtbl_fn(self._vol, 9, ctypes.HRESULT, POINTER(c_float))(self._vol, byref(lvl))
                hr2 = _vtbl_fn(self._vol, 15, ctypes.HRESULT, POINTER(c_bool))(self._vol, byref(muted))
                if hr1 != 0 or hr2 != 0:
                    raise OSError('Audio read failed')
                return {'level': int(round(lvl.value * 100)), 'muted': bool(muted.value), 'canControl': True}
            except Exception:
                self._vol = None
                return {'level': 50, 'muted': False, 'canControl': False}

    def set_level(self, level_pct):
        val = max(0.0, min(1.0, float(level_pct) / 100.0))
        with self._lock:
            if self._vol or self._init_vol():
                try:
                    # SetMasterVolumeLevelScalar = index 7
                    _vtbl_fn(self._vol, 7, ctypes.HRESULT, c_float, c_void_p)(self._vol, c_float(val), None)
                except Exception:
                    self._vol = None
        return self.get_state()

    def toggle_mute(self):
        cur = self.get_state()
        new_mute = not cur.get('muted', False)
        with self._lock:
            if self._vol or self._init_vol():
                try:
                    # SetMute = index 14
                    _vtbl_fn(self._vol, 14, ctypes.HRESULT, c_bool, c_void_p)(self._vol, c_bool(new_mute), None)
                except Exception:
                    self._vol = None
        return self.get_state()


class _FILETIME(Structure):
    _fields_ = [('dwLowDateTime', c_ulong), ('dwHighDateTime', c_ulong)]


class _MEMORYSTATUSEX(Structure):
    _fields_ = [
        ('dwLength', c_ulong), ('dwMemoryLoad', c_ulong),
        ('ullTotalPhys', c_ulonglong), ('ullAvailPhys', c_ulonglong),
        ('ullTotalPageFile', c_ulonglong), ('ullAvailPageFile', c_ulonglong),
        ('ullTotalVirtual', c_ulonglong), ('ullAvailVirtual', c_ulonglong),
        ('ullAvailExtendedVirtual', c_ulonglong),
    ]


class _SYSTEM_POWER_STATUS(Structure):
    _fields_ = [
        ('ACLineStatus', ctypes.c_ubyte), ('BatteryFlag', ctypes.c_ubyte),
        ('BatteryLifePercent', ctypes.c_ubyte), ('SystemStatusFlag', ctypes.c_ubyte),
        ('BatteryLifeTime', c_ulong), ('BatteryFullLifeTime', c_ulong),
    ]


class _MIB_IFROW(Structure):
    _fields_ = [
        ('wszName', ctypes.c_wchar * 256), ('dwIndex', c_ulong), ('dwType', c_ulong),
        ('dwMtu', c_ulong), ('dwSpeed', c_ulong), ('dwPhysAddrLen', c_ulong),
        ('bPhysAddr', ctypes.c_ubyte * 8), ('dwAdminStatus', c_ulong), ('dwOperStatus', c_ulong),
        ('dwLastChange', c_ulong), ('dwInOctets', c_ulong), ('dwInUcastPkts', c_ulong),
        ('dwInNUcastPkts', c_ulong), ('dwInDiscards', c_ulong), ('dwInErrors', c_ulong),
        ('dwInUnknownProtos', c_ulong), ('dwOutOctets', c_ulong), ('dwOutUcastPkts', c_ulong),
        ('dwOutNUcastPkts', c_ulong), ('dwOutDiscards', c_ulong), ('dwOutErrors', c_ulong),
        ('dwOutQLen', c_ulong), ('dwDescrLen', c_ulong), ('bDescr', ctypes.c_ubyte * 256),
    ]


class _MIB_IFTABLE(Structure):
    _fields_ = [('dwNumEntries', c_ulong), ('table', _MIB_IFROW * 1)]


class SystemMonitor:
    """Collects CPU, RAM, Disk, Network, Battery, GPU and Process metrics natively."""

    def __init__(self):
        self._prev_cpu = None
        self._prev_net = None
        self._cpu_name = self._read_cpu_name()
        self._gpu_cache = {'pct': 0.0, 'temp': None, 'name': '', 'power': None}
        self._procs_cache = []
        self._ping_ms = None
        self._stop = False
        threading.Thread(target=self._slow_poll_loop, daemon=True).start()

    @staticmethod
    def _read_cpu_name():
        if sys.platform != 'win32':
            return socket.gethostname()
        try:
            import winreg
            with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r'HARDWARE\DESCRIPTION\System\CentralProcessor\0') as k:
                name, _ = winreg.QueryValueEx(k, 'ProcessorNameString')
                return str(name).strip()
        except Exception:
            return 'CPU'

    def _read_cpu_pct(self):
        k32 = ctypes.windll.kernel32
        idle, kernel, user = _FILETIME(), _FILETIME(), _FILETIME()
        if not k32.GetSystemTimes(byref(idle), byref(kernel), byref(user)):
            return 0.0
        to_i = lambda ft: (ft.dwHighDateTime << 32) | ft.dwLowDateTime
        cur = (to_i(idle), to_i(kernel), to_i(user))
        if self._prev_cpu is None:
            self._prev_cpu = cur
            return 0.0
        di = cur[0] - self._prev_cpu[0]
        dk = cur[1] - self._prev_cpu[1]
        du = cur[2] - self._prev_cpu[2]
        self._prev_cpu = cur
        total = dk + du
        if total <= 0:
            return 0.0
        return round(max(0.0, min(100.0, (total - di) * 100.0 / total)), 1)

    @staticmethod
    def _read_ram():
        ms = _MEMORYSTATUSEX()
        ms.dwLength = ctypes.sizeof(_MEMORYSTATUSEX)
        ctypes.windll.kernel32.GlobalMemoryStatusEx(byref(ms))
        total_gb = ms.ullTotalPhys / (1024 ** 3)
        avail_gb = ms.ullAvailPhys / (1024 ** 3)
        used_gb = max(0.0, total_gb - avail_gb)
        pct = round((used_gb / total_gb) * 100.0, 1) if total_gb > 0 else 0.0
        return round(used_gb, 2), round(total_gb, 2), pct

    @staticmethod
    def _read_disks():
        k32 = ctypes.windll.kernel32
        buf = ctypes.create_unicode_buffer(512)
        n = k32.GetLogicalDriveStringsW(512, buf)
        drives = [d for d in buf[:n].split('\x00') if d]
        out = []
        for d in drives:
            dtype = k32.GetDriveTypeW(d)
            if dtype != 3:  # DRIVE_FIXED
                continue
            avail, total, free = c_ulonglong(), c_ulonglong(), c_ulonglong()
            if k32.GetDiskFreeSpaceExW(d, byref(avail), byref(total), byref(free)) and total.value > 0:
                t_gb = total.value / (1024 ** 3)
                u_gb = (total.value - free.value) / (1024 ** 3)
                out.append({
                    'name': d.rstrip('\\'),
                    'usedGb': round(u_gb, 1),
                    'totalGb': round(t_gb, 1),
                    'pct': round((u_gb / t_gb) * 100.0, 1),
                })
        return out

    @staticmethod
    def _read_battery():
        st = _SYSTEM_POWER_STATUS()
        if not ctypes.windll.kernel32.GetSystemPowerStatus(byref(st)):
            return None, False
        if st.BatteryFlag == 128 or st.BatteryLifePercent == 255:
            return None, False
        return int(st.BatteryLifePercent), (st.ACLineStatus == 1)

    def _read_net(self):
        iphlp = ctypes.windll.iphlpapi
        size = c_ulong(0)
        iphlp.GetIfTable(None, byref(size), False)
        if size.value <= 0:
            return 0.0, 0.0
        buf = ctypes.create_string_buffer(size.value)
        if iphlp.GetIfTable(buf, byref(size), False) != 0:
            return 0.0, 0.0
        num = ctypes.cast(buf, POINTER(c_ulong))[0]
        base_addr = ctypes.addressof(buf) + ctypes.sizeof(c_ulong)
        row_sz = ctypes.sizeof(_MIB_IFROW)
        rx = tx = 0
        for i in range(min(num, 64)):
            row = _MIB_IFROW.from_address(base_addr + i * row_sz)
            if row.dwType in (6, 71) and row.dwOperStatus == 5:  # Ethernet / Wi-Fi operational
                rx += row.dwInOctets
                tx += row.dwOutOctets
        now = time.monotonic()
        if self._prev_net is None:
            self._prev_net = (rx, tx, now)
            return 0.0, 0.0
        prx, ptx, pt = self._prev_net
        dt = max(0.2, now - pt)
        self._prev_net = (rx, tx, now)
        down_kbps = max(0.0, (rx - prx) / 1024.0 / dt)
        up_kbps = max(0.0, (tx - ptx) / 1024.0 / dt)
        return round(down_kbps, 1), round(up_kbps, 1)

    def _slow_poll_loop(self):
        last_ping = 0.0
        while not self._stop:
            # GPU & top processes via lightweight PowerShell WMI/CIM every 4s
            ps = (
                "$g = Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Name; "
                "$gp = 0; try { $c = (Get-Counter '\\GPU Engine(*engtype_3D)\\Utilization Percentage' -ErrorAction Stop).CounterSamples | Measure-Object -Property CookedValue -Sum; $gp = [Math]::Round([Math]::Min(100, $c.Sum), 1) } catch {}; "
                "$pr = Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 12 Name,Id,@{N='memMb';E={[Math]::Round($_.WorkingSet64/1MB,1)}},@{N='cpu';E={[Math]::Round($_.CPU,1)}}; "
                "@{ gpuName=$g; gpuPct=$gp; procs=$pr } | ConvertTo-Json -Compress -Depth 3"
            )
            try:
                out = subprocess.check_output(
                    ['powershell', '-NoProfile', '-WindowStyle', 'Hidden', '-Command', ps],
                    timeout=5, stderr=subprocess.DEVNULL,
                )
                d = json.loads(out.decode('utf-8', errors='ignore'))
                if isinstance(d, dict):
                    self._gpu_cache = {
                        'pct': float(d.get('gpuPct') or 0.0),
                        'name': str(d.get('gpuName') or ''),
                        'temp': None,
                        'power': None,
                    }
                    procs = d.get('procs') or []
                    if isinstance(procs, list):
                        self._procs_cache = [
                            {'name': x.get('Name', ''), 'pid': x.get('Id', 0), 'memMb': x.get('memMb', 0), 'cpu': x.get('cpu', 0)}
                            for x in procs if isinstance(x, dict)
                        ]
            except Exception:
                pass

            now = time.monotonic()
            if now - last_ping > 15.0:
                last_ping = now
                try:
                    t0 = time.monotonic()
                    s = socket.create_connection(('1.1.1.1', 443), timeout=1.5)
                    s.close()
                    self._ping_ms = int(round((time.monotonic() - t0) * 1000))
                except Exception:
                    self._ping_ms = None
            time.sleep(4.0)

    def snapshot(self):
        cpu = self._read_cpu_pct()
        ram_u, ram_t, ram_p = self._read_ram()
        disks = self._read_disks()
        bat_pct, charging = self._read_battery()
        down_k, up_k = self._read_net()
        uptime_s = int(ctypes.windll.kernel32.GetTickCount64() // 1000) if sys.platform == 'win32' else 0
        g = self._gpu_cache
        return {
            'host': socket.gethostname(),
            'cpu': cpu,
            'cpuName': self._cpu_name,
            'ramUsedGb': ram_u,
            'ramTotalGb': ram_t,
            'ramPct': ram_p,
            'gpuPct': g.get('pct', 0.0),
            'gpuTemp': g.get('temp'),
            'gpuName': g.get('name', ''),
            'gpus': [{'name': g.get('name', 'GPU'), 'pct': g.get('pct', 0.0), 'temp': g.get('temp'), 'power': g.get('power')}] if g.get('name') else [],
            'disks': disks,
            'netDownKbps': down_k,
            'netUpKbps': up_k,
            'pingMs': self._ping_ms,
            'batteryPct': bat_pct,
            'charging': charging,
            'uptimeSec': uptime_s,
            'processes': list(self._procs_cache),
        }


class MediaController:
    """Persistent WinRT GlobalSystemMediaTransportControls worker for live playback & art."""

    _WORKER_PS = r"""
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime]
$null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType=WindowsRuntime]
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($op, $t) {
  $m = $asTaskGeneric.MakeGenericMethod($t)
  $task = $m.Invoke($null, @($op))
  $task.Wait() | Out-Null
  return $task.Result
}
$mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
$lastArtKey = ''
$artId = 0
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  $cmd = $line.Trim()
  $sess = $mgr.GetCurrentSession()
  if ($cmd -eq 'playpause' -and $sess) { $null = $sess.TryTogglePlayPauseAsync() }
  elseif ($cmd -eq 'next' -and $sess) { $null = $sess.TrySkipNextAsync() }
  elseif ($cmd -eq 'prev' -and $sess) { $null = $sess.TrySkipPreviousAsync() }
  elseif ($cmd.StartsWith('seek:') -and $sess) {
    $ms = [long]$cmd.Substring(5)
    $null = $sess.TryChangePlaybackPositionAsync($ms * 10000)
  }
  $sess = $mgr.GetCurrentSession()
  if (-not $sess) {
    [Console]::Out.WriteLine('{"playing":false}')
    [Console]::Out.Flush()
    continue
  }
  $pb = $sess.GetPlaybackInfo()
  $tl = $sess.GetTimelineProperties()
  $props = $null
  try { $props = Await ($sess.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties]) } catch {}
  $title = if ($props) { $props.Title } else { '' }
  $artist = if ($props) { $props.Artist } else { '' }
  $app = $sess.SourceAppUserModelId
  if ($app -match 'chrome') { $app = 'Chrome' }
  elseif ($app -match 'msedge') { $app = 'Edge' }
  elseif ($app -match 'Spotify') { $app = 'Spotify' }
  $playing = ($pb.PlaybackStatus -eq [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus]::Playing)
  $durMs = [long]$tl.EndTime.TotalMilliseconds
  $posMs = [long]$tl.Position.TotalMilliseconds
  $canSeek = $pb.Controls.IsPlaybackPositionEnabled
  $artKey = "$app|$title|$artist"
  $artB64 = $null
  if ($cmd -eq 'state_art' -or ($artKey -ne $lastArtKey -and $props -and $props.Thumbnail)) {
    $lastArtKey = $artKey
    $artId++
    if ($props -and $props.Thumbnail) {
      try {
        $stream = Await ($props.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
        $sz = [uint32]$stream.Size
        if ($sz -gt 0 -and $sz -lt 4000000) {
          $reader = [Windows.Storage.Streams.DataReader]::new($stream.GetInputStreamAt(0))
          $null = Await ($reader.LoadAsync($sz)) ([uint32])
          $bytes = New-Object byte[] $sz
          $reader.ReadBytes($bytes)
          $artB64 = [Convert]::ToBase64String($bytes)
        }
      } catch {}
    }
  }
  $obj = @{
    app = $app; title = $title; artist = $artist; playing = $playing;
    posMs = $posMs; durMs = $durMs; canSeek = [bool]$canSeek; artId = $artId; artB64 = $artB64
  }
  [Console]::Out.WriteLine(($obj | ConvertTo-Json -Compress))
  [Console]::Out.Flush()
}
"""

    def __init__(self):
        self._lock = threading.Lock()
        self._proc = None
        self._state = {'playing': False}
        self._art_bytes = None
        self._last_poll = 0.0

    def _ensure_proc(self):
        if sys.platform != 'win32':
            return False
        if self._proc and self._proc.poll() is None:
            return True
        try:
            enc = base64.b64encode(self._WORKER_PS.encode('utf-16le')).decode('ascii')
            self._proc = subprocess.Popen(
                ['powershell', '-NoProfile', '-WindowStyle', 'Hidden', '-EncodedCommand', enc],
                stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                text=True, encoding='utf-8', errors='replace',
            )
            return True
        except Exception:
            self._proc = None
            return False

    def _send(self, cmd):
        with self._lock:
            if not self._ensure_proc():
                return self._state
            try:
                self._proc.stdin.write(cmd + '\n')
                self._proc.stdin.flush()
                line = self._proc.stdout.readline()
                if not line:
                    raise OSError('EOF')
                d = json.loads(line)
                if isinstance(d, dict):
                    b64 = d.pop('artB64', None)
                    if b64:
                        try:
                            self._art_bytes = base64.b64decode(b64)
                        except Exception:
                            pass
                    elif not d.get('title'):
                        self._art_bytes = None
                    self._state = d
            except Exception:
                try:
                    self._proc.kill()
                except Exception:
                    pass
                self._proc = None
            return dict(self._state)

    def get_state(self):
        now = time.monotonic()
        if now - self._last_poll >= 0.8:
            self._last_poll = now
            return self._send('state')
        return dict(self._state)

    def action(self, op, ms=0):
        cmd = f'seek:{int(ms)}' if op == 'seek' else op
        st = self._send(cmd)
        self._last_poll = time.monotonic()
        return st

    def get_art(self):
        return self._art_bytes


def run_shortcut(sc):
    """Executes a shortcut definition natively on Windows."""
    if not isinstance(sc, dict):
        return False, 'Shortcut not found'
    cmd = str(sc.get('cmd') or '').strip()
    if not cmd:
        return False, 'Empty command'
    if cmd == 'builtin:lock':
        if sys.platform == 'win32':
            ctypes.windll.user32.LockWorkStation()
        return True, 'Locked'
    if cmd == 'builtin:screenoff':
        if sys.platform == 'win32':
            ctypes.windll.user32.SendMessageW(0xFFFF, 0x0112, 0xF170, 2)
        return True, 'Screen off'
    if cmd == 'builtin:sleep':
        if sys.platform == 'win32':
            ctypes.windll.powrprof.SetSuspendState(False, True, False)
        return True, 'Sleep'
    if cmd.startswith('builtin:keys:'):
        keys = cmd[len('builtin:keys:'):].strip()
        _send_keys_combo(keys)
        return True, f'Keys {keys}'
    if cmd.startswith(('http://', 'https://', 'ms-settings:')):
        os.startfile(cmd)
        return True, 'Opened'
    try:
        args = shlex.split(cmd, posix=False)
        subprocess.Popen(args, shell=False)
        return True, 'Started'
    except Exception:
        subprocess.Popen(cmd, shell=True)
        return True, 'Started shell'


def _send_keys_combo(combo):
    if sys.platform != 'win32':
        return
    vk_map = {
        'win': 0x5B, 'lwin': 0x5B, 'ctrl': 0x11, 'control': 0x11,
        'alt': 0x12, 'shift': 0x10, 'tab': 0x09, 'enter': 0x0D,
        'esc': 0x1B, 'space': 0x20, 'left': 0x25, 'up': 0x26,
        'right': 0x27, 'down': 0x28, 'del': 0x2E, 'delete': 0x2E,
    }
    parts = [p.strip().lower() for p in combo.split('+') if p.strip()]
    vks = []
    for p in parts:
        if p in vk_map:
            vks.append(vk_map[p])
        elif len(p) == 1 and p.isalnum():
            vks.append(ord(p.upper()))
        elif p.startswith('f') and p[1:].isdigit():
            vks.append(0x6F + int(p[1:]))
    u32 = ctypes.windll.user32
    for vk in vks:
        u32.keybd_event(vk, 0, 0, 0)
    for vk in reversed(vks):
        u32.keybd_event(vk, 0, 2, 0)


class StandaloneCore:
    """Unified standalone backend orchestrating settings, telemetry, audio, media, and SSE."""

    def __init__(self):
        self._sse_lock = threading.Lock()
        self._sse_clients = []
        self.settings = SettingsStore(broadcaster=self.broadcast)
        self.audio = AudioController()
        self.sysmon = SystemMonitor()
        self.media = MediaController()
        self.push_data = {}
        self.notifications = []
        self.phones = {}
        self.rules_paused_until = 0
        threading.Thread(target=self._sse_ticker, daemon=True).start()

    def broadcast(self, event, data):
        payload = f'event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n'.encode('utf-8')
        with self._sse_lock:
            dead = []
            for q in self._sse_clients:
                try:
                    q.put_nowait(payload)
                except Exception:
                    dead.append(q)
            for q in dead:
                self._sse_clients.remove(q)

    def register_sse(self):
        q = queue.Queue(maxsize=64)
        with self._sse_lock:
            self._sse_clients.append(q)
        return q

    def unregister_sse(self, q):
        with self._sse_lock:
            if q in self._sse_clients:
                self._sse_clients.remove(q)

    def track_phone(self, ip, ua=''):
        if not ip:
            return
        self.phones[ip] = {'ip': ip, 'ua': ua[:80], 'lastSeen': int(time.time() * 1000)}

    def full_state(self):
        st = self.sysmon.snapshot()
        st['audio'] = self.audio.get_state()
        st['media'] = self.media.get_state()
        st['push'] = dict(self.push_data)
        st['notifications'] = list(self.notifications[:30])
        st['rulesPausedUntil'] = self.rules_paused_until
        return st

    def _sse_ticker(self):
        while True:
            with self._sse_lock:
                has_clients = len(self._sse_clients) > 0
            if has_clients:
                self.broadcast('state', self.full_state())
            time.sleep(1.0)
