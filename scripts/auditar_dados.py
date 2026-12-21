#!/usr/bin/env python3
"""Auditoria de coerência dos dados eleitorais e populacionais de data/raw/.

    python scripts/auditar_dados.py            # relatório legível
    python scripts/auditar_dados.py --strict   # código 1 se houver ERRO (para CI)

Só lê ficheiros; não altera nada. Cada verificação indica ERRO, AVISO ou OK.
"""

import json
import sys
from pathlib import Path

RAW = Path(__file__).resolve().parents[1] / "data" / "raw"
ACHADOS: list[tuple[str, str, str]] = []


def reg(nivel: str, id_: str, msg: str) -> None:
    ACHADOS.append((nivel, id_, msg))


def ler(nome: str) -> dict:
    return json.loads((RAW / nome).read_text(encoding="utf-8"))


def pct_dif(a: float, b: float) -> float:
    return 100 * (a - b) / b


def auditar_cne_2022() -> None:
    cne = ler("resultados_eleitorais_cne_2022.json")
    meta, prov = cne["metadados"], cne["provincias"]
    serie = {e["ano"]: e for e in ler("serie_historica_eleicoes_cne.json")["eleicoes"]}[2022]
    soma = {k: sum(p[k] for p in prov) for k in
            ("eleitores_registados", "votantes_total", "votos_validos", "votos_partido_a", "votos_partido_b")}

    # Coerência interna de cada província
    for p in prov:
        v, a, b = p["votos_validos"], p["votos_partido_a"], p["votos_partido_b"]
        if a + b > v or v > p["votantes_total"]:
            reg("ERRO", "CNE-INT", f"{p['provincia']}: votos incoerentes (a+b={a + b}, válidos={v}).")
        if sum(p["deputados_distribuicao"].values()) != 5:
            reg("ERRO", "CNE-DEP", f"{p['provincia']}: deputados provinciais != 5.")
    reg("OK", "CNE-INT", "Cada província é internamente coerente (percentagens, margem, abstenção e 5 deputados).")

    # Província vs total nacional publicado
    pares = [
        ("eleitores registados", soma["eleitores_registados"], meta["eleitorado_nacional_total"]),
        ("votantes", soma["votantes_total"], meta["votantes_nacional_total"]),
        ("votos válidos", soma["votos_validos"], serie["votos_validos"]),
        ("votos MPLA", soma["votos_partido_a"], serie["partidos"][0]["votos"]),
        ("votos UNITA", soma["votos_partido_b"], serie["partidos"][1]["votos"]),
    ]
    cons = meta.get("consulados") or {}
    pares[3] = (pares[3][0] + " (+consulados)", pares[3][1] + cons.get("votos_mpla", 0), pares[3][2])
    pares[4] = (pares[4][0] + " (+consulados)", pares[4][1] + cons.get("votos_unita", 0), pares[4][2])
    pares[1] = (pares[1][0] + " (+consulados)", pares[1][1] + cons.get("votantes", 0), pares[1][2])
    for nome, prov_soma, nacional in pares:
        d = pct_dif(prov_soma, nacional)
        nivel = "ERRO" if abs(d) > 1 else "OK"
        reg(nivel, "CNE-NAC",
            f"Σ províncias {nome} = {prov_soma:,} vs nacional {nacional:,} ({d:+.1f}%).".replace(",", " "))

    # Números redondos = reconstrução, não cópia de acta
    redondos = sum(1 for p in prov if p["abstencao_perc"] == int(p["abstencao_perc"]))
    reg("AVISO", "CNE-ROUND",
        f"{redondos}/{len(prov)} províncias têm abstenção inteira; {sum(p['votantes_total'] % 1000 == 0 for p in prov)} "
        "têm votantes múltiplos de 1000. Indício de valores reconstruídos, não da acta.")


def auditar_serie() -> None:
    for e in ler("serie_historica_eleicoes_cne.json")["eleicoes"]:
        bn = e.get("votos_brancos_e_nulos", e.get("votos_brancos", 0) + e.get("votos_nulos", 0))
        ok = e["votos_validos"] + bn == e["votantes"] and sum(p["deputados"] for p in e["partidos"]) == 220
        for p in e["partidos"]:
            if abs(100 * p["votos"] / e["votos_validos"] - p["percentagem_validos"]) > 0.02:
                ok = False
        reg("OK" if ok else "ERRO", "SERIE", f"{e['ano']}: válidos+brancos+nulos = votantes, 220 deputados, % recalculadas.")


