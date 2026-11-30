# PocketDeck

[![Tiếng Việt](https://img.shields.io/badge/Ngôn_ngữ-Tiếng_Việt-da251d?style=for-the-badge)](README.md)
[![English](https://img.shields.io/badge/Language-English-2563eb?style=for-the-badge)](README.en.md)

Turn your phone (**iPhone / Android**) into a smart wireless control deck and secondary display for your **Windows PC** over local Wi-Fi.

**PocketDeck** runs **100% standalone** using standard Python 3 (no third-party `pip` packages or external background agents required).

---

## Key Features

- **Real-Time System Telemetry:** Monitor CPU, GPU, RAM, disk usage, network speed, battery, uptime, and running processes.
- **Music & Audio Control:**
  - Live **Now Playing** card for Chrome / Edge / Spotify (album art, interactive seek bar, Play/Pause, Next/Prev).
  - Real-time audio visualizer bars powered directly by Windows Core Audio (`IAudioMeterInformation`).
  - **Lyric Song** widget with automatic search and real-time synced lyrics.
  - Instant master volume slider and mute toggle.
- **Stream Deck & PC Shortcuts:** Flexible `12 × 6` grid layout with drag-and-drop shortcuts to launch apps, send key combos (`Win+D`, etc.), lock PC, turn off display, or open Windows Settings pages.
- **Personal & Info Widgets:**
  - Digital / Analog clocks, World clocks, Weather & forecasts.
  - **Rich Text Note:** Per-word / per-line color, font size, and formatting.
  - **Timer & Stopwatch:** Combined countdown timer and stopwatch widget.
  - **Upcoming Holidays:** Solar & Lunar holiday countdown (with optional AI lookup supporting Gemini / OpenAI / DeepSeek / Claude / Groq).
  - Currency exchange rates, Crypto prices, and Hacker News.
- **PC Web Studio (`/pc/`) & Live Preview:** Visual layout editor in your desktop browser with true-to-scale physical screen (`mm`) phone preview.

---

## Project Structure

- `server.py` — Multi-threaded web server serving the PC & phone UI, SSE live stream, and local APIs (default port `8386`).
- `core_agent.py` — Standalone Windows backend reading system stats (Win32 API / Core Audio / WinRT Media) and managing settings.
- `tray.pyw` — Background launcher with a Windows System Tray icon.
- `pc/` — Desktop configuration studio (`http://127.0.0.1:8386/pc/`).
- `www-compat/` — Mobile-optimized web panel (iOS Safari / PWA & Android).
- `data/` — Built-in widget catalog, default page templates, and app icon.
- `iphone-bridge.js` — Mobile web bridge for iOS & Android.
- `start.bat` / `create-shortcut.ps1` — Quick-start script and Desktop shortcut generator.

---

## Requirements & Quick Start

- **OS:** Windows 10 / 11
- **Python:** Python 3.9+ (uses only Python stdlib + `ctypes`, **no `pip install` needed**)

### Run
```bash
python server.py
```
Or launch silently in the Windows System Tray:
```bash
pythonw tray.pyw
```
Then:
1. Open **`http://127.0.0.1:8386/pc/`** on your PC browser to customize pages and widgets.
2. Scan the QR code or open `http://<PC-IP>:8386/` on your phone browser on the same Wi-Fi (on iPhone, tap *Share → Add to Home Screen* for full-screen mode).

---

## Security & Local Data

- Personal settings (`settings.json`), custom shortcut icons, and optional AI API keys (`ai-holidays.json`) are stored locally outside the repository at **`%APPDATA%\PocketDeck\`** and are never committed to GitHub.
- The configuration studio (`/pc/`) and sensitive endpoints are restricted to `localhost` (`127.0.0.1`).
