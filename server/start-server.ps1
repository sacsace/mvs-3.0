# MVS server start script
# Encoding: UTF-8

param(
    [switch]$BackendOnly,
    [switch]$FrontendOnly,
    [switch]$SkipChecks,
    [switch]$Help
)

function Write-ColorOutput {
    param(
        [string]$Message,
        [string]$Color = "White"
    )
    Write-Host $Message -ForegroundColor $Color
}

if ($Help) {
    Write-ColorOutput "`nMVS server start script usage" "Cyan"
    Write-ColorOutput ("=" * 60) "Gray"
    Write-ColorOutput "`nUsage:" "Yellow"
    Write-ColorOutput "  .\server\start-server.ps1               # start backend + frontend"
    Write-ColorOutput "  .\server\start-server.ps1 -BackendOnly  # start backend only"
    Write-ColorOutput "  .\server\start-server.ps1 -FrontendOnly # start frontend only"
    Write-ColorOutput "  .\server\start-server.ps1 -SkipChecks   # skip checks"
    Write-ColorOutput "`nOptions:" "Yellow"
    Write-ColorOutput "  -BackendOnly   start backend only"
    Write-ColorOutput "  -FrontendOnly  start frontend only"
    Write-ColorOutput "  -SkipChecks    skip preflight checks"
    Write-ColorOutput "  -Help          show this help"
    Write-ColorOutput ("`n" + "=" * 60) "Gray"
    exit 0
}

Write-ColorOutput "`nMVS server start script" "Cyan"
Write-ColorOutput ("=" * 60) "Gray"

if ($BackendOnly -and $FrontendOnly) {
    Write-ColorOutput "BackendOnly and FrontendOnly cannot be used together." "Red"
    exit 1
}

# 스크립트 위치: MVS/server/*.ps1 → 저장소 루트는 한 단계 위
# 일부 실행 방식(인라인/특정 호스트)에서는 $PSScriptRoot가 비어 있을 수 있음
$scriptDir = if (-not [string]::IsNullOrWhiteSpace($PSScriptRoot)) {
    $PSScriptRoot
} elseif ($MyInvocation.MyCommand.Path) {
    Split-Path -Parent $MyInvocation.MyCommand.Path
} else {
    $null
}
$rootPath = if ($scriptDir) { Split-Path -Parent $scriptDir } else { $null }
if (-not $rootPath -or -not (Test-Path -LiteralPath (Join-Path $rootPath "msv-server"))) {
    $cwd = (Get-Location -ErrorAction SilentlyContinue).Path
    if ($cwd -and (Test-Path -LiteralPath (Join-Path $cwd "msv-server"))) {
        $rootPath = $cwd
    }
}
$msvServerAtRoot = if ($rootPath) { Join-Path $rootPath "msv-server" } else { $null }
if (-not $rootPath -or -not (Test-Path -LiteralPath $msvServerAtRoot)) {
    Write-ColorOutput "Could not resolve repository root (folder containing msv-server). Script directory was empty or invalid." "Red"
    Write-ColorOutput "Run this script from the file: .\server\start-server.ps1 (from repo root), or cd to the MVS repo folder first." "Yellow"
    exit 1
}

function Assert-MvsPortAvailable {
    param([int]$Port)

    if (netstat -ano | Select-String ("^\s*TCP\s+\S+:{0}\s+\S+\s+LISTENING\s+" -f $Port)) {
        throw "Port $Port is already in use. Stop the existing service before starting MVS."
    }
}

