/**
 * Fila das atas assinadas que ainda não chegaram à central.
 * A ata só sai da fila quando a API confirma. O reenvio é seguro: mesmo id e mesmo conteúdo
 * devolvem "duplicada", não uma segunda ata.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { apiService } from './api';

const CHAVE = 'dia_d_atas_pendentes_v1';
let operacao = Promise.resolve();
let envioEmCurso = null;

function emSerie(tarefa) {
  const actual = operacao.then(tarefa, tarefa);
  operacao = actual.then(() => undefined, () => undefined);
  return actual;
}

async function ler() {
  const bruto = await AsyncStorage.getItem(CHAVE);
  return bruto ? JSON.parse(bruto) : [];
}

/** A câmara grava em cache, que o sistema pode limpar antes de haver rede. */
async function guardarFoto(uri, id) {
  const pasta = `${FileSystem.documentDirectory}atas/`;
  await FileSystem.makeDirectoryAsync(pasta, { intermediates: true });
  const destino = `${pasta}${id}.jpg`;
  await FileSystem.copyAsync({ from: uri, to: destino });
  return destino;
}

async function transmitir(item) {
  const { payload } = item;
  if (!item.uploadOk) {
    const ticket = await apiService.pedirTicketUploadAta({
      nomeArquivo: `ata-mesa-${payload.mesa_numero}.jpg`,
      mimeType: item.fotoMime || 'image/jpeg',
      tamanhoBytes: Math.max(item.fotoTamanho || 0, 1),
      sha256: payload.foto_hash_sha256,
    });
    const enviado = await apiService.enviarBinarioAta(ticket.upload_url, item.fotoUri, item.fotoMime);
    if (enviado.sha256 !== payload.foto_hash_sha256) {
      throw new Error('A fotografia recebida pela central não corresponde à que foi assinada.');
    }
    // O URL não entra na assinatura; pode ser preenchido depois de assinar.
    payload.foto_ata_url = ticket.public_url;
    item.uploadOk = true;
  }
  return apiService.submeterAta(payload);
}

async function reenviarTodas() {
  let enviadas = 0;
  let erro = null;
  for (const item of await ler()) {
    try {
      await transmitir(item);
      await emSerie(async () => {
        const fila = await ler();
        await AsyncStorage.setItem(CHAVE, JSON.stringify(fila.filter((x) => x.payload.id !== item.payload.id)));
      });
      await FileSystem.deleteAsync(item.fotoUri, { idempotent: true });
      enviadas += 1;
    } catch (exc) {
      erro = exc.message;
      await emSerie(async () => {
        const fila = await ler();
        const actualizada = fila.map((x) =>
          x.payload.id === item.payload.id ? { ...x, ...item, motivo: exc.message } : x
        );
        await AsyncStorage.setItem(CHAVE, JSON.stringify(actualizada));
      });
    }
  }
  return { enviadas, pendentes: (await ler()).length, erro };
}

export const filaAtas = {
  async guardar({ payload, fotoUri, fotoMime, fotoTamanho }) {
    const uri = await guardarFoto(fotoUri, payload.id);
    await emSerie(async () => {
      const fila = await ler();
      fila.push({ payload, fotoUri: uri, fotoMime, fotoTamanho, uploadOk: false, guardado_em: new Date().toISOString() });
      await AsyncStorage.setItem(CHAVE, JSON.stringify(fila));
    });
  },

  async contar() {
    return (await ler()).length;
  },

  async estaPendente(id) {
    return (await ler()).some((x) => x.payload.id === id);
  },

  reenviar() {
    if (!envioEmCurso) {
      envioEmCurso = reenviarTodas().finally(() => {
        envioEmCurso = null;
      });
    }
    return envioEmCurso;
  },
};
