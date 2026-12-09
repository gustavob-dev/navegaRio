import { useState } from 'react';
import { api, perfilDoToken, salvarSessao } from '../services/api';
import { descreverSinal, formatarPercurso, nomeEmbarcacao } from '../utils/navegacao';

const MENSAGENS = {
  CREDENCIAIS_INVALIDAS: 'E-mail ou senha incorretos.',
  VIAGEM_INDISPONIVEL: 'Esta viagem não está mais disponível para embarque. Escolha outra.',
  PERFIL_SEM_PERMISSAO: 'Esta conta não pode embarcar em viagens.',
  SEM_CONEXAO: 'Não foi possível conectar ao servidor. Verifique a conexão e tente novamente.',
  CAMPOS_OBRIGATORIOS: 'Informe e-mail e senha.',
};

/** Embarque digital (POST /api/embarque) a partir da viagem escolhida no mapa. */
export default function TelaEmbarque({ viagens, viagemId, onTrocarViagem, onVoltar, onEmbarcado }) {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const [trocando, setTrocando] = useState(false);

  const viagem = viagens.find((v) => v._id === viagemId) ?? null;

  async function enviar(e) {
    e.preventDefault();
    if (enviando) return;
    setErro('');
    if (!viagem) {
      setErro('Escolha uma viagem para embarcar.');
      return;
    }
    if (!email.trim() || !senha) {
      setErro(MENSAGENS.CAMPOS_OBRIGATORIOS);
      return;
    }

    setEnviando(true);
    try {
      const resposta = await api.embarcar({ email: email.trim(), senha, viagemId: viagem._id });
      const sessao = { viagemId: resposta.viagemId, email: email.trim(), perfil: perfilDoToken(resposta.token) };
      salvarSessao(resposta.token, sessao);
      onEmbarcado({ token: resposta.token, ...sessao });
    } catch (err) {
      setErro(MENSAGENS[err.codigo] || err.message || 'Não foi possível concluir o embarque.');
      setEnviando(false);
    }
  }

  return (
    <section className="secao embarque" aria-labelledby="titulo-embarque">
      <button type="button" className="botao-link" onClick={onVoltar}>
        <span aria-hidden="true">←</span> Voltar ao mapa
      </button>
      <h2 id="titulo-embarque" className="secao__titulo">Embarque digital</h2>

      {viagens.length === 0 ? (
        <p className="aviso aviso--info">Nenhuma embarcação em trânsito disponível para embarque agora.</p>
      ) : (
        <div className="resumo-viagem">
          {viagem ? (
            <>
              <strong>{nomeEmbarcacao(viagem)}</strong>
              {formatarPercurso(viagem) && <span>{formatarPercurso(viagem)}</span>}
              <span className="texto-suave">{descreverSinal(viagem)}</span>
            </>
          ) : (
            <span>Escolha a viagem</span>
          )}
          {trocando || !viagem ? (
            <div className="campo">
              <label htmlFor="viagem-embarque">Viagem</label>
              <select
                id="viagem-embarque"
                value={viagem?._id ?? ''}
                onChange={(e) => {
                  onTrocarViagem(e.target.value);
                  setTrocando(false);
                  setErro('');
                }}
              >
                {!viagem && <option value="">Selecione…</option>}
                {viagens.map((v) => (
                  <option key={v._id} value={v._id}>
                    {nomeEmbarcacao(v)}{formatarPercurso(v) ? ` · ${formatarPercurso(v)}` : ''}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <button type="button" className="botao-link" onClick={() => setTrocando(true)}>
              Trocar viagem
            </button>
          )}
        </div>
      )}

      <form className="formulario" onSubmit={enviar} noValidate>
        <div className="campo">
          <label htmlFor="email-embarque">E-mail</label>
          <input
            id="email-embarque"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={enviando}
          />
        </div>
        <div className="campo">
          <label htmlFor="senha-embarque">Senha</label>
          <input
            id="senha-embarque"
            type="password"
            autoComplete="current-password"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            disabled={enviando}
          />
        </div>

        {erro && <p className="aviso aviso--erro" role="alert">{erro}</p>}

        <div className="acoes">
          <button type="submit" className="botao botao--primario" disabled={enviando || viagens.length === 0}>
            {enviando ? 'Embarcando…' : 'Confirmar embarque'}
          </button>
          <button type="button" className="botao botao--secundario" onClick={onVoltar} disabled={enviando}>
            Cancelar
          </button>
        </div>
      </form>
    </section>
  );
}
