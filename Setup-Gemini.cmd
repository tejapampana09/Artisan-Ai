@echo off
setlocal
cd /d "%~dp0"
if exist ".venv\Scripts\python.exe" (
  ".venv\Scripts\python.exe" -I -B setup_gemini.py
) else (
  where py.exe >nul 2>&1
  if errorlevel 1 (
    python -I -B setup_gemini.py
  ) else (
    py -3 -I -B setup_gemini.py
  )
)
set "result=%errorlevel%"
if not "%result%"=="0" echo If Python was not found, install Python 3.12 and run this again.
pause
exit /b %result%
