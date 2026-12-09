import { useEffect, useRef } from 'react';
import { Circle, MapContainer, Marker, Polyline, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { CENTRO_PADRAO_MAPA, formatarHorarioISO, formatarTipoPerigo, paraCoordsLeaflet } from '../utils/navegacao';

function CapturadorClique({ onSelecionarPonto }) {
  useMapEvents({
    click(e) {
      onSelecionarPonto([e.latlng.lat, e.latlng.lng]);
    },
  });
  return null;
}

// O MapContainer só usa "center" na primeira renderização, quando a viagem ainda não carregou.
// Este componente centraliza no barco quando a posição chega e, depois, só volta a mover o
// mapa se o barco sair da área visível (para não brigar com quem está navegando pelo mapa).
function SeguirBarco({ posicao }) {
  const mapa = useMap();
  const jaCentralizou = useRef(false);
  const lat = posicao?.[0];
  const lng = posicao?.[1];

  useEffect(() => {
    if (lat === undefined || lng === undefined) return;
    if (!jaCentralizou.current) {
      mapa.setView([lat, lng], Math.max(mapa.getZoom(), 11));
      jaCentralizou.current = true;
    } else if (!mapa.getBounds().contains([lat, lng])) {
      mapa.panTo([lat, lng]);
    }
  }, [mapa, lat, lng]);

  return null;
}

export default function MapaNavegacao({
  viagem,
  outrasViagens = [],
  onAbrirViagem,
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
    <MapContainer center={centro} zoom={onAbrirViagem && !posBarco ? 7 : 11} style={{ height: '100%', width: '100%' }}>
      <TileLayer
        attribution='&copy; OpenStreetMap contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />

      {onSelecionarPonto && <CapturadorClique onSelecionarPonto={onSelecionarPonto} />}
      <SeguirBarco posicao={posBarco} />

      {outrasViagens.map((item) => {
        const ponto = paraCoordsLeaflet(item.ultimaPosicao);
        if (!ponto) return null;
        return (
          <Marker key={item._id} position={ponto}>
            <Popup>
              <strong>{item.embarcacao?.nome || item.codigo}</strong>
              <br />
              <button type="button" onClick={() => onAbrirViagem(item._id)}>
                Acompanhar viagem
              </button>
            </Popup>
          </Marker>
        );
      })}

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
              {onConfirmarAlerta && (
                <button
                  onClick={() => onConfirmarAlerta(alerta._id)}
                  style={{ marginTop: 6, padding: '4px 8px', cursor: 'pointer' }}
                >
                  Confirmar alerta
                </button>
              )}
            </Popup>
          </Marker>
        );
      })}
    </MapContainer>
  );
}