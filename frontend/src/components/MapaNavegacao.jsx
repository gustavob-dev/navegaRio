import { Circle, MapContainer, Marker, Polyline, Popup, TileLayer, useMapEvents } from 'react-leaflet';
import { CENTRO_PADRAO_MAPA, formatarHorarioISO, formatarTipoPerigo, paraCoordsLeaflet } from '../utils/navegacao';

function CapturadorClique({ onSelecionarPonto }) {
  useMapEvents({
    click(e) {
      onSelecionarPonto([e.latlng.lat, e.latlng.lng]);
    },
  });
  return null;
}

export default function MapaNavegacao({
  viagem,
  trajeto = [],
  alertas = [],
  raioAplicadoM = 5000,
  pontoSelecionado,
  onSelecionarPonto,
  onConfirmarAlerta,
}) {
  const posBarco = paraCoordsLeaflet(viagem?.ultimaPosicao);
  const centro = posBarco || CENTRO_PADRAO_MAPA;

  const pontosTrajeto = trajeto
    .map((p) => paraCoordsLeaflet(p))
    .filter(Boolean);

  return (
    <MapContainer center={centro} zoom={11} style={{ height: '100%', width: '100%' }}>
      <TileLayer
        attribution='&copy; OpenStreetMap contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />

      <CapturadorClique onSelecionarPonto={onSelecionarPonto} />

      {pontosTrajeto.length > 1 && (
        <Polyline positions={pontosTrajeto} pathOptions={{ color: '#0284c7', weight: 4 }} />
      )}

      {posBarco && (
        <>
          <Circle
            center={posBarco}
            radius={raioAplicadoM}
            pathOptions={{ color: '#0f766e', fillColor: '#14b8a6', fillOpacity: 0.12 }}
          />
          <Marker position={posBarco}>
            <Popup>
              <strong>{viagem?.embarcacao?.nome || 'Embarcação'}</strong>
              <br />
              Viagem: {viagem?.codigo || viagem?._id}
            </Popup>
          </Marker>
        </>
      )}

      {pontoSelecionado && (
        <Marker position={pontoSelecionado}>
          <Popup>Local selecionado para novo alerta</Popup>
        </Marker>
      )}

      {alertas.map((alerta) => {
        const coords = paraCoordsLeaflet(alerta);
        if (!coords) return null;
        return (
          <Marker key={alerta._id} position={coords}>
            <Popup>
              <strong>{formatarTipoPerigo(alerta.tipo)}</strong>
              <p style={{ margin: '4px 0' }}>{alerta.descricao}</p>
              {alerta.profundidadeEstimadaM !== undefined && (
                <div>Profundidade est.: {alerta.profundidadeEstimadaM} m</div>
              )}
              <div>Distância: {alerta.distanciaM} m</div>
              <div>Confirmações: {alerta.totalConfirmacoes ?? 0}</div>
              <div>Válido até: {formatarHorarioISO(alerta.expiraEm)}</div>
              <button
                onClick={() => onConfirmarAlerta(alerta._id)}
                style={{ marginTop: 6, padding: '4px 8px', cursor: 'pointer' }}
              >
                Confirmar alerta
              </button>
            </Popup>
          </Marker>
        );
      })}
    </MapContainer>
  );
}