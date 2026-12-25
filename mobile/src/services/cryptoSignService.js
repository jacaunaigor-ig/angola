/**
 * Serviço Criptográfico do Fiscal de Mesa e Cadeia de Custódia (Ed25519 + SHA-256).
 * 
 * Implementa:
 * 1. Geração de par de chaves assimétricas Ed25519 armazenado no SecureStore (Keystore/Keychain).
 * 2. Cálculo do hash SHA-256 da fotografia da ata.
 * 3. Assinatura digital destacada (Ed25519 detached signature) do pacote canônico da ata.
 */

import nacl from 'tweetnacl';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';

const KEY_ED25519_SECRET = 'delegado_ed25519_secret_key';
const KEY_ED25519_PUBLIC = 'delegado_ed25519_public_key';

// Utilitários de conversão Uint8Array <-> Hex
function toHex(uint8Array) {
  return Array.from(uint8Array)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(hexString) {
  const clean = hexString.trim();
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < clean.length; i += 2) {
    bytes[i / 2] = parseInt(clean.substr(i, 2), 16);
  }
  return bytes;
}

const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function base64ParaBytes(texto) {
  const limpo = texto.replace(/[^A-Za-z0-9+/]/g, '');
  const bytes = new Uint8Array(Math.floor((limpo.length * 3) / 4));
  let acumulado = 0;
  let bits = 0;
  let pos = 0;
  for (let i = 0; i < limpo.length; i += 1) {
    acumulado = ((acumulado << 6) | ALFABETO.indexOf(limpo[i])) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes[pos] = (acumulado >> bits) & 0xff;
      pos += 1;
    }
  }
  return bytes;
}

export const cryptoSignService = {
  /**
   * Obtém o par de chaves Ed25519 do fiscal ou gera um novo par no primeiro uso.
   * Armazena de forma criptografada no hardware seguro do dispositivo.
   */
  async obterOuCriarIdentidadeFiscal() {
    try {
      const pubSalva = await SecureStore.getItemAsync(KEY_ED25519_PUBLIC);
      const secSalva = await SecureStore.getItemAsync(KEY_ED25519_SECRET);

      if (pubSalva && secSalva) {
        return {
          publicKeyHex: pubSalva,
          secretKeyHex: secSalva,
          recuperada: true,
        };
      }
    } catch {
      // SecureStore indisponível em ambiente web/mock
    }

    // Gera um novo par de chaves Ed25519
    const keyPair = nacl.sign.keyPair();
    const pubHex = toHex(keyPair.publicKey);
    const secHex = toHex(keyPair.secretKey);

    try {
      await SecureStore.setItemAsync(KEY_ED25519_PUBLIC, pubHex);
      await SecureStore.setItemAsync(KEY_ED25519_SECRET, secHex);
    } catch {
      // Ignora erro se estiver em mock/preview
    }

    return {
      publicKeyHex: pubHex,
      secretKeyHex: secHex,
      recuperada: false,
    };
  },

  /**
   * Monta o texto canônico determinístico da ata e assina com a chave Ed25519.
   */
  async assinarAtaApuramento(dados) {
    const identidade = await this.obterOuCriarIdentidadeFiscal();
    const secretKeyBytes = fromHex(identidade.secretKeyHex);

    const lonStr = dados.localizacao?.longitude !== undefined ? Number(dados.localizacao.longitude).toFixed(6) : '0.000000';
    const latStr = dados.localizacao?.latitude !== undefined ? Number(dados.localizacao.latitude).toFixed(6) : '0.000000';

    const elementos = [
      String(dados.local_voto_id || '').trim().toLowerCase(),
      String(parseInt(dados.mesa_numero, 10) || 1),
      String(parseInt(dados.votos_favoraveis, 10) || 0),
      String(parseInt(dados.votos_oponentes, 10) || 0),
      String(parseInt(dados.votos_nulos, 10) || 0),
      String(parseInt(dados.votos_brancos, 10) || 0),
      String(parseInt(dados.total_votantes, 10) || 0),
      String(dados.foto_hash_sha256 || '').trim().toLowerCase(),
      String(dados.registado_em || '').trim(),
      lonStr,
      latStr,
    ];

    const textoCanonico = elementos.join('|');
    const msgBytes = new TextEncoder().encode(textoCanonico);

    // Calcula a assinatura Ed25519 destacada (64 bytes)
    const assinaturaBytes = nacl.sign.detached(msgBytes, secretKeyBytes);
    const assinaturaHex = toHex(assinaturaBytes);

    // Calcula também o hash SHA-256 do digest canônico
    const dadosHashSha256 = await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      textoCanonico
    );

    return {
      assinatura_digital_ed25519: assinaturaHex,
      chave_publica_delegado_ed25519: identidade.publicKeyHex,
      dados_hash_sha256: dadosHashSha256,
      texto_canonico_assinado: textoCanonico,
    };
  },

  /**
   * SHA-256 dos bytes da fotografia, igual ao que a API calcula ao recebê-la.
   * Se o ficheiro não puder ser lido, falha: um hash inventado anularia a prova.
   */
  async calcularHashFotoAta(uri) {
    if (!uri) throw new Error('Fotografia da ata em falta.');
    const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
    const resumo = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, base64ParaBytes(base64));
    return toHex(new Uint8Array(resumo));
  },
};
