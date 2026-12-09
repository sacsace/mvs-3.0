# Pack installer ZIP into msv-frontend/public/downloads/mvs-notifier/
$ErrorActionPreference = "Stop"
$Root = $PSScriptRoot
$OutDir = Join-Path (Split-Path $Root -Parent) "msv-frontend\public\downloads\mvs-notifier"
New-Item -ItemType Directory -Path $OutDir -Force | Out-Null

$files = @(
  "Setup.bat", "Setup.ps1", "Install.bat",
  "Uninstall.bat", "Uninstall.ps1",
  "Start-MVS-Notifier.bat", "MVS-Notifier.ps1",
  "README.txt", "README.md", "mvs-notifier.ico", "assets"
)
foreach ($file in ($files + @("assets/defaults.json", "assets/mvs-notifier.ico"))) {
  if (-not (Test-Path -LiteralPath (Join-Path $Root $file))) {
    throw "Cannot build MVS Notifier: missing $file"
  }
}

$zip = Join-Path $OutDir "MVS-Notifier.zip"
$tempZip = Join-Path $OutDir ("mvs-notifier-pack-" + [guid]::NewGuid().ToString("N") + ".zip")
try {
  $inputs = $files | ForEach-Object { Join-Path $Root $_ }
  Compress-Archive -LiteralPath $inputs -DestinationPath $tempZip -CompressionLevel Optimal
  Move-Item -LiteralPath $tempZip -Destination $zip -Force
} finally {
  if (Test-Path -LiteralPath $tempZip) { Remove-Item -LiteralPath $tempZip -Force }
}

# also keep a clear installer name copy
$setupZip = Join-Path $OutDir "MVS-Notifier-Setup.zip"
Copy-Item -Force $zip $setupZip

Get-Item $zip, $setupZip | Select-Object FullName, Length, LastWriteTime
Write-Host "Package ready."
