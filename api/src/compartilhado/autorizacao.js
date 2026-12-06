// Checagem de perfil usada pelas rotas de Q1, Q3 e Q4 (Tabela 4 da especificação).
//
// A autenticação (validar o token emitido no embarque) é da tarefa G3. As rotas deste
// repositório só assumem que o middleware `autenticar`, injetado na criação das rotas,
// preenche `req.auth` com:
//   { uid: "<ObjectId>", perfil: "passageiro" | "administrador" | "simulador", viagemId?: "<ObjectId>" }

import { ErroHttp } from "./erros.js";

export function exigirPerfil(...perfis) {
  return (req, res, next) => {
    if (!req.auth) return next(new ErroHttp(401, "NAO_AUTENTICADO", "token ausente ou inválido"));
    if (!perfis.includes(req.auth.perfil)) {
      return next(new ErroHttp(403, "PERFIL_SEM_PERMISSAO", `ação permitida apenas para: ${perfis.join(", ")}`));
    }
    return next();
  };
}
