@echo off
REM Arranque local (Windows): API + sala. Duplo clique ou, no PowerShell: .\iniciar_local.bat
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 (
  py -3 scripts\iniciar_local.py
) else (
  python scripts\iniciar_local.py
)
if errorlevel 1 (
  echo.
  echo Falhou. Copie a mensagem acima e envie-a para diagnostico.
)
pause
