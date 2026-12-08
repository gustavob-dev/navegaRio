import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { MongoClient } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { randomBytes } from 'node:crypto';

import { criarRotasEmbarque } from '../src/modulos/viagens/embarque.rotas.js';
import { criarRotasIngestao } from '../src/modulos/ingestao/ingestao.rotas.js';
import { criarAutenticacao } from '../src/compartilhado/autenticacao.js';
import { tratarErros } from '../src/compartilhado/erros.js';
import { criarRotasViagens } from '../src/modulos/viagens/viagens.rotas.js';

test('G3: passageiro embarca, fica vinculado à viagem e recebe token aceito pelo GPS', async (t) => {
  const mongo = await MongoMemoryServer.create();
  const client = new MongoClient(mongo.getUri());

  t.after(async () => {
    try {
      await client.close();
    } finally {
      await mongo.stop();
    }
  });

  await client.connect();
  const db = client.db('navegario_teste');
  const config = {
    jwtSecret: randomBytes(32).toString('hex'),
    jwtExpires: '1h',
    semSinalMinutos: 15,
    trajetoHorasPadrao: 6,
  };

  // O MongoDB gera os IDs usados neste teste.
  const senha = 'senha-local-de-teste';
  const email = 'passageiro@example.test';

  const { insertedId: usuarioId } = await db.collection('usuarios').insertOne({
    nome: 'Passageiro de teste',
    email,
    senhaHash: await bcrypt.hash(senha, 10),
    perfil: 'passageiro',
    viagemAtualId: null,
  });

  const { insertedId: viagemId } = await db.collection('viagens').insertOne({
    codigo: 'G3-TESTE',
    status: 'em_transito',
  });

  const app = express();
  app.use(express.json());
  app.use('/api', criarRotasEmbarque({ db, config }));
  app.use('/api', criarRotasIngestao({
    db,
    autenticar: criarAutenticacao(config.jwtSecret),
  }));
  app.use('/api/viagens', criarRotasViagens({ db, config }));
  app.use(tratarErros);

  // 1. Faz o embarque usando a senha e o ID da viagem temporária.
  const embarque = await request(app)
    .post('/api/embarque')
    .send({ email, senha, viagemId: viagemId.toHexString() })
    .expect(200);

  assert.equal(embarque.body.viagemId, viagemId.toHexString());
  assert.ok(embarque.body.token);

  // 2. Confirma que o vínculo foi realmente gravado no MongoDB.
  const usuario = await db.collection('usuarios').findOne({ _id: usuarioId });
  assert.ok(viagemId.equals(usuario.viagemAtualId));

  // 3. Usa o token emitido na rota real de GPS.
  // Sem coordenadas, a rota deve passar pela autenticação e rejeitar o corpo.
  const gps = await request(app)
    .post('/api/posicoes')
    .set('Authorization', `Bearer ${embarque.body.token}`)
    .send({})
    .expect(400);

  assert.ok(gps.body.erro?.codigo);
    // Envia o primeiro ponto da viagem com o token emitido no embarque.
  const viagemIdTexto = viagemId.toHexString();
  const coordenadas = [-59.3420, -3.2050];
  const instante = new Date(Date.now() - 1000).toISOString();

  await request(app)
    .post('/api/posicoes')
    .set('Authorization', `Bearer ${embarque.body.token}`)
    .send({ coords: coordenadas, ts: instante })
    .expect(201);

  // Q2: a tela de acompanhamento deve mostrar o ponto recém-enviado.
  const detalhe = await request(app)
    .get(`/api/viagens/${viagemIdTexto}`)
    .expect(200);

  assert.deepEqual(detalhe.body.ultimaPosicao.localizacao.coordinates, coordenadas);
  assert.equal(detalhe.body.ultimaPosicao.ts, instante);
  assert.equal(detalhe.body.semSinal, false);

  // Q5: o mesmo ponto deve aparecer no histórico usado para desenhar o trajeto.
  const trajeto = await request(app)
    .get(`/api/viagens/${viagemIdTexto}/trajeto`)
    .expect(200);

  assert.equal(trajeto.body.length, 1);
  assert.deepEqual(trajeto.body[0].localizacao.coordinates, coordenadas);
  assert.equal(trajeto.body[0].ts, instante);
    await t.test('administrador recebe 403 e permanece sem viagem vinculada', async () => {
    const emailAdmin = 'admin@example.test';
    const senhaAdmin = 'senha-local-do-admin';

    const { insertedId: adminId } = await db.collection('usuarios').insertOne({
      nome: 'Administrador de teste',
      email: emailAdmin,
      senhaHash: await bcrypt.hash(senhaAdmin, 10),
      perfil: 'administrador',
      viagemAtualId: null,
    });

    const resposta = await request(app)
      .post('/api/embarque')
      .send({
        email: emailAdmin,
        senha: senhaAdmin,
        viagemId: viagemId.toHexString(),
      })
      .expect(403);

    assert.equal(resposta.body.erro.codigo, 'PERFIL_SEM_PERMISSAO');
    assert.equal(resposta.body.token, undefined);

    const admin = await db.collection('usuarios').findOne({ _id: adminId });
    assert.equal(admin.viagemAtualId, null);
  });
});