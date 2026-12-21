import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api.js";

const CADA_MS = 30 * 60 * 1000; // volta a perguntar à API de 30 em 30 minutos; a API só renova a cada 6 h

export function useLeitura() {
  const [estado, setEstado] = useState({ carregando: true, erro: "", leitura: null, aActualizar: false });
  const vivo = useRef(true);

  const carregar = useCallback((forcar = false) => {
    setEstado((e) => ({ ...e, aActualizar: forcar }));
    return api(`/api/midias/diario${forcar ? "?forcar=true" : ""}`)
      .then((leitura) => {
        if (vivo.current) setEstado({ carregando: false, erro: "", leitura, aActualizar: false });
      })
      .catch((exc) => {
        if (vivo.current) {
          setEstado((e) => ({ carregando: false, erro: exc.message || "Sem leitura.", leitura: e.leitura, aActualizar: false }));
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
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, [carregar]);

  return { ...estado, actualizar: () => carregar(true) };
}
