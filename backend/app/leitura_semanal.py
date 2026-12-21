"""Leitura pública semanal: manchetes abertas e canais conhecidos. Não é sondagem."""

from __future__ import annotations

import html
import json
import re
import threading
import unicodedata
import urllib.request
import xml.etree.ElementTree as ET
from datetime import UTC, datetime, timedelta
from email.utils import parsedate_to_datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / "data" / "cache" / "leitura_semanal.json"
HISTORICO = ROOT / "data" / "cache" / "leitura_historico.json"
HORAS_VALIDADE = 6  # a leitura renova-se várias vezes por dia; o histórico guarda um ponto por dia
DIAS = HORAS_VALIDADE / 24
DIAS_HISTORICO = 90
LIMITE = 60
_BASE = "https://news.google.com/rss/search?q={q}&hl=pt-PT&gl=AO&ceid=PT:pt"
FEEDS = (
    # Pesquisas públicas; cada uma cobre um ângulo. Os resultados juntam-se e deduplicam-se.
    _BASE.format(q="Angola+(MPLA+OR+UNITA+OR+elei%C3%A7%C3%B5es+OR+Louren%C3%A7o+OR+congresso)+when:7d"),
    _BASE.format(q="MPLA+Angola+when:7d"),
    _BASE.format(q="UNITA+Angola+when:7d"),
    _BASE.format(q="Angola+(CASA-CE+OR+PRS+OR+FNLA+OR+%22Partido+Humanista%22+OR+APN)+when:7d"),
    _BASE.format(q="Angola+(TikTok+OR+Facebook+OR+WhatsApp+OR+%22redes+sociais%22)+pol%C3%ADtica+when:7d"),
)
FEED = FEEDS[0]
FUSO_LUANDA = timedelta(hours=1)  # UTC+1, sem horário de verão

PARTIDOS_LEITURA = (
    ("MPLA", ("mpla",)),
    ("UNITA", ("unita",)),
    ("CASA-CE", ("casa-ce", "casa ce")),
    ("PRS", ("prs",)),
    ("FNLA", ("fnla",)),
    ("PHA", ("partido humanista", "pha")),
    ("APN", ("apn", "alianca patriotica")),
)

CANAIS = [
    {"nome": "Jornal de Angola", "lado": "Estado", "meio": "Diário", "url": "https://www.jornaldeangola.ao"},
    {"nome": "ANGOP", "lado": "Estado", "meio": "Agência", "url": "https://www.angop.ao"},
    {"nome": "TPA", "lado": "Estado", "meio": "Televisão", "url": "https://www.tpa.ao"},
    {"nome": "RNA", "lado": "Estado", "meio": "Rádio", "url": "https://www.rna.ao"},
    {"nome": "Novo Jornal", "lado": "Privado", "meio": "Jornal", "url": "https://www.novojornal.co.ao"},
    {"nome": "O País", "lado": "Privado", "meio": "Jornal", "url": "https://www.opais.ao"},
    {"nome": "Expansão", "lado": "Economia", "meio": "Semanário", "url": "https://expansao.co.ao"},
    {"nome": "Club-K", "lado": "Independente", "meio": "Portal", "url": "https://www.club-k.net"},
    {"nome": "Angola 24 Horas", "lado": "Independente", "meio": "Portal", "url": "https://angola24horas.com"},
    {"nome": "Folha 8", "lado": "Independente", "meio": "Jornal", "url": "https://jornalf8.net"},
    {"nome": "DW", "lado": "Internacional", "meio": "Rádio e site", "url": "https://www.dw.com/pt-002/angola"},
    {"nome": "RFI", "lado": "Internacional", "meio": "Rádio", "url": "https://www.rfi.fr/pt/"},
    {"nome": "Facebook", "lado": "Rede", "meio": "5,5 milhões de identidades no fim de 2025", "url": "https://www.facebook.com"},
    {"nome": "TikTok", "lado": "Rede", "meio": "3,95 milhões de adultos; o que mais cresce", "url": "https://www.tiktok.com"},
    {"nome": "WhatsApp", "lado": "Rede", "meio": "Grupos e notas de voz; quase invisível nas contagens", "url": "https://www.whatsapp.com"},
    {"nome": "YouTube", "lado": "Rede", "meio": "Vídeo longo; o maior tráfego web citado em rankings de 2026", "url": "https://www.youtube.com"},
]

