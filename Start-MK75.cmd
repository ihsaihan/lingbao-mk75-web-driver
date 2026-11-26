@echo off
cd /d "%~dp0"
if not exist "dist\index.html" (
  echo Build the app first with npm ci and npm run build.
  exit /b 1
)
if not exist "node_modules\.bin\vite.cmd" (
  echo Install dependencies first with npm ci.
  exit /b 1
)
echo Open http://127.0.0.1:4173 in Chrome or Edge.
call npm run preview
