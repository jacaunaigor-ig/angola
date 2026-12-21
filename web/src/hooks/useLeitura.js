import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api.js";

const CADA_MS = 30 * 60 * 1000; // pergunta à API de 30 em 30 minutos; a API só renova a cada 6 h
const SONDAR_MS = 4000; // enquanto a API prepara a leitura, volta a perguntar a cada 4 s
const MAX_SONDAGENS = 30;

export function useLeitura() {
  const [estado, setEstado] = useState({ carregando: true, erro: "", aviso: "", leitura: null, aActualizar: false });
  const vivo = useRef(true);
  const sondagens = useRef(0);
  const temporizador = useRef(null);

  const carregar = useCallback((forcar = false) => {
    clearTimeout(temporizador.current);
    setEstado((e) => ({ ...e, aActualizar: forcar || e.aActualizar }));
    return api(`/api/midias/diario${forcar ? "?forcar=true" : ""}`)
      .then((payload) => {
        if (!vivo.current) return;
        const semLeitura = Boolean(payload?.sem_leitura);
        setEstado({
          carregando: false,
          erro: "",
          aviso: semLeitura ? payload.aviso || "" : "",
          leitura: semLeitura ? null : payload,
          aActualizar: Boolean(payload?.a_actualizar),
        });
        if (payload?.a_actualizar && sondagens.current < MAX_SONDAGENS) {
          sondagens.current += 1;
          temporizador.current = setTimeout(() => carregar(), SONDAR_MS);
        } else {
          sondagens.current = 0;
        }
      })
      .catch((exc) => {
        if (vivo.current) {
          setEstado((e) => ({ carregando: false, erro: exc.message || "Sem leitura.", aviso: "", leitura: e.leitura, aActualizar: false }));
        }
      });
  }, []);

  useEffect(() => {
    vivo.current = true;
    carregar();
    const id = setInterval(() => carregar(), CADA_MS);
    const aoVoltar = () => {
      if (document.visibilityState === "visible") carregar();
    };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      vivo.current = false;
      clearInterval(id);
      clearTimeout(temporizador.current);
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, [carregar]);

  return { ...estado, actualizar: () => carregar(true) };
}
