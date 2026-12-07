// Módulo de Ingestão de GPS — Q1: ingestão de coordenada com validação de velocidade.
// Doc. 4.2.2. Atende RF01 e RN02.
//
// Custo por coordenada: 1 leitura por _id em viagens + 1 insert em posicoes + 1 update em viagens,
// sem tocar no histórico. Telemetria grava com w:1 (latência mínima, RNF01; Doc. 4.1.2).

import { haversineKm, ponto } from "../../compartilhado/geo.js";
import { ErroHttp } from "../../compartilhado/erros.js";

/** RN02: acima disso a coordenada não é de um barco (ex.: avião). */
export const VELOCIDADE_MAXIMA_KMH = 80;
/** Pontos com carimbo de tempo além disso no futuro são rejeitados (relógio do celular errado). */
export const TOLERANCIA_FUTURO_MS = 2 * 60 * 1000;
/** Janela de velocidades usada no ETA da Q2. */
export const JANELA_VELOCIDADES = 10;

const W1 = { writeConcern: { w: 1 } };
const arredondar = (n, casas = 2) => Math.round(n * 10 ** casas) / 10 ** casas;

/**
 * Valida (RN02) e grava uma coordenada.
 * @param {import("mongodb").Db} db
 * @param {object} p
 * @param {import("mongodb").ObjectId} p.viagemId  vem do token do embarque (usuarios.viagemAtualId)
 * @param {import("mongodb").ObjectId} p.usuarioId só auditoria, nunca exibido
 * @param {"passageiro"|"simulador"} p.origem
 * @param {[number, number]} p.coords [longitude, latitude]
 * @param {Date} p.ts
 */
export async function registrarPosicao(db, { viagemId, usuarioId, origem = "passageiro", coords, ts, agora = new Date() }) {
  if (!(ts instanceof Date) || Number.isNaN(ts.getTime())) {
    throw new ErroHttp(400, "TS_INVALIDO", "ts deve ser uma data ISO 8601");
  }
  if (ts.getTime() - agora.getTime() > TOLERANCIA_FUTURO_MS) {
    throw new ErroHttp(422, "TS_NO_FUTURO", "carimbo de tempo no futuro; verifique o relógio do aparelho");
  }

  const viagens = db.collection("viagens");

  // 1) Última posição aceita: um único documento, lido pelo _id (índice I1)
  const v = await viagens.findOne({ _id: viagemId, status: "em_transito" }, { projection: { ultimaPosicao: 1 } });
  if (!v) throw new ErroHttp(409, "VIAGEM_NAO_EM_TRANSITO", "a viagem do embarque não está em trânsito");

  // 2) RN02: velocidade entre o ponto anterior e o novo. O primeiro ponto é aceito sem comparação.
  let kmh = null;
  if (v.ultimaPosicao) {
    const horas = (ts.getTime() - v.ultimaPosicao.ts.getTime()) / 3_600_000;
    if (horas <= 0) {
      throw new ErroHttp(409, "PONTO_FORA_DE_ORDEM", "já existe posição mais recente para esta viagem", {
        ultimoTs: v.ultimaPosicao.ts,
      });
    }
    kmh = arredondar(haversineKm(v.ultimaPosicao.localizacao.coordinates, coords) / horas);
    if (kmh > VELOCIDADE_MAXIMA_KMH) {
      throw new ErroHttp(422, "RN02_VELOCIDADE_INCOMPATIVEL", "velocidade incompatível com navegação fluvial", {
        velocidadeKmh: kmh,
        limiteKmh: VELOCIDADE_MAXIMA_KMH,
      });
    }
  }

  const localizacao = ponto(coords);

  // 3) Histórico: coleção time-series (viagemId é o metaField)
  await db
    .collection("posicoes")
    .insertOne({ ts, viagemId, localizacao, velocidadeKmh: kmh, origem, usuarioId }, W1);

  // 4) Posição atual + janela das 10 últimas velocidades (usada no ETA da Q2).
  //    O filtro por ts impede que um ponto atrasado sobrescreva uma posição mais recente.
  const r = await viagens.updateOne(
    { _id: viagemId, $or: [{ ultimaPosicao: null }, { "ultimaPosicao.ts": { $lt: ts } }] },
    {
      $set: { ultimaPosicao: { localizacao, ts, velocidadeKmh: kmh } },
      $push: { ultimasVelocidades: { $each: kmh === null ? [] : [kmh], $slice: -JANELA_VELOCIDADES } },
    },
    W1,
  );

  return { viagemId, ts, localizacao, velocidadeKmh: kmh, posicaoAtualAtualizada: r.modifiedCount === 1 };
}
