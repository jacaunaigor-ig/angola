"""Panorama das eleições passadas e cenários para 2027.

Só usa a série nacional OFICIAL da CNE (2012, 2017, 2022). Não há votos por partido
por província, pelo que os assentos são uma conversão nacional por Hondt (220 lugares):
uma aproximação, não o resultado real (que mistura círculo nacional de 130 e círculos
provinciais de 90). O desvio dessa aproximação é medido em 2017 e 2022 e devolvido.
"""
from __future__ import annotations

from typing import Any

from .motor_hondt import calcular_hondt

TOTAL_DEPUTADOS = 220
MAIORIA = 111
LIMITE_DELTA_PP = 30.0


def _votos(eleicao: dict) -> dict[str, int]:
    return {p["sigla"]: int(p["votos"]) for p in eleicao["partidos"]}


def _deputados(eleicao: dict) -> dict[str, int]:
    return {p["sigla"]: int(p.get("deputados") or 0) for p in eleicao["partidos"]}


def hondt_nacional(votos: dict[str, float]) -> dict[str, int]:
    escala = {s: int(round(v * 1000)) for s, v in votos.items()}
    return calcular_hondt(escala, TOTAL_DEPUTADOS)["assentos"]


def retroteste(eleicao: dict) -> dict[str, Any]:
    """Compara Hondt nacional sobre os votos reais com os deputados realmente eleitos."""
    modelo = hondt_nacional(_votos(eleicao))
    real = _deputados(eleicao)
    siglas = sorted(set(real) | set(modelo))
    erro = sum(abs(modelo.get(s, 0) - real.get(s, 0)) for s in siglas)
    return {
        "ano": eleicao["ano"],
        "real": {s: real.get(s, 0) for s in siglas},
        "modelo": {s: modelo.get(s, 0) for s in siglas},
        "erro_absoluto_assentos": erro,
    }


def partilha_2027(base: dict[str, float], delta_a: float, delta_b: float) -> dict[str, float]:
    """Percentagens de 2027: MPLA e UNITA deslocam-se, os restantes mantêm as proporções de base
    e o total listado é preservado (MPLA e UNITA reescalados, nunca negativos)."""
    outros = {s: v for s, v in base.items() if s not in ("MPLA", "UNITA")}
    soma_outros = sum(outros.values())
    mpla = max(0.0, base.get("MPLA", 0) + delta_a)
    unita = max(0.0, base.get("UNITA", 0) + delta_b)
    espaco = sum(base.values()) - soma_outros  # mantém o total listado (há partidos sem cadeira fora da lista)
    if mpla + unita > 0:
        k = espaco / (mpla + unita)
        mpla, unita = mpla * k, unita * k
    return {"MPLA": mpla, "UNITA": unita, **outros}


def cenario(nome: str, descricao: str, base: dict[str, float], da: float, db: float) -> dict[str, Any]:
    pct = partilha_2027(base, da, db)
    assentos = hondt_nacional(pct)
    return {
        "nome": nome,
        "descricao": descricao,
        "delta_pp": {"MPLA": round(da, 2), "UNITA": round(db, 2)},
        "percentagem_validos": {s: round(v, 2) for s, v in pct.items()},
        "deputados": assentos,
        "maioria_absoluta": next((s for s, n in assentos.items() if n >= MAIORIA), None),
    }


def panorama(serie: dict, delta_mpla: float | None = None, delta_unita: float | None = None) -> dict[str, Any]:
    eleicoes = sorted(serie["eleicoes"], key=lambda e: e["ano"])
    if len(eleicoes) < 2:
        raise ValueError("Série insuficiente.")
    ultima, anterior = eleicoes[-1], eleicoes[-2]
    base = {p["sigla"]: float(p["percentagem_validos"]) for p in ultima["partidos"]}
    prev = {p["sigla"]: float(p["percentagem_validos"]) for p in anterior["partidos"]}
    ciclo_a = base.get("MPLA", 0) - prev.get("MPLA", 0)
    ciclo_b = base.get("UNITA", 0) - prev.get("UNITA", 0)

    cenarios = [
        cenario("Continuidade", "Repete as percentagens de 2022.", base, 0.0, 0.0),
        cenario("Tendência amortecida", "Metade da variação de 2017→2022 repete-se em 2022→2027.", base, ciclo_a * 0.5, ciclo_b * 0.5),
        cenario("Tendência plena", "A variação de 2017→2022 repete-se por inteiro (limite superior; MPLA+UNITA reescalados a 100%).", base, ciclo_a, ciclo_b),
    ]
    personalizado = None
    if delta_mpla is not None or delta_unita is not None:
        da = max(-LIMITE_DELTA_PP, min(LIMITE_DELTA_PP, float(delta_mpla or 0)))
        db = max(-LIMITE_DELTA_PP, min(LIMITE_DELTA_PP, float(delta_unita or 0)))
        personalizado = cenario("Personalizado", "Deslocamentos em pontos percentuais definidos pelo utilizador.", base, da, db)

    rt = [retroteste(e) for e in eleicoes[-2:]]
    vies = {
        sigla: round(sum(t["real"].get(sigla, 0) - t["modelo"].get(sigla, 0) for t in rt) / len(rt), 1)
        for sigla in ("MPLA", "UNITA")
    }
    return {
        "proveniencia_historico": "OFICIAL",
        "proveniencia_projecao": "ESTIMADO",
        "eleicoes": [
            {
                "ano": e["ano"],
                "eleitores_inscritos": e.get("eleitores_inscritos"),
                "votantes": e.get("votantes"),
                "abstencao_perc": e.get("abstencao_perc"),
                "votos_validos": e.get("votos_validos"),
                "partidos": [
                    {k: p.get(k) for k in ("sigla", "votos", "percentagem_validos", "deputados")}
                    for p in e["partidos"]
                ],
            }
            for e in eleicoes
        ],
        "partidos_com_cadeira_2022": [p["sigla"] for p in ultima["partidos"] if (p.get("deputados") or 0) > 0],
        "retroteste": rt,
        "vies_modelo_assentos": vies,
        "ciclo_anterior_pp": {"MPLA": round(ciclo_a, 2), "UNITA": round(ciclo_b, 2)},
        "cenarios": cenarios,
        "personalizado": personalizado,
        "maioria_absoluta": MAIORIA,
        "total_deputados": TOTAL_DEPUTADOS,
        "avisos": [
            "Só três eleições: a tendência é uma hipótese, não uma previsão.",
            f"Assentos por Hondt nacional sobre 220 lugares: aproximação. Em 2017 e 2022 o modelo ficou, em média, {abs(vies['MPLA'])} assentos {'abaixo' if vies['MPLA'] > 0 else 'acima'} do MPLA e {abs(vies['UNITA'])} {'abaixo' if vies['UNITA'] > 0 else 'acima'} da UNITA face ao resultado real (círculos provinciais e nacional misturados).",
            "Não se projecta a abstenção nem o recenseamento de 2027.",
            "Sem votos por partido e província: partidos pequenos mantêm as proporções relativas de 2022.",
        ],
    }
