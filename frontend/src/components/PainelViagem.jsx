import { formatarHorarioISO, paraCoordsLeaflet } from '../utils/navegacao';

export default function PainelViagem({ viagem, raioMetros, raioAplicadoM, onChangeRaio, onSair }) {
  if (!viagem) {
    return <div style={estilos.card}>Carregando dados da viagem...</div>;
  }

  const coords = paraCoordsLeaflet(viagem.ultimaPosicao);
  const previsao = viagem.previsao;

  return (
    <div style={estilos.card}>
      <div style={estilos.topo}>
        <h3 style={{ margin: 0 }}>{viagem.embarcacao?.nome || 'Embarcação'}</h3>
        <button onClick={onSair} style={estilos.btnSair}>Trocar viagem</button>
      </div>

      <p style={estilos.item}>
        <strong>Viagem:</strong> {viagem.codigo || viagem._id} ({viagem.status})
      </p>

      <p style={estilos.item}>
        <strong>Última posição:</strong>{' '}
        {coords ? `${coords[0].toFixed(5)}, ${coords[1].toFixed(5)}` : 'Sem posição registrada'}
      </p>

      <p style={estilos.item}>
        <strong>Previsão de chegada (ETA):</strong>{' '}
        {previsao
          ? `${formatarHorarioISO(previsao.previsaoChegada)} (${previsao.minutosRestantes} min · ${previsao.distanciaRestanteKm.toFixed(1)} km)`
          : 'Aguardando dados de rota/velocidade'}
      </p>

      {viagem.semSinal && (
        <div style={estilos.alertaSinal}>
          ⚠️ Embarcação sem sinal recente (mais de 15 min ou sem registro GPS)
        </div>
      )}

      <label style={estilos.raioBox}>
        <span>Raio de busca de alertas (aplicado: {(raioAplicadoM ?? raioMetros) / 1000} km):</span>
        <select
          value={raioMetros}
          onChange={(e) => onChangeRaio(Number(e.target.value))}
          style={{ padding: 6 }}
        >
          <option value={5000}>5 km (padrão)</option>
          <option value={10000}>10 km (teto máximo)</option>
          <option value={20000}>20 km (testar corte RN03 → 10 km)</option>
        </select>
      </label>
    </div>
  );
}

const estilos = {
  card: { padding: 14, borderBottom: '1px solid #ddd', background: '#f8fafc' },
  topo: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  btnSair: { fontSize: 12, padding: '4px 8px', cursor: 'pointer' },
  item: { margin: '4px 0', fontSize: 13 },
  alertaSinal: {
    marginTop: 10,
    padding: '8px 10px',
    background: '#fee2e2',
    color: '#991b1b',
    border: '1px solid #f87171',
    borderRadius: 6,
    fontWeight: 700,
    fontSize: 13,
  },
  raioBox: { display: 'flex', flexDirection: 'column', gap: 4, marginTop: 10, fontSize: 13, fontWeight: 600 },
};