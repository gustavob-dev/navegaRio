import {
  LIMITE_SEM_SINAL_MIN,
  estadoSinal,
  formatarDataHora,
  formatarDuracao,
  formatarHora,
  formatarPercurso,
  minutosDesde,
  nomeEmbarcacao,
  paraCoordsLeaflet,
  rotuloStatus,
} from '../utils/navegacao';

export default function PainelViagem({ viagem, carregando, erro, embarcado, onVoltar, onEmbarcar, onCentralizar, podeCentralizar }) {
  const sinal = estadoSinal(viagem);
  const previsao = viagem?.previsao;
  const ts = viagem?.ultimaPosicao?.ts;
  const coords = paraCoordsLeaflet(viagem?.ultimaPosicao);
  const velocidade = viagem?.ultimaPosicao?.velocidadeKmh ?? previsao?.velocidadeMediaKmh;
  const percurso = formatarPercurso(viagem);

  return (
    <section className="secao viagem" aria-labelledby="titulo-viagem">
      <button type="button" className="botao-link" onClick={onVoltar}>
        <span aria-hidden="true">←</span> Voltar para todas as viagens
      </button>

      <h2 id="titulo-viagem" className="viagem__titulo">
        {nomeEmbarcacao(viagem)}
        {percurso && <span className="viagem__percurso"> · {percurso}</span>}
      </h2>
      <p className="texto-suave">
        {rotuloStatus(viagem?.status)}
        {viagem?.demonstracao && ' · Viagem ilustrativa para demonstração'}
      </p>

      {erro && <p className="aviso aviso--erro" role="alert">Não foi possível atualizar esta viagem. {erro}</p>}

      <dl className="destaques">
        <div className="destaques__item">
          <dt>Chegada prevista</dt>
          <dd>
            {previsao?.previsaoChegada
              ? formatarDataHora(previsao.previsaoChegada)
              : carregando
                ? 'Calculando…'
                : sinal === 'sem_posicao'
                  ? 'Depois da primeira posição'
                  : 'Indisponível'}
          </dd>
        </div>
        <div className="destaques__item">
          <dt>Última atualização</dt>
          <dd>{ts ? `Último sinal às ${formatarHora(ts)}` : 'Sem posição ainda'}</dd>
        </div>
      </dl>

      {sinal === 'antigo' && (
        <p className="aviso aviso--atencao" role="status">
          Sem atualização há {minutosDesde(ts)} min (mais de {LIMITE_SEM_SINAL_MIN} min). O mapa mostra a posição do
          último sinal, às {formatarHora(ts)}, e a chegada é estimada a partir dela.
        </p>
      )}
      {sinal === 'sem_posicao' && (
        <p className="aviso aviso--info" role="status">
          Esta viagem ainda não recebeu a primeira posição. O barco aparece no mapa quando ela chegar.
        </p>
      )}

      {(previsao || coords) && (
        <details className="detalhes">
          <summary>Mais detalhes</summary>
          <dl className="detalhes__lista">
            {previsao && (
              <>
                <dt>Distância restante</dt>
                <dd>{previsao.distanciaRestanteKm.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km</dd>
                <dt>Duração estimada</dt>
                <dd>{formatarDuracao(previsao.minutosRestantes)}</dd>
              </>
            )}
            {Number.isFinite(velocidade) && (
              <>
                <dt>Velocidade</dt>
                <dd>{velocidade.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km/h</dd>
              </>
            )}
            {coords && (
              <>
                <dt>Coordenadas</dt>
                <dd>{coords[0].toFixed(4)}, {coords[1].toFixed(4)}</dd>
              </>
            )}
            {viagem?.codigo && (
              <>
                <dt>Código</dt>
                <dd>{viagem.codigo}</dd>
              </>
            )}
          </dl>
        </details>
      )}

      <div className="acoes">
        {embarcado ? (
          <p className="etiqueta etiqueta--forte">Você está embarcado nesta viagem</p>
        ) : (
          <button type="button" className="botao botao--primario" onClick={onEmbarcar}>
            Embarcar nesta viagem
          </button>
        )}
        {podeCentralizar && (
          <button type="button" className="botao botao--secundario" onClick={onCentralizar}>
            Centralizar no barco
          </button>
        )}
      </div>
    </section>
  );
}
