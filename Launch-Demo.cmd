@echo off
setlocal
cd /d "%~dp0"
if not exist "frontend\dist\index.html" (
  echo Building the web app for the first time. This requires Node.js and npm.
  call npm --prefix frontend ci || goto fail
  call npm --prefix frontend run build || goto fail
)
if not exist ".venv\Scripts\python.exe" (
  py -3.12 -m venv .venv || python -m venv .venv || goto fail
)
".venv\Scripts\python.exe" -m pip install -r requirements.txt || goto fail
".venv\Scripts\python.exe" start_demo.py || goto fail
exit /b 0
:fail
echo Demo could not start. Check the messages above and see docs\setup.md.
pause
exit /b 1
