// J5 — Q3: raio de 20 km é reduzido a 10 km; alerta vencido não aparece.
// J6 — Q4: matchedCount = 0 retorna 404/409 sem alterar nada.

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { ObjectId } from "mongodb";
import { administrador, criarApp, criarViagem, iniciarBanco, passageiro } from "./apoio.js";

let ctx, app;
before(async () => {
  ctx = await iniciarBanco();
  app = criarApp(ctx.db);
});
after(async () => ctx && ctx.encerrar());

const BARCO = [-59.342, -3.205]; // ultimaPosicao do documento de exemplo
const autor = new ObjectId();
const outro = new ObjectId();

async function viagemComPosicao() {
  return criarViagem(ctx.db, {
    ultimaPosicao: { localizacao: { type: "Point", coordinates: BARCO }, ts: new Date(), velocidadeKmh: 21.4 },
  });
}

// deslocamento aproximado para leste, em km, na latitude do barco
const aLeste = (km) => [BARCO[0] + km / 111.0, BARCO[1]];

async function inserirAlerta(coords, extra = {}) {
  const agora = new Date();
  const doc = {
    _id: new ObjectId(),
    tipo: "tronco",
    descricao: "teste",
    localizacao: { type: "Point", coordinates: coords },
    viagemId: new ObjectId(),
    reportadoPor: autor,
    criadoEm: agora,
    expiraEm: new Date(agora.getTime() + 48 * 3600_000),
    confirmacoes: [],
    totalConfirmacoes: 0,
    ...extra,
  };
  await ctx.db.collection("alertas").insertOne(doc);
  return doc;
}

test("Q3: alerta de exemplo (≈ 2,6 km) aparece no raio padrão de 5 km, sem expor quem reportou", async () => {
  const v = await viagemComPosicao();
  const banco = await inserirAlerta([-59.3195, -3.212], { tipo: "banco_de_areia" });
  const r = await request(app).get(`/api/viagens/${v._id}/alertas`);
  assert.equal(r.status, 200);
  assert.equal(r.body.raioAplicadoM, 5000);
  const achado = r.body.alertas.find((a) => a._id === banco._id.toString());
  assert.ok(achado, "alerta de exemplo deve aparecer");
  assert.ok(Math.abs(achado.distanciaM - 2600) < 150, `distância ${achado.distanciaM}`);
  assert.equal(achado.reportadoPor, undefined);
  assert.equal(achado.confirmacoes, undefined);
});

test("Q3/RN03: raio de 20 km é reduzido a 10 km; resultado ordenado por distância", async () => {
  await ctx.db.collection("alertas").deleteMany({});
  const v = await viagemComPosicao();
  const a3 = await inserirAlerta(aLeste(3));
  const a8 = await inserirAlerta(aLeste(8));
  const a15 = await inserirAlerta(aLeste(15));

  const r = await request(app).get(`/api/viagens/${v._id}/alertas?raio=20000`);
  assert.equal(r.status, 200);
  assert.equal(r.body.raioPedidoM, 20000);
  assert.equal(r.body.raioAplicadoM, 10000);
  assert.deepEqual(r.body.alertas.map((a) => a._id), [a3._id.toString(), a8._id.toString()]);
  assert.ok(!r.body.alertas.some((a) => a._id === a15._id.toString()));

  const padrao = await request(app).get(`/api/viagens/${v._id}/alertas`);
  assert.deepEqual(padrao.body.alertas.map((a) => a._id), [a3._id.toString()]);
});

test("Q3/RN01: alerta vencido (ainda não removido pelo TTL) não aparece", async () => {
  await ctx.db.collection("alertas").deleteMany({});
  const v = await viagemComPosicao();
  await inserirAlerta(aLeste(1), { expiraEm: new Date(Date.now() - 1000) });
  const valido = await inserirAlerta(aLeste(2));
  const r = await request(app).get(`/api/viagens/${v._id}/alertas`);
  assert.deepEqual(r.body.alertas.map((a) => a._id), [valido._id.toString()]);
});

test("Q3: usa o índice 2dsphere (GEO_NEAR_2DSPHERE / I4)", async () => {
  const plano = await ctx.db
    .collection("alertas")
    .find({ localizacao: { $near: { $geometry: { type: "Point", coordinates: BARCO }, $maxDistance: 10000 } }, expiraEm: { $gt: new Date() } })
    .limit(50)
    .explain("executionStats");
  const texto = JSON.stringify(plano.queryPlanner.winningPlan);
  assert.match(texto, /GEO_NEAR_2DSPHERE/);
  assert.match(texto, /I4_alertas_geo/);
});

test("Q3: viagem inexistente 404, id inválido 400, raio inválido 400, viagem sem sinal lista vazia", async () => {
  assert.equal((await request(app).get(`/api/viagens/${new ObjectId()}/alertas`)).status, 404);
  assert.equal((await request(app).get(`/api/viagens/abc/alertas`)).status, 400);
  const v = await viagemComPosicao();
  assert.equal((await request(app).get(`/api/viagens/${v._id}/alertas?raio=-5`)).status, 400);
  const semSinal = await criarViagem(ctx.db);
  const r = await request(app).get(`/api/viagens/${semSinal._id}/alertas`);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.alertas, []);
  assert.equal(r.body.centro, null);
});

