import { offlineStorage } from './offlineStorage';
import {
  API_BASE_URL as CONFIG_API,
  CAMPANHA_PADRAO_ID as CONFIG_CAMP,
  ATIVISTA_PADRAO_ID as CONFIG_ATIV,
} from './config';

export const API_BASE_URL = process.env.EXPO_PUBLIC_API_BASE_URL || CONFIG_API;
export const CAMPANHA_PADRAO_ID = process.env.EXPO_PUBLIC_CAMPAIGN_ID || CONFIG_CAMP;
export const ATIVISTA_PADRAO_ID = CONFIG_ATIV;

function origemApi() {
  return API_BASE_URL.replace(/\/api\/?$/, '');
}

async function authenticatedHeaders() {
  const token = await offlineStorage.obterToken();
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function mensagemDeErro(corpo, status) {
  const detalhe = corpo?.detail ?? corpo?.detalhes;
  if (typeof detalhe === 'string') return detalhe;
  return detalhe?.erro || corpo?.erro || `Erro HTTP ${status}`;
}

async function enviarVisitas(campanhaId, visitas, token) {
  const response = await fetch(`${API_BASE_URL}/sincronizar-visitas`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ campanha_id: campanhaId, visitas }),
  });
  const corpo = await response.json().catch(() => ({}));
  if (!response.ok) {
    const erro = new Error(mensagemDeErro(corpo, response.status));
    erro.status = response.status;
    throw erro;
  }
  if (!Array.isArray(corpo.ids_confirmados)) {
    throw new Error('A API não confirmou os IDs sincronizados; os dados locais foram preservados.');
  }
  return corpo;
}

/**
 * A API trata o lote de forma atómica: uma visita recusada (422/409) devolvia todas.
 * Nesse caso divide-se o lote até isolar a visita com problema, e as restantes seguem.
 */
async function enviarIsolandoRecusadas(campanhaId, visitas, token) {
  try {
    const corpo = await enviarVisitas(campanhaId, visitas, token);
    return { confirmados: corpo.ids_confirmados, recusadas: [] };
  } catch (erro) {
    if (erro.status !== 422 && erro.status !== 409) throw erro;
    if (visitas.length === 1) return { confirmados: [], recusadas: [{ id: visitas[0].id, motivo: erro.message }] };
    const meio = Math.ceil(visitas.length / 2);
    const a = await enviarIsolandoRecusadas(campanhaId, visitas.slice(0, meio), token);
    const b = await enviarIsolandoRecusadas(campanhaId, visitas.slice(meio), token);
    return { confirmados: [...a.confirmados, ...b.confirmados], recusadas: [...a.recusadas, ...b.recusadas] };
  }
}

let sincronizacaoEmCurso = null;

