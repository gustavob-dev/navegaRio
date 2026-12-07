// Módulo de Alertas — Q3 (perigos no raio do barco) e Q4 (reportar, confirmar e remover).
// Doc. 4.2.4 e 4.2.5. Atende RF01, RF02, RN01 e RN03.
//
// Garantias (Doc. 4.1.2): toda escrita em alertas usa w:majority e a leitura da Q3 usa
// readConcern "majority": um alerta mostrado ao usuário não some numa troca de primário.

import { haversineKm, ponto } from "../../compartilhado/geo.js";
import { ErroHttp } from "../../compartilhado/erros.js";

export const RAIO_PADRAO_M = 5_000; // RF01
export const RAIO_MAXIMO_M = 10_000; // RN03
export const LIMITE_ALERTAS = 50;
export const VIDA_UTIL_MS = 48 * 3600 * 1000; // RN01
export const MAX_CONFIRMACOES_EMBUTIDAS = 50;
export const TIPOS_PERIGO = ["banco_de_areia", "tronco", "area_rasa"];

/** Campos controlados pela API; atributos opcionais por tipo (RNF06) não podem sobrescrevê-los. */
const CAMPOS_RESERVADOS = new Set([
  "_id", "tipo", "descricao", "localizacao", "viagemId", "reportadoPor",
  "criadoEm", "expiraEm", "confirmacoes", "totalConfirmacoes",
]);
const MAX_ATRIBUTOS = 10;

const MAJORITY = { writeConcern: { w: "majority" } };

/** RN03: raio padrão de 5 km; qualquer valor acima de 10 km é reduzido a 10 km. */
export function normalizarRaio(raio) {
  if (raio === undefined || raio === null || raio === "") return RAIO_PADRAO_M;
  const n = Number(raio);
  if (!Number.isFinite(n) || n <= 0) throw new ErroHttp(400, "RAIO_INVALIDO", "raio deve ser um número de metros > 0");
  return Math.min(n, RAIO_MAXIMO_M);
}

/**
 * Q3 — alertas ainda válidos no raio da posição atual do barco, do mais próximo ao mais distante.
 * A busca é sempre ancorada na viagem, nunca em uma coordenada livre.
 */
export async function buscarAlertasNoRaio(db, viagemId, raioPedido, agora = new Date()) {
  const raioAplicadoM = normalizarRaio(raioPedido);
  const raioPedidoM = raioPedido === undefined || raioPedido === "" ? RAIO_PADRAO_M : Number(raioPedido);

  const v = await db.collection("viagens").findOne({ _id: viagemId }, { projection: { ultimaPosicao: 1 } });
  if (!v) throw new ErroHttp(404, "VIAGEM_NAO_ENCONTRADA", "viagem não encontrada");

  const base = { viagemId, raioPedidoM, raioAplicadoM, centro: v.ultimaPosicao ? v.ultimaPosicao.localizacao : null };
  if (!v.ultimaPosicao) return { ...base, alertas: [] }; // barco ainda sem sinal

  const centro = v.ultimaPosicao.localizacao;
  const alertas = await db
    .collection("alertas")
    .find(
      {
        localizacao: { $near: { $geometry: centro, $maxDistance: raioAplicadoM } }, // índice I4
        expiraEm: { $gt: agora }, // RN01: o TTL roda a cada ~60 s; esconde vencidos ainda não removidos
      },
      {
        // reportadoPor e confirmacoes ficam fora para não expor quem reportou (Doc. 4.3.5)
        projection: { reportadoPor: 0, confirmacoes: 0 },
        readConcern: { level: "majority" },
        limit: LIMITE_ALERTAS,
      },
    )
    .toArray();

  for (const a of alertas) {
    a.distanciaM = Math.round(haversineKm(centro.coordinates, a.localizacao.coordinates) * 1000);
  }
  return { ...base, alertas };
}

