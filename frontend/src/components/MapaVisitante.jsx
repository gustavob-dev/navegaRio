import { useEffect, useState } from 'react';
import { api } from '../services/api';
import { formatarHorarioISO } from '../utils/navegacao';
import MapaNavegacao from './MapaNavegacao';

const RAIO_METROS = 5000;

export default function MapaVisitante({ onEmbarcar }) {
  const [viagens, setViagens] = useState(null);
  const [id, setId] = useState('');
  const [detalhe, setDetalhe] = useState(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    let ativo = true;
    let timer;

    async function atualizar() {
      try {
        const lista = await api.listarViagensEmTransito();
        if (!ativo) return;
        setViagens(lista);
        if (id && lista.some(v => v._id === id)) {
          const [viagem, trajeto, perigos] = await Promise.all([
            api.obterViagem(id),
            api.obterTrajeto(id),
            api.listarAlertas(id, RAIO_METROS),
          ]);
          if (!ativo) return;
          setDetalhe({ viagem, trajeto, alertas: perigos.alertas });
        } else {
          setDetalhe(null);
          if (id) setId('');
        }
        setErro('');
      } catch (err) {
        if (ativo) setErro(err.message || 'Falha ao atualizar o mapa.');
      } finally {
        if (ativo) timer = setTimeout(atualizar, 5000);
      }
    }

    atualizar();
    return () => {
      ativo = false;
      clearTimeout(timer);
    };
  }, [id]);

  const lista = viagens ?? [];
  const resumo = lista.find(v => v._id === id);
  const dados = resumo && detalhe?.viagem?._id === id ? detalhe : null;
  const viagem = dados?.viagem ?? resumo;
  const eta = dados?.viagem?.previsao?.previsaoChegada;

  return (
    <main style={{ height: '100dvh', display: 'flex', flexDirection: 'column' }}>
      <header style={{ padding: 12, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <strong>Mapa de viagens</strong>
        <button type="button" onClick={onEmbarcar}>Embarcar</button>
        {lista.length > 0 && (
          <label>
            Viagem{' '}
            <select value={id} onChange={e => setId(e.target.value)}>
              <option value="">Todas em trânsito</option>
              {lista.map(v => (
                <option key={v._id} value={v._id}>{v.codigo} — {v.embarcacao?.nome}</option>
              ))}
            </select>
          </label>
        )}
        {erro && <span role="alert">{erro}</span>}
        {!erro && viagens === null && <span role="status">Buscando viagens…</span>}
        {!erro && viagens?.length === 0 && <span role="status">Nenhuma embarcação em trânsito no momento.</span>}
        {viagem && !viagem.ultimaPosicao && <span>Aguardando primeira posição.</span>}
        {viagem?.semSinal && viagem.ultimaPosicao?.ts && (
          <span>Sem sinal desde {formatarHorarioISO(viagem.ultimaPosicao.ts)}</span>
        )}
        {eta && <span>Chegada prevista: {formatarHorarioISO(eta)}</span>}
      </header>
      <div style={{ flex: 1, minHeight: 0 }}>
        <MapaNavegacao
          key={id}
          viagem={viagem}
          outrasViagens={lista.filter(v => v._id !== id)}
          onAbrirViagem={setId}
          trajeto={dados?.trajeto ?? []}
          alertas={dados?.alertas ?? []}
          raioAplicadoM={RAIO_METROS}
        />
      </div>
    </main>
  );
}
