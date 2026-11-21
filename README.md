# ⚡ Snipr — Precision Media Downloader & Clip Trimmer

[![Platform: Windows & macOS](https://img.shields.io/badge/Platform-Windows%20%7C%20macOS-blue?style=for-the-badge&logo=apple&logoColor=white)](https://github.com/Vanshh784/snipr)
[![Electron 34](https://img.shields.io/badge/Electron-34.2.0-47848F?style=for-the-badge&logo=electron&logoColor=white)](https://www.electronjs.org/)
[![React 19](https://img.shields.io/badge/React-19.0.0-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7.3-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-3.4.17-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)

**Snipr** is a high-performance, studio-grade desktop media workstation designed for video editors, motion designers, creative directors, and power users. Built on **Electron 34**, **React 19**, and hardware-accelerated **FFmpeg**, Snipr lets you download 4K/8K media, frame-accurately trim clips before downloading, extract audio stems and transcripts, organize reference swipe files in a synchronized visual vault, and drag clips directly into Adobe Premiere, After Effects, DaVinci Resolve, or Figma.

---

## 🌟 Key Features

### 🎬 1. Precision Downloader & Clip Trimmer
- **4K/8K & 60fps Video Downloads:** Powered by bundled `yt-dlp` supporting YouTube, Vimeo, Twitter/X, TikTok, Reddit, and 1,000+ media sites.
- **Visual Scrubber & Trimmer:** Real-time seeking with an integrated Premiere-style timeline scrubber, preview cache, and dynamic heatmaps.
- **Audio Studio & Stem Splitting:** Extract high-bitrate MP3, WAV, AAC, FLAC, or split vocal/instrumental tracks.
- **AI Whisper Transcripts:** In-browser transcript extraction with optional offline, local OpenAI Whisper AI execution (`ggml-tiny`, `ggml-base`, `ggml-small`).
- **Styleframes Workspace:** Capture visual reference frames and high-res PNG styleframe markers directly from timeline scrub points.
- **Playlist Studio Layout:** Bulk playlist inspection and multi-select queueing.

### ⚡ 2. 16x Multi-Segment Files Engine (`aria2c`)
- **Ultra-Fast Multi-Connection Downloads:** Built-in `aria2c` daemon downloading large archives, ISOs, and assets over 16 parallel TCP segments.
- **BitTorrent & Magnet Links:** Integrated `.torrent` parsing, selective file extraction, and automatic peer management.
- **Zip X-Ray:** Inspect and extract individual files from remote `.zip` archives over HTTP Range requests without downloading the entire file.
- **Categorized Download Folders:** Automatic routing into `Video/`, `Audio/`, `Transcripts/`, `Archives/`, `Programs/`, `Documents/`, and `Creative/`.

### 🗄️ 3. Visual Reference Vault & History
- **Visual Swipe File:** Persistent library of all grabbed media and styleframes with aspect ratio badges (16:9, 9:16, 2.39:1, 4:3, 1:1), dimensions, and custom tags.
- **Vault ⇄ Disk Sync:** Deleting an item from the Vault permanently cleans up disk storage. Deleting from disk automatically syncs the Vault.
- **History Preservation:** Download history remains intact with 1-click **Re-Grab** to re-download or re-trim media anytime.
- **Drag directly into NLEs:** Drag video and audio cards straight into Adobe Premiere Pro, After Effects, DaVinci Resolve, or Figma with native drag-and-drop.

### 🌐 4. Companion Browser Extension (Manifest V3)
- Fully compatible with **Chrome**, **Microsoft Edge**, **Brave**, and **Arc**.
- **1-Click Extension Setup:** One click inside Snipr opens your browser's extension manager and copies the extension folder path.
- **Page Asset Scraper:** Bulk capture all images, SVG vectors, and embedded video/audio links from any webpage.
- **Cold-Wake Protocol (`snipr://`):** Intercepted downloads automatically wake and launch Snipr even if the application is closed.

### ⚙️ 5. Pro Power Tools
- **Smart Bandwidth Limiter:** Set global speed caps on downloads.
- **Gaming & Call Auto-Throttle:** Automatically detects active Discord, Zoom, Teams calls, or Steam/Riot gaming sessions and throttles downloads to preserve network latency.
- **Download Scheduler & Auto-Shutdown:** Schedule download queues during off-peak hours and trigger sleep or shutdown upon completion.
- **Smart Automation Rules:** Auto-unpack archives, auto-tag creative assets, and transcode video to CFR (Constant Frame Rate) for editing stability.

---

## 💻 Cross-Platform Architecture

Snipr is built from the ground up for **Windows** and **macOS**:

| Component | Windows (`win32`) | macOS (`darwin` — Apple Silicon & Intel) |
| :--- | :--- | :--- |
| **Window Frame** | Custom frameless dark/light titlebar with window controls | macOS Native `hiddenInset` with traffic lights (`trafficLightPosition: { x: 14, y: 14 }`) |
| **CLI Binaries** | `yt-dlp.exe`, `ffmpeg.exe`, `aria2c.exe` (`resources/bin/win32/`) | Universal `yt-dlp`, `ffmpeg-arm64/x64`, `aria2c-arm64/x64` (`resources/bin/darwin/`) |
| **Permissions** | Managed natively by Windows NTFS | Startup `chmodSync(..., 0o755)` enforcement & Gatekeeper bypass |
| **Deep Linking** | `second-instance` IPC & `snipr://` protocol registration | `app.on('open-url')` event listener with cold-start buffer queue |
| **Process Detection** | Windows `tasklist` executable inspection | macOS `ps -eo comm=` process monitoring |
| **Sleep / Shutdown** | `shutdown /s /t 60` & `rundll32.exe` | `pmset sleepnow` & AppleScript system events |

---

## 🚀 Installation & Downloads

Pre-built binaries and 1-click installers are available under [Releases](https://github.com/Vanshh784/snipr/releases):

### Windows
- Download **`Snipr-Setup-1.0.0.exe`** from Releases.
- Run the installer. Snipr will install and launch instantly with desktop and start menu shortcuts.

### macOS (Apple Silicon M1/M2/M3/M4 & Intel)
- Download **`Snipr-Setup-Mac.zip`** from Releases.
- Unpack the archive and double-click **`Install-Snipr.command`**.
- The installer automatically detects your Mac architecture, installs Snipr into `/Applications`, clears Apple Gatekeeper quarantine, sets binary permissions, and launches Snipr!

---

## 🛠️ Developer Setup & Build Instructions

### Prerequisites
- [Node.js](https://nodejs.org/) v20 or higher
- `npm` v10 or higher
- Git

### 1. Clone & Install Dependencies
```bash
git clone https://github.com/Vanshh784/snipr.git
cd snipr
npm install
```

### 2. Download Media Engines & Generate Icons
```bash
npm run download-binaries  # Downloads standalone yt-dlp, ffmpeg, and aria2c
npm run build-icons        # Compiles SVG into PNG, ICO, and macOS ICNS icons
```

### 3. Start Development Server
```bash
npm run dev
```

### 4. Build Production Packages
```bash
# Typecheck TypeScript (Main, Preload, and Renderer)
npm run typecheck

# Build Vite frontend and electron main process
npm run build

# Build Windows NSIS 1-Click Installer (dist/Snipr-Setup-1.0.0.exe)
npm run build:win

# Build macOS Setup Packages & 1-Click Installer (dist/Snipr-Setup-Mac.zip)
npm run build:mac
```

---

## 📁 Repository Structure

```
snipr/
├── .github/workflows/          # CI/CD: Automated macOS DMG and Windows release builds
├── extension/                  # Manifest V3 browser extension for Chrome, Edge, Brave, Arc
│   ├── manifest.json
│   ├── background.js           # Companion service worker & bridge client
│   ├── content.js              # In-page media grabber & hotkeys
│   └── popup.html / popup.js   # Extension toolbar popup
├── resources/                  # App branding assets & bundled media engines
│   ├── bin/                    # yt-dlp, ffmpeg, aria2c (win32 & darwin)
│   ├── icon.svg / icon.png / icon.ico / icon.icns
│   └── tray.png
├── scripts/                    # Build automation helpers
│   ├── build-icons.js          # SVG to ICO & ICNS generator
│   ├── build-mac-package.js    # macOS universal app assembler & installer builder
│   └── download-binaries.js    # Cross-platform media binary downloader
├── src/
│   ├── main/                   # Electron Main Process
│   │   ├── aria2.ts            # 16x multi-connection daemon controller
│   │   ├── binaries.ts         # Cross-platform external binary resolver
│   │   ├── bridge.ts           # Local companion HTTP bridge (127.0.0.1:48291)
│   │   ├── ffmpeg-studio.ts    # Media transcoding, CFR enforcement & frame grabbing
│   │   ├── history.ts          # Download history manager
│   │   ├── index.ts            # Electron window lifecycle & deep link dispatcher
│   │   ├── ipc.ts              # IPC handlers & event broadcaster
│   │   ├── settings.ts         # Settings manager & categorized directory router
│   │   ├── vault.ts            # Visual reference vault & disk-sync engine
│   │   ├── whisper.ts          # Local OpenAI Whisper model runner
│   │   ├── ytdlp.ts            # yt-dlp metadata extraction & download streaming
│   │   └── zip-xray.ts         # Remote ZIP archive inspection over HTTP Range
│   ├── preload/                # Secure IPC bridge (contextBridge)
│   │   └── index.ts
│   └── renderer/               # React 19 UI
│       └── src/
│           ├── App.tsx         # Main layout & tab dispatcher
│           ├── components/     # UI components (Downloader, Files, Vault, History, etc.)
│           └── index.css       # Tailwind CSS & custom styling
├── electron.vite.config.ts     # Vite build configuration
├── electron-builder.yml        # Electron-builder packaging schema
├── GEMINI.md                   # Codebase & Feature-to-File Routing Map
└── package.json
```

---

## 📄 License
Snipr is distributed under the MIT License. See [LICENSE](LICENSE) for details.
