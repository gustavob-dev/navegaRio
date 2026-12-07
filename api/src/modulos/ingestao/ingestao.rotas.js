// POST /api/posicoes — Q1 (RF01, RN02). Perfis: passageiro e simulador (Tabela 4).
//
// Corpo:  { "coords": [longitude, latitude], "ts": "2026-11-04T14:30:10Z" }   (ts opcional: agora)
//         "coords" também aceita um GeoJSON Point.
// 201:    { viagemId, ts, localizacao, velocidadeKmh, posicaoAtualAtualizada }
// 400:    coordenada/ts inválidos · 401/403: sem token/perfil
// 409:    sem embarque, viagem fora de trânsito ou ponto fora de ordem
// 422:    RN02 (velocidade > 80 km/h) ou ts no futuro

import { Router } from "express";
import { registrarPosicao } from "./ingestao.servico.js";
import { exigirPerfil } from "../../compartilhado/autorizacao.js";
import { ErroHttp, lerObjectId } from "../../compartilhado/erros.js";
import { lerCoordenadas } from "../../compartilhado/geo.js";

/**
 * @param {{ db: import("mongodb").Db, autenticar: import("express").RequestHandler }} deps
 */
export function criarRotasIngestao({ db, autenticar }) {
  if (!db || !autenticar) throw new Error("criarRotasIngestao: informe db e autenticar");
  const rotas = Router();

  rotas.post("/posicoes", autenticar, exigirPerfil("passageiro", "simulador"), async (req, res) => {
    const { uid, perfil, viagemId } = req.auth;
    if (!viagemId) throw new ErroHttp(409, "SEM_EMBARQUE", "faça o embarque digital antes de enviar posições");

    const corpo = req.body || {};
    const resultado = await registrarPosicao(db, {
      viagemId: lerObjectId(viagemId, "viagemId do token"),
      usuarioId: lerObjectId(uid, "uid do token"),
      origem: perfil === "simulador" ? "simulador" : "passageiro",
      coords: lerCoordenadas(corpo.coords),
      ts: corpo.ts === undefined ? new Date() : new Date(corpo.ts),
    });
    res.status(201).json(resultado);
  });

  return rotas;
}