test("Q4a: reportar perigo grava com expiraEm = agora + 48 h e atributos opcionais (RNF06)", async () => {
  const v = await viagemComPosicao();
  const antes = Date.now();
  const r = await request(app)
    .post("/api/alertas")
    .set(passageiro(autor, v._id))
    .send({ tipo: "area_rasa", descricao: "Trecho raso perto da ilha", coords: aLeste(1), atributos: { profundidadeEstimadaM: 1.2 } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.reportadoPor, undefined);
  const doc = await ctx.db.collection("alertas").findOne({ _id: new ObjectId(r.body._id) });
  assert.equal(doc.profundidadeEstimadaM, 1.2);
  assert.ok(doc.reportadoPor.equals(autor));
  assert.ok(doc.viagemId.equals(v._id));
  assert.equal(doc.totalConfirmacoes, 0);
  const vida = doc.expiraEm.getTime() - doc.criadoEm.getTime();
  assert.equal(vida, 48 * 3600_000);
  assert.ok(doc.criadoEm.getTime() >= antes - 1000);
});

test("Q4a: validações e permissões", async () => {
  const v = await viagemComPosicao();
  const ok = { tipo: "tronco", descricao: "Tronco à deriva", coords: aLeste(1) };
  assert.equal((await request(app).post("/api/alertas").set(passageiro(autor, v._id)).send({ ...ok, tipo: "jacare" })).status, 400);
  assert.equal(
    (await request(app).post("/api/alertas").set(passageiro(autor, v._id)).send({ ...ok, atributos: { expiraEm: "2099-01-01" } })).status,
    400,
  );
  assert.equal((await request(app).post("/api/alertas").set(passageiro(autor)).send(ok)).status, 409);
  assert.equal((await request(app).post("/api/alertas").set(administrador(autor)).send(ok)).status, 403);
  assert.equal((await request(app).post("/api/alertas").send(ok)).status, 401);
});

test("Q4b: confirmação renova o prazo; autor, duplicada e vencido não alteram nada", async () => {
  const criado = await inserirAlerta(aLeste(1), { expiraEm: new Date(Date.now() + 3600_000) });
  const url = `/api/alertas/${criado._id}/confirmacoes`;
  const v2 = new ObjectId();

  const r = await request(app).post(url).set(passageiro(outro, v2));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.totalConfirmacoes, 1);
  const renovado = new Date(r.body.expiraEm).getTime() - Date.now();
  assert.ok(renovado > 47.9 * 3600_000 && renovado <= 48 * 3600_000, "expiraEm renovado para agora + 48 h");

  const depois = await ctx.db.collection("alertas").findOne({ _id: criado._id });
  assert.equal(depois.confirmacoes.length, 1);
  assert.ok(depois.confirmacoes[0].usuarioId.equals(outro));
  assert.ok(depois.confirmacoes[0].viagemId.equals(v2));

  const dup = await request(app).post(url).set(passageiro(outro, v2));
  assert.equal(dup.status, 409);
  assert.equal(dup.body.erro.codigo, "CONFIRMACAO_DUPLICADA");

  const proprio = await request(app).post(url).set(passageiro(autor));
  assert.equal(proprio.status, 409);
  assert.equal(proprio.body.erro.codigo, "AUTOCONFIRMACAO");

  const inalterado = await ctx.db.collection("alertas").findOne({ _id: criado._id });
  assert.deepEqual(inalterado, depois, "as tentativas recusadas não mudam o documento");

  const vencido = await inserirAlerta(aLeste(2), { expiraEm: new Date(Date.now() - 1000) });
  const rv = await request(app).post(`/api/alertas/${vencido._id}/confirmacoes`).set(passageiro(outro));
  assert.equal(rv.status, 404);
  const aindaVencido = await ctx.db.collection("alertas").findOne({ _id: vencido._id });
  assert.equal(aindaVencido.totalConfirmacoes, 0, "não ressuscita alerta vencido");

  assert.equal((await request(app).post(`/api/alertas/${new ObjectId()}/confirmacoes`).set(passageiro(outro))).status, 404);
});

test("Q4b: confirmações embutidas ficam limitadas a 50, o total continua contando", async () => {
  const a = await inserirAlerta(aLeste(1));
  for (let i = 0; i < 52; i++) {
    await request(app).post(`/api/alertas/${a._id}/confirmacoes`).set(passageiro(new ObjectId())).expect(200);
  }
  const doc = await ctx.db.collection("alertas").findOne({ _id: a._id });
  assert.equal(doc.confirmacoes.length, 50);
  assert.equal(doc.totalConfirmacoes, 52);
});

test("Q4c: só o administrador remove; 404 se não existir", async () => {
  const a = await inserirAlerta(aLeste(1));
  assert.equal((await request(app).delete(`/api/alertas/${a._id}`).set(passageiro(outro))).status, 403);
  assert.equal((await request(app).delete(`/api/alertas/${a._id}`).set(administrador(new ObjectId()))).status, 204);
  assert.equal(await ctx.db.collection("alertas").countDocuments({ _id: a._id }), 0);
  assert.equal((await request(app).delete(`/api/alertas/${a._id}`).set(administrador(new ObjectId()))).status, 404);
});
