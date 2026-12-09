import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { iniciarBanco } from "./apoio.js";
import { executarSeed } from "../scripts/seed.js";

describe("A1 — Seed inicial", () => {
  let banco;

  before(async () => {
    banco = await iniciarBanco();
  });

  after(async () => {
    await banco.encerrar();
  });

  it("popula usuários com senhaHash, embarcação N/M Rio Sereno, viagem MAO-PIN e alerta de banco de areia", async () => {
    const resumo = await executarSeed(banco.db);
    assert.ok(resumo.viagemId);

    const usuarios = await banco.db.collection("usuarios").find({}).toArray();
    assert.ok(usuarios.length >= 3);
    for (const u of usuarios) {
      assert.ok(typeof u.senhaHash === "string" && u.senhaHash.length > 10);
      assert.equal(u.senha, undefined);
    }

    const embarcacao = await banco.db.collection("embarcacoes").findOne({ nome: "N/M Rio Sereno" });
    assert.ok(embarcacao);
    assert.equal(embarcacao.inscricao, "AM-001-2026");

    const viagem = await banco.db.collection("viagens").findOne({ codigo: "MAO-PIN" });
    assert.ok(viagem);
    assert.equal(viagem.status, "em_transito");
    assert.equal(viagem.embarcacao.nome, "N/M Rio Sereno");

    const alerta = await banco.db.collection("alertas").findOne({
      tipo: "banco_de_areia",
      viagemId: viagem._id,
    });
    assert.ok(alerta);
    assert.equal(alerta.localizacao.type, "Point");
    assert.equal(alerta.localizacao.coordinates.length, 2);
    assert.ok(new Date(alerta.expiraEm) > new Date());
  });

  it("é idempotente ao rodar novamente sem duplicar registros únicos", async () => {
    await executarSeed(banco.db);
    const embarcacoes = await banco.db.collection("embarcacoes").countDocuments({ inscricao: "AM-001-2026" });
    const viagens = await banco.db.collection("viagens").countDocuments({ codigo: "MAO-PIN" });
    assert.equal(embarcacoes, 1);
    assert.equal(viagens, 1);
  });
});