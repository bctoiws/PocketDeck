#!/usr/bin/env python3
"""
PocketDeck System Tray Launcher (Windows, pure Python stdlib + ctypes).
Runs the LAN bridge in the background and shows an icon in the Windows taskbar tray.
"""
import ctypes
from ctypes import wintypes
import threading
import webbrowser
from http.server import ThreadingHTTPServer

import server as pb_server

user32 = ctypes.windll.user32
shell32 = ctypes.windll.shell32
kernel32 = ctypes.windll.kernel32

# 64-bit safe types
LRESULT = ctypes.c_ssize_t
WNDPROC = ctypes.WINFUNCTYPE(LRESULT, wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)

WM_DESTROY = 0x0002
WM_COMMAND = 0x0111
WM_USER = 0x0400
WM_TRAYICON = WM_USER + 20
WM_LBUTTONUP = 0x0202
WM_RBUTTONUP = 0x0205
WM_LBUTTONDBLCLK = 0x0203

IMAGE_ICON = 1
LR_LOADFROMFILE = 0x0010
LR_DEFAULTSIZE = 0x0040

NIM_ADD = 0x00000000
NIM_MODIFY = 0x00000001
NIM_DELETE = 0x00000002

NIF_MESSAGE = 0x00000001
NIF_ICON = 0x00000002
NIF_TIP = 0x00000004
NIF_INFO = 0x00000010
NIIF_INFO = 0x00000001

MF_STRING = 0x00000000
MF_SEPARATOR = 0x00000800
MF_GRAYED = 0x00000001
TPM_RIGHTALIGN = 0x0008
TPM_BOTTOMALIGN = 0x0020
TPM_NONOTIFY = 0x0080
TPM_RETURNCMD = 0x0100

CF_UNICODETEXT = 13
GMEM_MOVEABLE = 0x0002

ID_COPY_URL = 1001
ID_OPEN_PREVIEW = 1002
ID_OPEN_SETTINGS = 1003
ID_EXIT = 1004


class WNDCLASSEXW(ctypes.Structure):
    _fields_ = [
        ('cbSize', wintypes.UINT),
        ('style', wintypes.UINT),
        ('lpfnWndProc', WNDPROC),
        ('cbClsExtra', ctypes.c_int),
        ('cbWndExtra', ctypes.c_int),
        ('hInstance', wintypes.HINSTANCE),
        ('hIcon', wintypes.HICON),
        ('hCursor', wintypes.HANDLE),
        ('hbrBackground', wintypes.HBRUSH),
        ('lpszMenuName', wintypes.LPCWSTR),
        ('lpszClassName', wintypes.LPCWSTR),
        ('hIconSm', wintypes.HICON),
    ]


class NOTIFYICONDATAW(ctypes.Structure):
    _fields_ = [
        ('cbSize', wintypes.DWORD),
        ('hWnd', wintypes.HWND),
        ('uID', wintypes.UINT),
        ('uFlags', wintypes.UINT),
        ('uCallbackMessage', wintypes.UINT),
        ('hIcon', wintypes.HICON),
        ('szTip', wintypes.WCHAR * 128),
        ('dwState', wintypes.DWORD),
        ('dwStateMask', wintypes.DWORD),
        ('szInfo', wintypes.WCHAR * 256),
        ('uTimeoutOrVersion', wintypes.UINT),
        ('szInfoTitle', wintypes.WCHAR * 64),
        ('dwInfoFlags', wintypes.DWORD),
    ]


user32.DefWindowProcW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
user32.DefWindowProcW.restype = LRESULT
user32.LoadImageW.argtypes = [wintypes.HINSTANCE, wintypes.LPCWSTR, wintypes.UINT, ctypes.c_int, ctypes.c_int, wintypes.UINT]
user32.LoadImageW.restype = wintypes.HANDLE
kernel32.GlobalAlloc.argtypes = [wintypes.UINT, ctypes.c_size_t]
kernel32.GlobalAlloc.restype = wintypes.HGLOBAL
kernel32.GlobalLock.argtypes = [wintypes.HGLOBAL]
kernel32.GlobalLock.restype = ctypes.c_void_p
kernel32.GlobalUnlock.argtypes = [wintypes.HGLOBAL]
user32.SetClipboardData.argtypes = [wintypes.UINT, wintypes.HANDLE]


def copy_to_clipboard(text):
    if not user32.OpenClipboard(None):
        return
    try:
        user32.EmptyClipboard()
        data = (text + '\0').encode('utf-16-le')
        hmem = kernel32.GlobalAlloc(GMEM_MOVEABLE, len(data))
        if hmem:
            ptr = kernel32.GlobalLock(hmem)
            ctypes.memmove(ptr, data, len(data))
            kernel32.GlobalUnlock(hmem)
            user32.SetClipboardData(CF_UNICODETEXT, hmem)
    finally:
        user32.CloseClipboard()


