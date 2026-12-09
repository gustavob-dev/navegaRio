import { useCallback, useEffect, useState } from 'react';
import { api, limparSessao, obterSessao } from './services/api';
import TelaEmbarque from './components/TelaEmbarque';
import MapaVisitante from './components/MapaVisitante';
import PainelViagem from './components/PainelViagem';
import FormularioAlerta from './components/FormularioAlerta';
import MapaNavegacao from './components/MapaNavegacao';
import { formatarTipoPerigo } from './utils/navegacao';

export default function App() {
  const [visitante, setVisitante] = useState(false);
  const [sessao, setSessao] = useState(() => obterSessao());
  const [viagem, setViagem] = useState(null);
  const [trajeto, setTrajeto] = useState([]);
  const [alertas, setAlertas] = useState([]);
  const [raioMetros, setRaioMetros] = useState(5000);
  const [raioAplicadoM, setRaioAplicadoM] = useState(5000);
  const [pontoSelecionado, setPontoSelecionado] = useState(null);
  const [aviso, setAviso] = useState('');

  const carregarDados = useCallback(async () => {
    if (!sessao?.viagemId) return;

    try {
      const [dadosViagem, dadosTrajeto, dadosAlertas] = await Promise.all([
        api.obterViagem(sessao.viagemId),
        api.obterTrajeto(sessao.viagemId).catch(() => []),
        api.listarAlertas(sessao.viagemId, raioMetros).catch(() => ({ alertas: [], raioAplicadoM: Math.min(raioMetros, 10000) })),
      ]);

      setViagem(dadosViagem);
      setTrajeto(Array.isArray(dadosTrajeto) ? dadosTrajeto : []);
      setAlertas(Array.isArray(dadosAlertas?.alertas) ? dadosAlertas.alertas : []);
      setRaioAplicadoM(dadosAlertas?.raioAplicadoM ?? Math.min(raioMetros, 10000));
    } catch (err) {
      setAviso(err.message || 'Erro ao atualizar dados da viagem.');
    }
  }, [sessao?.viagemId, raioMetros]);

  useEffect(() => {
    carregarDados();
    if (!sessao?.viagemId) return;
    const intervalo = setInterval(carregarDados, 5000);
    return () => clearInterval(intervalo);
  }, [carregarDados, sessao?.viagemId]);

  async function handleConfirmarAlerta(alertaId) {
    setAviso('');
    try {
      await api.confirmarAlerta(alertaId);
      setAviso('Alerta confirmado (+48h de validade).');
      carregarDados();
    } catch (err) {
      setAviso(err.message || 'Não foi possível confirmar o alerta.');
    }
  }

  function handleSair() {
    limparSessao();
    setSessao(null);
    setViagem(null);
    setTrajeto([]);
    setAlertas([]);
    setPontoSelecionado(null);
    setAviso('');
  }

  if (!sessao) {
    if (visitante) {
      return <MapaVisitante onEmbarcar={() => setVisitante(false)} />;
    }

    return <TelaEmbarque onEmbarcado={setSessao} onVisitar={() => setVisitante(true)} />;
  }

  return (
    <div style={{ display: 'flex', height: '100vh', width: '100vw', overflow: 'hidden' }}>
      <aside style={{ width: 370, display: 'flex', flexDirection: 'column', borderRight: '1px solid #cbd5e1', overflowY: 'auto' }}>
        <PainelViagem
          viagem={viagem}
          raioMetros={raioMetros}
          raioAplicadoM={raioAplicadoM}
          onChangeRaio={setRaioMetros}
          onSair={handleSair}
        />

        <FormularioAlerta
          pontoSelecionado={pontoSelecionado}
          onAlertaCriado={() => {
            setPontoSelecionado(null);
            carregarDados();
          }}
        />

        {aviso && (
          <div style={{ padding: '8px 14px', background: '#fef3c7', color: '#92400e', fontSize: 13 }}>
            {aviso}
          </div>
        )}

        <div style={{ padding: 14 }}>
          <h4 style={{ margin: '0 0 8px 0' }}>Alertas próximos ({alertas.length})</h4>
          {alertas.length === 0 ? (
            <p style={{ fontSize: 13, color: '#64748b', margin: 0 }}>
              Nenhum alerta ativo no raio atual.
            </p>
          ) : (
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {alertas.map((a) => (
                <li key={a._id} style={{ padding: 10, border: '1px solid #e2e8f0', borderRadius: 6, fontSize: 13 }}>
                  <strong>{formatarTipoPerigo(a.tipo)}</strong> · {a.distanciaM} m
                  <div style={{ margin: '4px 0' }}>{a.descricao}</div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ color: '#475569', fontSize: 12 }}>
                      Confirmações: {a.totalConfirmacoes ?? 0}
                    </span>
                    <button
                      onClick={() => handleConfirmarAlerta(a._id)}
                      style={{ fontSize: 12, padding: '3px 8px', cursor: 'pointer' }}
                    >
                      Confirmar
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>

      <main style={{ flex: 1 }}>
        <MapaNavegacao
          viagem={viagem}
          trajeto={trajeto}
          alertas={alertas}
          raioAplicadoM={raioAplicadoM}
          pontoSelecionado={pontoSelecionado}
          onSelecionarPonto={setPontoSelecionado}
          onConfirmarAlerta={handleConfirmarAlerta}
        />
      </main>
    </div>
  );
}