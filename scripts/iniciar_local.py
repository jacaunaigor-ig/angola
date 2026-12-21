#!/usr/bin/env python3
"""Arranque local de um comando: API (porta 8000) + sala (porta 5173) + browser.

    python scripts/iniciar_local.py          # Windows: py scripts\\iniciar_local.py

Verifica versões, cria .venv, instala só o necessário e diz com clareza o que falha.
Ctrl+C pára tudo. Sem PostgreSQL funciona o modo «consulta CNE».
"""

import os
import shutil
import socket
import subprocess
import sys
import time
import urllib.request
import venv
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
BACKEND = ROOT / "backend"
VENV = ROOT / ".venv"
WIN = os.name == "nt"


def falhar(msg: str) -> None:
    print(f"\n✗ {msg}\n", file=sys.stderr)
    sys.exit(1)


def porta_ocupada(porta: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        return s.connect_ex(("127.0.0.1", porta)) == 0


def verificar_portas() -> None:
    """Um servidor antigo na mesma porta faria o browser mostrar a versão velha sem aviso."""
    for porta, nome in ((8000, "API"), (5173, "sala")):
        if porta_ocupada(porta):
            ajuda = (
                f"  Windows:  netstat -ano | findstr :{porta}   e depois   taskkill /PID <número> /F\n"
                f"  Mac/Linux: lsof -i :{porta}   e depois   kill <PID>"
            )
            falhar(f"A porta {porta} ({nome}) já está em uso, provavelmente por uma versão antiga "
                   f"ainda a correr. Feche-a e volte a correr este script.\n{ajuda}\n"
                   "  Ou simplesmente feche todas as janelas de terminal onde arrancou a sala.")


def correr(cmd, **kw):
    print("  $", " ".join(map(str, cmd)))
    r = subprocess.run(cmd, **kw)
    if r.returncode != 0:
        falhar(f"Comando falhou (código {r.returncode}): {' '.join(map(str, cmd))}\n"
               "  Copie a mensagem acima e envie-a para diagnóstico.")


def main() -> None:
    print("1/4 A verificar ferramentas")
    if not (3, 11) <= sys.version_info[:2] <= (3, 13):
        falhar(f"Python {sys.version.split()[0]} não é suportado. Use 3.11, 3.12 ou 3.13 "
               "(as dependências ainda não têm pacotes prontos para versões mais novas).")
    npm = shutil.which("npm.cmd" if WIN else "npm")
    node = shutil.which("node")
    if not node or not npm:
        falhar("Node.js não encontrado. Instale a versão LTS em https://nodejs.org e abra um terminal novo.")
    versao_node = subprocess.run([node, "-v"], capture_output=True, text=True).stdout.strip()
    if int(versao_node.lstrip("v").split(".")[0]) < 20:
        falhar(f"Node {versao_node} é antigo. Instale o Node 20 ou superior.")
    print(f"  Python {sys.version.split()[0]} · Node {versao_node}")

    print("2/4 API: ambiente virtual e dependências")
    if not VENV.exists():
        venv.create(VENV, with_pip=True)
    py = VENV / ("Scripts/python.exe" if WIN else "bin/python")
    correr([py, "-m", "pip", "install", "--quiet", "--upgrade", "pip"])
    correr([py, "-m", "pip", "install", "--quiet", "-r", BACKEND / "requirements.txt"])

    print("3/4 Sala: dependências npm")
    correr([npm, "install", "--no-audit", "--no-fund"], cwd=WEB)

    print("4/4 A arrancar")
    verificar_portas()
    env = {**os.environ, "PYTHONPATH": f"{ROOT}{os.pathsep}{BACKEND}"}
    # Em local não há PostgreSQL: não esperar 5 s por ele (a sala funciona sem base de dados).
    env.setdefault("DATABASE_CONNECT_TIMEOUT", "1")
    api = subprocess.Popen([py, "-m", "uvicorn", "app.main:app", "--port", "8000"], cwd=BACKEND, env=env)
    sala = subprocess.Popen([npm, "run", "dev", "--", "--port", "5173", "--strictPort"], cwd=WEB)
    try:
        for _ in range(60):
            try:
                urllib.request.urlopen("http://127.0.0.1:8000/health/live", timeout=2)
                break
            except OSError:
                if api.poll() is not None:
                    falhar("A API terminou ao arrancar. Veja a mensagem acima.")
                time.sleep(1)
        else:
            falhar("A API não respondeu em 60 s.")
        time.sleep(3)
        print("\n✓ Pronto:  http://localhost:5173   (Continuar em consulta CNE)")
        print("           http://localhost:5173/mobile/   simulador móvel · tecla P = apresentação")
        webbrowser.open("http://localhost:5173")
        while api.poll() is None and sala.poll() is None:
            time.sleep(1)
    except KeyboardInterrupt:
        pass
    finally:
        for p in (api, sala):
            if p.poll() is None:
                p.terminate()


if __name__ == "__main__":
    main()
