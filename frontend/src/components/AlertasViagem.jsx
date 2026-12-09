import { useEffect, useRef } from 'react';
import {
  RAIO_MAXIMO_M,
  RAIO_PADRAO_M,
  formatarDataHora,
  formatarDistancia,
  formatarTipoPerigo,
} from '../utils/navegacao';

export default function AlertasViagem({
  alertas,
  semPosicao,
  raioPedidoM,
  raioAplicadoM,
  onMudarRaio,
  podeReportar,
  podeConfirmar,
  relatoAtivo,
  onReportar,
  onConfirmar,
  estadoConfirmacao,
  alertaAtivoId,
  onSelecionarAlerta,
}) {
  const itemAtivo = useRef(null);
  useEffect(() => {
    itemAtivo.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [alertaAtivoId]);

  const raioKm = (raioAplicadoM ?? raioPedidoM) / 1000;

  return (
    <section className="secao" aria-labelledby="titulo-alertas">
      <div className="secao__cabecalho">
        <h3 id="titulo-alertas" className="secao__titulo">
          Perigos próximos {!semPosicao && <span className="contador">{alertas.length}</span>}
        </h3>
        {podeReportar && !relatoAtivo && (
          <button type="button" className="botao botao--alerta" onClick={onReportar}>
            Reportar perigo
          </button>
        )}
      </div>

      <div className="campo campo--linha">
        <label htmlFor="raio-busca">Raio de busca</label>
        <select id="raio-busca" value={raioPedidoM} onChange={(e) => onMudarRaio(Number(e.target.value))}>
          <option value={RAIO_PADRAO_M}>5 km (padrão)</option>
          <option value={RAIO_MAXIMO_M}>10 km (máximo)</option>
        </select>
      </div>
      <p className="texto-suave">
        Mostrando perigos válidos a até {raioKm.toLocaleString('pt-BR')} km do barco (raio aplicado pela API).
      </p>

      {semPosicao ? (
        <p className="texto-suave">A busca de perigos começa quando o barco enviar a primeira posição.</p>
      ) : alertas.length === 0 ? (
        <p className="texto-suave">Nenhum perigo ativo neste raio.</p>
      ) : (
        <ul className="lista-alertas">
          {alertas.map((a) => {
            const estado = estadoConfirmacao[a._id];
            const ativo = a._id === alertaAtivoId;
            return (
              <li key={a._id} ref={ativo ? itemAtivo : null} className={`alerta${ativo ? ' alerta--ativo' : ''}`}>
                <button type="button" className="alerta__cabecalho" onClick={() => onSelecionarAlerta(a._id)}>
                  <span className="alerta__icone" aria-hidden="true">!</span>
                  <strong>{formatarTipoPerigo(a.tipo)}</strong>
                  {Number.isFinite(a.distanciaM) && <span> · a {formatarDistancia(a.distanciaM)} do barco</span>}
                </button>
                <p className="alerta__descricao">{a.descricao}</p>
                {Number.isFinite(a.profundidadeEstimadaM) && (
                  <p className="texto-suave">Profundidade estimada: {a.profundidadeEstimadaM} m</p>
                )}
                <p className="texto-suave">
                  {a.totalConfirmacoes ?? 0} {(a.totalConfirmacoes ?? 0) === 1 ? 'confirmação' : 'confirmações'} ·
                  válido até {formatarDataHora(a.expiraEm)}
                </p>
                {podeConfirmar && (
                  <div className="alerta__acoes">
                    <button
                      type="button"
                      className="botao botao--secundario"
                      disabled={estado?.enviando}
                      onClick={() => onConfirmar(a._id)}
                    >
                      {estado?.enviando ? 'Confirmando…' : 'Confirmar perigo'}
                    </button>
                    {estado?.mensagem && (
                      <span className={`alerta__retorno${estado.ok ? '' : ' alerta__retorno--erro'}`} role="status">
                        {estado.mensagem}
                      </span>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