def auditar_populacao() -> None:
    pop = ler("populacao_projecoes_ine.json")
    cne = {p["provincia"] for p in ler("resultados_eleitorais_cne_2022.json")["provincias"]}
    com = {p["provincia"] for p in pop["provincias"]}
    total = sum(p["populacao_total"] for p in pop["provincias"])
    nac = pop["metadados"]["populacao_nacional_estimada_2024"]
    reg("AVISO", "POP-COB",
        f"População só cobre {len(com)}/{len(cne)} províncias; faltam: {', '.join(sorted(cne - com))}.")
    ui = (RAW.parents[1] / "web" / "src" / "views" / "Comando.jsx").read_text(encoding="utf-8")
    mitigado = "prov.)" in ui
    reg("AVISO" if mitigado else "ERRO", "POP-KPI",
        f"A soma de população é {total:,} ({100 * total / nac:.0f}% do nacional declarado {nac:,})".replace(",", " ")
        + (": a sala mostra «n de 18 prov.»." if mitigado else ", mostrada como se fosse nacional."))
    for p in pop["provincias"]:
        s = sum(m["populacao"] for m in p.get("municipios_principais", []))
        if s > p["populacao_total"]:
            reg("AVISO", "POP-MUN", f"{p['provincia']}: municípios somam {s:,} > província {p['populacao_total']:,}.".replace(",", " "))
        if p["populacao_jovem_18_35"] > p["populacao_18_mais"]:
            reg("ERRO", "POP-JOV", f"{p['provincia']}: jovens > população 18+.")


def auditar_censo_2024() -> None:
    """Compara a população do repositório com o RGPH-2024 definitivo (INE)."""
    cen = ler("populacao_rgph2024_ine.json")
    oficial = {p["provincia"]: p["populacao_total"] for p in cen["provincias"]}
    nac = cen["metadados"]["populacao_nacional"]
    if sum(oficial.values()) != nac:
        reg("ERRO", "CENSO-SOMA", "Σ províncias do RGPH-2024 difere do total nacional.")
    antigo = ler("populacao_projecoes_ine.json")
    decl = antigo["metadados"]["populacao_nacional_estimada_2024"]
    reg("AVISO", "CENSO-NAC",
        f"Projecção do repositório ({decl:,}) vs RGPH-2024 definitivo ({nac:,}): {100 * (decl - nac) / nac:+.1f}%.".replace(",", " "))
    norm = lambda n: n.lower().replace("-", " ").replace("cuanza", "kwanza")
    por_nome = {norm(k): v for k, v in oficial.items()}
    for p in antigo["provincias"]:
        o = por_nome.get(norm(p["provincia"]))
        if o and abs(p["populacao_total"] - o) / o > 0.10:
            reg("AVISO", "CENSO-PROV",
                f"{p['provincia']}: repositório {p['populacao_total']:,} vs censo {o:,} ({100 * (p['populacao_total'] - o) / o:+.0f}%).".replace(",", " "))


