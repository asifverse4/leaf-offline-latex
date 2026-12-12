@echo off
setlocal
cd /d "%~dp0"
if not exist "runtime\node\node.exe" (
  echo The portable Node.js runtime is missing. Re-download and extract the full Leaf ZIP.
  pause
  exit /b 1
)
"runtime\node\node.exe" "launch.mjs"
if errorlevel 1 pause