export const apiService = {
  async autenticar(email, senha, campanhaId = CAMPANHA_PADRAO_ID) {
    const response = await fetch(`${API_BASE_URL}/auth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, senha, campanha_id: campanhaId }),
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.detail || error.erro || `Falha de autenticação (HTTP ${response.status}).`);
    }
    const tokenData = await response.json();
    await offlineStorage.guardarToken(tokenData.access_token);
    await offlineStorage.guardarIdentidade({
      campanha_id: tokenData.campanha_id,
      ativista_id: tokenData.ativista_id,
    });
    return tokenData;
  },

  /**
   * Obtém resumo tático e dores por município para alimentar o BottomSheet
   */
  async obterResumoMunicipio(municipio, campanhaId = CAMPANHA_PADRAO_ID) {
    try {
      const identity = await offlineStorage.obterIdentidade();
      const activeCampaignId = identity?.campanha_id || campanhaId;
      const response = await fetch(
        `${API_BASE_URL}/municipios/${encodeURIComponent(municipio)}/resumo?campanha_id=${activeCampaignId}`,
        { method: 'GET', headers: await authenticatedHeaders() }
      );
      if (!response.ok) {
        const error = new Error(`HTTP error! status: ${response.status}`);
        error.status = response.status;
        throw error;
      }
      return await response.json();
    } catch (error) {
      if (error.status === 401 || error.status === 403) throw error;
      console.warn(`[API] Falha ao obter dados do município ${municipio}, usando dados locais offline:`, error.message);
      // Sem rede não há números: mostrar valores de exemplo levaria a decisões sobre dados inventados.
      return {
        sucesso: false,
        offline: true,
        municipio,
        indicador_risco: { cor: '⚪', status: 'SEM_DADOS', rotulo: 'Sem ligação: dados indisponíveis' },
        estrutura_eleitoral: null,
        inteligencia_campo: null,
      };
    }
  },

  /**
   * Busca assembleias próximas via PostGIS
   */
  async buscarLocaisProximos(longitude, latitude, raioMetros = 3000) {
    try {
      const response = await fetch(
        `${API_BASE_URL}/locais-proximos?longitude=${longitude}&latitude=${latitude}&raio_metros=${raioMetros}`,
        { method: 'GET', headers: { 'Content-Type': 'application/json' } }
      );
      if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
      const data = await response.json();
      if (data.locais && data.locais.length > 0) {
        await offlineStorage.cachearAssembleias(data.locais);
      }
      return data.locais || [];
    } catch (error) {
      console.warn('[API] Erro ao buscar locais online. Recuperando cache local:', error.message);
      return await offlineStorage.obterAssembleiasEmCache();
    }
  },

  /**
   * Envia a fila SQLite para POST /api/sincronizar-visitas.
   * O status local só muda após HTTP 200 com confirmação do backend.
   */
  sincronizarFilaOffline(campanhaId = CAMPANHA_PADRAO_ID) {
    // Ecrã, temporizador e tarefa em segundo plano partilham o mesmo envio.
    if (!sincronizacaoEmCurso) {
      sincronizacaoEmCurso = this._sincronizarFila(campanhaId).finally(() => {
        sincronizacaoEmCurso = null;
      });
    }
    return sincronizacaoEmCurso;
  },

  async _sincronizarFila(campanhaId) {
    const fila = await offlineStorage.obterFilaVisitas();
    if (fila.length === 0) {
      return { sucesso: true, mensagem: 'Fila vazia. Nada a sincronizar.', total: 0 };
    }

    try {
      const token = await offlineStorage.obterToken();
      if (!token) throw new Error('Autentique o dispositivo antes de sincronizar os dados.');
      const identity = await offlineStorage.obterIdentidade();
      const activeCampaignId = identity?.campanha_id || campanhaId;
      const { confirmados: idsConfirmados, recusadas } = await enviarIsolandoRecusadas(activeCampaignId, fila, token);

      for (const visit of fila.filter((item) => idsConfirmados.includes(item.id))) {
        for (const evidence of visit.evidencias || []) {
          const formData = new FormData();
          formData.append('evidence', {
            uri: evidence.uri,
            name: evidence.nome_arquivo,
            type: evidence.mime_type,
          });
          const upload = await fetch(
            `${API_BASE_URL}/visitas/${encodeURIComponent(visit.id)}/evidencias?id=${encodeURIComponent(evidence.id)}`,
            {
              method: 'POST',
              headers: { Authorization: `Bearer ${token}` },
              body: formData,
            }
          );
          if (!upload.ok) {
            const error = await upload.json().catch(() => ({}));
            throw new Error(error.detail || `Falha no envio da evidência (HTTP ${upload.status}).`);
          }
        }
      }

      await offlineStorage.confirmarSincronizacao(idsConfirmados);

      return {
        sucesso: recusadas.length === 0,
        erro: recusadas.length ? `${recusadas.length} visita(s) recusada(s): ${recusadas[0].motivo}` : undefined,
        recusadas,
        total_sincronizadas: idsConfirmados.length,
        total_pendentes: recusadas.length,
      };
    } catch (error) {
      console.error('[API Sync] Falha ao enviar fila para o servidor:', error.message);
      return {
        sucesso: false,
        erro: error.message,
        total_pendentes: fila.length,
      };
    }
  },

  /**
   * Submete a ata de apuramento da mesa eleitoral com geofencing
   */
  async submeterAta(payload) {
    const identity = await offlineStorage.obterIdentidade();
    const activeCampaignId = identity?.campanha_id || CAMPANHA_PADRAO_ID;
    const activeActivistId = identity?.ativista_id || ATIVISTA_PADRAO_ID;

    const body = {
      campanha_id: activeCampaignId,
      delegado_id: activeActivistId,
      ...payload,
    };

    const response = await fetch(`${API_BASE_URL}/dia-d/submeter-ata`, {
      method: 'POST',
      headers: await authenticatedHeaders(),
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errorJson = await response.json().catch(() => ({}));
      throw new Error(errorJson.detail || errorJson.erro || `Erro HTTP ${response.status}`);
    }

    return await response.json();
  },

  async pedirTicketUploadAta({ nomeArquivo, mimeType, tamanhoBytes, sha256 }) {
    const response = await fetch(`${API_BASE_URL}/evidencias/presigned-upload`, {
      method: 'POST',
      headers: await authenticatedHeaders(),
      body: JSON.stringify({
        tipo: 'ATA_APURAMENTO',
        nome_arquivo: nomeArquivo,
        mime_type: mimeType,
        tamanho_bytes: tamanhoBytes,
        sha256_esperado: sha256,
      }),
    });
    if (!response.ok) {
      const errorJson = await response.json().catch(() => ({}));
      throw new Error(errorJson.detail || `Ticket de upload recusado (HTTP ${response.status}).`);
    }
    return response.json();
  },

  async enviarBinarioAta(uploadUrl, fileUri, mimeType) {
    const url = uploadUrl.startsWith('http') ? uploadUrl : `${origemApi()}${uploadUrl}`;
    const ficheiro = await fetch(fileUri);
    const corpo = await ficheiro.blob();
    const response = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': mimeType || 'image/jpeg' },
      body: corpo,
    });
    if (!response.ok) {
      const errorJson = await response.json().catch(() => ({}));
      throw new Error(errorJson.detail || `Upload da fotografia falhou (HTTP ${response.status}).`);
    }
    return response.json();
  },
};
