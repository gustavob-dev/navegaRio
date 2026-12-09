import { useState } from 'react';
import { api } from '../services/api';
import { TIPOS_PERIGO, paraCoordsBackend } from '../utils/navegacao';

const MENSAGENS = {
  NAO_AUTENTICADO: 'Sua sessão expirou. Faça o embarque novamente.',
  SEM_EMBARQUE: 'Faça o embarque nesta viagem antes de reportar perigos.',
  PERFIL_SEM_PERMISSAO: 'Só passageiros podem reportar perigos.',
  SEM_CONEXAO: 'Sem conexão com o servidor. Tente enviar de novo.',
};

/** Relato de perigo em três passos: ponto no mapa → tipo e descrição → enviar. */
export default function FormularioAlerta({ ponto, onReposicionar, onCancelar, onEnviado }) {
  const [tipo, setTipo] = useState(TIPOS_PERIGO[0].valor);
  const [descricao, setDescricao] = useState('');
  const [profundidade, setProfundidade] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');

  const passo = !ponto ? 1 : descricao.trim().length < 3 ? 2 : 3;

  async function enviar(e) {
    e.preventDefault();
    if (enviando) return;
    setErro('');
    const coords = paraCoordsBackend(ponto);
    if (!coords) {
      setErro('Marque no mapa o local do perigo.');
      return;
    }
    if (descricao.trim().length < 3) {
      setErro('Descreva o perigo com pelo menos 3 caracteres.');
      return;
    }

    const atributos = {};
    if (profundidade !== '' && Number.isFinite(Number(profundidade))) {
      atributos.profundidadeEstimadaM = Number(profundidade);
    }

    setEnviando(true);
    try {
      const alerta = await api.reportarAlerta({ tipo, descricao: descricao.trim(), coords, atributos });
      onEnviado(alerta);
    } catch (err) {
      setErro(MENSAGENS[err.codigo] || err.message || 'Não foi possível enviar o relato.');
      setEnviando(false);
    }
  }

  const etapas = ['Marque o ponto no mapa', 'Informe tipo e descrição', 'Envie o relato'];

  return (
    <form className="secao relato" onSubmit={enviar} aria-labelledby="titulo-relato">
      <h3 id="titulo-relato" className="secao__titulo">Reportar perigo</h3>
      <ol className="passos">
        {etapas.map((rotulo, i) => (
          <li
            key={rotulo}
            className={`passos__item${passo === i + 1 ? ' passos__item--atual' : ''}${passo > i + 1 ? ' passos__item--feito' : ''}`}
            aria-current={passo === i + 1 ? 'step' : undefined}
          >
            <span className="passos__numero" aria-hidden="true">{passo > i + 1 ? '✓' : i + 1}</span>
            {rotulo}
          </li>
        ))}
      </ol>

      {!ponto ? (
        <p className="aviso aviso--info" role="status">Toque ou clique no mapa, no local do perigo.</p>
      ) : (
        <p className="texto-suave">
          Ponto marcado ({ponto[0].toFixed(4)}, {ponto[1].toFixed(4)}).{' '}
          <button type="button" className="botao-link" onClick={onReposicionar}>
            Reposicionar
          </button>
        </p>
      )}

      <fieldset className="relato__campos" disabled={!ponto || enviando}>
        <div className="campo">
          <label htmlFor="tipo-perigo">Tipo de perigo</label>
          <select id="tipo-perigo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
            {TIPOS_PERIGO.map((t) => (
              <option key={t.valor} value={t.valor}>{t.rotulo}</option>
            ))}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="descricao-perigo">Descrição</label>
          <input
            id="descricao-perigo"
            type="text"
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            placeholder="Ex.: banco de areia perto da margem direita"
            maxLength={500}
            required
            minLength={3}
          />
        </div>
        <div className="campo">
          <label htmlFor="profundidade-perigo">Profundidade estimada em metros (opcional)</label>
          <input
            id="profundidade-perigo"
            type="number"
            inputMode="decimal"
            step="0.1"
            min="0"
            value={profundidade}
            onChange={(e) => setProfundidade(e.target.value)}
          />
        </div>
      </fieldset>

      {erro && <p className="aviso aviso--erro" role="alert">{erro}</p>}

      <div className="acoes">
        <button type="submit" className="botao botao--alerta" disabled={passo < 3 || enviando}>
          {enviando ? 'Enviando…' : 'Enviar relato'}
        </button>
        <button type="button" className="botao botao--secundario" onClick={onCancelar} disabled={enviando}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
