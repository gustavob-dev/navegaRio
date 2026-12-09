import { useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import { Circle, MapContainer, Marker, Polyline, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import {
  CENTRO_PADRAO_MAPA,
  ZOOM_BARCO,
  ZOOM_PADRAO,
  estadoSinal,
  formatarDataHora,
  formatarDistancia,
  formatarHora,
  formatarTipoPerigo,
  nomeEmbarcacao,
  paraCoordsLeaflet,
} from '../utils/navegacao';

const escapar = (texto) =>
  String(texto ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Ícones com forma e rótulo próprios: dá para distinguir barco, perigo, destino e novo relato sem depender da cor.
function iconeBarco({ nome, selecionado, estado, embarcado, hora }) {
  const classes = ['marcador-barco', `marcador-barco--${estado}`];
  if (selecionado) classes.push('marcador-barco--selecionado');
  const detalhe = estado === 'antigo' ? ` · sem sinal desde ${hora}` : '';
  return L.divIcon({
    className: 'marcador',
    html: `<div class="${classes.join(' ')}">
      <span class="marcador-barco__simbolo" aria-hidden="true">⛴</span>
      <span class="marcador__rotulo">${embarcado ? 'Você · ' : ''}${escapar(nome)}${escapar(detalhe)}</span>
    </div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    popupAnchor: [0, -16],
  });
}

const iconePerigo = (ativo) =>
  L.divIcon({
    className: 'marcador',
    html: `<div class="marcador-perigo${ativo ? ' marcador-perigo--ativo' : ''}"><span aria-hidden="true">!</span></div>`,
    iconSize: [26, 24],
    iconAnchor: [13, 22],
    popupAnchor: [0, -20],
  });

const iconeDestino = (nome) =>
  L.divIcon({
    className: 'marcador',
    html: `<div class="marcador-destino"><span aria-hidden="true">⚑</span><span class="marcador__rotulo">Destino: ${escapar(nome)}</span></div>`,
    iconSize: [24, 24],
    iconAnchor: [6, 22],
  });

const ICONE_RELATO = L.divIcon({
  className: 'marcador',
  html: '<div class="marcador-relato"><span aria-hidden="true">+</span><span class="marcador__rotulo">Novo perigo</span></div>',
  iconSize: [28, 28],
  iconAnchor: [14, 28],
});

/** Mantém o tamanho do Leaflet certo quando o painel (celular) abre ou fecha. */
function AjustarTamanho() {
  const mapa = useMap();
  useEffect(() => {
    const observador = new ResizeObserver(() => mapa.invalidateSize());
    observador.observe(mapa.getContainer());
    return () => observador.disconnect();
  }, [mapa]);
  return null;
}

/**
 * Enquadramento do mapa:
 *  - comando "barco": centraliza a embarcação selecionada e passa a acompanhá-la;
 *  - comando "todas": enquadra todas as embarcações;
 *  - enquanto acompanha, o polling só move o mapa se o barco sair da área visível;
 *  - arrastar ou dar zoom manualmente desliga o acompanhamento (onExplorar).
 */
function ControleVista({ comando, posicaoBarco, posicoes, seguindo, onExplorar }) {
  const mapa = useMap();
  const programatico = useRef(false);

  useMapEvents({
    dragstart: () => onExplorar(),
    zoomstart: () => {
      if (!programatico.current) onExplorar();
    },
    moveend: () => {
      programatico.current = false;
    },
  });

  function mover(acao) {
    programatico.current = true;
    acao();
  }

  const lat = posicaoBarco?.[0];
  const lng = posicaoBarco?.[1];

  // Cada comando roda uma única vez, assim que houver posição para enquadrar
  // (na primeira carga a lista de viagens chega depois do mapa).
  const executado = useRef(-1);
  useEffect(() => {
    if (executado.current === comando.n) return;
    if (comando.tipo === 'barco') {
      if (lat === undefined) return;
      mover(() => mapa.setView([lat, lng], Math.max(mapa.getZoom(), ZOOM_BARCO)));
    } else {
      if (posicoes.length === 0) return;
      mover(() => mapa.fitBounds(L.latLngBounds(posicoes), { paddingTopLeft: [40, 60], paddingBottomRight: [200, 60], maxZoom: 9 }));
    }
    executado.current = comando.n;
  }, [comando.n, comando.tipo, lat, lng, posicoes, mapa]);

  useEffect(() => {
    if (!seguindo || lat === undefined) return;
    if (!mapa.getBounds().pad(-0.15).contains([lat, lng])) {
      mover(() => mapa.panTo([lat, lng]));
    }
  }, [seguindo, lat, lng, mapa]);

  return null;
}

function CapturadorClique({ ativo, onEscolherPonto }) {
  useMapEvents({
    click(e) {
      if (ativo) onEscolherPonto([e.latlng.lat, e.latlng.lng]);
    },
  });
  return null;
}

export default function MapaNavegacao({
  viagens = [],
  selecionadaId,
  viagemSelecionada,
  trajeto = [],
  alertas = [],
  raioAplicadoM,
  embarcadoId,
  onSelecionar,
  relatoAtivo = false,
  pontoRelato,
  onEscolherPonto,
  alertaAtivoId,
  onSelecionarAlerta,
  comando,
  seguindo,
  onExplorar,
}) {
  // A posição mais recente da selecionada vem do detalhe; das demais, da listagem.
  const barcos = useMemo(() => {
    const itens = viagens.map((v) => (v._id === selecionadaId && viagemSelecionada ? { ...v, ...viagemSelecionada } : v));
    if (viagemSelecionada && selecionadaId && !itens.some((v) => v._id === selecionadaId)) {
      itens.push(viagemSelecionada);
    }
    return itens
      .map((v) => ({ viagem: v, posicao: paraCoordsLeaflet(v.ultimaPosicao) }))
      .filter((b) => b.posicao);
  }, [viagens, selecionadaId, viagemSelecionada]);

  const selecionado = barcos.find((b) => b.viagem._id === selecionadaId);
  const posicaoBarco = selecionado?.posicao ?? null;
  const destino = paraCoordsLeaflet(viagemSelecionada?.destino?.localizacao);
  const linhaTrajeto = trajeto.map((p) => paraCoordsLeaflet(p)).filter(Boolean);
  if (posicaoBarco && linhaTrajeto.length > 0) linhaTrajeto.push(posicaoBarco);
  const todasPosicoes = useMemo(() => barcos.map((b) => b.posicao), [barcos]);

  return (
    <MapContainer
      center={posicaoBarco ?? CENTRO_PADRAO_MAPA}
      zoom={posicaoBarco ? ZOOM_BARCO : ZOOM_PADRAO}
      className={`mapa__leaflet${relatoAtivo ? ' mapa__leaflet--relato' : ''}`}
      keyboard
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <AjustarTamanho />
      <ControleVista
        comando={comando}
        posicaoBarco={posicaoBarco}
        posicoes={todasPosicoes}
        seguindo={seguindo}
        onExplorar={onExplorar}
      />
      <CapturadorClique ativo={relatoAtivo} onEscolherPonto={onEscolherPonto} />

      {linhaTrajeto.length > 1 && (
        <Polyline positions={linhaTrajeto} pathOptions={{ className: 'mapa__trajeto' }} />
      )}

      {posicaoBarco && raioAplicadoM > 0 && (
        <Circle center={posicaoBarco} radius={raioAplicadoM} pathOptions={{ className: 'mapa__raio' }} interactive={false} />
      )}

      {destino && (
        <Marker
          position={destino}
          icon={iconeDestino(viagemSelecionada?.destino?.nome)}
          title={`Destino: ${viagemSelecionada?.destino?.nome ?? ''}`}
          keyboard={false}
        />
      )}

      {barcos.map(({ viagem, posicao }) => {
        const eSelecionado = viagem._id === selecionadaId;
        const estado = estadoSinal(viagem);
        return (
          <Marker
            key={viagem._id}
            position={posicao}
            icon={iconeBarco({
              nome: nomeEmbarcacao(viagem),
              selecionado: eSelecionado,
              estado,
              embarcado: viagem._id === embarcadoId,
              hora: formatarHora(viagem.ultimaPosicao?.ts),
            })}
            title={`${nomeEmbarcacao(viagem)}${estado === 'antigo' ? ' (sem sinal recente)' : ''}`}
            alt={nomeEmbarcacao(viagem)}
            zIndexOffset={eSelecionado ? 1000 : 0}
            eventHandlers={{ click: () => onSelecionar(viagem._id) }}
          />
        );
      })}

      {alertas.map((alerta) => {
        const coords = paraCoordsLeaflet(alerta);
        if (!coords) return null;
        return (
          <Marker
            key={alerta._id}
            position={coords}
            icon={iconePerigo(alerta._id === alertaAtivoId)}
            title={`Perigo: ${formatarTipoPerigo(alerta.tipo)}`}
            alt={`Perigo: ${formatarTipoPerigo(alerta.tipo)}`}
            eventHandlers={{ click: () => onSelecionarAlerta?.(alerta._id) }}
          >
            <Popup>
              <strong>{formatarTipoPerigo(alerta.tipo)}</strong>
              {Number.isFinite(alerta.distanciaM) && <> · a {formatarDistancia(alerta.distanciaM)} do barco</>}
              <p className="popup__texto">{alerta.descricao}</p>
              <div>Confirmações: {alerta.totalConfirmacoes ?? 0}</div>
              <div>Válido até {formatarDataHora(alerta.expiraEm)}</div>
            </Popup>
          </Marker>
        );
      })}

      {pontoRelato && <Marker position={pontoRelato} icon={ICONE_RELATO} title="Local do novo perigo" keyboard={false} />}
    </MapContainer>
  );
}
