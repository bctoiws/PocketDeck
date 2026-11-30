# PocketDeck

[![Tiếng Việt](https://img.shields.io/badge/Ngôn_ngữ-Tiếng_Việt-da251d?style=for-the-badge)](README.md)
[![English](https://img.shields.io/badge/Language-English-2563eb?style=for-the-badge)](README.en.md)

Biến điện thoại (**iPhone / Android**) thành bảng điều khiển thông minh và màn hình phụ không dây cho **Windows PC** qua mạng Wi-Fi nội bộ.

**PocketDeck** chạy **độc lập hoàn toàn** bằng Python 3 chuẩn (không cần cài thêm thư viện ngoài hay phần mềm nền phụ trợ).

---

## Tính năng nổi bật

- **Giám sát hệ thống thời gian thực:** CPU, GPU, RAM, dung lượng ổ đĩa, tốc độ mạng, pin, thời gian hoạt động và tiến trình đang chạy.
- **Điều khiển Nhạc & Âm thanh:**
  - Hiển thị bài đang phát từ Chrome / Edge / Spotify (kèm ảnh bìa, tua tiến trình, Play/Pause, Next/Prev).
  - Sóng nhạc trực tiếp đọc từ Windows Core Audio (`IAudioMeterInformation`).
  - Widget **Lyric song** tự tìm và đồng bộ lời bài hát theo thời gian thực.
  - Chỉnh âm lượng tổng và tắt tiếng (Mute) tức thì.
- **Stream Deck & Phím tắt PC:** Lưới bố cục `12 × 6` linh hoạt, kéo thả phím tắt mở ứng dụng, gửi tổ hợp phím (`Win+D`, v.v.), khóa máy, tắt màn hình, mở trang cài đặt Windows.
- **Tiện ích cá nhân & Thông tin:**
  - Đồng hồ số / đồng hồ kim, Giờ thế giới, Thời tiết & dự báo.
  - **Rich Text Note:** Hỗ trợ đổi màu, cỡ chữ cho từng từ/dòng.
  - **Timer & Stopwatch:** Đếm ngược và bấm giờ gộp chung.
  - **Upcoming Holidays:** Hiển thị ngày lễ Dương lịch & Âm lịch sắp tới (hỗ trợ tra cứu AI tùy chọn với Gemini / OpenAI / DeepSeek / Claude / Groq).
  - Tỷ giá ngoại tệ, giá Crypto, Hacker News.
- **PC Web Studio (`/pc/`) & Live Preview:** Trình chỉnh sửa trực quan trên trình duyệt máy tính, hỗ trợ xem trước theo đúng kích thước màn hình vật lý (`mm`) của từng dòng điện thoại.

---

## Cấu trúc dự án

- `server.py` — Web server đa luồng, phục vụ giao diện PC & điện thoại, SSE stream và API nội bộ (cổng mặc định `8386`).
- `core_agent.py` — Lõi đọc thông số Windows (Win32 API / Core Audio / WinRT Media) và lưu trữ cấu hình.
- `tray.pyw` — Trình khởi chạy chạy ngầm kèm biểu tượng ở khay hệ thống Windows (System Tray).
- `pc/` — Giao diện cấu hình & thiết kế trang trên PC (`http://127.0.0.1:8386/pc/`).
- `www-compat/` — Giao diện Web Panel tối ưu cho điện thoại (iOS Safari / PWA & Android).
- `data/` — Dữ liệu danh sách widget, template mặc định và biểu tượng ứng dụng.
- `iphone-bridge.js` — Lớp cầu nối Web cho iPhone & Android.
- `start.bat` / `create-shortcut.ps1` — Script chạy nhanh và tạo shortcut Desktop.

---

## Yêu cầu & Cách chạy

- **Hệ điều hành:** Windows 10 / 11
- **Python:** Python 3.9+ (chỉ dùng thư viện chuẩn `stdlib` + `ctypes`, **không cần `pip install`**)

### Khởi động
```bash
python server.py
```
Hoặc chạy ngầm dưới khay hệ thống:
```bash
pythonw tray.pyw
```
Sau đó:
1. Mở trình duyệt trên PC tại **`http://127.0.0.1:8386/pc/`** để tùy biến trang & widget.
2. Quét mã QR hoặc mở địa chỉ mạng LAN (`http://<PC-IP>:8386/`) trên Safari/trình duyệt điện thoại cùng Wi-Fi (chọn *Share → Add to Home Screen* trên iPhone để dùng toàn màn hình).

---

## Lưu ý bảo mật & Dữ liệu cá nhân

- Toàn bộ cấu hình cá nhân (`settings.json`), icon phím tắt và API key AI (`ai-holidays.json`) được lưu cục bộ ngoài thư mục mã nguồn tại **`%APPDATA%\PocketDeck\`**, không bao giờ bị đẩy lên GitHub.
- Giao diện quản lý (`/pc/`) và các API nhạy cảm chỉ cho phép truy cập từ `localhost` (`127.0.0.1`).