/** Atributos opcionais por tipo de perigo (RNF06), ex.: { profundidadeEstimadaM: 1.2 }. */
function lerAtributos(atributos) {
  if (atributos === undefined || atributos === null) return {};
  if (typeof atributos !== "object" || Array.isArray(atributos)) {
    throw new ErroHttp(400, "ATRIBUTOS_INVALIDOS", "atributos deve ser um objeto");
  }
  const entradas = Object.entries(atributos);
  if (entradas.length > MAX_ATRIBUTOS) {
    throw new ErroHttp(400, "ATRIBUTOS_INVALIDOS", `no máximo ${MAX_ATRIBUTOS} atributos`);
  }
  for (const [k, val] of entradas) {
    if (CAMPOS_RESERVADOS.has(k) || k.startsWith("$") || k.includes(".") || k.length > 40) {
      throw new ErroHttp(400, "ATRIBUTOS_INVALIDOS", `atributo não permitido: ${k}`);
    }
    if (!["string", "number", "boolean"].includes(typeof val)) {
      throw new ErroHttp(400, "ATRIBUTOS_INVALIDOS", `atributo ${k} deve ser texto, número ou booleano`);
    }
  }
  return atributos;
}

/** Q4a — reportar perigo (RF02). Nasce com expiraEm = agora + 48 h (RN01). */
export async function reportarAlerta(db, { tipo, descricao, coords, viagemId, usuarioId, atributos }, agora = new Date()) {
  if (!TIPOS_PERIGO.includes(tipo)) {
    throw new ErroHttp(400, "TIPO_INVALIDO", `tipo deve ser um de: ${TIPOS_PERIGO.join(", ")}`);
  }
  if (typeof descricao !== "string" || descricao.trim().length < 3 || descricao.length > 500) {
    throw new ErroHttp(400, "DESCRICAO_INVALIDA", "descricao deve ter entre 3 e 500 caracteres");
  }
  const doc = {
    tipo,
    descricao: descricao.trim(),
    ...lerAtributos(atributos),
    localizacao: ponto(coords),
    viagemId,
    reportadoPor: usuarioId,
    criadoEm: agora,
    expiraEm: new Date(agora.getTime() + VIDA_UTIL_MS),
    confirmacoes: [],
    totalConfirmacoes: 0,
  };
  await db.collection("alertas").insertOne(doc, MAJORITY);
  const { reportadoPor, confirmacoes, ...publico } = doc;
  return publico;
}

/**
 * Q4b — confirmar perigo de outro usuário (RN01: renova o prazo por mais 48 h).
 * Uma única escrita atômica num único documento; os filtros impedem que o alerta vencido
 * "ressuscite", que o autor confirme o próprio alerta e que o mesmo usuário confirme duas vezes.
 * (findOneAndUpdate é a mesma operação atômica do updateOne do documento, devolvendo o resultado.)
 */
export async function confirmarAlerta(db, { alertaId, usuarioId, viagemId }, agora = new Date()) {
  const alertas = db.collection("alertas");
  const expiraEm = new Date(agora.getTime() + VIDA_UTIL_MS);

  const atualizado = await alertas.findOneAndUpdate(
    {
      _id: alertaId,
      expiraEm: { $gt: agora },
      reportadoPor: { $ne: usuarioId },
      "confirmacoes.usuarioId": { $ne: usuarioId },
    },
    {
      $push: {
        confirmacoes: {
          $each: [{ usuarioId, viagemId: viagemId ?? null, em: agora }],
          $slice: -MAX_CONFIRMACOES_EMBUTIDAS,
        },
      },
      $inc: { totalConfirmacoes: 1 },
      $set: { expiraEm },
    },
    { ...MAJORITY, returnDocument: "after", projection: { expiraEm: 1, totalConfirmacoes: 1 } },
  );
  if (atualizado) return atualizado;

  // matchedCount = 0: nada foi alterado. Descobre o motivo só para a resposta.
  const atual = await alertas.findOne(
    { _id: alertaId },
    { projection: { expiraEm: 1, reportadoPor: 1, confirmacoes: { $elemMatch: { usuarioId } } } },
  );
  if (!atual || atual.expiraEm <= agora) {
    throw new ErroHttp(404, "ALERTA_NAO_ENCONTRADO", "alerta inexistente ou já vencido");
  }
  if (atual.reportadoPor && atual.reportadoPor.equals(usuarioId)) {
    throw new ErroHttp(409, "AUTOCONFIRMACAO", "o autor não pode confirmar o próprio alerta");
  }
  throw new ErroHttp(409, "CONFIRMACAO_DUPLICADA", "este usuário já confirmou o alerta");
}

/** Q4c — remoção de alerta indevido pelo administrador. */
export async function removerAlerta(db, alertaId) {
  const r = await db.collection("alertas").deleteOne({ _id: alertaId }, MAJORITY);
  if (r.deletedCount === 0) throw new ErroHttp(404, "ALERTA_NAO_ENCONTRADO", "alerta não encontrado");
}
