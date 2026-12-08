import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoClient } from 'mongodb';
import { aplicarEsquema } from '../src/banco/esquema.js';
import { criarAutenticacao } from '../src/compartilhado/autenticacao.js';
import { exigirPerfil } from '../src/compartilhado/autorizacao.js';
import { tratarErros } from '../src/compartilhado/erros.js';
import { criarRotasCadastro } from '../src/modulos/cadastro/cadastro.rotas.js';

const JWT_SECRET = 'segredo-de-teste-super-seguro-navegario-2026';

function criarToken({ uid = '507f1f77bcf86cd799439011', perfil = 'administrador', viagemId = null } = {}) {
  return jwt.sign({ uid, perfil, viagemId }, JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '1h',
  });
}

describe('A2 — CRUD administrativo de embarcações e viagens', () => {
  let mongod;
  let client;
  let app;

  before(async () => {
    mongod = await MongoMemoryServer.create();
    client = new MongoClient(mongod.getUri());
    await client.connect();
    const db = client.db('navegario_teste_a2');
    await aplicarEsquema(db);

    const autenticar = criarAutenticacao(JWT_SECRET);
    app = express();
    app.use(express.json());
    app.use('/api/admin', autenticar, exigirPerfil('administrador'), criarRotasCadastro({ db }));
    app.use(tratarErros);
  });

  after(async () => {
    await client?.close();
    await mongod?.stop();
  });

  it('bloqueia acesso sem token ou com perfil sem permissão', async () => {
    const semToken = await request(app).get('/api/admin/embarcacoes');
    assert.equal(semToken.status, 401);

    const tokenPassageiro = criarToken({ perfil: 'passageiro' });
    const semPermissao = await request(app)
      .get('/api/admin/embarcacoes')
      .set('Authorization', `Bearer ${tokenPassageiro}`);
    assert.equal(semPermissao.status, 403);
  });

  it('cria, lista, atualiza, impede duplicata e apaga embarcação', async () => {
    const tokenAdmin = criarToken({ perfil: 'administrador' });

    const criada = await request(app)
      .post('/api/admin/embarcacoes')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({
        nome: 'F/B Ajuricaba',
        inscricao: '991-00012-9',
        capacidadePassageiros: 180,
      });

    assert.equal(criada.status, 201);
    assert.equal(criada.body.nome, 'F/B Ajuricaba');
    const embId = criada.body._id;

    // Inscrição duplicada deve retornar 409 (índice único I8)
    const duplicada = await request(app)
      .post('/api/admin/embarcacoes')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({
        nome: 'Outra Embarcação',
        inscricao: '991-00012-9',
        capacidadePassageiros: 100,
      });
    assert.equal(duplicada.status, 409);

    const lista = await request(app)
      .get('/api/admin/embarcacoes')
      .set('Authorization', `Bearer ${tokenAdmin}`);
    assert.equal(lista.status, 200);
    assert.equal(lista.body.length, 1);

    const atualizada = await request(app)
      .patch(`/api/admin/embarcacoes/${embId}`)
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({ capacidadePassageiros: 200 });
    assert.equal(atualizada.status, 200);
    assert.equal(atualizada.body.capacidadePassageiros, 200);

    const removida = await request(app)
      .delete(`/api/admin/embarcacoes/${embId}`)
      .set('Authorization', `Bearer ${tokenAdmin}`);
    assert.equal(removida.status, 204);
  });

  it('cria, consulta, atualiza e apaga viagem administrativa', async () => {
    const tokenAdmin = criarToken({ perfil: 'administrador' });

    const emb = await request(app)
      .post('/api/admin/embarcacoes')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({
        nome: 'N/M Solimões',
        inscricao: '991-00099-1',
        capacidadePassageiros: 120,
      });

    const viagemCriada = await request(app)
      .post('/api/admin/viagens')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({
        embarcacaoId: emb.body._id,
        origem: 'Manaus',
        destino: 'Itacoatiara',
        status: 'programada',
      });

    assert.equal(viagemCriada.status, 201);
    assert.equal(viagemCriada.body.origem, 'Manaus');
    assert.equal(viagemCriada.body.destino, 'Itacoatiara');
    const viagemId = viagemCriada.body._id;

    const viagemAtualizada = await request(app)
      .patch(`/api/admin/viagens/${viagemId}`)
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({ status: 'em_transito' });
    assert.equal(viagemAtualizada.status, 200);
    assert.equal(viagemAtualizada.body.status, 'em_transito');

    const viagemRemovida = await request(app)
      .delete(`/api/admin/viagens/${viagemId}`)
      .set('Authorization', `Bearer ${tokenAdmin}`);
    assert.equal(viagemRemovida.status, 204);
  });
});