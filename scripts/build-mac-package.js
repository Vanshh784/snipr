const fs = require('fs')
const path = require('path')
const { execSync } = require('child_process')

const root = path.join(__dirname, '..')
const dist = path.join(root, 'dist')
const cacheDir = path.join(root, 'node_modules', '.cache', 'electron-darwin')
const electronVersion = '34.5.8'

fs.mkdirSync(dist, { recursive: true })
fs.mkdirSync(cacheDir, { recursive: true })

const asarPath = path.join(dist, 'win-unpacked', 'resources', 'app.asar')
const unpackedAsarPath = path.join(dist, 'win-unpacked', 'resources', 'app.asar.unpacked')

if (!fs.existsSync(asarPath)) {
  console.log('[MacBuilder] Compiling production app.asar...')
  execSync('npm run build:unpack', { cwd: root, stdio: 'inherit' })
}

const PLIST_CONTENT = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>CFBundleDisplayName</key>
	<string>Snipr</string>
	<key>CFBundleExecutable</key>
	<string>Snipr</string>
	<key>CFBundleIconFile</key>
	<string>Snipr.icns</string>
	<key>CFBundleIdentifier</key>
	<string>com.snipr.desktop</string>
	<key>CFBundleInfoDictionaryVersion</key>
	<string>6.0</string>
	<key>CFBundleName</key>
	<string>Snipr</string>
	<key>CFBundlePackageType</key>
	<string>APPL</string>
	<key>CFBundleShortVersionString</key>
	<string>1.0.0</string>
	<key>CFBundleVersion</key>
	<string>1.0.0</string>
	<key>LSApplicationCategoryType</key>
	<string>public.app-category.video</string>
	<key>LSMinimumSystemVersion</key>
	<string>10.15.0</string>
	<key>NSHighResolutionCapable</key>
	<true/>
	<key>NSRequiresAquaSystemAppearance</key>
	<false/>
	<key>CFBundleURLTypes</key>
	<array>
		<dict>
			<key>CFBundleURLName</key>
			<string>Snipr Protocol</string>
			<key>CFBundleURLSchemes</key>
			<array>
				<string>snipr</string>
			</array>
		</dict>
		<dict>
			<key>CFBundleURLName</key>
			<string>Magnet Protocol</string>
			<key>CFBundleURLSchemes</key>
			<array>
				<string>magnet</string>
			</array>
		</dict>
	</array>
