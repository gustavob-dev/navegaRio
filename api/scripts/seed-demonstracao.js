// Viagens ILUSTRATIVAS para a demonstração do mapa (complementam a MAO-PIN do seed principal).
//
// Embarcações, códigos e horários são fictícios: não representam linhas comerciais nem horários
// reais. Os documentos levam "demonstracao: true" e os códigos começam com "DEMO-".
//
// Cada execução do seed:
//   - cria a embarcação (pela inscrição) e a viagem (pelo código) se ainda não existirem;
//   - regenera a posição atual e os pontos de trajeto DESTAS viagens com horários relativos ao
//     momento da execução, para que apareçam na janela de 6 h do trajeto (Q5). Os pontos antigos
//     da viagem ilustrativa são substituídos, nunca duplicados;
//   - não toca em usuários, alertas, na MAO-PIN nem em qualquer outra viagem.
//
// Coordenadas em GeoJSON: [longitude, latitude]. Os percursos seguem a linha central dos rios no
// OpenStreetMap (Rio Negro/Amazonas e Paraná do Ramos), para o trajeto não cortar terra.

import { ObjectId } from "mongodb";
import { haversineKm } from "../src/compartilhado/geo.js";

const MAJ = { writeConcern: { w: "majority" } };

export const VIAGENS_DEMONSTRACAO = [
  {
    codigo: "DEMO-MAO-ITA",
    situacao: "em trânsito, com sinal recente e trajeto",
    status: "em_transito",
    embarcacao: {
      nome: "Expresso Encontro das Águas",
      inscricao: "DEMO-AM-0101",
      tipo: "recreio", // único tipo usado no esquema; a distinção fica no nome de exibição
      capacidadePassageiros: 60,
      velocidadeCruzeiroKmh: 32,
    },
    origem: { nome: "Manaus", coords: [-60.0253, -3.1385] },
    destino: { nome: "Itacoatiara", coords: [-58.4442, -3.1431] },
    fatorSinuosidade: 1.12,
    // Rio Negro até o Encontro das Águas e, depois, a linha central do Amazonas (OpenStreetMap)
    percurso: [
      [-60.0253, -3.1385], [-59.985, -3.1440], [-59.945, -3.1400], [-59.8927, -3.1189], [-59.8641, -3.0994],
      [-59.82, -3.0817], [-59.7584, -3.0634], [-59.6801, -3.0652], [-59.6119, -3.0899], [-59.5961, -3.0959],
      [-59.545, -3.1227], [-59.5323, -3.1283], [-59.4793, -3.1285], [-59.3854, -3.1654], [-59.3154, -3.2037],
      [-59.2184, -3.2338], [-59.0762, -3.2623], [-59.0136, -3.237], [-58.8623, -3.3081], [-58.7384, -3.3533],
      [-58.5815, -3.3396], [-58.5637, -3.234], [-58.4706, -3.146], [-58.4442, -3.1431],
    ],
    percorridoKm: 72, // posição atual a 72 km de Manaus
    ultimoSinalMinAtras: 1, // sinal recente (< 15 min)
    intervaloPontosMin: 10,
  },
  {
    codigo: "DEMO-PIN-BRR",
    situacao: "em trânsito, último sinal há mais de 15 minutos",
    status: "em_transito",
    embarcacao: {
      nome: "Recreio Médio Amazonas",
      inscricao: "DEMO-AM-0102",
      tipo: "recreio",
      capacidadePassageiros: 140,
      velocidadeCruzeiroKmh: 16,
    },
    origem: { nome: "Parintins", coords: [-56.736, -2.6283] },
    destino: { nome: "Barreirinha", coords: [-57.0697, -2.7936] },
    fatorSinuosidade: 1.2,
    // Amazonas até a boca do Paraná do Ramos e, por ele, até Barreirinha (OpenStreetMap)
    percurso: [
      [-56.736, -2.6283], [-56.7269, -2.6084], [-56.6898, -2.6023], [-56.6755, -2.5989], [-56.6724, -2.6219],
      [-56.6685, -2.6449], [-56.686, -2.6632], [-56.7116, -2.7056], [-56.7231, -2.7327], [-56.7451, -2.7298],
      [-56.7675, -2.7266], [-56.7896, -2.7313], [-56.8087, -2.7436], [-56.8199, -2.7638], [-56.8342, -2.7501],
      [-56.853, -2.7447], [-56.8721, -2.758], [-56.8903, -2.7728], [-56.9115, -2.7691], [-56.9318, -2.7576],
      [-56.9502, -2.7414], [-56.9497, -2.7158], [-56.9815, -2.7064], [-57.0106, -2.721], [-57.0318, -2.7431],
      [-57.0484, -2.7693], [-57.0651, -2.7891], [-57.0697, -2.7936],
    ],
    percorridoKm: 22,
    ultimoSinalMinAtras: 42, // > 15 min: o mapa mostra "sem sinal" com o horário do último ponto
    intervaloPontosMin: 15,
  },
  {
    codigo: "DEMO-MPU-ANA",
    situacao: "programada, aguardando a primeira posição",
    status: "programada", // fica fora de GET /api/viagens?status=em_transito
    embarcacao: {
      nome: "Barco Regional Solimões",
      inscricao: "DEMO-AM-0103",
      tipo: "recreio",
      capacidadePassageiros: 90,
      velocidadeCruzeiroKmh: 18,
    },
    origem: { nome: "Manacapuru", coords: [-60.6214, -3.2997] },
    destino: { nome: "Anamã", coords: [-61.3963, -3.5835] },
    fatorSinuosidade: 1.25,
    percurso: [], // ainda sem posições: o mapa não desenha trajeto para a viagem programada
    percorridoKm: 0,
    partidaEmHoras: 3,
  },
];

