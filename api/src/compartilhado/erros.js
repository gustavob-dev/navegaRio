// Erros de negócio com status HTTP e um código estável, para o frontend tratar cada caso.

import { ObjectId } from "mongodb";

export class ErroHttp extends Error {
  constructor(status, codigo, mensagem, detalhes) {
    super(mensagem);
    this.status = status;
    this.codigo = codigo;
    if (detalhes !== undefined) this.detalhes = detalhes;
  }
}

/** Converte texto em ObjectId ou responde 400. Aceita um ObjectId já pronto. */
export function lerObjectId(valor, campo = "id") {
  if (valor instanceof ObjectId) return valor;
  if (typeof valor === "string" && ObjectId.isValid(valor) && valor.length === 24) return new ObjectId(valor);
  throw new ErroHttp(400, "ID_INVALIDO", `${campo} inválido`);
}

/**
 * Middleware de erro do Express (montar depois de todas as rotas).
 * Erros de negócio viram { erro: { codigo, mensagem, detalhes } }; o resto vira 500
 * (ou 503 quando o replica set está sem primário, por exemplo durante uma eleição).
 */
// eslint-disable-next-line no-unused-vars
export function tratarErros(err, req, res, next) {
  if (err instanceof ErroHttp) {
    return res.status(err.status).json({ erro: { codigo: err.codigo, mensagem: err.message, detalhes: err.detalhes } });
  }
  if (err && err.type === "entity.parse.failed") {
    return res.status(400).json({ erro: { codigo: "JSON_INVALIDO", mensagem: "corpo da requisição não é JSON válido" } });
  }
  const semPrimario =
    err &&
    (err.name === "MongoServerSelectionError" ||
      err.name === "MongoNotConnectedError" ||
      (typeof err.hasErrorLabel === "function" && err.hasErrorLabel("RetryableWriteError")));
  if (semPrimario) {
    // Tabela 16: durante a eleição de um novo primário a API pede para tentar novamente.
    return res.status(503).json({ erro: { codigo: "BANCO_INDISPONIVEL", mensagem: "banco em failover, tente novamente" } });
  }
  console.error(err);
  return res.status(500).json({ erro: { codigo: "ERRO_INTERNO", mensagem: "erro interno" } });
}