</dict>
</plist>
`

function buildMacArch(arch) {
  console.log(`\n========================================`)
  console.log(`Building macOS package for ${arch}...`)
  console.log(`========================================`)

  const zipName = `electron-v${electronVersion}-darwin-${arch}.zip`
  const cachedZip = path.join(cacheDir, zipName)

  if (!fs.existsSync(cachedZip)) {
    console.log(`Downloading ${zipName}...`)
    execSync(`curl -L -o "${cachedZip}" "https://github.com/electron/electron/releases/download/v${electronVersion}/${zipName}"`, { stdio: 'inherit' })
  }

  const tempExtract = path.join(dist, `temp-mac-${arch}`)
  if (fs.existsSync(tempExtract)) {
    fs.rmSync(tempExtract, { recursive: true, force: true })
  }
  fs.mkdirSync(tempExtract, { recursive: true })

  console.log(`Extracting base Electron framework with PowerShell...`)
  execSync(`powershell -NoProfile -Command "Expand-Archive -Path '${cachedZip}' -DestinationPath '${tempExtract}' -Force"`, { stdio: 'inherit' })

  const origApp = path.join(tempExtract, 'Electron.app')
  const targetApp = path.join(tempExtract, 'Snipr.app')

  if (fs.existsSync(origApp)) {
    fs.renameSync(origApp, targetApp)
  }

  // 1. Rename Executable
  const origExe = path.join(targetApp, 'Contents', 'MacOS', 'Electron')
  const targetExe = path.join(targetApp, 'Contents', 'MacOS', 'Snipr')
  if (fs.existsSync(origExe)) {
    fs.renameSync(origExe, targetExe)
  }

  // 2. Write custom Info.plist
  const plistPath = path.join(targetApp, 'Contents', 'Info.plist')
  fs.writeFileSync(plistPath, PLIST_CONTENT, 'utf-8')

  // 3. Inject compiled app.asar
  const resDir = path.join(targetApp, 'Contents', 'Resources')
  const defaultAsar = path.join(resDir, 'default_app.asar')
  if (fs.existsSync(defaultAsar)) {
    fs.unlinkSync(defaultAsar)
  }
  fs.copyFileSync(asarPath, path.join(resDir, 'app.asar'))

  if (fs.existsSync(unpackedAsarPath)) {
    fs.cpSync(unpackedAsarPath, path.join(resDir, 'app.asar.unpacked'), { recursive: true })
  }

  // 4. Inject Darwin Binaries
  const binTarget = path.join(resDir, 'bin')
  fs.mkdirSync(binTarget, { recursive: true })
  const darwinBin = path.join(root, 'resources', 'bin', 'darwin')
  if (fs.existsSync(darwinBin)) {
    fs.cpSync(darwinBin, binTarget, { recursive: true })
    fs.cpSync(darwinBin, path.join(binTarget, 'darwin'), { recursive: true })
  }

  // 5. Inject Extension
  const extTarget = path.join(resDir, 'extension')
  const extSource = path.join(root, 'extension')
  if (fs.existsSync(extSource)) {
    fs.cpSync(extSource, extTarget, { recursive: true })
  }

  // 6. Inject icon and branding assets
  const iconIcns = path.join(root, 'resources', 'icon.icns')
  if (fs.existsSync(iconIcns)) {
    fs.copyFileSync(iconIcns, path.join(resDir, 'Snipr.icns'))
    fs.copyFileSync(iconIcns, path.join(resDir, 'electron.icns'))
  }
  const iconPng = path.join(root, 'resources', 'icon.png')
  if (fs.existsSync(iconPng)) {
    fs.copyFileSync(iconPng, path.join(resDir, 'icon.png'))
  }
  const trayPng = path.join(root, 'resources', 'tray.png')
  if (fs.existsSync(trayPng)) {
    fs.copyFileSync(trayPng, path.join(resDir, 'tray.png'))
  }

  // 7. Compress into final zip distribution
  const outZip = path.join(dist, `Snipr-1.0.0-mac-${arch}.zip`)
  if (fs.existsSync(outZip)) {
    fs.unlinkSync(outZip)
  }
  console.log(`Packaging ${outZip}...`)
  execSync(`tar.exe -a -c -f "${outZip}" Snipr.app`, { cwd: tempExtract, stdio: 'inherit' })

  // Clean up temp
  fs.rmSync(tempExtract, { recursive: true, force: true })
  console.log(`Created: ${outZip}`)
  return outZip
}

// Build both Apple Silicon (arm64) and Intel (x64) packages
const arm64Zip = buildMacArch('arm64')
const x64Zip = buildMacArch('x64')

// 8. Create macOS 1-Click Installer Command File
const INSTALLER_SCRIPT = `#!/bin/bash
# ==============================================================================
#  ⚡ Snipr 1-Click Instant Installer for macOS
#  Supports: Apple Silicon (M1 / M2 / M3 / M4) & Intel Macs
# ==============================================================================

set -e

DIR="$( cd "$( dirname "\${BASH_SOURCE[0]}" )" && pwd )"
cd "$DIR"

clear
echo "============================================================"
echo "          ⚡  SNIPR — 1-CLICK INSTANT INSTALLER  ⚡         "
echo "============================================================"
echo ""

