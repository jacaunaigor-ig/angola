import React, { useEffect, useState } from "react";
import { api } from "../api.js";
import { Aviso, Cartao, Kpi, Selo } from "../components/ui.jsx";
import { fmtInt } from "../territorio.js";

const CORES = {
  MPLA: "#ce1126",
  UNITA: "#1e8a45",
  "CASA-CE": "#3b82c4",
  PRS: "#d4a017",
  FNLA: "#8e6bbf",
  PHA: "#e07a2f",
  APN: "#7a8794",
};
const cor = (s) => CORES[s] || "#94a3b8";
const ORDEM = ["MPLA", "UNITA", "CASA-CE", "PRS", "FNLA", "PHA", "APN"];
const ordenar = (siglas) => [...siglas].sort((a, b) => (ORDEM.indexOf(a) + 99) % 99 - (ORDEM.indexOf(b) + 99) % 99);

function BarraAssentos({ rotulo, deputados, selo }) {
  const total = Object.values(deputados).reduce((a, b) => a + b, 0) || 1;
  const siglas = ordenar(Object.keys(deputados).filter((s) => deputados[s] > 0));
  return (
    <div className="pan-linha">
      <div className="pan-rotulo">
        {rotulo} {selo && <Selo tipo={selo} />}
      </div>
      <div
        className="pan-barra"
        role="img"
        aria-label={`${rotulo}: ${siglas.map((s) => `${s} ${deputados[s]}`).join(", ")}`}
      >
        {siglas.map((s) => (
          <div key={s} style={{ width: `${(deputados[s] / total) * 100}%`, background: cor(s) }} title={`${s}: ${deputados[s]}`}>
            {deputados[s] >= 12 ? deputados[s] : ""}
          </div>
        ))}
        <i className="pan-maioria" style={{ left: `${(111 / total) * 100}%` }} title="Maioria absoluta: 111" />
      </div>
    </div>
  );
}

