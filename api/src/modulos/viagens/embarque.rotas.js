import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

import { ErroHttp, lerObjectId } from '../../compartilhado/erros.js';

export function criarRotasEmbarque({ db, config }) {
  const rotas = Router();
  const usuarios = db.collection('usuarios');
  const viagens = db.collection('viagens');

  rotas.post('/embarque', async (req, res) => {
    const { email, senha, viagemId } = req.body ?? {};

    if (typeof email !== 'string' || !email.trim() ||
        typeof senha !== 'string' || !senha) {
      throw new ErroHttp(400, 'CAMPOS_OBRIGATORIOS', 'informe email e senha');
    }

    const idViagem = lerObjectId(viagemId, 'viagemId');

    const usuario = await usuarios.findOne(
      { email: email.trim() },
      { projection: { perfil: 1, senhaHash: 1 } }
    );

    if (!usuario || !(await bcrypt.compare(senha, usuario.senhaHash))) {
      throw new ErroHttp(401, 'CREDENCIAIS_INVALIDAS', 'email ou senha inválidos');
    }

    if (!['passageiro', 'simulador'].includes(usuario.perfil)) {
      throw new ErroHttp(403, 'PERFIL_SEM_PERMISSAO', 'perfil sem permissão para embarcar');
    }

    const viagem = await viagens.findOne(
      { _id: idViagem, status: { $in: ['programada', 'em_transito'] } },
      { projection: { _id: 1 } }
    );

    if (!viagem) {
      throw new ErroHttp(409, 'VIAGEM_INDISPONIVEL', 'viagem indisponível para embarque');
    }

    const dadosToken = {
      uid: usuario._id.toHexString(),
      perfil: usuario.perfil,
      viagemId: idViagem.toHexString(),
    };

    const token = jwt.sign(dadosToken, config.jwtSecret, {
      algorithm: 'HS256',
      expiresIn: config.jwtExpires,
    });

    const resultado = await usuarios.updateOne(
      { _id: usuario._id, perfil: usuario.perfil, senhaHash: usuario.senhaHash },
      { $set: { viagemAtualId: idViagem } }
    );

    if (resultado.matchedCount === 0) {
      throw new ErroHttp(409, 'USUARIO_ALTERADO', 'os dados da conta mudaram, tente novamente');
    }

    res.set('Cache-Control', 'no-store');
    res.status(200).json({ token, viagemId: dadosToken.viagemId });
  });

  return rotas;
}