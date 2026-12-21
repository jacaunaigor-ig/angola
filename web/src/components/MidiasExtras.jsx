import React, { useEffect, useMemo, useState } from "react";
import { CANAIS } from "../campanha.js";
import { Aviso, Cartao, Kpi, Selo } from "./ui.jsx";
import { fmtInt } from "../territorio.js";

const COR = { MPLA: "#ce1126", UNITA: "#1e8a45", "CASA-CE": "#3b82c4", PRS: "#d4a017", FNLA: "#8e6bbf", PHA: "#e07a2f", APN: "#7a8794" };
const cor = (s) => COR[s] || "#94a3b8";

const hhmm = (iso) => (iso ? new Date(iso).toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Luanda" }) : "");
const dia = (iso) => (iso ? new Date(iso).toLocaleDateString("pt-PT", { day: "2-digit", month: "short", timeZone: "Africa/Luanda" }) : "");

export function PainelDiario({ estado }) {
  const { leitura, carregando, erro, aActualizar, actualizar } = estado;
  const r = leitura?.resumo;
  const topTema = r?.temas_24h?.[0];
  const topPartido = r ? [...r.partidos].sort((a, b) => b.hoje - a.hoje)[0] : null;
  return (
    <Cartao
      titulo="Mídias hoje"
      nota={
        leitura
          ? `Actualizado às ${hhmm(leitura.gerada_em)} (Luanda), ${dia(leitura.gerada_em)}. Renova a cada ${leitura.actualiza_cada_horas || 6} h e acumula um ponto por dia no histórico.`
          : "A recolher as manchetes públicas…"
      }
      acao={
        <button type="button" className="ghost" onClick={actualizar} disabled={aActualizar}>
          {aActualizar ? "A actualizar…" : "Actualizar agora"}
        </button>
      }
    >
      <Aviso>{erro}</Aviso>
      {leitura?.aviso && <Aviso tipo="info">{leitura.aviso}</Aviso>}
      <section className="kpis" aria-label="Resumo de mídias">
        <Kpi rotulo="Manchetes · 24 h" valor={r ? fmtInt(r.manchetes_24h) : "—"} selo="ESTIMADO" carregando={carregando} />
        <Kpi rotulo="Manchetes · 7 dias" valor={r ? fmtInt(r.manchetes_7d) : "—"} selo="ESTIMADO" carregando={carregando} />
        <Kpi rotulo="Tema do dia" valor={topTema ? topTema.nome : "—"} selo="ESTIMADO" carregando={carregando} />
        <Kpi rotulo="Mais citado hoje" valor={topPartido && topPartido.hoje > 0 ? `${topPartido.sigla} (${topPartido.hoje})` : "—"} selo="ESTIMADO" carregando={carregando} />
      </section>
    </Cartao>
  );
}

export function PresencaPartidos({ resumo }) {
  if (!resumo) return null;
  const max = Math.max(...resumo.partidos.map((p) => Math.max(p.hoje, p.semana)), 1);
  return (
    <Cartao
      titulo="Presença dos partidos nas manchetes"
      nota="Quantas manchetes recolhidas citam cada partido. Mede visibilidade na imprensa, não apoio nem intenção de voto."
      acao={<Selo tipo="ESTIMADO" />}
    >
      <div className="pres-lista">
        {resumo.partidos.map((p) => (
          <div key={p.sigla} className="pres-linha">
            <span><i className="pan-dot" style={{ background: cor(p.sigla) }} /> {p.sigla}</span>
            <div className="pres-barras" role="img" aria-label={`${p.sigla}: ${p.hoje} em 24 h, ${p.semana} em 7 dias`}>
              <b style={{ width: `${(p.semana / max) * 100}%`, background: cor(p.sigla), opacity: 0.35 }} />
              <b style={{ width: `${(p.hoje / max) * 100}%`, background: cor(p.sigla) }} />
            </div>
            <em>{p.hoje} · {p.semana}</em>
          </div>
        ))}
      </div>
      <p className="muted">Barra forte: últimas 24 h. Barra clara: 7 dias. Números: 24 h · 7 dias.</p>
    </Cartao>
  );
}

export function EvolucaoDiaria({ historico }) {
  const pontos = historico || [];
  const largura = 680;
  const altura = 200;
  const mx = 40;
  const my = 26;
  const maximo = Math.max(...pontos.flatMap((p) => [p.manchetes_24h, p.partidos?.MPLA || 0, p.partidos?.UNITA || 0]), 1);
  const x = (i) => mx + (i * (largura - mx * 2)) / Math.max(pontos.length - 1, 1);
  const y = (v) => altura - my - (v / maximo) * (altura - my * 2);
  const linha = (f) => pontos.map((p, i) => `${x(i)},${y(f(p))}`).join(" ");
  return (
    <Cartao
      titulo="Evolução diária"
      nota="Um ponto por dia, guardado pela própria sala. Quanto mais dias passam, mais útil fica."
      acao={<Selo tipo="ESTIMADO" />}
    >
      {pontos.length < 2 ? (
        <p className="muted">
          {pontos.length === 0 ? "Ainda sem histórico." : "Há 1 dia de histórico."} A linha aparece a partir do 2.º dia; a sala regista sozinha, sem ninguém abrir a página.
          Em hospedagem sem disco persistente o histórico recomeça a cada reinício.
        </p>
      ) : (
        <>
          <svg className="chart" viewBox={`0 0 ${largura} ${altura}`} role="img" aria-label="Manchetes por dia e citações de MPLA e UNITA">
            {[0, 0.5, 1].map((f) => (
              <g key={f}>
                <line x1={mx} x2={largura - mx} y1={y(maximo * f)} y2={y(maximo * f)} stroke="var(--line)" />
                <text x={mx - 6} y={y(maximo * f) + 4} textAnchor="end" fill="var(--muted)" fontSize="11" fontFamily="var(--font-mono)">{Math.round(maximo * f)}</text>
              </g>
            ))}
            <polyline fill="none" stroke="#94a3b8" strokeWidth="2" strokeDasharray="5 4" points={linha((p) => p.manchetes_24h)} />
            <polyline fill="none" stroke={cor("MPLA")} strokeWidth="2.6" points={linha((p) => p.partidos?.MPLA || 0)} />
            <polyline fill="none" stroke={cor("UNITA")} strokeWidth="2.6" points={linha((p) => p.partidos?.UNITA || 0)} />
            {pontos.map((p, i) => (
              (i === 0 || i === pontos.length - 1 || pontos.length <= 8) && (
                <text key={p.data} x={x(i)} y={altura - 6} textAnchor="middle" fill="var(--muted)" fontSize="10.5" fontFamily="var(--font-mono)">{p.data.slice(5)}</text>
              )
            ))}
          </svg>
          <div className="pan-legenda">
            <span><i style={{ background: "#94a3b8" }} /> Manchetes recolhidas</span>
            <span><i style={{ background: cor("MPLA") }} /> Citam o MPLA</span>
            <span><i style={{ background: cor("UNITA") }} /> Citam a UNITA</span>
          </div>
        </>
      )}
    </Cartao>
  );
}

function usarLocal(chave, inicial) {
  const [valor, setValor] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(chave) || "null") ?? inicial;
    } catch {
      return inicial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(chave, JSON.stringify(valor));
    } catch {
      /* armazenamento cheio ou bloqueado: continua em memória */
    }
  }, [chave, valor]);
  return [valor, setValor];
}

