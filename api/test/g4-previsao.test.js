import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularPrevisao } from '../src/modulos/viagens/previsao.js';

const viagem = {
  embarcacao: { velocidadeCruzeiroKmh: 20 },
  rota: {
    destino: {
      localizacao: { type: 'Point', coordinates: [-56.7360, -2.6283] },
    },
    fatorSinuosidade: 1.15,
  },
  ultimaPosicao: {
    localizacao: { type: 'Point', coordinates: [-59.3420, -3.2050] },
    ts: new Date('2026-11-04T14:30:10Z'),
  },
  ultimasVelocidades: [20.8, 21.1, 22.0, 21.7, 20.9, 21.3, 21.9, 22.4, 21.0, 21.4],
};

test('G4: exemplo do PDF prevê aproximadamente 15 h 54 min até Parintins', () => {
  const resultado = calcularPrevisao(viagem);

  assert.ok(resultado);
  assert.ok(Math.abs(resultado.distanciaRestanteKm - 340.9) < 0.2);
  assert.ok(Math.abs(resultado.velocidadeMediaKmh - 21.45) < 0.01);
  assert.equal(resultado.minutosRestantes, 954);

  const diferencaMs = Math.abs(
    Date.parse(resultado.previsaoChegada) - Date.parse('2026-11-05T06:24:00Z')
  );
  assert.ok(diferencaMs < 60_000);
});

test('G4: usa a velocidade de cruzeiro quando não há velocidades positivas', () => {
  const resultado = calcularPrevisao({ ...viagem, ultimasVelocidades: [0, 0] });

  assert.equal(resultado.velocidadeMediaKmh, 20);
});

test('G4: viagem sem posição ainda não tem previsão', () => {
  assert.equal(calcularPrevisao({ ...viagem, ultimaPosicao: null }), null);
});