TEMAS = (
    ("EMPREGO", "Emprego jovem", ("emprego", "desemprego", "jovem", "juventude")),
    ("AGUA", "Água", ("agua",)),
    ("LUZ", "Luz", ("luz", "luzes", "energia", "electricidade")),
    ("FUNDO", "Petróleo e fundo", ("petroleo", "fundo", "gas", "mineral")),
    ("PACTO", "Pacto e congresso", ("pacto", "alternancia", "congresso")),
    ("CASA", "Casa e bairro", ("habitacao", "demol", "bairro", "musseque")),
    ("SEGURANCA", "Segurança", ("seguranca", "policia", "atentado")),
)


def _sem_acento(texto: str) -> str:
    base = unicodedata.normalize("NFD", texto or "")
    return "".join(c for c in base if unicodedata.category(c) != "Mn").lower()


def extrair_itens(xml_bytes: bytes, limite: int = LIMITE) -> list[dict]:
    raiz = ET.fromstring(xml_bytes)
    itens = []
    for no in raiz.findall("./channel/item"):
        titulo = html.unescape(no.findtext("title") or "").strip()
        if not titulo:
            continue
        fonte = ""
        origem = no.find("source")
        if origem is not None and origem.text:
            fonte = html.unescape(origem.text).strip()
        if not fonte and " - " in titulo:
            titulo, fonte = titulo.rsplit(" - ", 1)
            titulo, fonte = titulo.strip(), fonte.strip()
        if fonte and titulo.endswith(f" - {fonte}"):
            titulo = titulo[: -(len(fonte) + 3)].strip()
        plano = _sem_acento(f"{titulo} {fonte}")
        if any(ruido in plano for ruido in ("olimp", "futebol", "jogo da juventude")):
            continue
        itens.append({
            "titulo": titulo,
            "fonte": fonte or "Imprensa",
            "ligacao": (no.findtext("link") or "").strip(),
            "quando": (no.findtext("pubDate") or "").strip(),
            "ts": _iso(no.findtext("pubDate")),
            "temas": temas_do_texto(f"{titulo} {fonte}"),
            "partidos": partidos_do_texto(f"{titulo} {fonte}"),
        })
        if len(itens) >= limite:
            break
    return itens


def _iso(texto: str | None) -> str | None:
    try:
        momento = parsedate_to_datetime((texto or "").strip())
    except (TypeError, ValueError):
        return None
    if momento.tzinfo is None:
        momento = momento.replace(tzinfo=UTC)
    return momento.astimezone(UTC).isoformat()


def partidos_do_texto(texto: str) -> list[str]:
    plano = _sem_acento(texto)
    return [sigla for sigla, chaves in PARTIDOS_LEITURA if any(_tem_termo(plano, chave) for chave in chaves)]


def _tem_termo(plano: str, chave: str) -> bool:
    termo = _sem_acento(chave).strip()
    if not termo:
        return False
    if " " in termo:
        return termo in plano
    return re.search(rf"(?<!\w){re.escape(termo)}(?!\w)", plano) is not None


def temas_do_texto(texto: str) -> list[str]:
    plano = _sem_acento(texto)
    return [codigo for codigo, _nome, chaves in TEMAS if any(_tem_termo(plano, chave) for chave in chaves)]


def contar_temas(itens: list[dict]) -> list[dict]:
    contagem = []
    for codigo, nome, _chaves in TEMAS:
        n = sum(1 for item in itens if codigo in (item.get("temas") or temas_do_texto(item.get("titulo", ""))))
        if n:
            contagem.append({"id": codigo, "nome": nome, "manchetes": n})
    contagem.sort(key=lambda t: t["manchetes"], reverse=True)
    return contagem


def leitura_valida(gerada_em: str, agora: datetime | None = None, dias: int = DIAS) -> bool:
    try:
        momento = datetime.fromisoformat(gerada_em)
    except ValueError:
        return False
    if momento.tzinfo is None:
        momento = momento.replace(tzinfo=UTC)
    agora = agora or datetime.now(UTC)
    return agora - momento < timedelta(days=dias)