/** Ponto a "km" quilômetros do início de um percurso (polilinha [lon, lat]). */
export function pontoNoPercurso(percurso, km) {
  let restante = Math.max(0, km);
  for (let i = 1; i < percurso.length; i++) {
    const trecho = haversineKm(percurso[i - 1], percurso[i]);
    if (restante <= trecho) {
      const f = trecho === 0 ? 0 : restante / trecho;
      const [lon1, lat1] = percurso[i - 1];
      const [lon2, lat2] = percurso[i];
      return [Number((lon1 + (lon2 - lon1) * f).toFixed(5)), Number((lat1 + (lat2 - lat1) * f).toFixed(5))];
    }
    restante -= trecho;
  }
  return percurso[percurso.length - 1];
}

/**
 * Pontos de GPS de uma viagem ilustrativa, do mais antigo ao mais recente: um a cada
 * "intervaloPontosMin" na velocidade de cruzeiro, terminando na posição atual.
 */
export function gerarPontos(def, agora) {
  if (def.status !== "em_transito" || !def.percorridoKm) return [];
  const v = def.embarcacao.velocidadeCruzeiroKmh;
  const passoKm = (v * def.intervaloPontosMin) / 60;
  const fimMs = agora.getTime() - def.ultimoSinalMinAtras * 60_000;

  const pontos = [];
  for (let k = 0, km = def.percorridoKm; km >= 0; k++, km -= passoKm) {
    pontos.push({
      coords: pontoNoPercurso(def.percurso, km),
      ts: new Date(fimMs - k * def.intervaloPontosMin * 60_000),
      // variação pequena e determinística em torno da velocidade de cruzeiro
      velocidadeKmh: Number((v * (0.94 + 0.04 * (k % 4))).toFixed(1)),
    });
  }
  pontos.reverse();
  pontos[0].velocidadeKmh = null; // o primeiro ponto não tem anterior para comparar (Q1)
  return pontos;
}

export async function semearViagensDemonstracao(db, agora = new Date()) {
  const resumo = {};

  for (const def of VIAGENS_DEMONSTRACAO) {
    const emb = await db.collection("embarcacoes").findOneAndUpdate(
      { inscricao: def.embarcacao.inscricao },
      { $setOnInsert: { _id: new ObjectId(), ...def.embarcacao, ativa: true, demonstracao: true, criadoEm: agora } },
      { upsert: true, returnDocument: "after", ...MAJ },
    );

    const pontos = gerarPontos(def, agora);
    const ultimo = pontos.at(-1) ?? null;
    const velocidades = pontos.map((p) => p.velocidadeKmh).filter((x) => Number.isFinite(x)).slice(-10);

    const viagem = await db.collection("viagens").findOneAndUpdate(
      { codigo: def.codigo },
      {
        $setOnInsert: {
          _id: new ObjectId(),
          codigo: def.codigo,
          embarcacao: {
            _id: emb._id,
            nome: emb.nome,
            inscricao: emb.inscricao,
            tipo: emb.tipo,
            velocidadeCruzeiroKmh: emb.velocidadeCruzeiroKmh,
          },
          rota: {
            origem: { nome: def.origem.nome, localizacao: { type: "Point", coordinates: def.origem.coords } },
            destino: { nome: def.destino.nome, localizacao: { type: "Point", coordinates: def.destino.coords } },
            fatorSinuosidade: def.fatorSinuosidade,
          },
          demonstracao: true,
          criadoEm: agora,
        },
        // Estado que depende do horário da execução: renovado a cada seed.
        $set: {
          status: def.status,
          partidaPrevista: def.status === "programada"
            ? new Date(agora.getTime() + def.partidaEmHoras * 3600_000)
            : pontos[0].ts,
          ultimaPosicao: ultimo && {
            localizacao: { type: "Point", coordinates: ultimo.coords },
            ts: ultimo.ts,
            velocidadeKmh: ultimo.velocidadeKmh,
          },
          ultimasVelocidades: velocidades,
        },
      },
      { upsert: true, returnDocument: "after", ...MAJ },
    );

    // Substitui (não acumula) os pontos ilustrativos desta viagem. Em time-series (MongoDB 7),
    // deleteMany pode filtrar pelo metaField viagemId.
    await db.collection("posicoes").deleteMany({ viagemId: viagem._id });
    if (pontos.length) {
      await db.collection("posicoes").insertMany(
        pontos.map((p) => ({
          viagemId: viagem._id,
          ts: p.ts,
          localizacao: { type: "Point", coordinates: p.coords },
          velocidadeKmh: p.velocidadeKmh,
          origem: "simulador",
        })),
        { writeConcern: { w: 1 } },
      );
    }

    resumo[def.codigo] = { viagemId: viagem._id, pontos: pontos.length };
  }

  return resumo;
}
