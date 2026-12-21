import React, { Suspense, lazy, useEffect, useRef, useState } from "react";
import ErrorBoundary from "./components/ErrorBoundary.jsx";
import {
  IconeAngolaEmblema,
  IconeAuto,
  IconeDashboard,
  IconeDesktop,
  IconeDiaD,
  IconeDiscursos,
  IconeEleitor,
  IconeFechar,
  IconeHondt,
  IconeMenu,
  IconeMobile,
  IconePlanos,
  IconeRedes,
} from "./components/Icones.jsx";
import FilmeNarra from "./components/FilmeNarra.jsx";
import { Aviso, Selo } from "./components/ui.jsx";
import { CREDENCIAIS_DEMO, PASSOS_FILME } from "./filme.js";
import { useDadosGlobais, useTerritorio } from "./hooks/useDadosBase.js";
import { useSessao } from "./hooks/useSessao.js";
const Comando = lazy(() => import("./views/Comando.jsx"));
const DiaD = lazy(() => import("./views/DiaD.jsx"));
const Discursos = lazy(() => import("./views/Discursos.jsx"));
const Eleitor = lazy(() => import("./views/Eleitor.jsx"));
import Entrada from "./views/Entrada.jsx";
const Hondt = lazy(() => import("./views/Hondt.jsx"));
const Panorama = lazy(() => import("./views/Panorama.jsx"));
const Planos = lazy(() => import("./views/Planos.jsx"));
const Redes = lazy(() => import("./views/Redes.jsx"));

const CONSULTA_KEY = "warroom_consulta";

function laboratorioActivo() {
  if (typeof window === "undefined") return false;
  try {
    const q = new URLSearchParams(window.location.search);
    if (q.get("lab") === "1") {
      localStorage.setItem("warroom_lab", "1");
      return true;
    }
    return localStorage.getItem("warroom_lab") === "1";
  } catch {
    return false;
  }
}

const DECISAO = [
  ["comando", "Dashboard", "Mapa e campanha", IconeDashboard],
  ["panorama", "Panorama", "Partidos e 2027", IconeHondt],
  ["hondt", "Hondt", "Cadeiras provinciais", IconeHondt],
  ["diad", "Dia D", "Apuramento", IconeDiaD],
];
const APOIO = [
  ["redes", "Redes", "Qualquer lista", IconeRedes],
  ["planos", "Planos", "Contratação", IconePlanos],
  ["discurso", "Discursos", "Revisão humana", IconeDiscursos],
  ["eleitor", "Eleitor", "WhatsApp", IconeEleitor],
];
const ABAS = [...DECISAO, ...APOIO];

function abaInicial() {
  if (typeof window !== "undefined") {
    const hash = window.location.hash.replace("#", "");
    if (ABAS.some(([id]) => id === hash)) return hash;
    const salvo = sessionStorage.getItem("warroom_aba");
    if (ABAS.some(([id]) => id === salvo)) return salvo;
  }
  return "comando";
}

