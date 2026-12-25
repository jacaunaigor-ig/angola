"""Integração contra o esquema de database/*.sql, com um papel sem superuser.

O conftest usa tabelas simplificadas e liga-se como superuser, que ignora o RLS: por isso
não via colunas em falta nem consultas sem campanha definida. Aqui corre o que vai para produção.
"""

import hashlib
import uuid
from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

import psycopg
import pytest
from app.main import create_app
from app.security import create_access_token
from app.settings import Settings
from fastapi.testclient import TestClient

from war_room.assinatura_eleitoral import (
    assinar_mensagem_ed25519,
    gerar_par_chaves_ed25519,
    montar_digest_canonico_ata,
)

SQL = sorted((Path(__file__).resolve().parents[2] / "database").glob("[0-9][0-9]_*.sql"))
CAMPANHA = "a0000000-0000-0000-0000-000000000001"
OUTRA = "a0000000-0000-0000-0000-0000000000ff"
ATIVISTA = "b0000000-0000-0000-0000-000000000001"
LOCAL = "c0000000-0000-0000-0000-000000000001"
PONTO = {"longitude": 13.2667, "latitude": -8.9167}
BASE, PAPEL = "angola_esquema_real_test", "app_rls_test"


@pytest.fixture(scope="module")
def cliente(test_database_url):
    partes = urlsplit(test_database_url)
    url = urlunsplit(partes._replace(path=f"/{BASE}"))
    with psycopg.connect(test_database_url, autocommit=True) as c:
        c.execute(f"DROP DATABASE IF EXISTS {BASE} WITH (FORCE)")
        c.execute(f"CREATE DATABASE {BASE}")
        c.execute(f"DO $$ BEGIN CREATE ROLE {PAPEL} NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$")
    with psycopg.connect(url, autocommit=True) as c:
        for ficheiro in SQL:
            c.execute(ficheiro.read_text(encoding="utf-8"))
        c.execute(f"GRANT USAGE ON SCHEMA public TO {PAPEL}")
        c.execute(f"GRANT ALL ON ALL TABLES IN SCHEMA public TO {PAPEL}")
        c.execute(f"GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO {PAPEL}")
    settings = Settings(
        app_env="test",
        database_url=f"{url}?options=-c%20role%3D{PAPEL}",
        jwt_secret_key="a-long-test-secret-key-that-is-at-least-32-chars",
        rate_limit_enabled=False,
    )
    with TestClient(create_app(settings), raise_server_exceptions=False) as cli:
        cli.settings = settings
        yield cli
    with psycopg.connect(test_database_url, autocommit=True) as c:
        c.execute(f"DROP DATABASE IF EXISTS {BASE} WITH (FORCE)")


def cabecalho(cliente, perfil, campanha=CAMPANHA):
    utilizador = {
        "id": uuid.uuid4(), "email": "t@example.test", "campanha_id": campanha,
        "ativista_id": ATIVISTA, "perfil": perfil,
    }
    return {"Authorization": f"Bearer {create_access_token(utilizador, cliente.settings)}"}


def visita(**extra):
    return {
        "id": str(uuid.uuid4()), "ativista_id": ATIVISTA, "localizacao": PONTO, "sentimento": "POSITIVO",
        "dores_prioritarias": ["AGUA"], "registado_em": datetime.now(UTC).isoformat(), **extra,
    }


def ata(mesa, **extra):
    votos = {"votos_favoraveis": 10, "votos_oponentes": 8, "votos_nulos": 1, "votos_brancos": 1, "total_votantes": 20}
    return {
        "id": str(uuid.uuid4()), "local_voto_id": LOCAL, "mesa_numero": mesa, **votos,
        "foto_hash_sha256": hashlib.sha256(b"foto").hexdigest(),
        "localizacao_envio": PONTO, "registado_em": "2026-12-24T12:00:00.123Z", **extra,
    }


def enviar_ata(cliente, corpo):
    return cliente.post("/api/dia-d/submeter-ata", json=corpo, headers=cabecalho(cliente, "BRIGADISTA"))