class TrayApp:
    def __init__(self, port=8386):
        self.port = port

        ips = pb_server.get_lan_ips()
        self.lan_url = f'http://{ips[0]}:{port}/' if ips else f'http://127.0.0.1:{port}/'

        ThreadingHTTPServer.daemon_threads = True
        self.httpd = ThreadingHTTPServer(('0.0.0.0', port), pb_server.PocketDeckHandler)
        self.server_thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)

        self.hwnd = None
        self.hicon = None
        self._wndproc_ref = WNDPROC(self.wnd_proc)

    def load_icon(self):
        if pb_server.ICON_PATH.is_file():
            ico = user32.LoadImageW(None, str(pb_server.ICON_PATH), IMAGE_ICON, 0, 0, LR_LOADFROMFILE | LR_DEFAULTSIZE)
            if ico:
                return ico
        return user32.LoadIconW(None, 32512)  # IDI_APPLICATION fallback

    def show_balloon(self, title, msg):
        nid = NOTIFYICONDATAW()
        nid.cbSize = ctypes.sizeof(NOTIFYICONDATAW)
        nid.hWnd = self.hwnd
        nid.uID = 1
        nid.uFlags = NIF_INFO
        nid.szInfoTitle = title[:63]
        nid.szInfo = msg[:255]
        nid.dwInfoFlags = NIIF_INFO
        shell32.Shell_NotifyIconW(NIM_MODIFY, ctypes.byref(nid))

    def show_menu(self):
        menu = user32.CreatePopupMenu()
        user32.AppendMenuW(menu, MF_STRING | MF_GRAYED, 0, f'PocketDeck đang chạy ({self.lan_url})')
        user32.AppendMenuW(menu, MF_SEPARATOR, 0, None)
        user32.AppendMenuW(menu, MF_STRING, ID_COPY_URL, f'Copy link cho iPhone ({self.lan_url})')
        user32.AppendMenuW(menu, MF_STRING, ID_OPEN_PREVIEW, 'Mở xem thử trên PC')
        user32.AppendMenuW(menu, MF_STRING, ID_OPEN_SETTINGS, 'Mở trang cấu hình (8386)')
        user32.AppendMenuW(menu, MF_SEPARATOR, 0, None)
        user32.AppendMenuW(menu, MF_STRING, ID_EXIT, 'Thoát PocketDeck')

        pt = wintypes.POINT()
        user32.GetCursorPos(ctypes.byref(pt))
        user32.SetForegroundWindow(self.hwnd)
        cmd = user32.TrackPopupMenu(menu, TPM_RIGHTALIGN | TPM_BOTTOMALIGN | TPM_RETURNCMD | TPM_NONOTIFY,
                                    pt.x, pt.y, 0, self.hwnd, None)
        user32.DestroyMenu(menu)
        if cmd:
            self.handle_command(cmd)

    def handle_command(self, cmd):
        if cmd == ID_COPY_URL:
            copy_to_clipboard(self.lan_url)
            self.show_balloon('PocketDeck', f'Đã copy link: {self.lan_url}')
        elif cmd == ID_OPEN_PREVIEW:
            webbrowser.open(f'http://127.0.0.1:{self.port}/')
        elif cmd == ID_OPEN_SETTINGS:
            webbrowser.open(f'http://127.0.0.1:{self.port}/pc/')
        elif cmd == ID_EXIT:
            self.cleanup()
            user32.PostQuitMessage(0)

    def wnd_proc(self, hwnd, msg, wparam, lparam):
        if msg == WM_TRAYICON:
            if lparam in (WM_RBUTTONUP, WM_LBUTTONUP):
                self.show_menu()
            elif lparam == WM_LBUTTONDBLCLK:
                copy_to_clipboard(self.lan_url)
                self.show_balloon('PocketDeck', f'Đã copy link: {self.lan_url}')
            return 0
        if msg == WM_COMMAND:
            self.handle_command(wparam & 0xFFFF)
            return 0
        if msg == WM_DESTROY:
            self.cleanup()
            user32.PostQuitMessage(0)
            return 0
        return user32.DefWindowProcW(hwnd, msg, wparam, lparam)

    def cleanup(self):
        if self.hwnd:
            nid = NOTIFYICONDATAW()
            nid.cbSize = ctypes.sizeof(NOTIFYICONDATAW)
            nid.hWnd = self.hwnd
            nid.uID = 1
            shell32.Shell_NotifyIconW(NIM_DELETE, ctypes.byref(nid))
            self.hwnd = None
        if self.httpd:
            self.httpd.shutdown()
            self.httpd.server_close()
            self.httpd = None

    def run(self):
        self.server_thread.start()
        hinst = kernel32.GetModuleHandleW(None)
        cls_name = 'PocketDeckTrayWindow'

        wc = WNDCLASSEXW()
        wc.cbSize = ctypes.sizeof(WNDCLASSEXW)
        wc.lpfnWndProc = self._wndproc_ref
        wc.hInstance = hinst
        wc.lpszClassName = cls_name
        user32.RegisterClassExW(ctypes.byref(wc))

        self.hwnd = user32.CreateWindowExW(0, cls_name, 'PocketDeck', 0, 0, 0, 0, 0, None, None, hinst, None)
        self.hicon = self.load_icon()

        nid = NOTIFYICONDATAW()
        nid.cbSize = ctypes.sizeof(NOTIFYICONDATAW)
        nid.hWnd = self.hwnd
        nid.uID = 1
        nid.uFlags = NIF_MESSAGE | NIF_ICON | NIF_TIP
        nid.uCallbackMessage = WM_TRAYICON
        nid.hIcon = self.hicon
        nid.szTip = f'PocketDeck - {self.lan_url}'[:127]
        shell32.Shell_NotifyIconW(NIM_ADD, ctypes.byref(nid))

        self.show_balloon('PocketDeck đang chạy', f'Mở Safari trên iPhone: {self.lan_url}')
        threading.Timer(0.4, lambda: webbrowser.open(f'http://127.0.0.1:{self.port}/pc/')).start()

        msg = wintypes.MSG()
        while user32.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
            user32.TranslateMessage(ctypes.byref(msg))
            user32.DispatchMessageW(ctypes.byref(msg))


if __name__ == '__main__':
    TrayApp().run()
