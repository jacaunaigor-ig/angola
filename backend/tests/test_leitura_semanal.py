from datetime import UTC, datetime, timedelta
from pathlib import Path

from app.leitura_semanal import contar_temas, extrair_itens, leitura_valida, montar_leitura, temas_do_texto

XML = b"""<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<item>
  <title>UNITA fala de emprego jovem em Luanda - Novo Jornal</title>
  <link>https://exemplo.ao/1</link>
  <pubDate>Fri, 09 Oct 2026 10:00:00 GMT</pubDate>
  <source>Novo Jornal</source>
</item>
<item>
  <title>Demolicoes e falta de agua no bairro</title>
  <link>https://exemplo.ao/2</link>
  <pubDate>Fri, 09 Oct 2026 11:00:00 GMT</pubDate>
</item>
</channel></rss>"""


def test_extrai_manchete_e_fonte():
    itens = extrair_itens(XML)
    assert itens[0]["fonte"] == "Novo Jornal"
    assert "emprego jovem" in itens[0]["titulo"]
    assert "EMPREGO" in itens[0]["temas"]
    assert itens[1]["fonte"] == "Imprensa"


def test_conta_temas_sem_inventar_zero():
    temas = {t["id"]: t["manchetes"] for t in contar_temas(extrair_itens(XML))}
    assert temas["EMPREGO"] == 1
    assert temas["AGUA"] == 1
    assert temas["CASA"] == 1
    assert "LUZ" not in temas


def test_leitura_renova_varias_vezes_por_dia():
    agora = datetime(2026, 10, 9, 12, tzinfo=UTC)
    assert leitura_valida((agora - timedelta(hours=5)).isoformat(), agora)
    assert not leitura_valida((agora - timedelta(hours=7)).isoformat(), agora)


def test_termo_curto_nao_apanha_palavra_maior():
    assert "FUNDO" not in temas_do_texto("O mar está profundo ao largo de Luanda")
    assert "FUNDO" in temas_do_texto("Receitas do petróleo e do fundo soberano")
    assert "PACTO" not in temas_do_texto("Candidato visita uma escola em Luanda")
    assert "PACTO" in temas_do_texto("Congresso discute pacto de alternância")
    assert "LUZ" not in temas_do_texto("Luanda recebe a selecção")


def test_leitura_nao_entra_no_motor_eleitoral():
    raiz = Path(__file__).resolve().parents[2] / "war_room"
    texto = "\n".join(caminho.read_text(encoding="utf-8") for caminho in raiz.glob("*.py"))
    assert "leitura_semanal" not in texto
    assert "manchetes" not in texto


def test_montar_leitura_marca_proveniencia_e_nao_inventa_sem_rede(tmp_path, monkeypatch):
    from app import leitura_semanal as modulo

    monkeypatch.setattr(modulo, "CACHE", tmp_path / "leitura_semanal.json")

    def falha():
        raise OSError("sem rede")

    try:
        montar_leitura(descarregar=falha)
    except RuntimeError as exc:
        assert "Sem leitura guardada" in str(exc)
    else:
        raise AssertionError("sem cache e sem rede devia falhar")


XML_B = b"""<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<item>
  <title>MPLA e UNITA debatem agua em Luanda - Club-K</title>
  <link>https://exemplo.ao/3</link>
  <pubDate>Fri, 09 Oct 2026 08:00:00 GMT</pubDate>
</item>
<item>
  <title>UNITA fala de emprego jovem em Luanda - Novo Jornal</title>
  <link>https://exemplo.ao/1b</link>
  <pubDate>Fri, 09 Oct 2026 10:00:00 GMT</pubDate>
</item>
<item>
  <title>PRS critica o pacto</title>
  <link>https://exemplo.ao/4</link>
  <pubDate>Mon, 28 Sep 2026 08:00:00 GMT</pubDate>
</item>
</channel></rss>"""


def test_juntar_deduplica_e_ordena_do_mais_recente():
    from app.leitura_semanal import juntar_itens

    itens = juntar_itens([XML, XML_B])
    titulos = [i["titulo"] for i in itens]
    assert len([t for t in titulos if t.startswith("UNITA fala de emprego")]) == 1
    assert itens[0]["ts"] >= itens[-1]["ts"]


def test_janelas_24h_e_7d_e_partidos():
    from app.leitura_semanal import janelas, juntar_itens

    agora = datetime(2026, 10, 9, 12, tzinfo=UTC)
    r = janelas(juntar_itens([XML, XML_B]), agora)
    assert r["manchetes_24h"] == 3
    assert r["manchetes_7d"] == 3  # a do dia 28 fica fora da semana
    por = {p["sigla"]: p for p in r["partidos"]}
    assert por["MPLA"]["hoje"] == 1
    assert por["UNITA"]["hoje"] == 2
    assert por["PRS"]["hoje"] == 0 and por["PRS"]["semana"] == 0


def test_historico_guarda_um_ponto_por_dia(tmp_path, monkeypatch):
    from app import leitura_semanal as modulo

    monkeypatch.setattr(modulo, "HISTORICO", tmp_path / "h.json")
    agora = datetime(2026, 10, 9, 12, tzinfo=UTC)
    resumo = modulo.janelas(modulo.juntar_itens([XML, XML_B]), agora)
    modulo.registar_dia(resumo, agora)
    serie = modulo.registar_dia(resumo, agora + timedelta(hours=3))
    assert len(serie) == 1
    outro = modulo.registar_dia(resumo, agora + timedelta(days=1))
    assert [p["data"] for p in outro] == ["2026-10-09", "2026-10-10"]


def test_leitura_rapida_nao_bloqueia_e_explica_falha_de_rede(tmp_path, monkeypatch):
    from app import leitura_semanal as modulo

    monkeypatch.setattr(modulo, "CACHE", tmp_path / "c.json")
    monkeypatch.setattr(modulo, "HISTORICO", tmp_path / "h.json")
    modulo._estado.update({"a_correr": False, "erro": ""})
    chamadas = []

    def sem_rede(*a, **k):
        chamadas.append(1)
        raise RuntimeError("sem rede")

    monkeypatch.setattr(modulo, "montar_leitura", sem_rede)
    # o refresco corre em segundo plano: aqui corre-se no mesmo fio para o teste ser determinista
    monkeypatch.setattr(modulo, "_disparar_refresco", lambda: modulo._refrescar_em_fundo())
    r = modulo.leitura_rapida()
    assert chamadas, "devia ter tentado renovar"
    assert r["sem_leitura"] is True
    assert "Google Notícias" in r["aviso"]
    assert r["a_actualizar"] is False


def test_leitura_rapida_devolve_cache_fresca_sem_renovar(tmp_path, monkeypatch):
    from app import leitura_semanal as modulo

    monkeypatch.setattr(modulo, "CACHE", tmp_path / "c.json")
    agora = datetime.now(UTC)
    modulo._gravar_cache({"gerada_em": agora.isoformat(), "manchetes": [], "resumo": {}})
    monkeypatch.setattr(modulo, "_disparar_refresco", lambda: (_ for _ in ()).throw(AssertionError("não devia renovar")))
    r = modulo.leitura_rapida()
    assert r["em_cache"] is True and r["a_actualizar"] is False