ARCH=$(uname -m)
echo "➜ Step 1/5: Detecting Mac Architecture..."
if [ "$ARCH" = "arm64" ]; then
  echo "   ✓ Apple Silicon detected ($ARCH)"
  TARGET_ZIP="Snipr-1.0.0-mac-arm64.zip"
else
  echo "   ✓ Intel Mac detected ($ARCH)"
  TARGET_ZIP="Snipr-1.0.0-mac-x64.zip"
fi

if [ ! -f "$TARGET_ZIP" ]; then
  if [ -f "Snipr-1.0.0-mac-arm64.zip" ]; then
    TARGET_ZIP="Snipr-1.0.0-mac-arm64.zip"
  elif [ -f "Snipr-1.0.0-mac-x64.zip" ]; then
    TARGET_ZIP="Snipr-1.0.0-mac-x64.zip"
  fi
fi

# Step 2: Unpack
echo ""
echo "➜ Step 2/5: Extracting Snipr application..."
if [ ! -d "Snipr.app" ]; then
  if [ -n "$TARGET_ZIP" ] && [ -f "$TARGET_ZIP" ]; then
    unzip -q -o "$TARGET_ZIP"
    echo "   ✓ Extracted $TARGET_ZIP"
  else
    echo "   ✖ Error: Could not find Snipr-1.0.0-mac-*.zip in this directory."
    read -p "Press Enter to exit..."
    exit 1
  fi
else
  echo "   ✓ Using existing Snipr.app"
fi

# Close running Snipr if any
pkill -f "Snipr" 2>/dev/null || true
sleep 1

# Step 3: Install to /Applications
echo ""
echo "➜ Step 3/5: Installing to /Applications/Snipr.app..."
rm -rf "/Applications/Snipr.app" 2>/dev/null || true
cp -R "Snipr.app" "/Applications/Snipr.app"
echo "   ✓ Successfully placed in /Applications"

