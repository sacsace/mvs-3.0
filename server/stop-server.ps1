param(
    [switch]$BackendOnly,
    [switch]$FrontendOnly,
    [switch]$All,
    [switch]$Help
)

$ErrorActionPreference = 'Stop'
if ($Help) {
    Write-Host 'Stop tracked MVS servers. Use -BackendOnly, -FrontendOnly, or -All (default).'
    exit 0
}
if (($BackendOnly -and $FrontendOnly) -or ($All -and ($BackendOnly -or $FrontendOnly))) {
    throw 'Choose only one stop option.'
}

$pidDirectory = Join-Path (Split-Path -Parent $PSScriptRoot) 'pids'
$services = if ($BackendOnly) { 'backend' } elseif ($FrontendOnly) { 'frontend' } else { 'frontend', 'backend' }
foreach ($service in $services) {
    $pidFile = Join-Path $pidDirectory "$service.pid"
    if (-not (Test-Path -LiteralPath $pidFile)) { continue }

    $saved = Get-Content -LiteralPath $pidFile | ConvertFrom-Json
    $process = Get-Process -Id $saved.ProcessId -ErrorAction SilentlyContinue
    if ($process -and $process.StartTime.ToFileTimeUtc().ToString() -eq $saved.StartTime) {
        taskkill.exe /PID $process.Id /T /F
        if ($LASTEXITCODE -ne 0) { throw "Could not stop MVS $service (PID $($process.Id))." }
    }
    Remove-Item -LiteralPath $pidFile
}
