@echo off
setlocal EnableExtensions
title Portsim Launcher
pushd "%~dp0.."

echo Portsim launcher
echo ----------------

where docker >nul 2>&1
if errorlevel 1 goto nodocker

docker compose version >nul 2>&1
if errorlevel 1 goto nocompose

docker info >nul 2>&1
if not errorlevel 1 goto dockerok

if exist "%ProgramFiles%\Docker\Docker\Docker Desktop.exe" (
  echo Docker is not running yet. Starting Docker Desktop...
  start "" "%ProgramFiles%\Docker\Docker\Docker Desktop.exe"
) else (
  echo Docker Desktop was not found at the default location.
)
echo Waiting for Docker to become ready...
set /a DOCKER_WAIT=0
:dockerwait
timeout /t 2 /nobreak >nul
docker info >nul 2>&1
if not errorlevel 1 goto dockerok
set /a DOCKER_WAIT+=2
if %DOCKER_WAIT% GEQ 120 goto dockertimeout
goto dockerwait

:dockerok
echo Docker is ready.
set "NEED_BUILD="
if /I "%~1"=="--rebuild" set "NEED_BUILD=1"
if /I "%PORTSIM_REBUILD%"=="1" set "NEED_BUILD=1"
docker image inspect portsim-api >nul 2>&1
if errorlevel 1 set "NEED_BUILD=1"
docker image inspect portsim-web >nul 2>&1
if errorlevel 1 set "NEED_BUILD=1"

if defined NEED_BUILD (
  echo Building Portsim images ^(the first start can take a few minutes^)...
  docker compose up -d --build
) else (
  echo Starting Portsim with the existing local images...
  docker compose up -d
)
if errorlevel 1 goto composefailed

if not defined WEB_PORT (
  set "WEB_PORT=3000"
  if exist ".env" (
    for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
      if /I "%%A"=="WEB_PORT" set "WEB_PORT=%%B"
    )
  )
)
set "URL=http://localhost:%WEB_PORT%"

echo Waiting for %URL% ...
where curl >nul 2>&1
if errorlevel 1 goto readyfallback
set /a WEB_WAIT=0
:webloop
curl -fsS -o NUL "%URL%" >nul 2>&1
if not errorlevel 1 goto webready
set /a WEB_WAIT+=1
if %WEB_WAIT% GEQ 180 goto webtimeout
timeout /t 1 /nobreak >nul
goto webloop

:readyfallback
timeout /t 5 /nobreak >nul
goto webready

:webtimeout
docker compose ps
echo.
echo ERROR: Portsim did not become ready within 3 minutes. Run "docker compose logs" in this folder for details.
pause
popd
exit /b 1

:webready
echo Portsim is ready: %URL%
start "" "%URL%"
echo.
echo You can close this window. To stop Portsim later, run "docker compose down" in this folder ^(your data is kept^).
timeout /t 4 /nobreak >nul
popd
exit /b 0

:nodocker
echo ERROR: Docker is not installed or not on PATH. Install Docker Desktop for Windows from https://www.docker.com/products/docker-desktop/ and try again.
pause
popd
exit /b 1

:nocompose
echo ERROR: Docker Compose is not available. Open Docker Desktop once and try again.
pause
popd
exit /b 1

:dockertimeout
echo ERROR: Docker did not become ready within 2 minutes. Open Docker Desktop, wait until it says Running, then try again.
pause
popd
exit /b 1

:composefailed
echo ERROR: Could not build or start Portsim. Run "docker compose logs" in this folder for details.
pause
popd
exit /b 1
