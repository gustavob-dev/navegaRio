import { useEffect, useState } from 'react';
import { api, salvarSessao } from '../services/api';

export default function TelaEmbarque({ onEmbarcado, onVisitar }) {
  const [viagens, setViagens] = useState([]);
  const [viagemId, setViagemId] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    api.listarViagensEmTransito()
      .then((lista) => {
        if (Array.isArray(lista) && lista.length > 0) {
          setViagens(lista);
          setViagemId(lista[0]._id || '');
        }
      })
      .catch(() => {
        // Se o banco estiver vazio ou offline, mantém o campo de texto livre para viagemId
      });
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setErro('');

    if (!viagemId.trim() || !email.trim() || !senha) {
      setErro('Preencha viagem, e-mail e senha para embarcar.');
      return;
    }

    setCarregando(true);
    try {
      const resposta = await api.embarcar({
        email: email.trim(),
        senha,
        viagemId: viagemId.trim(),
      });

      const sessao = {
        viagemId: resposta.viagemId,
        email: email.trim(),
      };

      salvarSessao(resposta.token, sessao);
      onEmbarcado(sessao);
    } catch (err) {
      setErro(err.message || 'Falha ao realizar embarque.');
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div style={estilos.container}>
      <h2>NavegaRio — Embarque Digital</h2>
      <p>Informe suas credenciais de passageiro e a viagem (Manaus ↔ Parintins).</p>

      <form onSubmit={handleSubmit} style={estilos.form}>
        {viagens.length > 0 ? (
          <label style={estilos.label}>
            Viagem em trânsito:
            <select
              value={viagemId}
              onChange={(e) => setViagemId(e.target.value)}
              style={estilos.input}
            >
              {viagens.map((v) => (
                <option key={v._id} value={v._id}>
                  {v.codigo || v._id} — {v.embarcacao?.nome || 'Embarcação'} ({v.status})
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label style={estilos.label}>
            ID da Viagem (ObjectId de 24 caracteres):
            <input
              type="text"
              placeholder="Ex.: 6754a1b2c3d4e5f678901234"
              value={viagemId}
              onChange={(e) => setViagemId(e.target.value)}
              style={estilos.input}
            />
          </label>
        )}

        <label style={estilos.label}>
          E-mail:
          <input
            type="email"
            placeholder="passageiro@navegario.br"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={estilos.input}
          />
        </label>

        <label style={estilos.label}>
          Senha:
          <input
            type="password"
            placeholder="Sua senha"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            style={estilos.input}
          />
        </label>

        {erro && <p style={estilos.erro}>{erro}</p>}

        <button type="submit" disabled={carregando} style={estilos.botao}>
          {carregando ? 'Embarcando...' : 'Embarcar e Receber Token'}
        </button>
        <button type="button" onClick={onVisitar} disabled={carregando} style={estilos.input}>
          Ver mapa como visitante
        </button>
      </form>
    </div>
  );
}

const estilos = {
  container: { maxWidth: 440, margin: '60px auto', padding: 24, border: '1px solid #ccc', borderRadius: 8 },
  form: { display: 'flex', flexDirection: 'column', gap: 14 },
  label: { display: 'flex', flexDirection: 'column', gap: 6, fontWeight: 600, fontSize: 14 },
  input: { padding: 8, fontSize: 14, borderRadius: 4, border: '1px solid #bbb' },
  erro: { color: '#b91c1c', margin: 0, fontSize: 13 },
  botao: { padding: '10px 16px', background: '#0f766e', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontWeight: 600 },
};