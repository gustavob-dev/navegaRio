// J4 — Q1: ingestão com RN02. Pronto quando: ponto válido grava nas duas coleções; ponto absurdo retorna 422.

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { ObjectId } from "mongodb";
import { criarApp, criarViagem, iniciarBanco, passageiro } from "./apoio.js";
import { haversineKm } from "../src/compartilhado/geo.js";

let ctx, app;
before(async () => {
  ctx = await iniciarBanco();
  app = criarApp(ctx.db);
});
after(async () => ctx && ctx.encerrar());

const uid = new ObjectId();
const t0 = new Date(Date.now() - 60 * 60 * 1000); // uma hora atrás, para não cair no "futuro"
const mais = (s) => new Date(t0.getTime() + s * 1000).toISOString();

test("Haversine confere com a Tabela 18 (≈ 296,4 km até Parintins)", () => {
  const km = haversineKm([-59.342, -3.205], [-56.736, -2.6283]);
  assert.ok(Math.abs(km - 296.4) < 0.5, `obtido ${km}`);
});

test("primeiro ponto é aceito sem comparação e grava nas duas coleções", async () => {
  const v = await criarViagem(ctx.db);
  const r = await request(app).post("/api/posicoes").set(passageiro(uid, v._id)).send({ coords: [-59.342, -3.205], ts: mais(0) });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.velocidadeKmh, null);
  assert.equal(r.body.posicaoAtualAtualizada, true);

  const pos = await ctx.db.collection("posicoes").find({ viagemId: v._id }).toArray();
  assert.equal(pos.length, 1);
  assert.equal(pos[0].origem, "passageiro");
  assert.ok(pos[0].usuarioId.equals(uid));
  const viagem = await ctx.db.collection("viagens").findOne({ _id: v._id });
  assert.deepEqual(viagem.ultimaPosicao.localizacao.coordinates, [-59.342, -3.205]);
  assert.deepEqual(viagem.ultimasVelocidades, []);
});

test("ponto válido calcula a velocidade e atualiza a janela de velocidades", async () => {
  const v = await criarViagem(ctx.db);
  const h = passageiro(uid, v._id);
  await request(app).post("/api/posicoes").set(h).send({ coords: [-59.342, -3.205], ts: mais(0) }).expect(201);
  // ~0,06 km em 10 s ≈ 21,6 km/h
  const r = await request(app).post("/api/posicoes").set(h).send({ coords: [-59.3415, -3.2047], ts: mais(10) });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.ok(r.body.velocidadeKmh > 15 && r.body.velocidadeKmh < 30, `velocidade ${r.body.velocidadeKmh}`);
  const viagem = await ctx.db.collection("viagens").findOne({ _id: v._id });
  assert.deepEqual(viagem.ultimasVelocidades, [r.body.velocidadeKmh]);
  assert.equal(await ctx.db.collection("posicoes").countDocuments({ viagemId: v._id }), 2);
});

test("RN02: ponto absurdo (avião) retorna 422 e não grava nada", async () => {
  const v = await criarViagem(ctx.db);
  const h = passageiro(uid, v._id);
  await request(app).post("/api/posicoes").set(h).send({ coords: [-59.342, -3.205], ts: mais(0) }).expect(201);
  // Manaus -> Parintins em 10 s
  const r = await request(app).post("/api/posicoes").set(h).send({ coords: [-56.736, -2.6283], ts: mais(10) });
  assert.equal(r.status, 422);
  assert.equal(r.body.erro.codigo, "RN02_VELOCIDADE_INCOMPATIVEL");
  assert.ok(r.body.erro.detalhes.velocidadeKmh > 80);
  assert.equal(await ctx.db.collection("posicoes").countDocuments({ viagemId: v._id }), 1);
  const viagem = await ctx.db.collection("viagens").findOne({ _id: v._id });
  assert.deepEqual(viagem.ultimaPosicao.localizacao.coordinates, [-59.342, -3.205]);
});

test("ponto fora de ordem (ts igual ou anterior) retorna 409", async () => {
  const v = await criarViagem(ctx.db);
  const h = passageiro(uid, v._id);
  await request(app).post("/api/posicoes").set(h).send({ coords: [-59.342, -3.205], ts: mais(20) }).expect(201);
  const r = await request(app).post("/api/posicoes").set(h).send({ coords: [-59.3415, -3.2047], ts: mais(10) });
  assert.equal(r.status, 409);
  assert.equal(r.body.erro.codigo, "PONTO_FORA_DE_ORDEM");
});

test("janela de velocidades fica limitada às 10 últimas ($slice -10)", async () => {
  const v = await criarViagem(ctx.db);
  const h = passageiro(uid, v._id);
  let lon = -59.342;
  for (let i = 0; i < 13; i++) {
    await request(app).post("/api/posicoes").set(h).send({ coords: [lon, -3.205], ts: mais(i * 10) }).expect(201);
    lon += 0.0005;
  }
  const viagem = await ctx.db.collection("viagens").findOne({ _id: v._id });
  assert.equal(viagem.ultimasVelocidades.length, 10);
});

test("viagem que não está em trânsito, sem embarque, perfil e entrada inválidos", async () => {
  const programada = await criarViagem(ctx.db, { status: "programada" });
  let r = await request(app).post("/api/posicoes").set(passageiro(uid, programada._id)).send({ coords: [-59.3, -3.2] });
  assert.equal(r.status, 409);
  assert.equal(r.body.erro.codigo, "VIAGEM_NAO_EM_TRANSITO");

  r = await request(app).post("/api/posicoes").set(passageiro(uid)).send({ coords: [-59.3, -3.2] });
  assert.equal(r.body.erro.codigo, "SEM_EMBARQUE");

  r = await request(app).post("/api/posicoes").send({ coords: [-59.3, -3.2] });
  assert.equal(r.status, 401);

  const v = await criarViagem(ctx.db);
  r = await request(app)
    .post("/api/posicoes")
    .set({ "x-teste-uid": uid.toString(), "x-teste-perfil": "administrador", "x-teste-viagem": v._id.toString() })
    .send({ coords: [-59.3, -3.2] });
  assert.equal(r.status, 403);

  r = await request(app).post("/api/posicoes").set(passageiro(uid, v._id)).send({ coords: [-3.2] });
  assert.equal(r.status, 400);
  r = await request(app).post("/api/posicoes").set(passageiro(uid, v._id)).send({ coords: [-59.3, -3.2], ts: "ontem" });
  assert.equal(r.status, 400);
  r = await request(app)
    .post("/api/posicoes")
    .set(passageiro(uid, v._id))
    .send({ coords: [-59.3, -3.2], ts: new Date(Date.now() + 3600_000).toISOString() });
  assert.equal(r.status, 422);
  assert.equal(r.body.erro.codigo, "TS_NO_FUTURO");
});

test("simulador grava com origem 'simulador'", async () => {
  const v = await criarViagem(ctx.db);
  const sim = new ObjectId();
  await request(app)
    .post("/api/posicoes")
    .set({ "x-teste-uid": sim.toString(), "x-teste-perfil": "simulador", "x-teste-viagem": v._id.toString() })
    .send({ coords: [-59.342, -3.205], ts: mais(0) })
    .expect(201);
  const p = await ctx.db.collection("posicoes").findOne({ viagemId: v._id });
  assert.equal(p.origem, "simulador");
});
