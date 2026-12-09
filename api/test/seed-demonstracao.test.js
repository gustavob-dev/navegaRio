// Viagens ilustrativas do seed (DEMO-*) e o que o mapa recebe delas pela API.

import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import { ObjectId } from "mongodb";
import { iniciarBanco } from "./apoio.js";
import { executarSeed } from "../scripts/seed.js";
import { VIAGENS_DEMONSTRACAO, gerarPontos } from "../scripts/seed-demonstracao.js";
import { resolverViagemId } from "../scripts/gerar-token.js";
import { criarRotasViagens } from "../src/modulos/viagens/viagens.rotas.js";
import { tratarErros } from "../src/compartilhado/erros.js";

const CODIGOS_DEMO = VIAGENS_DEMONSTRACAO.map((v) => v.codigo);

function criarAppViagens(db) {
  const app = express();
  app.use("/api/viagens", criarRotasViagens({ db, config: { semSinalMinutos: 15, trajetoHorasPadrao: 6 } }));
  app.use(tratarErros);
  return app;
}

async function contar(db) {
  const viagens = await db.collection("viagens").find({ codigo: { $in: CODIGOS_DEMO } }).toArray();
  return {
    embarcacoes: await db.collection("embarcacoes").countDocuments({ demonstracao: true }),
    viagens: viagens.length,
    posicoes: await db.collection("posicoes").countDocuments({ viagemId: { $in: viagens.map((v) => v._id) } }),
    usuarios: await db.collection("usuarios").countDocuments(),
    alertas: await db.collection("alertas").countDocuments(),
  };
}

