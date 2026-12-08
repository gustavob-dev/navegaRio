import { useState } from 'react';
import { api } from '../services/api';
import { paraCoordsBackend } from '../utils/navegacao';

export default function FormularioAlerta({ pontoSelecionado, onAlertaCriado }) {
  const [tipo, setTipo] = useState('banco_de_areia');
  const [descricao, setDescricao] = useState('');
  const [profundidade, setProfundidade] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setErro('');
    setSucesso('');

    const coords = paraCoordsBackend(pontoSelecionado);
    if (!coords) {
      setErro('Clique no mapa para marcar a posição do perigo antes de enviar.');
      return;
    }

    if (descricao.trim().length < 3) {
      setErro('A descrição deve ter pelo menos 3 caracteres.');
      return;
    }

    const atributos = {};
    if (profundidade !== '' && Number.isFinite(Number(profundidade))) {
      atributos.profundidadeEstimadaM = Number(profundidade);
    }

    setEnviando(true);
    try {
      await api.reportarAlerta({
        tipo,
        descricao: descricao.trim(),
        coords,
        atributos,
      });

      setDescricao('');
      setProfundidade('');
      setSucesso('Alerta reportado com sucesso!');
      onAlertaCriado?.();
    } catch (err) {
      setErro(err.message || 'Erro ao reportar alerta.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} style={estilos.form}>
      <h4 style={{ margin: '0 0 6px 0' }}>Reportar Perigo no Rio</h4>

      <p style={estilos.dica}>
        {pontoSelecionado
          ? `Ponto marcado: ${pontoSelecionado[0].toFixed(5)}, ${pontoSelecionado[1].toFixed(5)}`
          : 'Clique em qualquer ponto do mapa para selecionar o local do alerta.'}
      </p>

      <label style={estilos.label}>
        Tipo de perigo:
        <select value={tipo} onChange={(e) => setTipo(e.target.value)} style={estilos.input}>
          <option value="banco_de_areia">Banco de areia</option>
          <option value="tronco">Tronco / galhada</option>
          <option value="area_rasa">Área rasa</option>
        </select>
      </label>

      <label style={estilos.label}>
        Descrição (mín. 3 caracteres):
        <input
          type="text"
          placeholder="Ex.: Banco de areia próximo à margem direita"
          value={descricao}
          onChange={(e) => setDescricao(e.target.value)}
          style={estilos.input}
        />
      </label>

      <label style={estilos.label}>
        Profundidade estimada em metros (opcional):
        <input
          type="number"
          step="0.1"
          min="0"
          placeholder="Ex.: 1.2"
          value={profundidade}
          onChange={(e) => setProfundidade(e.target.value)}
          style={estilos.input}
        />
      </label>

      {erro && <p style={estilos.erro}>{erro}</p>}
      {sucesso && <p style={estilos.sucesso}>{sucesso}</p>}

      <button type="submit" disabled={enviando} style={estilos.botao}>
        {enviando ? 'Enviando...' : 'Enviar Alerta'}
      </button>
    </form>
  );
}

const estilos = {
  form: { padding: 14, borderBottom: '1px solid #ddd', display: 'flex', flexDirection: 'column', gap: 10 },
  dica: { margin: 0, fontSize: 12, color: '#475569' },
  label: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 },
  input: { padding: 7, fontSize: 13, borderRadius: 4, border: '1px solid #cbd5e1' },
  erro: { margin: 0, fontSize: 12, color: '#b91c1c' },
  sucesso: { margin: 0, fontSize: 12, color: '#15803d' },
  botao: { padding: '9px 12px', background: '#b45309', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontWeight: 600 },
};