import { descreverSinal, estadoSinal, formatarPercurso, nomeEmbarcacao, rotuloStatus } from '../utils/navegacao';

const SIMBOLO_SINAL = { recente: '●', antigo: '◌', sem_posicao: '○' };

export default function ListaViagens({ estado, viagens, erro, onTentarNovamente, onSelecionar, embarcadoId }) {
  return (
    <section className="secao" aria-labelledby="titulo-viagens">
      <h2 id="titulo-viagens" className="secao__titulo">Embarcações em trânsito</h2>

      {estado === 'erro' && (
        <div className="aviso aviso--erro" role="alert">
          <p>Não foi possível carregar as viagens. {erro}</p>
          <button type="button" className="botao botao--secundario" onClick={onTentarNovamente}>
            Tentar novamente
          </button>
        </div>
      )}

      {estado === 'carregando' && viagens.length === 0 && (
        <p className="texto-suave" role="status">Buscando embarcações…</p>
      )}

      {estado === 'ok' && viagens.length === 0 && (
        <p className="texto-suave" role="status">Nenhuma embarcação em trânsito no momento.</p>
      )}

      {viagens.length > 0 && (
        <ul className="lista-viagens">
          {viagens.map((v) => {
            const sinal = estadoSinal(v);
            return (
              <li key={v._id}>
                <button type="button" className="item-viagem" onClick={() => onSelecionar(v._id)}>
                  <span className="item-viagem__nome">
                    {nomeEmbarcacao(v)}
                    {v._id === embarcadoId && <span className="etiqueta">Você embarcou</span>}
                  </span>
                  {formatarPercurso(v) && <span className="item-viagem__percurso">{formatarPercurso(v)}</span>}
                  <span className={`item-viagem__sinal sinal--${sinal}`}>
                    <span aria-hidden="true">{SIMBOLO_SINAL[sinal]}</span> {rotuloStatus(v.status)} · {descreverSinal(v)}
                  </span>
                  {v.demonstracao && <span className="item-viagem__nota">Viagem ilustrativa</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
