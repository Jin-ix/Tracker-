@echo off
echo ===================================================
echo Starting Mechanical Parts Tracking System
echo Connected to Live Supabase PostgreSQL
echo ===================================================

echo [1/2] Starting Backend API Server (Port 8001)...
start "Tracker Backend (FastAPI)" cmd /k "cd /d %~dp0backend && python -m uvicorn app.main:app --host 127.0.0.1 --port 8001 --reload"

echo [2/2] Starting Frontend Web App (Port 5173)...
start "Tracker Frontend (Vite)" cmd /k "cd /d %~dp0frontend && npm run dev"

echo.
echo Both services are running in new windows:
echo   Frontend Application: http://localhost:5173
echo   Backend API Server:   http://127.0.0.1:8001
echo   Interactive Swagger:  http://127.0.0.1:8001/docs
echo.
pause
