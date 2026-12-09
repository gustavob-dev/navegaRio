import { Router } from 'express';
import { conectar } from '../../db.js';
import { ErroHttp, lerObjectId } from '../../compartilhado/erros.js';

function tratarErroMongo(err) {
  if (err?.code === 11000) {
    throw new ErroHttp(409, 'DUPLICADO', 'já existe um registro com esse valor único');
  }
  throw err;
}

export function criarRotasCadastro({ db: dbInjetado } = {}) {
  const rotas = Router();
  let dbCache = dbInjetado ?? null;

  async function obterDb() {
    if (!dbCache) {
      dbCache = await conectar();
    }
    return dbCache;
  }

  // --- EMBARCAÇÕES (/api/admin/embarcacoes) ---

  rotas.get('/embarcacoes', async (_req, res, next) => {
    try {
      const db = await obterDb();
      const lista = await db.collection('embarcacoes').find({}).toArray();
      res.json(lista);
    } catch (err) {
      next(err);
    }
  });

  rotas.get('/embarcacoes/:id', async (req, res, next) => {
    try {
      const id = lerObjectId(req.params.id, 'id');
      const db = await obterDb();
      const item = await db.collection('embarcacoes').findOne({ _id: id });
      if (!item) throw new ErroHttp(404, 'NAO_ENCONTRADO', 'embarcação não encontrada');
      res.json(item);
    } catch (err) {
      next(err);
    }
  });

  rotas.post('/embarcacoes', async (req, res, next) => {
    try {
      const { nome, inscricao, capacidadePassageiros, ativo = true } = req.body ?? {};
      if (typeof nome !== 'string' || !nome.trim() || typeof inscricao !== 'string' || !inscricao.trim()) {
        throw new ErroHttp(400, 'CAMPOS_OBRIGATORIOS', 'informe nome e inscricao');
      }

      const db = await obterDb();
      const doc = {
        nome: nome.trim(),
        inscricao: inscricao.trim(),
        capacidadePassageiros: Number(capacidadePassageiros) || 0,
        ativo: Boolean(ativo),
        criadoEm: new Date(),
      };

      const resultado = await db.collection('embarcacoes').insertOne(doc);
      res.status(201).json({ _id: resultado.insertedId, ...doc });
    } catch (err) {
      try {
        tratarErroMongo(err);
      } catch (tratado) {
        next(tratado);
      }
    }
  });

  rotas.patch('/embarcacoes/:id', async (req, res, next) => {
    try {
      const id = lerObjectId(req.params.id, 'id');
      const campos = {};
      const { nome, inscricao, capacidadePassageiros, ativo } = req.body ?? {};

      if (nome !== undefined) campos.nome = String(nome).trim();
      if (inscricao !== undefined) campos.inscricao = String(inscricao).trim();
      if (capacidadePassageiros !== undefined) campos.capacidadePassageiros = Number(capacidadePassageiros);
      if (ativo !== undefined) campos.ativo = Boolean(ativo);

      if (Object.keys(campos).length === 0) {
        throw new ErroHttp(400, 'SEM_CAMPOS', 'nenhum campo válido informado para atualização');
      }

      const db = await obterDb();
      const atualizado = await db.collection('embarcacoes').findOneAndUpdate(
        { _id: id },
        { $set: campos },
        { returnDocument: 'after' }
      );

      if (!atualizado) throw new ErroHttp(404, 'NAO_ENCONTRADO', 'embarcação não encontrada');
      res.json(atualizado);
    } catch (err) {
      try {
        tratarErroMongo(err);
      } catch (tratado) {
        next(tratado);
      }
    }
  });

  rotas.delete('/embarcacoes/:id', async (req, res, next) => {
    try {
      const id = lerObjectId(req.params.id, 'id');
      const db = await obterDb();
      const resultado = await db.collection('embarcacoes').deleteOne({ _id: id });
      if (resultado.deletedCount === 0) {
        throw new ErroHttp(404, 'NAO_ENCONTRADO', 'embarcação não encontrada');
      }
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  // --- VIAGENS (/api/admin/viagens) ---

  rotas.get('/viagens', async (_req, res, next) => {
    try {
      const db = await obterDb();
      const lista = await db.collection('viagens').find({}).toArray();
      res.json(lista);
    } catch (err) {
      next(err);
    }
  });

  rotas.get('/viagens/:id', async (req, res, next) => {
    try {
      const id = lerObjectId(req.params.id, 'id');
      const db = await obterDb();
      const viagem = await db.collection('viagens').findOne({ _id: id });
      if (!viagem) throw new ErroHttp(404, 'NAO_ENCONTRADO', 'viagem não encontrada');
      res.json(viagem);
    } catch (err) {
      next(err);
    }
  });

  rotas.post('/viagens', async (req, res, next) => {
    try {
      const {
        embarcacaoId,
        origem,
        destino,
        status = 'programada',
        saidaPrevista,
        chegadaPrevista,
      } = req.body ?? {};

      if (!embarcacaoId || typeof origem !== 'string' || !origem.trim() || typeof destino !== 'string' || !destino.trim()) {
        throw new ErroHttp(400, 'CAMPOS_OBRIGATORIOS', 'informe embarcacaoId, origem e destino');
      }

      const idEmbarcacao = lerObjectId(embarcacaoId, 'embarcacaoId');
      const db = await obterDb();

      const doc = {
        embarcacaoId: idEmbarcacao,
        origem: origem.trim(),
        destino: destino.trim(),
        status,
        saidaPrevista: saidaPrevista ? new Date(saidaPrevista) : new Date(),
        chegadaPrevista: chegadaPrevista ? new Date(chegadaPrevista) : null,
        ultimaPosicao: null,
        criadoEm: new Date(),
      };

      const resultado = await db.collection('viagens').insertOne(doc);
      res.status(201).json({ _id: resultado.insertedId, ...doc });
    } catch (err) {
      next(err);
    }
  });

  rotas.patch('/viagens/:id', async (req, res, next) => {
    try {
      const id = lerObjectId(req.params.id, 'id');
      const campos = {};
      const { origem, destino, status, saidaPrevista, chegadaPrevista } = req.body ?? {};

      if (origem !== undefined) campos.origem = String(origem).trim();
      if (destino !== undefined) campos.destino = String(destino).trim();
      if (status !== undefined) campos.status = status;
      if (saidaPrevista !== undefined) campos.saidaPrevista = new Date(saidaPrevista);
      if (chegadaPrevista !== undefined) campos.chegadaPrevista = chegadaPrevista ? new Date(chegadaPrevista) : null;

      if (Object.keys(campos).length === 0) {
        throw new ErroHttp(400, 'SEM_CAMPOS', 'nenhum campo válido informado para atualização');
      }

      const db = await obterDb();
      const atualizada = await db.collection('viagens').findOneAndUpdate(
        { _id: id },
        { $set: campos },
        { returnDocument: 'after' }
      );

      if (!atualizada) throw new ErroHttp(404, 'NAO_ENCONTRADO', 'viagem não encontrada');
      res.json(atualizada);
    } catch (err) {
      next(err);
    }
  });

  rotas.delete('/viagens/:id', async (req, res, next) => {
    try {
      const id = lerObjectId(req.params.id, 'id');
      const db = await obterDb();
      const resultado = await db.collection('viagens').deleteOne({ _id: id });
      if (resultado.deletedCount === 0) {
        throw new ErroHttp(404, 'NAO_ENCONTRADO', 'viagem não encontrada');
      }
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  return rotas;
}

export const rotasCadastro = criarRotasCadastro();