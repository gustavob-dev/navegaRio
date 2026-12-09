import { Router } from 'express';

import { col } from '../../db.js';
import { ErroHttp, lerObjectId } from '../../compartilhado/erros.js';
import { calcularPrevisao } from './previsao.js';

const camposMapa = {
  codigo: 1,
  status: 1,
  'embarcacao.nome': 1,
  'ultimaPosicao.localizacao': 1,
  'ultimaPosicao.ts': 1,
  'ultimaPosicao.velocidadeKmh': 1,
  // Percurso legível no mapa e na lista, sem uma requisição de detalhe por barco.
  // origem/destino em texto cobrem viagens criadas pelo CRUD administrativo.
  'rota.origem.nome': 1,
  'rota.destino.nome': 1,
  origem: 1,
  destino: 1,
  demonstracao: 1,
};

// 'rota.destino' inteiro substitui 'rota.destino.nome' (o MongoDB recusa os dois: path collision).
const { 'rota.destino.nome': _destinoNome, ...camposMapaSemDestino } = camposMapa;

const camposDetalhe = {
  ...camposMapaSemDestino,
  'embarcacao.velocidadeCruzeiroKmh': 1,
  'rota.destino': 1,
  'rota.fatorSinuosidade': 1,
  ultimasVelocidades: 1,
};

function resumirViagem(viagem, agoraMs, limiteSemSinalMs) {
  const ultimaPosicao = viagem.ultimaPosicao ?? null;
  const ultimoSinal = ultimaPosicao?.ts ?? null;

  return {
    _id: viagem._id,
    codigo: viagem.codigo,
    status: viagem.status,
    embarcacao: { nome: viagem.embarcacao?.nome ?? null },
    percurso: {
      origem: viagem.rota?.origem?.nome ?? (typeof viagem.origem === 'string' ? viagem.origem : null),
      destino: viagem.rota?.destino?.nome ?? (typeof viagem.destino === 'string' ? viagem.destino : null),
    },
    demonstracao: viagem.demonstracao === true,
    ultimaPosicao,
    semSinal: ultimoSinal === null ||
      agoraMs - new Date(ultimoSinal).getTime() > limiteSemSinalMs,
  };
}

export function criarRotasViagens({ db, config }) {
  const rotas = Router();
  const viagens = col(db, 'viagens', 'q2');
  const posicoes = col(db, 'posicoes', 'q5');
  const limiteSemSinalMs = config.semSinalMinutos * 60_000;

  rotas.get('/', async (req, res) => {
    const status = req.query.status ?? 'em_transito';

    if (status !== 'em_transito') {
      throw new ErroHttp(400, 'STATUS_INVALIDO', 'use status=em_transito para consultar o mapa');
    }

    const documentos = await viagens
      .find({ status }, { projection: camposMapa })
      .sort({ 'ultimaPosicao.ts': -1 })
      .toArray();

    const agoraMs = Date.now();
    res.json(documentos.map(viagem => resumirViagem(viagem, agoraMs, limiteSemSinalMs)));
  });

  rotas.get('/:id', async (req, res) => {
    const viagemId = lerObjectId(req.params.id, 'id da viagem');
    const viagem = await viagens.findOne(
      { _id: viagemId },
      { projection: camposDetalhe }
    );

    if (!viagem) {
      throw new ErroHttp(404, 'VIAGEM_NAO_ENCONTRADA', 'viagem não encontrada');
    }

    res.json({
      ...resumirViagem(viagem, Date.now(), limiteSemSinalMs),
      destino: viagem.rota?.destino ?? null,
      previsao: calcularPrevisao(viagem),
    });
  });
    rotas.get('/:id/trajeto', async (req, res) => {
    const viagemId = lerObjectId(req.params.id, 'id da viagem');
    const fim = new Date();
    const inicio = new Date(
      fim.getTime() - config.trajetoHorasPadrao * 60 * 60 * 1000
    );

    const pontos = await posicoes
      .find(
        { viagemId, ts: { $gte: inicio, $lte: fim } },
        { projection: { _id: 0, ts: 1, localizacao: 1, velocidadeKmh: 1 } }
      )
      .sort({ ts: 1 })
      .toArray();

    res.json(pontos);
  });

  return rotas;
}