def test_visita_entra_e_aparece_nos_resumos_sem_contagem_dupla(cliente):
    def total():
        r = cliente.get("/api/war-room/resumo-nacional", headers=cabecalho(cliente, "ANALISTA"))
        return r.json()["painel_nacional"]["total_visitas"]

    antes = total()
    lote = {"campanha_id": CAMPANHA, "visitas": [visita(), visita()]}
    r = cliente.post("/api/sincronizar-visitas", json=lote, headers=cabecalho(cliente, "BRIGADISTA"))
    assert r.status_code == 200, r.text
    assert total() == antes + 2
    lista = cliente.get("/api/visitas", params={"campanha_id": CAMPANHA}, headers=cabecalho(cliente, "ANALISTA"))
    municipio = cliente.get("/api/municipios/Talatona/resumo", headers=cabecalho(cliente, "COORDENADOR"))
    # Há várias assembleias a menos de 3 km: cada visita conta uma vez.
    assert 2 <= municipio.json()["inteligencia_campo"]["total_visitas"] <= lista.json()["total"]


def test_outra_campanha_nao_invalida_visitas(cliente):
    v = visita()
    cliente.post(
        "/api/sincronizar-visitas", json={"campanha_id": CAMPANHA, "visitas": [v]},
        headers=cabecalho(cliente, "BRIGADISTA"),
    )
    corpo = {"uuids": [v["id"]]}
    r = cliente.post("/api/visitas/invalidar-lote", json=corpo, headers=cabecalho(cliente, "ADMIN", OUTRA))
    assert r.json()["total_invalidados"] == 0
    r = cliente.post("/api/visitas/invalidar-lote", json=corpo, headers=cabecalho(cliente, "ADMIN"))
    assert r.json()["total_invalidados"] == 1
    r = cliente.post("/api/visitas/invalidar-lote", json={"uuids": ["x"]}, headers=cabecalho(cliente, "ADMIN"))
    assert r.status_code == 422


def test_ata_assinada_pelo_telemovel_e_reenvio(cliente):
    privada, publica = gerar_par_chaves_ed25519()
    corpo = ata(1)
    campos = {k: v for k, v in corpo.items() if k not in {"id", "localizacao_envio"}}
    assinatura = assinar_mensagem_ed25519(privada, montar_digest_canonico_ata(**campos, **PONTO))
    corpo |= {"assinatura_digital_ed25519": assinatura, "chave_publica_delegado_ed25519": publica}
    r = enviar_ata(cliente, corpo)
    assert r.status_code == 200, r.text
    assert r.json()["ata"]["assinatura_digital_verificada"] is True
    assert r.json()["ata"]["status"] == "PENDENTE"

    repetida = enviar_ata(cliente, corpo)
    assert repetida.status_code == 200 and repetida.json()["duplicada"] is True

    sem_assinatura = {k: v for k, v in corpo.items() if "ed25519" not in k}
    assert enviar_ata(cliente, sem_assinatura | {"votos_favoraveis": 11}).status_code == 409
    assert enviar_ata(cliente, corpo | {"id": str(uuid.uuid4()), "votos_favoraveis": 99}).status_code == 400

    r = cliente.get("/api/dia-d/apuramento-paralelo", headers=cabecalho(cliente, "ANALISTA"))
    assert r.json()["cobertura_apuracao"]["mesas_recebidas"] >= 1


def test_ata_com_numeros_impossiveis_vai_para_revisao(cliente):
    assert enviar_ata(cliente, ata(2, total_votantes=5)).json()["ata"]["status"] == "SUSPEITA"
    assert enviar_ata(cliente, ata(3, total_votantes=999_999)).json()["ata"]["status"] == "SUSPEITA"
    assert enviar_ata(cliente, ata(1, local_voto_id=str(uuid.uuid4()))).status_code == 422


def test_sem_base_de_dados_responde_503():
    settings = Settings(
        app_env="test", database_url="postgresql://x:x@127.0.0.1:1/x", database_connect_timeout=1,
        jwt_secret_key="a-long-test-secret-key-that-is-at-least-32-chars", rate_limit_enabled=False,
    )
    with TestClient(create_app(settings), raise_server_exceptions=False) as cli:
        r = cli.get("/api/locais-proximos", params={"longitude": 13, "latitude": -8})
        assert r.status_code == 503