def _ler_cache() -> dict | None:
    if not CACHE.exists():
        return None
    try:
        return json.loads(CACHE.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None


def _gravar_cache(payload: dict) -> None:
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    CACHE.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


def juntar_itens(blocos: list[bytes], limite: int = LIMITE) -> list[dict]:
    """Extrai vários feeds, remove repetidos (título normalizado) e ordena do mais recente para o mais antigo."""
    vistos: set[str] = set()
    todos: list[dict] = []
    for bloco in blocos:
        for item in extrair_itens(bloco, limite=limite):
            chave = _sem_acento(item["titulo"])[:90]
            if chave in vistos:
                continue
            vistos.add(chave)
            todos.append(item)
    todos.sort(key=lambda i: i.get("ts") or "", reverse=True)
    return todos[:limite]


def _no_intervalo(item: dict, desde: datetime) -> bool:
    ts = item.get("ts")
    if not ts:
        return False
    try:
        return datetime.fromisoformat(ts) >= desde
    except ValueError:
        return False


def janelas(itens: list[dict], agora: datetime) -> dict:
    """Últimas 24 h e últimos 7 dias, contados sobre as manchetes recolhidas (não sobre o país)."""
    h24 = [i for i in itens if _no_intervalo(i, agora - timedelta(hours=24))]
    d7 = [i for i in itens if _no_intervalo(i, agora - timedelta(days=7))]
    partidos = []
    for sigla, _chaves in PARTIDOS_LEITURA:
        partidos.append({
            "sigla": sigla,
            "hoje": sum(1 for i in h24 if sigla in (i.get("partidos") or [])),
            "semana": sum(1 for i in d7 if sigla in (i.get("partidos") or [])),
        })
    return {
        "manchetes_24h": len(h24),
        "manchetes_7d": len(d7),
        "temas_24h": contar_temas(h24),
        "temas_7d": contar_temas(d7),
        "partidos": partidos,
    }


def _ler_historico() -> dict:
    try:
        return json.loads(HISTORICO.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}


def registar_dia(resumo: dict, agora: datetime) -> list[dict]:
    """Um ponto por dia (data de Luanda), regravado a cada leitura nova. Devolve a série ordenada."""
    dia = (agora + FUSO_LUANDA).date().isoformat()
    historico = _ler_historico()
    historico[dia] = {
        "data": dia,
        "manchetes_24h": resumo["manchetes_24h"],
        "temas": {t["id"]: t["manchetes"] for t in resumo["temas_24h"]},
        "partidos": {p["sigla"]: p["hoje"] for p in resumo["partidos"]},
        "actualizado_em": agora.isoformat(),
    }
    corte = ((agora + FUSO_LUANDA) - timedelta(days=DIAS_HISTORICO)).date().isoformat()
    historico = {k: v for k, v in historico.items() if k >= corte}
    try:
        HISTORICO.parent.mkdir(parents=True, exist_ok=True)
        HISTORICO.write_text(json.dumps(historico, ensure_ascii=False, indent=2), encoding="utf-8")
    except OSError:
        pass
    return [historico[k] for k in sorted(historico)]


def _descarregar(url: str = FEED) -> bytes:
    pedido = urllib.request.Request(url, headers={"User-Agent": "GPS-Eleitoral-Angola/leitura-diaria"})
    with urllib.request.urlopen(pedido, timeout=8) as resposta:
        return resposta.read()


def _descarregar_todos() -> list[bytes]:
    """Os cinco feeds em paralelo: no pior caso demora um tempo limite (8 s), não cinco."""
    from concurrent.futures import ThreadPoolExecutor

    def um(url: str):
        try:
            return _descarregar(url), None
        except Exception as exc:  # um feed a falhar não derruba os outros
            return None, exc

    with ThreadPoolExecutor(max_workers=len(FEEDS)) as pool:
        resultados = list(pool.map(um, FEEDS))
    blocos = [b for b, _ in resultados if b]
    if not blocos:
        erros = [e for _, e in resultados if e]
        raise erros[0] if erros else RuntimeError("Sem feeds.")
    return blocos


def _marcar_temas(payload: dict) -> dict:
    for item in payload.get("manchetes") or []:
        if not item.get("temas"):
            item["temas"] = temas_do_texto(f"{item.get('titulo', '')} {item.get('fonte', '')}")
        if "partidos" not in item:
            item["partidos"] = partidos_do_texto(f"{item.get('titulo', '')} {item.get('fonte', '')}")
    return payload


def montar_leitura(forcar: bool = False, descarregar=_descarregar_todos) -> dict:
    cache = _ler_cache()
    if cache and not forcar and leitura_valida(cache.get("gerada_em", "")):
        cache["em_cache"] = True
        return _marcar_temas(cache)

    try:
        bruto = descarregar()
        itens = juntar_itens(bruto if isinstance(bruto, list) else [bruto])
    except Exception as exc:
        if cache:
            cache["em_cache"] = True
            cache["aviso"] = "A rede falhou. Esta é a última leitura guardada."
            return _marcar_temas(cache)
        raise RuntimeError("Sem leitura guardada e sem rede.") from exc

    agora = datetime.now(UTC)
    resumo = janelas(itens, agora)
    serie = registar_dia(resumo, agora)
    payload = {
        "sucesso": True,
        "gerada_em": agora.isoformat(),
        "proxima_em": (agora + timedelta(days=DIAS)).isoformat(),
        "dias": DIAS,
        "actualiza_cada_horas": HORAS_VALIDADE,
        "resumo": resumo,
        "historico": serie,
        "em_cache": False,
        "proveniencia": "MANCHETES_PUBLICAS",
        "nota": (
            "Contagem de palavras nas manchetes públicas das últimas 24 horas e 7 dias, renovada várias vezes por dia. "
            "Não é sondagem e não lê contas privadas."
        ),
        "fonte_feed": "Google Notícias, cinco pesquisas públicas (geral, MPLA, UNITA, restantes partidos, redes sociais)",
        "estudo_audiencia": (
            "Em maio de 2026, um estudo de escuta da LVBA apontou Lil Pasta News, "
            "Club-K e Angola 24 Horas entre os mais lidos. Não é um recenseamento."
        ),
        "redes": (
            "DataReportal, fim de 2025: 17,6 milhões de internautas (44,8%). "
            "Facebook 5,5 milhões. TikTok 3,95 milhões de adultos. "
            "Mais de metade do país continua offline."
        ),
        "canais": CANAIS,
        "temas": contar_temas(itens),
        "manchetes": itens,
    }
    _gravar_cache(payload)
    return _marcar_temas(payload)


def texto_limpo(valor: str) -> str:
    return re.sub(r"\s+", " ", valor or "").strip()


# --- Leitura sem bloquear o pedido -------------------------------------------------
_TRAVA = threading.Lock()
_estado = {"a_correr": False, "erro": ""}


def _refrescar_em_fundo() -> None:
    try:
        montar_leitura(forcar=True)
        _estado["erro"] = ""
    except Exception as exc:
        _estado["erro"] = f"{type(exc).__name__}: {exc}"[:200]
    finally:
        _estado["a_correr"] = False


def _disparar_refresco() -> None:
    with _TRAVA:
        if _estado["a_correr"]:
            return
        _estado["a_correr"] = True
    threading.Thread(target=_refrescar_em_fundo, daemon=True).start()


def leitura_rapida(forcar: bool = False) -> dict:
    """Responde logo. Com leitura guardada devolve-a; renova em segundo plano quando passou o prazo.
    Sem nada guardado devolve um estado «em preparação» (a página consulta de novo) ou o erro da rede."""
    cache = _ler_cache()
    fresca = bool(cache) and leitura_valida(cache.get("gerada_em", ""))
    if cache and fresca and not forcar:
        cache["em_cache"] = True
        cache["a_actualizar"] = False
        return _marcar_temas(cache)
    _disparar_refresco()
    if cache:
        cache["em_cache"] = True
        cache["a_actualizar"] = True
        return _marcar_temas(cache)
    erro = _estado["erro"]
    return {
        "sucesso": True,
        "sem_leitura": True,
        "a_actualizar": _estado["a_correr"],
        "erro_rede": erro,
        "aviso": (
            "Este servidor não conseguiu aceder ao Google Notícias. Verifique a ligação à internet do computador ou do servidor."
            if erro and not _estado["a_correr"]
            else "A preparar a primeira leitura. Volta a aparecer em alguns segundos."
        ),
    }