const FORMATOS = ["Vídeo curto", "Vídeo longo", "Imagem", "Texto", "Nota de voz", "Directo", "Comunicado"];
const hoje = () => new Date(Date.now() + 3600e3).toISOString().slice(0, 10);

export function CalendarioConteudo({ temaDoDia }) {
  const [itens, setItens] = usarLocal("warroom_calendario", []);
  const [f, setF] = useState({ data: hoje(), canal: "TikTok", formato: "Vídeo curto", texto: "" });
  const dias = useMemo(
    () => Array.from({ length: 7 }, (_, i) => new Date(Date.now() + 3600e3 + i * 864e5).toISOString().slice(0, 10)),
    [],
  );
  function adicionar(e) {
    e.preventDefault();
    if (!f.texto.trim()) return;
    setItens([{ id: crypto.randomUUID(), ...f, texto: f.texto.trim(), feito: false }, ...itens].slice(0, 200));
    setF({ ...f, texto: "" });
  }
  const alterar = (id, p) => setItens(itens.map((i) => (i.id === id ? { ...i, ...p } : i)));
  const pendentesAtrasados = itens.filter((i) => !i.feito && i.data < hoje()).length;
  return (
    <Cartao
      titulo="Calendário de conteúdo"
      nota="Os próximos 7 dias por canal. Guardado neste aparelho; é a agenda da equipa, não dados de terceiros."
      acao={<Selo tipo="RASCUNHO" />}
    >
      {temaDoDia && <p className="muted">Tema em destaque hoje na imprensa: <strong>{temaDoDia}</strong>.</p>}
      <form className="rede-form" onSubmit={adicionar}>
        <label>Data<input type="date" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} /></label>
        <label>Canal<select value={f.canal} onChange={(e) => setF({ ...f, canal: e.target.value })}>{CANAIS.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>Formato<select value={f.formato} onChange={(e) => setF({ ...f, formato: e.target.value })}>{FORMATOS.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="rede-texto">Peça ou mensagem<textarea rows={2} required value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} placeholder="Ex.: vídeo de 30 s sobre água em Viana" /></label>
        <button className="primary" type="submit">Agendar</button>
      </form>
      {pendentesAtrasados > 0 && <Aviso tipo="info">{pendentesAtrasados} peça(s) de dias passados ainda sem marcar como publicadas.</Aviso>}
      <div className="cal-semana">
        {dias.map((d) => {
          const doDia = itens.filter((i) => i.data === d);
          return (
            <article key={d} className={`cal-dia${d === hoje() ? " hoje" : ""}`}>
              <h4>{new Date(`${d}T12:00:00Z`).toLocaleDateString("pt-PT", { weekday: "short", day: "2-digit", month: "short" })}</h4>
              {doDia.length === 0 ? <p className="muted">Livre</p> : (
                <ul>
                  {doDia.map((i) => (
                    <li key={i.id} className={i.feito ? "feito" : ""}>
                      <label>
                        <input type="checkbox" checked={i.feito} onChange={() => alterar(i.id, { feito: !i.feito })} />
                        <strong>{i.canal}</strong> · {i.formato}
                      </label>
                      <p>{i.texto}</p>
                      <button type="button" className="ghost" onClick={() => setItens(itens.filter((x) => x.id !== i.id))}>Tirar</button>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          );
        })}
      </div>
    </Cartao>
  );
}

export function DesempenhoRedes() {
  const [reg, setReg] = usarLocal("warroom_metricas", []);
  const [f, setF] = useState({ data: hoje(), canal: "TikTok", alcance: "", interaccoes: "", seguidores: "" });
  function adicionar(e) {
    e.preventDefault();
    const alcance = Number(f.alcance);
    if (!(alcance >= 0) || f.alcance === "") return;
    setReg([{ id: crypto.randomUUID(), data: f.data, canal: f.canal, alcance, interaccoes: Number(f.interaccoes) || 0, seguidores: Number(f.seguidores) || 0 }, ...reg].slice(0, 400));
    setF({ ...f, alcance: "", interaccoes: "", seguidores: "" });
  }
  const porCanal = useMemo(() => {
    const m = new Map();
    reg.forEach((r) => {
      const a = m.get(r.canal) || { canal: r.canal, alcance: 0, interaccoes: 0, n: 0, ultimoSeg: 0, ultimaData: "" };
      a.alcance += r.alcance;
      a.interaccoes += r.interaccoes;
      a.n += 1;
      if (r.seguidores && r.data >= a.ultimaData) { a.ultimoSeg = r.seguidores; a.ultimaData = r.data; }
      m.set(r.canal, a);
    });
    return [...m.values()].sort((a, b) => b.alcance - a.alcance);
  }, [reg]);
  const max = Math.max(...porCanal.map((c) => c.alcance), 1);
  return (
    <Cartao
      titulo="Desempenho nas redes"
      nota="A equipa regista alcance e interacções de cada canal. As plataformas não são lidas automaticamente: os números são os que a equipa insere."
      acao={<Selo tipo="RASCUNHO" />}
    >
      <form className="rede-form" onSubmit={adicionar}>
        <label>Data<input type="date" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} /></label>
        <label>Canal<select value={f.canal} onChange={(e) => setF({ ...f, canal: e.target.value })}>{CANAIS.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>Alcance<input type="number" min="0" required value={f.alcance} onChange={(e) => setF({ ...f, alcance: e.target.value })} /></label>
        <label>Interacções<input type="number" min="0" value={f.interaccoes} onChange={(e) => setF({ ...f, interaccoes: e.target.value })} /></label>
        <label>Seguidores<input type="number" min="0" value={f.seguidores} onChange={(e) => setF({ ...f, seguidores: e.target.value })} /></label>
        <button className="primary" type="submit">Registar</button>
      </form>
      {porCanal.length === 0 ? (
        <p className="muted">Ainda sem registos. Insira o alcance do dia por canal para ver a comparação.</p>
      ) : (
        <div className="pres-lista">
          {porCanal.map((c) => (
            <div key={c.canal} className="pres-linha">
              <span>{c.canal}</span>
              <div className="pres-barras" role="img" aria-label={`${c.canal}: alcance ${c.alcance}`}>
                <b style={{ width: `${(c.alcance / max) * 100}%`, background: "var(--accent)" }} />
              </div>
              <em>{fmtInt(c.alcance)} · {c.alcance ? ((c.interaccoes / c.alcance) * 100).toFixed(1) : "0.0"}%{c.ultimoSeg ? ` · ${fmtInt(c.ultimoSeg)} seg.` : ""}</em>
            </div>
          ))}
          <p className="muted">Alcance acumulado · taxa de interacção (interacções ÷ alcance) · últimos seguidores registados.</p>
        </div>
      )}
      {reg.length > 0 && (
        <ul className="rede-lista">
          {reg.slice(0, 6).map((r) => (
            <li key={r.id}>
              <div>
                <strong>{r.canal} · {r.data}</strong>
                <span>Alcance {fmtInt(r.alcance)} · interacções {fmtInt(r.interaccoes)}</span>
              </div>
              <button type="button" className="ghost" onClick={() => setReg(reg.filter((x) => x.id !== r.id))}>Tirar</button>
            </li>
          ))}
        </ul>
      )}
    </Cartao>
  );
}
