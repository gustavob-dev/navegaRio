// Rotas do módulo de Alertas (Q3 e Q4). Contrato combinado em "Contrato da API".
//
// GET    /api/viagens/:id/alertas?raio=<metros>   Q3  · público (visitante, passageiro, admin)
// POST   /api/alertas                             Q4a · passageiro embarcado
// POST   /api/alertas/:id/confirmacoes            Q4b · passageiro
// DELETE /api/alertas/:id                         Q4c · administrador

import { Router } from "express";
import { buscarAlertasNoRaio, confirmarAlerta, removerAlerta, reportarAlerta } from "./alertas.servico.js";
import { exigirPerfil } from "../../compartilhado/autorizacao.js";
import { ErroHttp, lerObjectId } from "../../compartilhado/erros.js";
import { lerCoordenadas } from "../../compartilhado/geo.js";

/**
 * @param {{ db: import("mongodb").Db, autenticar: import("express").RequestHandler }} deps
 */
export function criarRotasAlertas({ db, autenticar }) {
  if (!db || !autenticar) throw new Error("criarRotasAlertas: informe db e autenticar");
  const rotas = Router();

  // Q3 — 200: { viagemId, centro, raioPedidoM, raioAplicadoM, alertas: [{ _id, tipo, descricao, localizacao,
  //              expiraEm, totalConfirmacoes, distanciaM, ...atributos }] }
  rotas.get("/viagens/:id/alertas", async (req, res) => {
    const viagemId = lerObjectId(req.params.id, "id da viagem");
    res.json(await buscarAlertasNoRaio(db, viagemId, req.query.raio));
  });

  // Q4a — corpo: { tipo, descricao, coords: [lon, lat], atributos?: { profundidadeEstimadaM: 1.2 } }
  rotas.post("/alertas", autenticar, exigirPerfil("passageiro"), async (req, res) => {
    const { uid, viagemId } = req.auth;
    if (!viagemId) throw new ErroHttp(409, "SEM_EMBARQUE", "faça o embarque digital antes de reportar perigos");
    const corpo = req.body || {};
    const alerta = await reportarAlerta(db, {
      tipo: corpo.tipo,
      descricao: corpo.descricao,
      coords: lerCoordenadas(corpo.coords),
      atributos: corpo.atributos,
      viagemId: lerObjectId(viagemId, "viagemId do token"),
      usuarioId: lerObjectId(uid, "uid do token"),
    });
    res.status(201).json(alerta);
  });

  // Q4b — 200: { _id, expiraEm, totalConfirmacoes } · 404 vencido/inexistente · 409 autor ou duplicada
  rotas.post("/alertas/:id/confirmacoes", autenticar, exigirPerfil("passageiro"), async (req, res) => {
    const { uid, viagemId } = req.auth;
    const r = await confirmarAlerta(db, {
      alertaId: lerObjectId(req.params.id, "id do alerta"),
      usuarioId: lerObjectId(uid, "uid do token"),
      viagemId: viagemId ? lerObjectId(viagemId, "viagemId do token") : null,
    });
    res.json(r);
  });

  // Q4c — 204 · 404 se não existir
  rotas.delete("/alertas/:id", autenticar, exigirPerfil("administrador"), async (req, res) => {
    await removerAlerta(db, lerObjectId(req.params.id, "id do alerta"));
    res.status(204).end();
  });

  return rotas;
}