describe("Seed — viagens ilustrativas de demonstração", () => {
  let banco;
  let app;

  before(async () => {
    banco = await iniciarBanco();
    await executarSeed(banco.db);
    app = criarAppViagens(banco.db);
  });

  after(async () => {
    await banco.encerrar();
  });

  it("cria as viagens DEMO com códigos únicos, marcadas como ilustrativas, sem alterar a MAO-PIN", async () => {
    const viagens = await banco.db.collection("viagens").find({ codigo: { $in: CODIGOS_DEMO } }).toArray();
    assert.equal(viagens.length, CODIGOS_DEMO.length);
    for (const v of viagens) {
      assert.equal(v.demonstracao, true);
      assert.ok(v.embarcacao.nome && v.rota.origem.nome && v.rota.destino.nome);
      assert.equal(v.embarcacao.tipo, "recreio");
    }
    const maoPin = await banco.db.collection("viagens").findOne({ codigo: "MAO-PIN" });
    assert.equal(maoPin.embarcacao.nome, "N/M Rio Sereno");
    assert.equal(maoPin.demonstracao, undefined);
  });

  it("usa coordenadas [longitude, latitude] dentro do trecho amazônico", async () => {
    const pontos = await banco.db.collection("posicoes").find({}).toArray();
    const viagens = await banco.db.collection("viagens").find({ codigo: { $in: CODIGOS_DEMO } }).toArray();
    const coords = [
      ...pontos.map((p) => p.localizacao.coordinates),
      ...viagens.flatMap((v) => [v.rota.origem.localizacao.coordinates, v.rota.destino.localizacao.coordinates]),
    ];
    for (const [lon, lat] of coords) {
      assert.ok(lon > -62 && lon < -56, `longitude fora do trecho: ${lon}`);
      assert.ok(lat > -4 && lat < -2, `latitude fora do trecho: ${lat}`);
    }
  });

  it("o mapa público lista as em trânsito com percurso legível e deixa a programada de fora", async () => {
    const { body } = await request(app).get("/api/viagens?status=em_transito").expect(200);
    const porCodigo = Object.fromEntries(body.map((v) => [v.codigo, v]));

    assert.ok(porCodigo["MAO-PIN"]);
    assert.ok(porCodigo["DEMO-MAO-ITA"]);
    assert.ok(porCodigo["DEMO-PIN-BRR"]);
    assert.equal(porCodigo["DEMO-MPU-ANA"], undefined);

    assert.deepEqual(porCodigo["MAO-PIN"].percurso, { origem: "Manaus", destino: "Parintins" });
    assert.deepEqual(porCodigo["DEMO-MAO-ITA"].percurso, { origem: "Manaus", destino: "Itacoatiara" });
    assert.equal(porCodigo["DEMO-MAO-ITA"].demonstracao, true);
    assert.equal(porCodigo["MAO-PIN"].demonstracao, false);
  });

  it("o estado do sinal resulta dos horários gravados: recente, antigo e sem posição", async () => {
    const { body } = await request(app).get("/api/viagens?status=em_transito").expect(200);
    const porCodigo = Object.fromEntries(body.map((v) => [v.codigo, v]));
    assert.equal(porCodigo["DEMO-MAO-ITA"].semSinal, false);
    assert.equal(porCodigo["DEMO-PIN-BRR"].semSinal, true);
    assert.ok(porCodigo["DEMO-PIN-BRR"].ultimaPosicao.ts, "preserva o horário do último ponto");

    const programada = await banco.db.collection("viagens").findOne({ codigo: "DEMO-MPU-ANA" });
    const { body: detalhe } = await request(app).get(`/api/viagens/${programada._id}`).expect(200);
    assert.equal(detalhe.status, "programada");
    assert.equal(detalhe.ultimaPosicao, null);
    assert.equal(detalhe.semSinal, true);
    assert.equal(detalhe.previsao, null);
    assert.deepEqual(detalhe.percurso, { origem: "Manacapuru", destino: "Anamã" });
  });

  it("o detalhe traz destino completo e previsão de chegada para a viagem com sinal recente", async () => {
    const v = await banco.db.collection("viagens").findOne({ codigo: "DEMO-MAO-ITA" });
    const { body } = await request(app).get(`/api/viagens/${v._id}`).expect(200);
    assert.equal(body.destino.nome, "Itacoatiara");
    assert.deepEqual(body.destino.localizacao.coordinates, [-58.4442, -3.1431]);
    assert.ok(body.previsao.minutosRestantes > 0);
  });

  it("os pontos ilustrativos caem na janela de 6 h do trajeto e terminam na posição atual", async () => {
    for (const codigo of ["DEMO-MAO-ITA", "DEMO-PIN-BRR"]) {
      const v = await banco.db.collection("viagens").findOne({ codigo });
      const { body } = await request(app).get(`/api/viagens/${v._id}/trajeto`).expect(200);
      assert.ok(body.length >= 5, `${codigo}: trajeto com ${body.length} pontos`);
      const ultimo = body.at(-1);
      assert.deepEqual(ultimo.localizacao.coordinates, v.ultimaPosicao.localizacao.coordinates);
      assert.equal(new Date(ultimo.ts).getTime(), v.ultimaPosicao.ts.getTime());
    }
  });

  it("os pontos gerados respeitam a RN02 (abaixo de 80 km/h entre pontos)", () => {
    for (const def of VIAGENS_DEMONSTRACAO) {
      for (const p of gerarPontos(def, new Date())) {
        assert.ok(p.velocidadeKmh === null || p.velocidadeKmh < 80);
      }
    }
  });

  it("é idempotente e preserva usuários, alertas e outras viagens", async () => {
    const outra = { _id: new ObjectId(), codigo: "OUTRA-1", status: "em_transito", ultimaPosicao: null };
    await banco.db.collection("viagens").insertOne(outra);
    const antes = await contar(banco.db);

    await executarSeed(banco.db);
    await executarSeed(banco.db);

    assert.deepEqual(await contar(banco.db), antes);
    assert.ok(await banco.db.collection("viagens").findOne({ _id: outra._id }));
  });

  it("o simulador e o token continuam resolvendo a MAO-PIN mesmo com outros barcos no mapa", async () => {
    const servidor = app.listen(0);
    try {
      const url = `http://127.0.0.1:${servidor.address().port}`;
      const maoPin = await banco.db.collection("viagens").findOne({ codigo: "MAO-PIN" });
      assert.equal(await resolverViagemId(url, "MAO-PIN"), maoPin._id.toHexString());
      const expresso = await banco.db.collection("viagens").findOne({ codigo: "DEMO-MAO-ITA" });
      assert.equal(await resolverViagemId(url, "DEMO-MAO-ITA"), expresso._id.toHexString());
    } finally {
      servidor.close();
    }
  });
});
