const path = require('path')
const { execFileSync } = require('child_process')
const fs = require('fs')

exports.default = async function (context) {
  if (context.electronPlatformName !== 'win32') return

  const appOutDir = context.appOutDir
  const exePath = path.join(appOutDir, 'Snipr.exe')
  const iconPath = path.join(context.packager.projectDir, 'resources', 'icon.ico')
  const rceditPath = path.join(__dirname, 'rcedit-x64.exe')

  console.log(`[AfterPack] Injecting Snipr branding icon into ${exePath}...`)

  if (fs.existsSync(rceditPath) && fs.existsSync(exePath) && fs.existsSync(iconPath)) {
    try {
      execFileSync(rceditPath, [
        exePath,
        '--set-icon',
        iconPath,
        '--set-version-string',
        'FileDescription',
        'Snipr - Precision media downloader and clip trimmer',
        '--set-version-string',
        'ProductName',
        'Snipr',
        '--set-version-string',
        'CompanyName',
        'Snipr Team'
      ])
      console.log(`[AfterPack] Successfully injected Snipr icon and version info into Snipr.exe!`)
    } catch (err) {
      console.warn(`[AfterPack] rcedit failed:`, err)
    }
  } else {
    console.warn(
      `[AfterPack] Missing files for icon injection: rcedit=${fs.existsSync(rceditPath)}, exe=${fs.existsSync(
        exePath
      )}, icon=${fs.existsSync(iconPath)}`
    )
  }
}
