
@echo off
title TalentFlow AI - Stop Project

cd /d "%~dp0"

echo.
echo Stopping TalentFlow AI containers...
echo Database volume will be preserved.
echo.

docker compose stop

if errorlevel 1 (
    echo ERROR: Could not stop containers.
    pause
    exit /b 1
)

echo.
echo TalentFlow AI stopped successfully.
echo Your database data is preserved.
echo.
pause