# Step 4: Repair Framework Symlinks
echo ""
echo "➜ Step 4/5: Restoring macOS Framework symlinks..."
FW_DIR="/Applications/Snipr.app/Contents/Frameworks"
if [ -d "$FW_DIR" ]; then
  for fw in "$FW_DIR"/*.framework; do
    if [ -d "$fw" ]; then
      fw_name=$(basename "$fw" .framework)
      (
        cd "$fw"
        rm -f "Versions/Current" "$fw_name" "Resources" "Libraries" "Helpers" 2>/dev/null || true
        ln -sf "A" "Versions/Current" 2>/dev/null || true
        ln -sf "Versions/Current/$fw_name" "$fw_name" 2>/dev/null || true
        [ -e "Versions/A/Resources" ] && ln -sf "Versions/Current/Resources" "Resources" 2>/dev/null || true
        [ -e "Versions/A/Libraries" ] && ln -sf "Versions/Current/Libraries" "Libraries" 2>/dev/null || true
        [ -e "Versions/A/Helpers" ] && ln -sf "Versions/Current/Helpers" "Helpers" 2>/dev/null || true
      )
    fi
  done
  echo "   ✓ Framework structures verified"
fi

# Step 5: Gatekeeper Quarantine Removal & Permissions
echo ""
echo "➜ Step 5/5: Removing Apple Gatekeeper quarantine & setting permissions..."
xattr -cr "/Applications/Snipr.app" 2>/dev/null || true
spctl --add "/Applications/Snipr.app" 2>/dev/null || true
chmod -R 755 "/Applications/Snipr.app" 2>/dev/null || true
chmod 755 "/Applications/Snipr.app/Contents/MacOS/Snipr" 2>/dev/null || true
if [ -d "/Applications/Snipr.app/Contents/Resources/bin" ]; then
  chmod -R 755 "/Applications/Snipr.app/Contents/Resources/bin" 2>/dev/null || true
fi

# Register URL schemes
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f /Applications/Snipr.app 2>/dev/null || true

echo ""
echo "============================================================"
echo "    🎉  INSTALLATION COMPLETE! SNIPR IS READY TO USE!      "
echo "============================================================"
echo ""
echo "Launching Snipr..."
open "/Applications/Snipr.app"
sleep 1
exit 0
`

const README_CONTENT = `==============================================================================
  SNIPR — 1-CLICK MACOS INSTALLATION GUIDE
==============================================================================

To install Snipr on your Mac:

METHOD 1 (Recommended — Instant 1-Click):
  1. Double-click "Install-Snipr.command"
  2. Terminal will open and automatically:
     - Detect whether you have an M1/M2/M3/M4 or Intel Mac
     - Install Snipr into /Applications
     - Remove Apple Gatekeeper quarantine ("App is damaged" warning)
     - Set all binary permissions
     - Launch Snipr instantly!

METHOD 2 (Terminal Alternative):
  Open Terminal in this folder and run:
    sh install.sh

METHOD 3 (Manual Drag & Drop):
  1. Unzip Snipr-1.0.0-mac-arm64.zip (Apple Silicon) or Snipr-1.0.0-mac-x64.zip (Intel)
  2. Drag Snipr.app into /Applications
  3. If macOS says "App is damaged", open Terminal and run:
       xattr -cr /Applications/Snipr.app

==============================================================================
Enjoy lightning-fast downloading with Snipr!
`

// 9. Create macOS Setup Bundle Folder
const setupFolder = path.join(dist, 'Snipr-Setup-Mac')
if (fs.existsSync(setupFolder)) {
  fs.rmSync(setupFolder, { recursive: true, force: true })
}
fs.mkdirSync(setupFolder, { recursive: true })

const setupCommandPath = path.join(setupFolder, 'Install-Snipr.command')
fs.writeFileSync(setupCommandPath, INSTALLER_SCRIPT.replace(/\r\n/g, '\n'), 'utf-8')

const setupShPath = path.join(setupFolder, 'install.sh')
fs.writeFileSync(setupShPath, INSTALLER_SCRIPT.replace(/\r\n/g, '\n'), 'utf-8')

const setupReadmePath = path.join(setupFolder, 'README.txt')
fs.writeFileSync(setupReadmePath, README_CONTENT.replace(/\r\n/g, '\n'), 'utf-8')

// Copy the two zips into the setup folder
fs.copyFileSync(arm64Zip, path.join(setupFolder, 'Snipr-1.0.0-mac-arm64.zip'))
fs.copyFileSync(x64Zip, path.join(setupFolder, 'Snipr-1.0.0-mac-x64.zip'))

// Compress the entire setup folder into Snipr-Setup-Mac.zip
const setupZip = path.join(dist, 'Snipr-Setup-Mac.zip')
if (fs.existsSync(setupZip)) {
  fs.unlinkSync(setupZip)
}
console.log(`\nPackaging all-in-one Mac installer: ${setupZip}...`)
execSync(`tar.exe -a -c -f "${setupZip}" Snipr-Setup-Mac`, { cwd: dist, stdio: 'inherit' })

// Also write standalone Install-Snipr-Mac.command into dist
const rootCommandPath = path.join(dist, 'Install-Snipr-Mac.command')
fs.writeFileSync(rootCommandPath, INSTALLER_SCRIPT.replace(/\r\n/g, '\n'), 'utf-8')

console.log('\n============================================================')
console.log('       🎉 macOS Production Distribution Packages Ready!     ')
console.log('============================================================')
console.log(`1. All-in-One Mac Setup Zip:  dist/Snipr-Setup-Mac.zip`)
console.log(`2. 1-Click Mac Installer:     dist/Install-Snipr-Mac.command`)
console.log(`3. Apple Silicon Package:     dist/Snipr-1.0.0-mac-arm64.zip`)
console.log(`4. Intel Mac Package:         dist/Snipr-1.0.0-mac-x64.zip`)
console.log(`5. Mac Setup Folder:          dist/Snipr-Setup-Mac/`)