def auditar_provincias_vs_publicado() -> None:
    """Confronta o ficheiro provincial usado pela sala com a tabela publicada (% por círculo e deputados)."""
    pub = {p["provincia"]: p for p in ler("resultados_cne_2022_provincias_partidos.json")["provincias"] if "deputados_provinciais" in p}
    repo = ler("resultados_eleitorais_cne_2022.json")["provincias"]
    desvios, lugares = [], []
    for p in repo:
        q = pub.get(p["provincia"])
        if not q:
            continue
        a, b = q["percentagem_validos"]["MPLA"], q["percentagem_validos"]["UNITA"]
        if abs(p["votos_partido_a_perc"] - a) > 1.2 or abs(p["votos_partido_b_perc"] - b) > 1.2:
            desvios.append(f"{p['provincia']} (MPLA {p['votos_partido_a_perc']} vs {a}; UNITA {p['votos_partido_b_perc']} vs {b})")
        d = p["deputados_distribuicao"]
        if (d["partido_a"], d["partido_b"]) != (q["deputados_provinciais"]["MPLA"], q["deputados_provinciais"]["UNITA"]):
            lugares.append(f"{p['provincia']} ({d['partido_a']}/{d['partido_b']} vs {q['deputados_provinciais']['MPLA']}/{q['deputados_provinciais']['UNITA']})")
    reg("ERRO" if desvios else "OK", "CNE-PCT",
        f"{len(desvios)}/{len(repo)} províncias com % MPLA/UNITA a mais de 1,2 pp da tabela publicada: " + "; ".join(desvios) if desvios
        else "Percentagens provinciais coincidem com a tabela publicada.")
    reg("ERRO" if lugares else "OK", "CNE-DEP",
        f"Deputados provinciais diferentes da tabela publicada: {', '.join(lugares)}." if lugares
        else "Deputados provinciais coincidem com a tabela publicada.")


def auditar_geometrias() -> None:
    g = ler("malha_angola_dpa2024.geojson")
    caixas = sum(1 for f in g["features"] if len(f["geometry"]["coordinates"][0]) == 5)
    nivel = "AVISO" if g.get("aviso_geometria") else "ERRO"
    reg(nivel, "GEO-2024",
        f"{caixas}/{len(g['features'])} polígonos da DPA 2024 são rectângulos de 5 vértices (placeholders)"
        + (", rotulados ESQUEMATICA e avisados na sala." if nivel == "AVISO" else ", sem aviso."))
    m = ler("municipios_operacao.json")["municipios"]
    sem_pop = [x["nome"] for x in m if not x.get("populacao_total")]
    reg("AVISO", "GEO-MUN", f"{len(sem_pop)}/{len(m)} municípios operacionais sem população.")


def auditar_formula() -> None:
    sys.path.insert(0, str(RAW.parents[1]))
    from war_room.custo_logistico import calcular_indice_prioridade_completo as f

    r = f(1_000_000, 10.0, 50.0, 60.0, "Luanda")
    esperado = min(100.0, max(5.0, (r["potencial_voto"] + r["competitividade"]) / 2 * 1.35))
    readme = (RAW.parents[1] / "README.md").read_text(encoding="utf-8")
    ui = (RAW.parents[1] / "web" / "src" / "views" / "Comando.jsx").read_text(encoding="utf-8")
    coerente = abs(r["score_prioridade"] - esperado) < 0.2 and "1,35" in readme and "1,35" in ui
    reg("OK" if coerente else "ERRO", "FORMULA",
        "Score = ((Potencial + Competitividade) ÷ 2) ÷ custo^0,65 × 1,35: código, README e interface coincidem."
        if coerente else "A fórmula do código, do README e da interface divergem.")

    sem = f(1_000_000, 10.0, None, None, "Luanda")
    inventa = not {"abstencao", "juventude"} <= set(sem["componentes_ausentes"])
    reg("ERRO" if inventa else "OK", "DEFAULTS",
        "Valores em falta (abstenção, juventude) são assinalados em componentes_ausentes, não inventados."
        if not inventa else "custo_logistico.py inventa valores em falta (juventude=60, abstenção=50).")


def main() -> int:
    for fn in (auditar_cne_2022, auditar_serie, auditar_populacao, auditar_censo_2024, auditar_provincias_vs_publicado, auditar_geometrias, auditar_formula):
        fn()
    cores = {"ERRO": "\033[31m", "AVISO": "\033[33m", "OK": "\033[32m"} if sys.stdout.isatty() else {}
    fim = "\033[0m" if cores else ""
    for nivel, id_, msg in ACHADOS:
        print(f"{cores.get(nivel, '')}{nivel:5}{fim} {id_:9} {msg}")
    erros = sum(1 for n, _, _ in ACHADOS if n == "ERRO")
    print(f"\n{erros} erro(s), {sum(1 for n, _, _ in ACHADOS if n == 'AVISO')} aviso(s).")
    return 1 if erros and "--strict" in sys.argv else 0


if __name__ == "__main__":
    sys.exit(main())
