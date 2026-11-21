# Snipr — Codebase & Feature-to-File Routing Map

> **CRITICAL RULE FOR ALL AGENTS & PROMPTS:** When editing anything in this project, **ALWAYS refer to `GEMINI.md` and `.agent/rules/codebase-map.md` FIRST** before doing anything. Jump directly to mapped files for targeted reads and edits. It makes the analyze process drastically faster and smaller.
>
> **Auto-loaded repository map.** Consult this document first before inspecting files or running directory scans. Jump directly to mapped files for targeted reads and edits.

---

## 1. Tech Stack & Build Commands

- **Core Framework:** Electron v34.2.0 + `electron-vite` v3.1.0 + TypeScript 5.7.3
- **GitHub Repository:** [https://github.com/Vanshh784/snipr](https://github.com/Vanshh784/snipr)
- **Production Releases:** [https://github.com/Vanshh784/snipr/releases/tag/v1.0.0](https://github.com/Vanshh784/snipr/releases/tag/v1.0.0)
- **Frontend:** React 19 + Vite 6.1.0 + Tailwind CSS 3.4.17 + Framer Motion 12.4.7 + Lucide React + `hls.js`
- **Companion Extension:** Chromium Manifest V3 Service Worker (`extension/`) for Chrome, Edge, Brave, Arc
- **Packaging:** `electron-builder` v25.1.8 (NSIS target for Windows x64, DMG/zip for macOS)
- **External Binaries:** Embedded standalone `yt-dlp`, `ffmpeg`, `aria2c` organized by platform:
  - Windows (`win32`): `resources/bin/win32/` (`yt-dlp.exe`, `ffmpeg.exe`, `aria2c.exe`, `aria2c-unlocked.exe`)
  - macOS (`darwin`): `resources/bin/darwin/` (universal `yt-dlp`, `ffmpeg-arm64`, `ffmpeg-x64`, `aria2c-arm64`, `aria2c-x64`) with automatic `chmodSync(..., 0o755)`

### Build & Dev Commands

```bash
# 1. Start development server with live reload
npm run dev

# 2. Type check Node (main/preload) and Web (renderer)
npm run typecheck

# 3. Production Vite compilation (main, preload, renderer into out/)
npm run build

# 4. Preview compiled production bundle
npm run preview

# 5. Pack unpacked binaries without creating installer
npm run build:unpack

# 6. Build Windows NSIS production installer (dist/Snipr-Setup-1.0.0.exe)
# WARNING: NEVER run this unless the user explicitly requests packaging/rebuilding!
npm run build:win

# 7. Build macOS production packages (.zip, 1-Click Installer, and .dmg)
npm run build:mac  # Builds Snipr-Setup-Mac.zip, Install-Snipr-Mac.command, and architecture zips
npm run dist:mac   # Builds both .dmg installer and .zip on macOS (or via .github/workflows/build-mac.yml)

# 8. Helper scripts
npm run download-binaries  # node scripts/download-binaries.js (cross-platform downloader)
npm run build-icons        # node scripts/build-icons.js
```

---

## 2. Feature & Bug → Exact File Routing Table

| Feature Area | Frontend Target File(s) | Backend / Extension Target File(s) | Key Supporting Files |
| :--- | :--- | :--- | :--- |
| **Main App Shell, Top Nav & Theme System** | `src/renderer/src/App.tsx`<br>`src/renderer/src/components/Titlebar.tsx`<br>`src/renderer/src/components/ModeSwitcher.tsx`<br>`src/renderer/src/components/InputBar.tsx`<br>`src/renderer/src/components/SettingsModal.tsx`<br>`src/renderer/src/components/CommandPalette.tsx` | `src/main/index.ts`<br>`src/main/ipc.ts`<br>`src/main/settings.ts`<br>`src/main/tray.ts` | `src/renderer/src/index.css`<br>`tailwind.config.js`<br>`src/renderer/src/components/AriaLive.tsx`<br>`src/renderer/src/components/ErrorBoundary.tsx` |
| **Downloader Tab — Video & Preset Pipelines** | `src/renderer/src/components/MediaCard.tsx`<br>`src/renderer/src/components/FormatSelector.tsx`<br>`src/renderer/src/components/PresetSelector.tsx`<br>`src/renderer/src/components/StudioOptionsDrawer.tsx`<br>`src/renderer/src/components/BatchQueue.tsx` | `src/main/ytdlp.ts`<br>`src/main/ffmpeg-studio.ts`<br>`src/main/ipc.ts` | `src/shared/types.ts`<br>`src/renderer/src/utils/audioChime.ts` |
| **Downloader Tab — Audio Studio & Stem Extraction** | `src/renderer/src/components/AudioStudioLayout.tsx`<br>`src/renderer/src/components/StudioOptionsDrawer.tsx` | `src/main/ytdlp.ts`<br>`src/main/ffmpeg-studio.ts` | `src/shared/types.ts` |
| **Downloader Tab — Transcript & Local Whisper AI** | `src/renderer/src/components/TranscriptStudioLayout.tsx`<br>`src/renderer/src/components/TranscriptModal.tsx` | `src/main/transcript.ts`<br>`src/main/whisper.ts`<br>`src/main/ipc.ts` | `src/shared/types.ts`<br>`userData/whisper/models/` |
| **Downloader Tab — Styleframes & Manual Markers** | `src/renderer/src/components/StyleframesWorkspace.tsx`<br>`src/renderer/src/components/Toast.tsx` | `src/main/ffmpeg-studio.ts`<br>`src/main/ipc.ts`<br>`src/main/vault.ts` | `src/shared/aspectRatio.ts`<br>`userData/thumbnails/` |
| **Downloader Tab — Playlist Picker** | `src/renderer/src/components/PlaylistStudioLayout.tsx`<br>`src/renderer/src/components/MediaCard.tsx` | `src/main/ytdlp.ts`<br>`src/main/ipc.ts` | `src/shared/types.ts` |
| **Studio Video Player & Timeline Scrubber** | `src/renderer/src/components/StudioVideoPlayer.tsx`<br>`src/renderer/src/components/ScrubberHeatmap.tsx` | `src/main/ffmpeg-studio.ts`<br>`src/main/bridge.ts`<br>`src/main/index.ts` | `userData/preview-cache/`<br>`protocol: snipr-media://` |
| **Files Tab (aria2 16x Engine & Torrents)** | `src/renderer/src/components/FilesView.tsx`<br>`src/renderer/src/components/TorrentSelectorModal.tsx`<br>`src/renderer/src/components/ZipXrayModal.tsx` | `src/main/aria2.ts`<br>`src/main/zip-xray.ts`<br>`src/main/ipc.ts` | `src/shared/fileFormats.ts`<br>`resources/bin/aria2c.exe`<br>`userData/file-downloads.json` |
| **History Tab & Asset Vault (Visual Reference)** | `src/renderer/src/components/HistoryView.tsx`<br>`src/renderer/src/components/HistoryDrawer.tsx`<br>`src/renderer/src/components/VaultView.tsx` | `src/main/history.ts`<br>`src/main/vault.ts`<br>`src/main/repair.ts`<br>`src/main/ai-models.ts`<br>`src/main/ipc.ts` | `src/shared/aspectRatio.ts`<br>`userData/snipr-history.json`<br>`userData/snipr-vault.json`<br>• **Vault ⇄ Disk Sync:** Deleting in Vault deletes file from disk folder. Deleting from folder auto-prunes Vault.<br>• **History Preserved:** History is never deleted on file removal so users can 1-click **Re-Grab**. |
| **Drag to NLE (Premiere, AE, DaVinci, Figma)** | `src/renderer/src/components/VaultView.tsx`<br>`src/renderer/src/components/HistoryView.tsx`<br>`src/renderer/src/components/BatchQueue.tsx` | `src/main/ipc.ts` (`drag:start`)<br>`src/main/ffmpeg-studio.ts` (`resolveDragIcon`) | Native `startDrag` with custom video thumbnail icon |
| **Standalone Extension Popups** | `src/renderer/src/components/DownloadPopupWindow.tsx` | `src/main/download-popup.ts`<br>`src/main/bridge.ts` | Route `#/download-popup?jobId=...`<br>**Snipr Downloader** & **Snipr File Grabber** |
| **Browser Extension (Manifest V3)** | `src/renderer/src/components/ExtensionModal.tsx`<br>`src/renderer/src/components/PageAssetsModal.tsx` | `extension/manifest.json`<br>`extension/background.js`<br>`extension/content.js`<br>`extension/popup.html`<br>`extension/popup.js` | `src/main/browser-detector.ts`<br>`src/main/browser-bypass.ts`<br>`resources/extension/` |
| **Pro: Bandwidth Limiter & Auto-Throttle** | `src/renderer/src/components/SpeedLimitPopover.tsx` | `src/main/auto-throttle.ts`<br>`src/main/aria2.ts`<br>`src/main/ipc.ts` | Process detector for Discord, Zoom, Steam games, Riot, etc. |
| **Pro: Download Scheduler & Auto-Shutdown** | `src/renderer/src/components/SchedulerModal.tsx` | `src/main/scheduler.ts`<br>`src/main/ipc.ts` | `userData/scheduler.json`<br>Executes `shutdown /s /t 60` / `shutdown /a` |
| **Pro: Smart Rules Automation Engine** | `src/renderer/src/components/SmartRulesModal.tsx` | `src/main/smart-rules.ts`<br>`src/main/ipc.ts` | `userData/smart-rules.json`<br>`userData/smart-rules-activity.json` |
| **Project Destination Popover** | `src/renderer/src/components/ProjectDestinationPopover.tsx` | `src/main/settings.ts`<br>`src/main/ipc.ts` | Client folder path + filename prefix (`ClientA_`) |

---

## 3. IPC Channels & Local HTTP Bridge (`127.0.0.1:48291`) Reference

### Custom Protocol Schemes

| Scheme / Prefix | Implementation Location | Description & Payload Behavior |
| :--- | :--- | :--- |
| `snipr://` | `src/main/index.ts` (`handleDeepLinkUrl`) | OS deep linking: <br>• `snipr://wake` / `snipr://open` (restore/focus)<br>• `snipr://open?payload=<json>` (`download-file` or `snip`)<br>• `snipr://snip?url=<url>` (opens popup) |
| `snipr-media://` | `src/main/index.ts` (`protocol.handle('snipr-media')`) | Local file & cache media streaming with HTTP 206 Partial Content Range streaming support:<br>• `snipr-media://media/?path=<path>`<br>• `snipr-media://thumbnails/<filename>` (`userData/thumbnails/`)<br>• `snipr-media://preview-cache/<filename>` (`userData/preview-cache/`)<br>• `snipr-media://file/<path>` |
| `magnet:` | `src/main/index.ts` (`handleDeepLinkUrl`) | Magnet URI scheme -> relays to `files:addMagnet` |

### Local Companion HTTP Bridge (`127.0.0.1:48291`)

Defined in `src/main/bridge.ts`:

| Method & Route | Request Payload / Query | Response Payload | Description |
| :--- | :--- | :--- | :--- |
| `GET /ping` *(health)* | None | `{ ok: true, app: 'Snipr', version: '1.0.0' }` | Bridge server health check for extension & scripts |
| `GET /stream-proxy` | Query: `url`, `headers?`, `referer?`, `cookie?` | Binary audio/video stream | CORS & Range stream proxy; auto-follows redirects & rewrites HLS `.m3u8` playlist segments |
| `POST /snip` | `{ url: string, title?: string, quality?: VideoQuality, mode?: 'video'\|'audio', headers?: object }` | `{ ok: true, status: 'downloading'\|'deduplicated', jobId: string, url: string }` | Intercepts video/audio; spawns **Snipr Downloader** standalone popup (3s deduplication) |
| `POST /download-file` | `{ url: string, finalUrl?: string, filename?: string, fileSize?: number, cookies?: string, referer?: string, userAgent?: string }` | `{ ok: true, id: string, popupJobId: string, filename: string, status: 'started' }` | Intercepts general files; starts 16x aria2 download and spawns **Snipr File Grabber** popup |
| `POST /record-completed-file` | `{ url?: string, filename: string, fileSize: number, outputPath: string, category?: string }` | `{ ok: true, id: string, status: 'completed' }` | Records browser-completed file into Vault & History |
| `POST /scrape-assets` | `{ pageTitle: string, pageUrl: string, assets: Array<{ url, type, name, extension }> }` | `{ ok: true, count: number }` | Sends bulk scraped page assets to `bridge:pageAssets` |
| `POST /add-browser-bypass` | `{ url: string }` | `{ ok: true, bypassed: true }` | Registers URL to bypass extension interception |
| `GET /is-bypassed` | Query: `url` | `{ ok: true, bypassed: boolean }` | Checks if URL is marked for browser-native download |
| `POST /video-metadata` | `{ url: string }` | `{ ok: true, title, maxResolution, formats, duration }` | Fast remote video metadata analysis via yt-dlp |

### IPC Main Event Handlers (`src/main/ipc.ts` & `src/main/download-popup.ts`)

| Channel Name | Direction | Payload In | Return Value / Broadcast Out |
| :--- | :--- | :--- | :--- |
| `window:minimize` | `invoke` | None | `void` |
| `window:maximize` | `invoke` | None | `boolean` |
| `window:close` | `invoke` | None | `void` |
| `window:isMaximized` | `invoke` | None | `boolean` |
| `window:setTitleBarOverlay` | `invoke` | `{ color?: string, symbolColor?: string, height?: number }` | `boolean` |
| `clipboard:read` | `invoke` | None | `string` |
| `dialog:chooseFolder` | `invoke` | `defaultPath?: string` | `string \| null` |
| `shell:openFile` | `invoke` | `filePath: string` | `void` |
| `shell:showInFolder` | `invoke` | `filePath: string` | `void` |
| `shell:openExternal` | `invoke` | `url: string` | `boolean` |
| `drag:start` | `send` | `filePath: string, thumbnail?: string` | Native drag started |
| `settings:get` | `invoke` | None | `AppSettings` |
| `settings:set` | `invoke` | `Partial<AppSettings>` | `AppSettings` |
| `settings:openDownloadsFolder`| `invoke` | `category?: DownloadMode` | `void` |
| `settings:getCategoryPaths` | `invoke` | None | `CategoryPaths` |
| `zoom:set` | `invoke` | `factor: number` | `number` |
| `zoom:get` | `invoke` | None | `number` |
| `history:get` | `invoke` | None | `DownloadHistoryItem[]` |
| `history:remove` | `invoke` | `id: string` | `DownloadHistoryItem[]` |
| `history:clear` | `invoke` | None | `DownloadHistoryItem[]` |
| `vault:get` | `invoke` | None | `VaultItem[]` |
| `vault:add` | `invoke` | `VaultItem` | `VaultItem` |
| `vault:update` | `invoke` | `id: string, updates: Partial<VaultItem>` | `VaultItem \| null` |
| `vault:remove` | `invoke` | `id: string` | `boolean` |
| `vault:addTag` | `invoke` | `id: string, tag: string` | `VaultItem \| null` |
| `vault:removeTag` | `invoke` | `id: string, tag: string` | `VaultItem \| null` |
| `vault:searchVisual` | `invoke` | `query: string` | `string[]` (matching IDs) |
| `whisper:getStatus` | `invoke` | None | `WhisperStatus` |
| `whisper:download` / `install` | `invoke` | `modelSize: WhisperModelSize` | `boolean` |
| `whisper:delete` / `uninstall`| `invoke` | None | `boolean` |
| `whisper:transcribe` | `invoke` | `sourceUrlOrPath, title?, modelSize?` | `TranscriptResult` |
| `frame:grab` | `invoke` | `videoPathOrUrl, timestampSeconds, title?, destination?, canvasFallbackDataUrl?` | `{ filePath, filename, previewUrl, dataUrl, aspectRatio, width, height } \| null` |
| `engine:getVersion` | `invoke` | None | `string` |
| `engine:update` | `invoke` | None | `{ success: boolean, version: string, message: string }` |
| `media:fetchMetadata` | `invoke` | `url: string, cookiesBrowser?: BrowserCookieType` | `MediaMetadata` |
| `media:startDownload` | `invoke` | `DownloadRequest` | `void` (progress via `media:downloadProgress`) |
| `media:cancelDownload` | `invoke` | `itemId: string` | `boolean` |
| `media:getStreamUrl` | `invoke` | `url: string` | `string` |
| `media:saveSelectedStyleframes`| `invoke` | `frames: any[], destinationFolder: string, title?: string, saveToVault?: boolean` | `string[]` |
| `media:makeNleReady` | `invoke` | `filePath: string` | `{ success: boolean, outputPath?: string, error?: string }` |
| `transcript:fetch` | `invoke` | `url: string, videoTitle?: string, cookiesBrowser?: BrowserCookieType` | `TranscriptResult` |
| `transcript:save` | `invoke` | `{ defaultFilename, text, title?, sourceUrl? }` | `string \| null` |
| `transcript:quickSave` | `invoke` | `{ filename, text, title?, sourceUrl? }` | `string` |
| `files:get` | `invoke` | None | `FileDownloadItem[]` |
| `files:add` | `invoke` | `FileDownloadRequest` | `FileDownloadItem` |
| `files:pause` | `invoke` | `id: string` | `boolean` |
| `files:resume` | `invoke` | `id: string` | `boolean` |
| `files:cancel` | `invoke` | `id: string, deleteFile?: boolean` | `boolean` |
| `files:refreshUrl` | `invoke` | `id: string, newUrl: string` | `boolean` |
| `files:clearCompleted` | `invoke` | None | `FileDownloadItem[]` |
| `files:addMirror` | `invoke` | `id: string, mirrorUrl: string` | `boolean` |
| `files:getTorrentFiles` | `invoke` | `id: string` | `TorrentFileItem[]` |
| `files:selectTorrentFiles` | `invoke` | `id: string, selectedIndices: number[]` | `boolean` |
| `files:addTorrentFile` | `invoke` | `torrentData: string, filename?: string` | `FileDownloadItem` |
| `files:pickTorrentFile` | `invoke` | None | `FileDownloadItem \| null` |
| `browsers:detect` | `invoke` | None | `DetectedBrowser[]` |
| `browsers:installExtension` | `invoke` | `browserId: string` | `{ success: boolean, extensionPath: string, message: string }` |
| `browsers:getExtensionPath` | `invoke` | None | `string` |
| `speedLimit:set` | `invoke` | `mbps: number` | `boolean` |
| `speedLimit:get` | `invoke` | None | `number` |
| `speedLimit:toggleAutoThrottle`| `invoke` | `enabled: boolean` | `boolean` |
| `scheduler:get` | `invoke` | None | `ScheduleSettings` |
| `scheduler:set` | `invoke` | `Partial<ScheduleSettings>` | `ScheduleSettings` |
| `scheduler:abortShutdown` | `invoke` | None | `boolean` |
| `smartRules:get` | `invoke` | None | `SmartRule[]` |
| `smartRules:set` | `invoke` | `SmartRule[]` | `SmartRule[]` |
| `smartRules:getLogs` | `invoke` | None | `SmartRuleLogEntry[]` |
| `zipXray:inspect` | `invoke` | `url: string, headers?: any` | `RemoteZipInspection` |
| `zipXray:extract` | `invoke` | `url: string, entry: any, outputDir: string, headers?: any` | `string` |
| `download-popup:getJob` | `invoke` | `jobId: string` | `DownloadJob \| null` |
| `download-popup:getAllJobs` | `invoke` | None | `DownloadJob[]` |
| `download-popup:changeQuality`| `invoke` | `jobId: string, quality: VideoQuality` | `boolean` |
| `download-popup:changeDestination`| `invoke`| `jobId: string, newFolder: string` | `boolean` |
| `download-popup:pause` | `invoke` | `jobId: string` | `boolean` |
| `download-popup:resume` | `invoke` | `jobId: string` | `boolean` |
| `download-popup:cancel` | `invoke` | `jobId: string` | `boolean` |
| `download-popup:close` | `invoke` | `jobId: string` | `boolean` |
| `download-popup:minimize` | `invoke` | `jobId: string` | `boolean` |
| `download-popup:maximize` | `invoke` | `jobId: string` | `boolean` |

### Renderer Push Listeners (`ipcRenderer.on`)

- `app:maximizeChange` (`(isMax: boolean) => void`)
- `app:quickGrab` (`(url: string) => void`)
- `media:downloadProgress` (`(prog: DownloadProgress) => void`)
- `files:updated` (`(items: FileDownloadItem[]) => void`)
- `files:addMagnet` (`(magnetUrl: string) => void`)
- `history:updated` (`(items: DownloadHistoryItem[]) => void`)
- `vault:updated` (`(items: VaultItem[]) => void`)
- `library:updated` (`() => void`)
- `whisper:statusUpdate` (`(status: WhisperStatus) => void`)
- `engine:updateStatus` (`(status: EngineUpdateStatus) => void`)
- `download-popup:update` (`(job: DownloadJob) => void`)
- `bridge:downloadFile` (`(payload) => void`)
- `bridge:pageAssets` (`(payload: PageScrapePayload) => void`)
- `scheduler:shutdownWarning` (`({ timeoutSeconds: number }) => void`)

---

## 4. Persistent Data & Binary Paths

### Application User Data (`userData/` via `app.getPath('userData')`)

On Windows, resolves to `%APPDATA%\Snipr`:

- `userData/snipr-settings.json` *(legacy fallback: `id4-settings.json`)*: Theme (`dark` \| `light` \| `system`), base download path, auto-paste, shortcuts, cookies, sound, zoom, category subfolders toggle.
- `userData/snipr-history.json`: Download history items (up to 500 entries) with mode, quality, duration, file size, thumbnail paths, and output file paths.
- `userData/snipr-vault.json`: Visual Reference Vault / Swipe File records, aspect ratio badges, dimensions, tags, notes, and local file paths.
- `userData/file-downloads.json`: aria2 multi-segment download states, GIDs, mirrors, progress, speed, and category classifications.
- `userData/smart-rules.json`: Automation rules configuration (auto-unpack, auto-tagging, NLE CFR transcode).
- `userData/smart-rules-activity.json`: Audit logs of executed smart rule actions.
- `userData/scheduler.json`: Download scheduling windows and completion actions (`none` \| `sleep` \| `shutdown`).
- `userData/vault-embeddings.json`: Visual semantic search index with text terms and vectors.
- `userData/thumbnails/`: High-resolution JPG thumbnails generated for UI media cards and native OS drag previews.
- `userData/preview-cache/`: Temporary cached trimmed video clips for timeline scrubbing (auto-cleaned on launch after 24h).
- `userData/whisper/models/`: Local Whisper AI models (`ggml-tiny.bin`, `ggml-base.bin`, `ggml-small.bin`) and executables (`whisper-cli.exe`, `main.exe`).
- `userData/models/`: Local machine learning and visual search models.

### Universal Categorized Download Folders

Default base download path: `%USERPROFILE%\Downloads\Snipr Downloads`

- `Snipr Downloads/Video/` — MP4, MKV, WebM, MOV, and grabbed styleframe PNGs
- `Snipr Downloads/Audio/` — MP3, WAV, FLAC, M4A, AAC
- `Snipr Downloads/Transcripts/` — SRT, TXT, MD transcripts
- `Snipr Downloads/Archives/` — ZIP, RAR, 7Z, TAR, GZ, ISO
- `Snipr Downloads/Programs/` — EXE, MSI, DMG, APK
- `Snipr Downloads/Documents/` — PDF, DOCX, XLSX, EPUB
- `Snipr Downloads/Creative/` — PSD, AEP, PRPROJ, BLEND, AI, LUT
- `Snipr Downloads/Torrents/` — Active and completed BitTorrent payload directories

### Binary Paths (`resources/bin/`)

Managed by `src/main/binaries.ts`:

- **Windows (`win32`):**
  - `resources/bin/win32/yt-dlp.exe` — YouTube & 1000+ streaming sites metadata/download engine
  - `resources/bin/win32/ffmpeg.exe` — Media transcoding, CFR enforcement, frame grabbing, and audio mastering
  - `resources/bin/win32/aria2c.exe` & `resources/bin/win32/aria2c-unlocked.exe` — 16x multi-connection HTTP/FTP/BitTorrent daemon
- **macOS (`darwin`):**
  - `resources/bin/darwin/yt-dlp` — Official universal macOS yt-dlp binary (arm64 + x64)
  - `resources/bin/darwin/ffmpeg-arm64` & `resources/bin/darwin/ffmpeg-x64` (with `ffmpeg` fallback)
  - `resources/bin/darwin/aria2c-arm64` & `resources/bin/darwin/aria2c-x64` (with `aria2c` fallback)
  - Automatic `chmodSync(..., 0o755)` execution permission enforcement on macOS launch.
- **Resolution Strategy:**
  - Packaged Mode: `join(process.resourcesPath, 'bin', platform, '<binary>')` (with fallback to `join(process.resourcesPath, 'bin', '<binary>')`)
  - Dev Mode: `join(app.getAppPath(), 'resources', 'bin', platform, '<binary>')` with fallback to `join(process.cwd(), 'resources', 'bin', platform, '<binary>')`

---

## 5. Developer Rules & Best Practices

1. **Always Refer to GEMINI.md & codebase-map.md First:** When editing anything in this project, always refer to `GEMINI.md` and `.agent/rules/codebase-map.md` first, then do anything. It makes the analyze process drastically faster and smaller.
2. **Direct File Jump:** Always consult the routing table above and open *only* the specific files responsible for the feature/bug. Do not perform broad multi-directory searches.
3. **Never Run Packaging Without Request:** Never run `npm run build:win` or `electron-builder` unless the user explicitly requests an installer build.
4. **Keep the Map Live:** Whenever you add, rename, move, or delete a file, IPC channel, or HTTP route, update `GEMINI.md` in the same turn before finishing.
5. **Vault ⇄ Disk Deletion Synchronization Contract:**
   - **Vault Deletion:** Deleting an item in the Vault (`removeVaultItem`) deletes the physical file(s) and directory from the folder on disk.
   - **Folder Deletion:** Deleting a file from the folder on disk automatically prunes it from the Vault via filesystem watcher and window focus synchronization.
   - **History Inviolability:** History (`snipr-history.json`) is **never** deleted when files are removed from the folder or Vault. History stays intact so users can click **Re-Grab** anytime to automatically re-download or re-trim the media.
