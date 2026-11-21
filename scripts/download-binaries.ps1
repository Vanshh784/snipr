# Cross-Platform Binary Downloader for Snipr (Windows & macOS)
$ErrorActionPreference = "Stop"
$ScriptDir = $PSScriptRoot
$JsScript = Join-Path $ScriptDir "download-binaries.js"

if (Test-Path $JsScript) {
    node $JsScript
} else {
    Write-Host "download-binaries.js not found, skipping."
}
