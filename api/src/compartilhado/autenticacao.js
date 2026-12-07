import jwt from 'jsonwebtoken';
import { ErroHttp } from './erros.js';

const formatoId = /^[a-f\d]{24}$/i;
const perfis = new Set(['passageiro', 'administrador', 'simulador']);

function idValido(valor) {
  return typeof valor === 'string' && formatoId.test(valor);
}

export function criarAutenticacao(segredo) {
  if (typeof segredo !== 'string' || segredo.trim().length < 32) {
    throw new Error('Configure JWT_SECRET no .env com a chave gerada para a API.');
  }

  return function autenticar(req, res, next) {
    const cabecalho = req.get('Authorization') ?? '';
    const token = /^Bearer (\S+)$/i.exec(cabecalho)?.[1];

    if (!token) {
      return next(new ErroHttp(401, 'NAO_AUTENTICADO', 'token ausente ou inválido'));
    }

    let dados;
    try {
      dados = jwt.verify(token, segredo, { algorithms: ['HS256'] });
    } catch {
      return next(new ErroHttp(401, 'NAO_AUTENTICADO', 'token inválido ou expirado'));
    }

    if (
      !dados ||
      !idValido(dados.uid) ||
      !perfis.has(dados.perfil) ||
      !Number.isFinite(dados.exp) ||
      (dados.viagemId != null && !idValido(dados.viagemId))
    ) {
      return next(new ErroHttp(401, 'NAO_AUTENTICADO', 'dados do token inválidos'));
    }

    req.auth = {
      uid: dados.uid,
      perfil: dados.perfil,
      viagemId: dados.viagemId ?? null,
    };

    return next();
  };
}