export default function App() {
  const [aba, setAba] = useState(abaInicial);
  const [plano, setPlano] = useState(() => {
    return sessionStorage.getItem("warroom_plano") || "NACIONAL";
  });
  const [versao, setVersao] = useState("DPA_2016_18P");

  const laboratorio = laboratorioActivo();
  const [consulta, setConsulta] = useState(() => {
    if (typeof window === "undefined") return false;
    return sessionStorage.getItem(CONSULTA_KEY) === "1";
  });
  const [pedirLogin, setPedirLogin] = useState(false);

  // Modo de visualização: 'auto' | 'desktop' | 'mobile' (só laboratório)
  const [modoDispositivo, setModoDispositivo] = useState(() => {
    if (typeof window !== "undefined" && laboratorioActivo()) {
      return localStorage.getItem("warroom_device_mode") || "auto";
    }
    return "auto";
  });
  const [isMobileScreen, setIsMobileScreen] = useState(() => {
    if (typeof window !== "undefined") {
      return window.innerWidth < 960;
    }
    return false;
  });
  const [menuAberto, setMenuAberto] = useState(false);

  const sessao = useSessao();
  const dados = useDadosGlobais();
  const territorio = useTerritorio(plano, versao);
  const [filme, setFilme] = useState(() => {
    if (typeof window === "undefined") return false;
    return new URLSearchParams(window.location.search).get("filme") === "1";
  });
  const [passoFilme, setPassoFilme] = useState(0);
  const [filmeAuto, setFilmeAuto] = useState(true);
  const filmeLoginFeito = useRef(false);

  useEffect(() => {
    function aoMudarHash() {
      const hash = window.location.hash.replace("#", "");
      if (ABAS.some(([id]) => id === hash)) {
        setAba(hash);
      }
    }
    function aoRedimensionar() {
      setIsMobileScreen(window.innerWidth < 960);
    }
    window.addEventListener("hashchange", aoMudarHash);
    window.addEventListener("resize", aoRedimensionar);
    return () => {
      window.removeEventListener("hashchange", aoMudarHash);
      window.removeEventListener("resize", aoRedimensionar);
    };
  }, []);

  useEffect(() => {
    if (!filme || filmeLoginFeito.current || sessao.ativa) return undefined;
    filmeLoginFeito.current = true;
    sessao
      .entrar(CREDENCIAIS_DEMO)
      .then(() => {
        sessionStorage.removeItem(CONSULTA_KEY);
        setConsulta(false);
        setPedirLogin(false);
      })
      .catch(() => {
        sessionStorage.setItem(CONSULTA_KEY, "1");
        setConsulta(true);
      });
    return undefined;
  }, [filme, sessao]);

  useEffect(() => {
    if (!filme) return undefined;
    if (!sessao.ativa && !consulta) return undefined;
    const passo = PASSOS_FILME[passoFilme];
    if (!passo) return undefined;
    setAba(passo.aba);
    window.location.hash = passo.aba;
    sessionStorage.setItem("warroom_aba", passo.aba);
    if (passo.plano) {
      setPlano(passo.plano);
      sessionStorage.setItem("warroom_plano", passo.plano);
    }
    return undefined;
  }, [filme, passoFilme, sessao.ativa, consulta]);

  useEffect(() => {
    if (!filme || !filmeAuto) return undefined;
    if (!sessao.ativa && !consulta) return undefined;
    if (passoFilme >= PASSOS_FILME.length - 1) return undefined;
    const espera = PASSOS_FILME[passoFilme]?.ms || 6000;
    const temporizador = setTimeout(() => setPassoFilme((atual) => atual + 1), espera);
    return () => clearTimeout(temporizador);
  }, [filme, filmeAuto, passoFilme, sessao.ativa, consulta]);

  // Modo apresentação: interface limpa, tipo maior, setas navegam entre separadores.
  const [apresentar, setApresentar] = useState(() => {
    if (typeof window === "undefined") return false;
    return new URLSearchParams(window.location.search).get("apresentar") === "1";
  });
  const abaRef = useRef(aba);
  abaRef.current = aba;

  useEffect(() => {
    function aoTecla(e) {
      const alvo = e.target;
      const aEscrever = alvo && (alvo.tagName === "INPUT" || alvo.tagName === "TEXTAREA" || alvo.tagName === "SELECT" || alvo.isContentEditable);
      if (aEscrever || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "p" || e.key === "P") {
        setApresentar((v) => !v);
      } else if (e.key === "Escape") {
        setApresentar(false);
        if (document.fullscreenElement) document.exitFullscreen?.();
      } else if (e.key === "f" || e.key === "F") {
        if (document.fullscreenElement) document.exitFullscreen?.();
        else document.documentElement.requestFullscreen?.().catch(() => {});
      } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        const i = ABAS.findIndex(([id]) => id === abaRef.current);
        const passo = e.key === "ArrowRight" ? 1 : -1;
        const proxima = ABAS[(i + passo + ABAS.length) % ABAS.length][0];
        setAba(proxima);
        window.location.hash = proxima;
        sessionStorage.setItem("warroom_aba", proxima);
      }
    }
    window.addEventListener("keydown", aoTecla);
    return () => window.removeEventListener("keydown", aoTecla);
  }, []);

  const isMobileView = filme
    ? false
    : modoDispositivo === "mobile" || (modoDispositivo === "auto" && isMobileScreen);
  const actual = ABAS.find(([id]) => id === aba) || ABAS[0];
  const abaDeApoioActiva = APOIO.some(([id]) => id === aba);
  const emailSessao = sessao.utilizador?.email;
  const perfilSessao = sessao.utilizador?.perfil;
  const campanhaCurta = sessao.utilizador?.campanha_id
    ? String(sessao.utilizador.campanha_id).slice(0, 8)
    : "";

  const mudarAba = (novaAba) => {
    setAba(novaAba);
    setMenuAberto(false);
    if (typeof window !== "undefined") {
      window.location.hash = novaAba;
      sessionStorage.setItem("warroom_aba", novaAba);
    }
  };

  const mudarPlano = (novoPlano) => {
    setPlano(novoPlano);
    sessionStorage.setItem("warroom_plano", novoPlano);
  };

  const alternarModo = (novoModo) => {
    setModoDispositivo(novoModo);
    if (typeof window !== "undefined") {
      localStorage.setItem("warroom_device_mode", novoModo);
    }
  };

  if (!sessao.ativa && (!consulta || pedirLogin)) {
    return (
      <Entrada
        onEntrar={async (credenciais) => {
          await sessao.entrar(credenciais);
          sessionStorage.removeItem(CONSULTA_KEY);
          setConsulta(false);
          setPedirLogin(false);
        }}
        onConsulta={() => {
          sessionStorage.setItem(CONSULTA_KEY, "1");
          setConsulta(true);
          setPedirLogin(false);
        }}
        onFilme={() => {
          setFilmeAuto(true);
          setPassoFilme(0);
          setFilme(true);
        }}
      />
    );
  }

  const narra = PASSOS_FILME[passoFilme] || PASSOS_FILME[0];

  return (
    <div className={`shell ${isMobileView ? "modo-mobile" : "modo-desktop"}${filme ? " filme-activo" : ""}${apresentar ? " modo-apresentacao" : ""}`}>
      <a className="salto" href="#conteudo">Saltar para o conteúdo</a>

      {/* Sidebar Desktop (Oculta no modo Mobile) */}
      {!isMobileView && (
        <aside className="rail">
          <div className="brand">
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <IconeAngolaEmblema size={26} />
              <div>
                <p className="eyebrow">Angola 2027</p>
                <strong>Sala de comando</strong>
              </div>
            </div>
          </div>

          <nav className="tabs" aria-label="Secções">
            <p className="nav-rotulo">Decisão</p>
            {DECISAO.map(([id, nome, nota, Icone]) => (
              <button
                key={id}
                type="button"
                className={aba === id ? "active chefe" : "chefe"}
                aria-current={aba === id ? "page" : undefined}
                onClick={() => mudarAba(id)}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <Icone size={18} />
                  <div>
                    <span>{nome}</span>
                    <small>{nota}</small>
                  </div>
                </div>
              </button>
            ))}

            <p className="nav-rotulo">Apoio</p>
            {APOIO.map(([id, nome, nota, Icone]) => (
              <button
                key={id}
                type="button"
                className={aba === id ? "active" : ""}
                aria-current={aba === id ? "page" : undefined}
                onClick={() => mudarAba(id)}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <Icone size={18} />
                  <div>
                    <span>{nome}</span>
                    <small>{nota}</small>
                  </div>
                </div>
              </button>
            ))}
          </nav>

          <footer className="rail-pe">
            <p>Proveniência dos Dados</p>
            <ul>
              <li><Selo tipo="OFICIAL" /> <span>CNE, INE Projeções</span></li>
              <li><Selo tipo="ESTIMADO" /> <span>Agregações de base</span></li>
              <li><Selo tipo="SIMULADO" /> <span>Cenários de teste</span></li>
            </ul>
          </footer>
        </aside>
      )}

      {/* Área Central / Workspace */}
      <div className="workspace" id="conteudo">
        {/* Cabeçalho */}
        <header className="top">
          <div className="top-identidade">
            <div className="produto-marca">
              {isMobileView && <IconeAngolaEmblema size={22} />}
              <div className="produto-marca-texto">
                <p className="eyebrow">GPS Eleitoral · Angola 2027</p>
                <span className="produto-versao">Versão Comercial 2.0</span>
              </div>
            </div>
            <h1>{actual[1]}</h1>
            <p className="lede">{actual[2]}</p>
          </div>

          <div className="top-acoes">
            {laboratorio && (
              <div className="btn-group modo-switch" title="Laboratório: alterne Desktop e Mobile">
                <button
                  type="button"
                  className={modoDispositivo === "desktop" ? "activa" : ""}
                  onClick={() => alternarModo("desktop")}
                  title="Forçar visualização em ecrã largo (Desktop)"
                >
                  <IconeDesktop size={14} /> Desktop
                </button>
                <button
                  type="button"
                  className={modoDispositivo === "mobile" ? "activa" : ""}
                  onClick={() => alternarModo("mobile")}
                  title="Forçar modo compacto (Mobile Touch)"
                >
                  <IconeMobile size={14} /> Mobile
                </button>
                <button
                  type="button"
                  className={modoDispositivo === "auto" ? "activa" : ""}
                  onClick={() => alternarModo("auto")}
                  title="Adaptar automaticamente ao tamanho da janela"
                >
                  <IconeAuto size={14} /> Auto
                </button>
              </div>
            )}

            <button
              className="ghost btn-apresentar"
              type="button"
              onClick={() => setApresentar((v) => !v)}
              title="Modo apresentação (tecla P). Setas mudam de separador, F ecrã inteiro, Esc sai."
              aria-pressed={apresentar}
            >
              {apresentar ? "Sair da apresentação" : "Apresentar"}
            </button>
            <span className="badge badge-media">SKU {plano}</span>

            <div className="conta-campanha">
              <div className={`session ${sessao.ativa ? "on" : ""}`}>
                <i />
                <span>{sessao.ativa ? emailSessao || "Sessão activa" : "Consulta CNE"}</span>
              </div>
              {sessao.ativa && (
                <span className="conta-meta">
                  {perfilSessao || "ANALISTA"}
                  {campanhaCurta ? ` · ${campanhaCurta}` : ""}
                </span>
              )}
              {sessao.ativa ? (
                <button
                  className="ghost"
                  type="button"
                  onClick={() => {
                    setFilme(false);
                    setFilmeAuto(true);
                    setPassoFilme(0);
                    sessao.sair();
                    sessionStorage.removeItem(CONSULTA_KEY);
                    setConsulta(false);
                  }}
                >
                  Sair
                </button>
              ) : (
                <button className="primary" type="button" onClick={() => setPedirLogin(true)}>
                  Entrar
                </button>
              )}
            </div>
          </div>
        </header>

        {dados.erro && (
          <div className="faixa">
            <Aviso>{`A API não respondeu: ${dados.erro}`}</Aviso>
            <button className="ghost" type="button" onClick={dados.recarregar}>Tentar de novo</button>
          </div>
        )}

        {/* Conteúdo Dinâmico das Abas */}
        <ErrorBoundary key={aba}>
          <Suspense fallback={<p className="lede" role="status" style={{ padding: "2rem" }}>A carregar…</p>}>
          {aba === "comando" && (
            <Comando dados={dados} territorio={territorio} plano={plano} setPlano={mudarPlano} versao={versao} setVersao={setVersao} pedidoEscala={filme ? PASSOS_FILME[passoFilme]?.escala : ""} />
          )}
          {aba === "hondt" && (
            <Hondt hondtGeral={dados.hondtGeral} contorno={dados.contorno} territorio={territorio} />
          )}
          {aba === "panorama" && <Panorama />}
          {aba === "diad" && <DiaD plano={plano} sessao={sessao} />}
          {aba === "redes" && <Redes />}
          {aba === "planos" && <Planos planos={dados.planos} plano={plano} setPlano={mudarPlano} />}
          {aba === "discurso" && <Discursos plano={plano} sessao={sessao} />}
          {aba === "eleitor" && <Eleitor />}
          </Suspense>
        </ErrorBoundary>
      </div>

      {/* Barra de Navegação Inferior (Mobile Dock) */}
      {isMobileView && (
        <nav className="mobile-dock" aria-label="Navegação móvel principal">
          <button
            type="button"
            className={aba === "comando" ? "dock-item activa" : "dock-item"}
            onClick={() => mudarAba("comando")}
          >
            <span className="dock-icon"><IconeDashboard size={20} /></span>
            <span className="dock-label">Dashboard</span>
          </button>

          <button
            type="button"
            className={aba === "panorama" ? "dock-item activa" : "dock-item"}
            onClick={() => mudarAba("panorama")}
          >
            <span className="dock-icon"><IconeHondt size={20} /></span>
            <span className="dock-label">Panorama</span>
          </button>

          <button
            type="button"
            className={aba === "hondt" ? "dock-item activa" : "dock-item"}
            onClick={() => mudarAba("hondt")}
          >
            <span className="dock-icon"><IconeHondt size={20} /></span>
            <span className="dock-label">Hondt</span>
          </button>

          <button
            type="button"
            className={aba === "diad" ? "dock-item activa" : "dock-item"}
            onClick={() => mudarAba("diad")}
          >
            <span className="dock-icon"><IconeDiaD size={20} /></span>
            <span className="dock-label">Dia D</span>
          </button>

          <button
            type="button"
            className={menuAberto || abaDeApoioActiva ? "dock-item activa" : "dock-item"}
            onClick={() => setMenuAberto((v) => !v)}
          >
            <span className="dock-icon"><IconeMenu size={20} /></span>
            <span className="dock-label">{abaDeApoioActiva ? actual[1] : "Mais"}</span>
          </button>
        </nav>
      )}

      {/* Drawer Móvel de Apoio / Configurações */}
      {isMobileView && menuAberto && (
        <div className="mobile-drawer-overlay" onClick={() => setMenuAberto(false)}>
          <div className="mobile-drawer-content" onClick={(e) => e.stopPropagation()}>
            <div className="mobile-drawer-header">
              <div>
                <p className="eyebrow">Menu de Apoio</p>
                <h3>Módulos & Configuração</h3>
              </div>
              <button
                type="button"
                className="aviso-fechar"
                onClick={() => setMenuAberto(false)}
                aria-label="Fechar menu móvel"
              >
                <IconeFechar size={18} />
              </button>
            </div>

            <div className="mobile-drawer-grid">
              <p className="nav-rotulo">Módulos de Apoio</p>
              {APOIO.map(([id, nome, nota, Icone]) => (
                <button
                  key={id}
                  type="button"
                  className={`mobile-menu-card ${aba === id ? "activa" : ""}`}
                  onClick={() => mudarAba(id)}
                >
                  <span className="menu-card-icon"><Icone size={20} /></span>
                  <div>
                    <strong>{nome}</strong>
                    <p className="muted">{nota}</p>
                  </div>
                </button>
              ))}

              {laboratorio && (
                <>
                  <p className="nav-rotulo" style={{ marginTop: "12px" }}>Modo de Visualização</p>
                  <div className="btn-group" style={{ width: "100%", justifyContent: "center" }}>
                    <button
                      type="button"
                      className={modoDispositivo === "desktop" ? "activa" : ""}
                      onClick={() => alternarModo("desktop")}
                      style={{ flex: 1, padding: "8px" }}
                    >
                      <IconeDesktop size={14} /> Desktop
                    </button>
                    <button
                      type="button"
                      className={modoDispositivo === "mobile" ? "activa" : ""}
                      onClick={() => alternarModo("mobile")}
                      style={{ flex: 1, padding: "8px" }}
                    >
                      <IconeMobile size={14} /> Mobile
                    </button>
                    <button
                      type="button"
                      className={modoDispositivo === "auto" ? "activa" : ""}
                      onClick={() => alternarModo("auto")}
                      style={{ flex: 1, padding: "8px" }}
                    >
                      <IconeAuto size={14} /> Auto
                    </button>
                  </div>
                </>
              )}

              <div style={{ marginTop: "16px", padding: "12px", background: "rgba(0,0,0,0.3)", borderRadius: "var(--radius-sm)" }}>
                <p style={{ fontSize: "11px", color: "var(--muted)", margin: "0 0 6px" }}>PROVENIÊNCIA DOS DADOS</p>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                  <Selo tipo="OFICIAL" />
                  <Selo tipo="ESTIMADO" />
                  <Selo tipo="SIMULADO" />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {filme && (
        <FilmeNarra
          passo={passoFilme}
          total={PASSOS_FILME.length}
          titulo={narra.titulo}
          fala={narra.fala}
          onParar={() => {
            setFilme(false);
            setFilmeAuto(true);
            setPassoFilme(0);
          }}
          onAnterior={() => {
            setFilmeAuto(false);
            setPassoFilme((atual) => Math.max(0, atual - 1));
          }}
          onSeguinte={() => {
            setFilmeAuto(false);
            setPassoFilme((atual) => Math.min(PASSOS_FILME.length - 1, atual + 1));
          }}
        />
      )}
    </div>
  );
}
