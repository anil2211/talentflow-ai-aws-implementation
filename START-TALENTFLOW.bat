
@echo off
setlocal EnableExtensions EnableDelayedExpansion
title TalentFlow AI - Complete Local Launcher

cd /d "%~dp0"

echo.
echo ==========================================
echo       TALENTFLOW AI - LOCAL STARTUP
echo ==========================================
echo.

if not exist ".env" (
    echo ERROR: .env file is missing.
    pause
    exit /b 1
)

if not exist "docker-compose.yml" (
    echo ERROR: docker-compose.yml not found.
    pause
    exit /b 1
)

echo [1/4] Checking Docker Engine...

docker info >nul 2>&1

if errorlevel 1 (
    echo Starting Docker Desktop...

    if exist "C:\Program Files\Docker\Docker\Docker Desktop.exe" (
        start "" "C:\Program Files\Docker\Docker\Docker Desktop.exe"
    ) else (
        echo ERROR: Docker Desktop not found.
        pause
        exit /b 1
    )

    set /a attempts=0

    :WAIT_DOCKER
    timeout /t 5 /nobreak >nul
    docker info >nul 2>&1

    if not errorlevel 1 goto DOCKER_READY

    set /a attempts+=1

    if !attempts! GEQ 36 (
        echo ERROR: Docker Engine startup timeout.
        pause
        exit /b 1
    )

    goto WAIT_DOCKER
)

:DOCKER_READY
echo Docker Engine is ready.
echo.

echo [2/4] Starting TalentFlow containers...

docker compose up -d

if errorlevel 1 (
    echo ERROR: Docker Compose startup failed.
    docker compose ps
    pause
    exit /b 1
)

echo.
echo Containers started.
echo.

echo [3/4] Checking API and PostgreSQL...

set /a health_attempts=0

:WAIT_API
powershell -NoProfile -Command "try { $r = Invoke-RestMethod -Uri 'http://localhost:3002/health' -TimeoutSec 4; if ($r.status -eq 'ok' -and $r.database -eq 'connected') { exit 0 } else { exit 1 } } catch { exit 1 }"

if not errorlevel 1 goto API_READY

set /a health_attempts+=1

if !health_attempts! GEQ 30 (
    echo ERROR: API did not become healthy.
    docker compose ps
    echo.
    echo Recent logs:
    docker compose logs --tail 60
    pause
    exit /b 1
)

timeout /t 3 /nobreak >nul
goto WAIT_API

:API_READY
echo API and database are healthy.
echo.

echo [4/4] Checking frontend...

powershell -NoProfile -Command "try { $r = Invoke-WebRequest -Uri 'http://localhost:5173' -TimeoutSec 5; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }"

if errorlevel 1 (
    echo WARNING: Frontend is not responding yet.
    echo Check: docker compose logs --tail 60 web
) else (
    echo Frontend is responding.
)

echo.
echo ==========================================
echo       TALENTFLOW AI IS READY
echo ==========================================
echo.
echo Frontend : http://localhost:5173
echo API      : http://localhost:3002/health
echo.
echo Container status:
docker compose ps

echo.
echo Opening browser...
start "" "http://localhost:5173"

echo.
echo Startup completed.
echo Database volume has not been reset.
echo AWS resources have not been deployed.
echo.
pause