function Start-MvsProcess {
    param([string]$Service, [string]$Command)

    $pidDirectory = Join-Path $rootPath 'pids'
    New-Item -ItemType Directory -Path $pidDirectory -Force -ErrorAction Stop | Out-Null
    $pidFile = Join-Path $pidDirectory "$Service.pid"
    if (Test-Path -LiteralPath $pidFile) {
        $saved = Get-Content -LiteralPath $pidFile | ConvertFrom-Json
        $existing = Get-Process -Id $saved.ProcessId -ErrorAction SilentlyContinue
        if ($existing -and $existing.StartTime.ToFileTimeUtc().ToString() -eq $saved.StartTime) {
            throw "MVS $Service is already running. Use stop-server.ps1 before restarting it."
        }
    }

    $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($Command))
    $logDirectory = Join-Path $rootPath 'logs'
    New-Item -ItemType Directory -Path $logDirectory -Force -ErrorAction Stop | Out-Null
    $stdout = Join-Path $logDirectory "$Service.stdout.log"
    $stderr = Join-Path $logDirectory "$Service.stderr.log"
    $process = Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoProfile', '-EncodedCommand', $encoded) `
        -RedirectStandardOutput $stdout -RedirectStandardError $stderr -WindowStyle Hidden -PassThru -ErrorAction Stop
    @{ ProcessId = $process.Id; StartTime = $process.StartTime.ToFileTimeUtc().ToString() } |
        ConvertTo-Json -Compress | Set-Content -LiteralPath $pidFile -Encoding ASCII -ErrorAction Stop
    Write-ColorOutput "Logs: $stdout and $stderr" "Gray"
}

function Test-Environment {
    Write-ColorOutput "`nChecking environment variables..." "Cyan"

    $envFile = Join-Path $rootPath "msv-server\.env"
    $envExample = Join-Path $rootPath ".env"

    if (-not (Test-Path $envFile)) {
        Write-ColorOutput ".env file not found: $envFile" "Yellow"
        if (Test-Path $envExample) {
            Write-ColorOutput "Copy the root .env to msv-server\.env:" "White"
            Write-ColorOutput "  copy .env msv-server\.env" "Cyan"
        }
        if (-not $SkipChecks) {
            Write-ColorOutput "Cannot start without environment file." "Red"
            exit 1
        }
    } else {
        Write-ColorOutput ".env file found." "Green"
    }
}

function Test-Dependencies {
    Write-ColorOutput "`nChecking dependencies..." "Cyan"

    try {
        $nodeVersion = node --version 2>$null
        if ($nodeVersion) {
            Write-ColorOutput "Node.js installed: $nodeVersion" "Green"
        } else {
            throw "Node.js not found"
        }
    } catch {
        Write-ColorOutput "Node.js is not installed." "Red"
        exit 1
    }

    try {
        $npmVersion = npm --version 2>$null
        if ($npmVersion) {
            Write-ColorOutput "npm installed: $npmVersion" "Green"
        } else {
            throw "npm not found"
        }
    } catch {
        Write-ColorOutput "npm is not installed." "Red"
        exit 1
    }

    $backendModules = Join-Path $rootPath "msv-server\node_modules"
    $frontendModules = Join-Path $rootPath "msv-frontend\node_modules"

    if (-not $FrontendOnly) {
        if (-not (Test-Path $backendModules)) {
            Write-ColorOutput "Backend dependencies missing. Installing..." "Yellow"
            Set-Location "$rootPath\msv-server"
            npm install
            Set-Location $rootPath
        } else {
            Write-ColorOutput "Backend dependencies OK." "Green"
        }
    }

    if (-not $BackendOnly) {
        if (-not (Test-Path $frontendModules)) {
            Write-ColorOutput "Frontend dependencies missing. Installing..." "Yellow"
            Set-Location "$rootPath\msv-frontend"
            npm install
            Set-Location $rootPath
        } else {
            Write-ColorOutput "Frontend dependencies OK." "Green"
        }
    }
}

function Test-DatabaseConnection {
    Write-ColorOutput "`nDatabase connection will be checked on startup." "Cyan"
}

