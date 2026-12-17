@echo off
cd /d "%~dp0"
echo Open http://loxito.localhost:8020
echo Admin http://admin.loxito.localhost:8020
set LOXITO_DEMO=0
echo Node 24 required.
if exist runtime\python.exe (
 runtime\python.exe -m uvicorn app:app --app-dir backend --host 127.0.0.1 --port 8020
) else (
 py -m uvicorn app:app --app-dir backend --host 127.0.0.1 --port 8020
)
pause
