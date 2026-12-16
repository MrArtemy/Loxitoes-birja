@echo off
cd /d "%~dp0"
echo Open http://loxito.localhost:8000
echo Admin http://admin.loxito.localhost:8000
echo Admin password in backend\admin.key
if exist runtime\python.exe (
 runtime\python.exe -m uvicorn app:app --host 127.0.0.1 --port 8000
) else (
 py -m uvicorn app:app --app-dir backend --host 127.0.0.1 --port 8000
)
pause