function Start-BackendServer {
    Write-ColorOutput "`nStarting backend server..." "Cyan"

    $backendPath = Join-Path $rootPath "msv-server"
    if (-not (Test-Path $backendPath)) {
        Write-ColorOutput "Backend directory not found: $backendPath" "Red"
        exit 1
    }

    Assert-MvsPortAvailable -Port 5000

    $backendPathEscaped = $backendPath -replace "'", "''"
    $backendCmds = @(
        "Write-Host '========================================' -ForegroundColor Cyan",
        "Write-Host '  MVS Backend Server' -ForegroundColor Cyan",
        "Write-Host '========================================' -ForegroundColor Cyan",
        "Set-Location '$backendPathEscaped'",
        "Remove-Item -Path Env:DATABASE_URL -ErrorAction SilentlyContinue",
        "Set-Item -Path Env:DB_HOST -Value 'localhost'",
        "Set-Item -Path Env:DB_PORT -Value 5432",
        "Set-Item -Path Env:DB_NAME -Value 'mvs'",
        "Set-Item -Path Env:DB_USER -Value 'mvs_user'",
        "npm run dev"
    )
    $command = $backendCmds -join "; "

    Start-MvsProcess -Service "backend" -Command $command
    Write-ColorOutput "Backend server started on port 5000." "Green"
}

function Start-FrontendServer {
    Write-ColorOutput "`nStarting frontend server..." "Cyan"

    $frontendPath = Join-Path $rootPath "msv-frontend"
    if (-not (Test-Path $frontendPath)) {
        Write-ColorOutput "Frontend directory not found: $frontendPath" "Red"
        exit 1
    }

    Assert-MvsPortAvailable -Port 3000

    if (-not $FrontendOnly) {
        Write-ColorOutput "Waiting for backend to start (3s)..." "Yellow"
        Start-Sleep -Seconds 3
    }

    $frontendPathEscaped = $frontendPath -replace "'", "''"
    $frontendCmds = @(
        "Write-Host '========================================' -ForegroundColor Green",
        "Write-Host '  MVS Frontend Server' -ForegroundColor Green",
        "Write-Host '========================================' -ForegroundColor Green",
        "Set-Location '$frontendPathEscaped'",
        "Set-Item -Path Env:PORT -Value 3000",
        "Set-Item -Path Env:BROWSER -Value 'none'",
        "npm start"
    )
    $command = $frontendCmds -join "; "

    Start-MvsProcess -Service "frontend" -Command $command
    Write-ColorOutput "Frontend server started on port 3000." "Green"
}

try {
    if (-not $SkipChecks) {
        Test-Dependencies
        Test-Environment
        Test-DatabaseConnection
    }

    if ($BackendOnly) {
        Start-BackendServer
    } elseif ($FrontendOnly) {
        Start-FrontendServer
    } else {
        Start-BackendServer
        Start-FrontendServer
    }

    Write-ColorOutput "`nWaiting for servers to start (5s)..." "Yellow"
    Start-Sleep -Seconds 5

    Write-ColorOutput "`nServers started." "Green"
    Write-ColorOutput ("=" * 60) "Gray"
    Write-ColorOutput "`nURLs:" "Cyan"

    if (-not $FrontendOnly) {
        Write-ColorOutput "  Frontend: http://localhost:3000" "White"
    }
    if (-not $BackendOnly) {
        Write-ColorOutput "  Backend API: http://localhost:5000" "White"
        Write-ColorOutput "  Health check: http://localhost:5000/health" "White"
        Write-ColorOutput "  API docs: http://localhost:5000/api" "White"
    }

    Write-ColorOutput "`nTest accounts:" "Cyan"
    Write-ColorOutput "  ID: root / admin / user1" "White"
    Write-ColorOutput "  PW: admin123" "White"

    Write-ColorOutput "`nHow to stop:" "Yellow"
    Write-ColorOutput "  - Or run .\server\stop-server.ps1" "White"

    Write-ColorOutput ("`n" + "=" * 60) "Gray"
    Write-ColorOutput ""
} catch {
    Write-ColorOutput "`nError: $($_.Exception.Message)" "Red"
    Write-ColorOutput "Stack trace:" "Yellow"
    if ($_.ScriptStackTrace) {
        Write-ColorOutput $_.ScriptStackTrace "Red"
    }
    exit 1
}
