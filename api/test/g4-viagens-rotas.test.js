import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';
import { MongoClient, ObjectId } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server';

import { criarRotasViagens } from '../src/modulos/viagens/viagens.rotas.js';
import { tratarErros } from '../src/compartilhado/erros.js';

test('G4: consulta de detalhe e mapa de viagens', async (t) => {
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
  const db = client.db('navegario_g4');
  const viagens = db.collection('viagens');
  const agora = Date.now();

  const viagemBase = {
    codigo: 'MAO-PIN-01',
    status: 'em_transito',
    embarcacao: { nome: 'N/M Rio Sereno', velocidadeCruzeiroKmh: 20 },
    rota: {
      destino: {
        nome: 'Parintins',
        localizacao: { type: 'Point', coordinates: [-56.7360, -2.6283] },
      },
      fatorSinuosidade: 1.15,
    },
    ultimaPosicao: {
      localizacao: { type: 'Point', coordinates: [-59.3420, -3.2050] },
      ts: new Date(agora - 20 * 60_000),
    },
    ultimasVelocidades: [21.45],
  };

  const { insertedIds } = await viagens.insertMany([
    viagemBase,
    {
      ...viagemBase,
      codigo: 'MAO-PIN-02',
      ultimaPosicao: { ...viagemBase.ultimaPosicao, ts: new Date(agora) },
    },
    {
      ...viagemBase,
      codigo: 'MAO-PIN-03',
      status: 'programada',
      ultimaPosicao: null,
    },
  ]);

  const app = express();
  app.use('/api/viagens', criarRotasViagens({
    db,
    config: { semSinalMinutos: 15, trajetoHorasPadrao: 6 },
  }));
  app.use(tratarErros);

    await t.test('G5: retorna apenas os pontos recentes da viagem, em ordem cronológica', async () => {
    const viagemId = insertedIds[0];
    const outraViagemId = insertedIds[1];
    const horaMs = 60 * 60 * 1000;

    function ponto(id, horasAtras, longitude) {
      return {
        viagemId: id,
        ts: new Date(agora - horasAtras * horaMs),
        localizacao: { type: 'Point', coordinates: [longitude, -3.20] },
        velocidadeKmh: 20,
      };
    }

    // A inserção fora de ordem permite verificar se a API ordena a resposta.
    await db.collection('posicoes').insertMany([
      ponto(viagemId, 1, -59.10),
      ponto(viagemId, 7, -59.90),
      ponto(outraViagemId, 2, -58.50),
      ponto(viagemId, 5, -59.70),
    ]);

    const { body } = await request(app)
      .get(`/api/viagens/${viagemId}/trajeto`)
      .expect(200);

    assert.deepEqual(
      body.map(p => p.localizacao.coordinates[0]),
      [-59.70, -59.10]
    );
    assert.deepEqual(Object.keys(body[0]).sort(), [
      'localizacao', 'ts', 'velocidadeKmh',
    ]);
  });

  await t.test('detalhe preserva a posição atrasada e calcula a previsão', async () => {
    const { body } = await request(app)
      .get(`/api/viagens/${insertedIds[0]}`)
      .expect(200);

    assert.equal(body.destino.nome, 'Parintins');
    assert.equal(body.semSinal, true);
    assert.ok(body.ultimaPosicao.ts);
    assert.equal(body.previsao.minutosRestantes, 954);
  });

  await t.test('mapa lista só viagens em trânsito, da mais recente à mais antiga', async () => {
    const { body } = await request(app)
      .get('/api/viagens?status=em_transito')
      .expect(200);

    assert.deepEqual(body.map(v => v.codigo), ['MAO-PIN-02', 'MAO-PIN-01']);
    assert.equal(body[0].semSinal, false);
    assert.equal(body[1].semSinal, true);
  });

  await t.test('viagem sem primeiro ponto retorna posição e previsão nulas', async () => {
    const { body } = await request(app)
      .get(`/api/viagens/${insertedIds[2]}`)
      .expect(200);

    assert.equal(body.ultimaPosicao, null);
    assert.equal(body.previsao, null);
  });

  await t.test('ID inválido retorna 400 e viagem inexistente retorna 404', async () => {
    await request(app).get('/api/viagens/abc').expect(400);
    await request(app).get(`/api/viagens/${new ObjectId()}`).expect(404);
  });
});