export default function Panorama() {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [cenario, setCenario] = useState(0);
  const [dA, setDA] = useState(0);
  const [dB, setDB] = useState(0);
  const [custom, setCustom] = useState(null);

  useEffect(() => {
    api("/api/eleicoes/panorama").then(setDados).catch((e) => setErro(String(e.message || e)));
  }, []);

  useEffect(() => {
    if (cenario !== 3) return undefined;
    const t = setTimeout(() => {
      api(`/api/eleicoes/panorama?delta_mpla=${dA}&delta_unita=${dB}`)
        .then((r) => setCustom(r.personalizado))
        .catch((e) => setErro(String(e.message || e)));
    }, 250);
    return () => clearTimeout(t);
  }, [cenario, dA, dB]);

  if (!dados) return <main className="page">{erro ? <Aviso>{erro}</Aviso> : <p className="lede" role="status">A carregar…</p>}</main>;

  const ultima = dados.eleicoes[dados.eleicoes.length - 1];
  const escolhido = cenario === 3 ? custom : dados.cenarios[cenario];
  const partidos = ordenar([...new Set(dados.eleicoes.flatMap((e) => e.partidos.map((p) => p.sigla)))]);
  const celula = (e, s, k) => e.partidos.find((p) => p.sigla === s)?.[k];

  return (
    <main className="page">
      <Aviso>{erro}</Aviso>
      <section className="kpis quatro" aria-label="Eleições gerais de 2022">
        <Kpi rotulo="Eleitores inscritos 2022" valor={fmtInt(ultima.eleitores_inscritos)} selo="OFICIAL" />
        <Kpi rotulo="Abstenção 2022" valor={`${ultima.abstencao_perc}%`} selo="OFICIAL" />
        <Kpi rotulo="Partidos com cadeira" valor={dados.partidos_com_cadeira_2022.length} selo="OFICIAL" />
        <Kpi rotulo="Maioria absoluta" valor={`${dados.maioria_absoluta} / ${dados.total_deputados}`} selo="OFICIAL" />
      </section>

      <Cartao titulo="Parlamento ao longo do tempo" nota="Deputados por partido (CNE). A linha marca a maioria absoluta. 2027 é o cenário escolhido abaixo.">
        <div className="pan-bloco">
          {dados.eleicoes.map((e) => (
            <BarraAssentos key={e.ano} rotulo={e.ano} deputados={Object.fromEntries(e.partidos.map((p) => [p.sigla, p.deputados || 0]))} selo="OFICIAL" />
          ))}
          {escolhido && <BarraAssentos rotulo="2027" deputados={escolhido.deputados} selo="ESTIMADO" />}
        </div>
        <div className="pan-legenda">
          {partidos.map((s) => (
            <span key={s}><i style={{ background: cor(s) }} /> {s}</span>
          ))}
        </div>
      </Cartao>

      <Cartao titulo="Votos e percentagem por partido" nota="Totais nacionais publicados pela CNE. Não há resultados por partido e província nesta base.">
        <div className="pan-tabela-wrap">
          <table className="pan-tabela">
            <thead>
              <tr>
                <th>Partido</th>
                {dados.eleicoes.map((e) => (
                  <th key={e.ano} colSpan={3}>{e.ano}</th>
                ))}
              </tr>
              <tr className="pan-sub">
                <th />
                {dados.eleicoes.map((e) => (
                  <React.Fragment key={e.ano}>
                    <th>Votos</th>
                    <th>%</th>
                    <th>Dep.</th>
                  </React.Fragment>
                ))}
              </tr>
            </thead>
            <tbody>
              {partidos.map((s) => (
                <tr key={s}>
                  <td><i className="pan-dot" style={{ background: cor(s) }} /> {s}</td>
                  {dados.eleicoes.map((e) => (
                    <React.Fragment key={e.ano}>
                      <td>{celula(e, s, "votos") != null ? fmtInt(celula(e, s, "votos")) : "—"}</td>
                      <td>{celula(e, s, "percentagem_validos") != null ? `${celula(e, s, "percentagem_validos")}` : "—"}</td>
                      <td>{celula(e, s, "deputados") ?? "—"}</td>
                    </React.Fragment>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Cartao>

      <Cartao titulo="Projecção para 2027" nota="Cenários sobre a série oficial. Hipóteses, não previsões.">
        <div className="pan-cenarios" role="tablist">
          {[...dados.cenarios, { nome: "Personalizado" }].map((c, i) => (
            <button key={c.nome} type="button" role="tab" aria-selected={cenario === i} className={cenario === i ? "ghost activo" : "ghost"} onClick={() => setCenario(i)}>
              {c.nome}
            </button>
          ))}
        </div>
        {cenario === 3 && (
          <div className="pan-sliders">
            <label>MPLA: {dA > 0 ? "+" : ""}{dA} pp
              <input type="range" min="-20" max="20" step="0.5" value={dA} onChange={(e) => setDA(Number(e.target.value))} />
            </label>
            <label>UNITA: {dB > 0 ? "+" : ""}{dB} pp
              <input type="range" min="-20" max="20" step="0.5" value={dB} onChange={(e) => setDB(Number(e.target.value))} />
            </label>
          </div>
        )}
        {escolhido ? (
          <>
            <p className="muted">{escolhido.descricao}</p>
            <div className="pan-tabela-wrap">
              <table className="pan-tabela">
                <thead>
                  <tr><th>Partido</th><th>% 2022</th><th>% 2027</th><th>Dep. 2022</th><th>Dep. 2027</th></tr>
                </thead>
                <tbody>
                  {ordenar(Object.keys(escolhido.percentagem_validos)).map((s) => (
                    <tr key={s}>
                      <td><i className="pan-dot" style={{ background: cor(s) }} /> {s}</td>
                      <td>{celula(ultima, s, "percentagem_validos")}</td>
                      <td><strong>{escolhido.percentagem_validos[s]}</strong> <Selo tipo="ESTIMADO" /></td>
                      <td>{celula(ultima, s, "deputados") ?? 0}</td>
                      <td><strong>{escolhido.deputados[s] ?? 0}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="pan-veredito">
              {escolhido.maioria_absoluta
                ? `${escolhido.maioria_absoluta} atinge a maioria absoluta (≥ ${dados.maioria_absoluta}) neste cenário.`
                : "Nenhum partido atinge a maioria absoluta neste cenário."}
            </p>
          </>
        ) : (
          <p className="muted" role="status">A calcular…</p>
        )}
      </Cartao>

      <Cartao titulo="Fiabilidade e limites" nota="Porque é que estes números são ESTIMADO e não OFICIAL.">
        <ul className="pan-avisos">
          {dados.avisos.map((a) => <li key={a}>{a}</li>)}
        </ul>
        <div className="pan-tabela-wrap">
          <table className="pan-tabela">
            <thead><tr><th>Retroteste</th><th>Partido</th><th>Real</th><th>Modelo</th></tr></thead>
            <tbody>
              {dados.retroteste.flatMap((t) =>
                ordenar(Object.keys(t.real))
                  .filter((s) => t.real[s] > 0 || t.modelo[s] > 0)
                  .map((s, i) => (
                    <tr key={`${t.ano}-${s}`}>
                      <td>{i === 0 ? `${t.ano} (erro ${t.erro_absoluto_assentos})` : ""}</td>
                      <td>{s}</td><td>{t.real[s]}</td><td>{t.modelo[s]}</td>
                    </tr>
                  ))
              )}
            </tbody>
          </table>
        </div>
      </Cartao>
    </main>
  );
}
