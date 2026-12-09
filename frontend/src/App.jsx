import { useCallback, useEffect, useRef, useState } from 'react';
import { api, limparSessao, obterSessao, perfilDoToken } from './services/api';
import ListaViagens from './components/ListaViagens';
import PainelViagem from './components/PainelViagem';
import AlertasViagem from './components/AlertasViagem';
import FormularioAlerta from './components/FormularioAlerta';
import TelaEmbarque from './components/TelaEmbarque';
import MapaNavegacao from './components/MapaNavegacao';
import { RAIO_PADRAO_M, estadoSinal, mensagemErroConfirmacao, nomeEmbarcacao } from './utils/navegacao';

const INTERVALO_MS = 5000;

function sessaoInicial() {
  const sessao = obterSessao();
  if (!sessao) return null;
  // Sessões gravadas antes do perfil existir: lê do token, sem exibi-lo.
  return sessao.perfil ? sessao : { ...sessao, perfil: perfilDoToken(sessao.token) };
}

export default function App() {
  const [sessao, setSessao] = useState(sessaoInicial);
  const [lista, setLista] = useState({ estado: 'carregando', viagens: [], erro: '' });
  const [selecionadaId, setSelecionadaId] = useState(() => sessaoInicial()?.viagemId ?? null);
  const [detalhe, setDetalhe] = useState(null); // { id, viagem, trajeto, alertas, raioAplicadoM, erro }
  const [raio, setRaio] = useState(RAIO_PADRAO_M);
  const [modoPainel, setModoPainel] = useState('viagens'); // 'viagens' | 'embarque'
  const [viagemEmbarqueId, setViagemEmbarqueId] = useState(null);
  const [relato, setRelato] = useState(null); // { ponto: [lat, lng] | null }
  const [confirmacoes, setConfirmacoes] = useState({}); // alertaId -> { enviando, ok, mensagem }
  const [alertaAtivoId, setAlertaAtivoId] = useState(null);
  const [aviso, setAviso] = useState(null); // { tipo, texto }
  const [seguindo, setSeguindo] = useState(true);
  const [comando, setComando] = useState(() => ({ tipo: sessaoInicial()?.viagemId ? 'barco' : 'todas', n: 0 }));
  const [painelAberto, setPainelAberto] = useState(false); // painel inferior no celular

  // Referências para descartar respostas atrasadas de outra viagem ou de outro raio.
  const selecionadaRef = useRef(selecionadaId);
  const raioRef = useRef(raio);

  // ---- listagem pública (Q2), a cada 5 s
  const carregarLista = useCallback(async () => {
    try {
      const viagens = await api.listarViagensEmTransito();
      setLista({ estado: 'ok', viagens: Array.isArray(viagens) ? viagens : [], erro: '' });
    } catch (err) {
      setLista((atual) => ({ ...atual, estado: 'erro', erro: err.message || '' }));
    }
  }, []);

  useEffect(() => {
    carregarLista();
    const timer = setInterval(carregarLista, INTERVALO_MS);
    return () => clearInterval(timer);
  }, [carregarLista]);

  // ---- viagem selecionada: detalhe + trajeto + perigos no raio, a cada 5 s
  const carregarDetalhe = useCallback(async (id, raioM) => {
    try {
      const [viagem, trajeto, perigos] = await Promise.all([
        api.obterViagem(id),
        api.obterTrajeto(id).catch(() => []),
        api.listarAlertas(id, raioM),
      ]);
      if (selecionadaRef.current !== id || raioRef.current !== raioM) return;
      setDetalhe({
        id,
        viagem,
        trajeto: Array.isArray(trajeto) ? trajeto : [],
        alertas: Array.isArray(perigos?.alertas) ? perigos.alertas : [],
        raioAplicadoM: perigos?.raioAplicadoM ?? raioM,
        erro: '',
      });
    } catch (err) {
      if (selecionadaRef.current !== id) return;
      setDetalhe((atual) => (atual?.id === id ? { ...atual, erro: err.message || '' } : { id, erro: err.message || '' }));
    }
  }, []);

  useEffect(() => {
    if (!selecionadaId) return undefined;
    carregarDetalhe(selecionadaId, raio);
    const timer = setInterval(() => carregarDetalhe(selecionadaId, raio), INTERVALO_MS);
    return () => clearInterval(timer);
  }, [selecionadaId, raio, carregarDetalhe]);

  // ---- ações
  function selecionar(id) {
    if (id !== selecionadaRef.current) {
      selecionadaRef.current = id;
      setSelecionadaId(id);
      setDetalhe(null); // nada da seleção anterior fica no painel
      setRelato(null);
      setConfirmacoes({});
      setAlertaAtivoId(null);
    }
    setModoPainel('viagens');
    setSeguindo(true);
    setComando((c) => ({ tipo: 'barco', n: c.n + 1 }));
    setPainelAberto(true);
  }

  function voltarParaTodas() {
    selecionadaRef.current = null;
    setSelecionadaId(null);
    setDetalhe(null);
    setRelato(null);
    setConfirmacoes({});
    setAlertaAtivoId(null);
    setModoPainel('viagens');
    setComando((c) => ({ tipo: 'todas', n: c.n + 1 }));
  }

  function centralizarNoBarco() {
    setSeguindo(true);
    setComando((c) => ({ tipo: 'barco', n: c.n + 1 }));
  }

  function mudarRaio(novo) {
    raioRef.current = novo;
    setRaio(novo);
  }

  function abrirEmbarque(id) {
    setViagemEmbarqueId(id ?? selecionadaId ?? lista.viagens[0]?._id ?? null);
    setModoPainel('embarque');
    setRelato(null);
    setPainelAberto(true);
    setAviso(null);
  }

  function aoEmbarcar(novaSessao) {
    setSessao(novaSessao);
    const viagem = lista.viagens.find((v) => v._id === novaSessao.viagemId);
    setAviso({ tipo: 'sucesso', texto: `Embarque confirmado em ${nomeEmbarcacao(viagem)}.` });
    selecionar(novaSessao.viagemId);
  }

  function sair() {
    limparSessao();
    setSessao(null);
    setRelato(null);
    setConfirmacoes({});
    setAviso({ tipo: 'info', texto: 'Você saiu da viagem e voltou ao modo visitante.' });
  }

  async function confirmarAlerta(alertaId) {
    if (confirmacoes[alertaId]?.enviando) return;
    setConfirmacoes((c) => ({ ...c, [alertaId]: { enviando: true } }));
    const id = selecionadaRef.current;
    try {
      const r = await api.confirmarAlerta(alertaId);
      if (selecionadaRef.current !== id) return;
      setDetalhe((d) =>
        d?.id === id
          ? {
              ...d,
              alertas: d.alertas.map((a) =>
                a._id === alertaId ? { ...a, totalConfirmacoes: r.totalConfirmacoes, expiraEm: r.expiraEm } : a,
              ),
            }
          : d,
      );
      setConfirmacoes((c) => ({ ...c, [alertaId]: { ok: true, mensagem: 'Confirmado. A validade foi renovada por 48 h.' } }));
    } catch (err) {
      setConfirmacoes((c) => ({ ...c, [alertaId]: { ok: false, mensagem: mensagemErroConfirmacao(err) } }));
    }
  }

  function aoEnviarRelato() {
    setRelato(null);
    setAviso({ tipo: 'sucesso', texto: 'Perigo reportado. Ele vale por 48 h e aparece para quem navega perto.' });
    if (selecionadaRef.current) carregarDetalhe(selecionadaRef.current, raioRef.current);
  }

  // ---- dados derivados
  const resumo = lista.viagens.find((v) => v._id === selecionadaId) ?? null;
  const dados = detalhe?.id === selecionadaId ? detalhe : null;
  const viagem = selecionadaId ? { ...(resumo ?? {}), ...(dados?.viagem ?? {}), _id: selecionadaId } : null;
  const embarcadoId = sessao?.viagemId ?? null;
  const ePassageiro = sessao?.perfil === 'passageiro';
  const podeReportar = ePassageiro && selecionadaId === embarcadoId && estadoSinal(viagem) !== 'sem_posicao';
  const viagemEmbarcada = lista.viagens.find((v) => v._id === embarcadoId);

  return (
    <div className="app">
      <header className="topo">
        <div className="topo__marca">
          <span className="topo__nome">NavegaRio</span>
          <span className="topo__slogan">Navegação fluvial no Amazonas</span>
        </div>
        <div className="topo__sessao">
          {sessao ? (
            <>
              <span className="topo__estado">
                Embarcado{viagemEmbarcada ? ` · ${nomeEmbarcacao(viagemEmbarcada)}` : ''}
              </span>
              <button type="button" className="botao botao--secundario" onClick={sair}>Sair</button>
            </>
          ) : (
            <>
              <span className="topo__estado">Visitante</span>
              <button type="button" className="botao botao--primario" onClick={() => abrirEmbarque()}>Embarcar</button>
            </>
          )}
        </div>
      </header>

      <div className={`layout${painelAberto ? ' layout--painel-aberto' : ''}`}>
        <aside className="painel" aria-label="Viagens e detalhes">
          <button
            type="button"
            className="painel__alca"
            aria-expanded={painelAberto}
            aria-controls="painel-conteudo"
            onClick={() => setPainelAberto((v) => !v)}
          >
            <span className="painel__alca-barra" aria-hidden="true" />
            {viagem ? nomeEmbarcacao(viagem) : modoPainel === 'embarque' ? 'Embarque digital' : `Embarcações em trânsito (${lista.viagens.length})`}
            <span className="painel__alca-acao">{painelAberto ? 'Recolher' : 'Ver detalhes'}</span>
          </button>

          <div id="painel-conteudo" className="painel__conteudo">
            {aviso && (
              <div className={`aviso aviso--${aviso.tipo}`} role="status">
                <p>{aviso.texto}</p>
                <button type="button" className="botao-link" onClick={() => setAviso(null)} aria-label="Fechar aviso">
                  Fechar
                </button>
              </div>
            )}

            {modoPainel === 'embarque' ? (
              <TelaEmbarque
                viagens={lista.viagens}
                viagemId={viagemEmbarqueId}
                onTrocarViagem={setViagemEmbarqueId}
                onVoltar={() => setModoPainel('viagens')}
                onEmbarcado={aoEmbarcar}
              />
            ) : viagem ? (
              <>
                <PainelViagem
                  viagem={viagem}
                  carregando={!dados}
                  erro={dados?.erro}
                  embarcado={selecionadaId === embarcadoId}
                  onVoltar={voltarParaTodas}
                  onEmbarcar={() => abrirEmbarque(selecionadaId)}
                  onCentralizar={centralizarNoBarco}
                  podeCentralizar={!seguindo && Boolean(viagem.ultimaPosicao)}
                />
                {relato ? (
                  <FormularioAlerta
                    ponto={relato.ponto}
                    onReposicionar={() => setRelato({ ponto: null })}
                    onCancelar={() => setRelato(null)}
                    onEnviado={aoEnviarRelato}
                  />
                ) : null}
                <AlertasViagem
                  alertas={dados?.alertas ?? []}
                  semPosicao={estadoSinal(viagem) === 'sem_posicao'}
                  raioPedidoM={raio}
                  raioAplicadoM={dados?.raioAplicadoM}
                  onMudarRaio={mudarRaio}
                  podeReportar={podeReportar}
                  podeConfirmar={ePassageiro}
                  relatoAtivo={Boolean(relato)}
                  onReportar={() => setRelato({ ponto: null })}
                  onConfirmar={confirmarAlerta}
                  estadoConfirmacao={confirmacoes}
                  alertaAtivoId={alertaAtivoId}
                  onSelecionarAlerta={setAlertaAtivoId}
                />
                {!sessao && (
                  <p className="texto-suave secao">
                    Visitantes consultam os perigos. Para reportar ou confirmar, embarque na viagem.
                  </p>
                )}
              </>
            ) : (
              <ListaViagens
                estado={lista.estado}
                viagens={lista.viagens}
                erro={lista.erro}
                onTentarNovamente={carregarLista}
                onSelecionar={selecionar}
                embarcadoId={embarcadoId}
              />
            )}
          </div>
        </aside>

        <main className="mapa" aria-label="Mapa das embarcações">
          <MapaNavegacao
            viagens={lista.viagens}
            selecionadaId={selecionadaId}
            viagemSelecionada={viagem}
            trajeto={dados?.trajeto ?? []}
            alertas={dados?.alertas ?? []}
            raioAplicadoM={viagem ? dados?.raioAplicadoM ?? raio : 0}
            embarcadoId={embarcadoId}
            onSelecionar={selecionar}
            relatoAtivo={Boolean(relato)}
            pontoRelato={relato?.ponto}
            onEscolherPonto={(ponto) => setRelato({ ponto })}
            alertaAtivoId={alertaAtivoId}
            onSelecionarAlerta={(id) => {
              setAlertaAtivoId(id);
              setPainelAberto(true);
            }}
            comando={comando}
            seguindo={seguindo}
            onExplorar={() => setSeguindo(false)}
          />

          <div className="mapa__controles">
            {viagem?.ultimaPosicao && !seguindo && (
              <button type="button" className="botao botao--mapa" onClick={centralizarNoBarco}>
                Centralizar no barco
              </button>
            )}
            {viagem && (
              <button type="button" className="botao botao--mapa" onClick={voltarParaTodas}>
                Todas as viagens
              </button>
            )}
          </div>

          {relato && !relato.ponto && (
            <p className="mapa__instrucao" role="status">Toque no mapa onde está o perigo</p>
          )}

          <details className="legenda">
            <summary>Legenda</summary>
            <ul>
              <li><span className="legenda__simbolo legenda__simbolo--barco" aria-hidden="true">⛴</span> Embarcação (selecionada maior)</li>
              <li><span className="legenda__simbolo legenda__simbolo--antigo" aria-hidden="true">⛴</span> Sem sinal há mais de 15 min</li>
              <li><span className="legenda__linha" aria-hidden="true" /> Trajeto das últimas 6 h</li>
              <li><span className="legenda__simbolo legenda__simbolo--perigo" aria-hidden="true">!</span> Perigo reportado</li>
              <li><span className="legenda__simbolo legenda__simbolo--destino" aria-hidden="true">⚑</span> Destino da viagem</li>
              <li><span className="legenda__simbolo legenda__simbolo--relato" aria-hidden="true">+</span> Ponto do novo relato</li>
            </ul>
          </details>

          {lista.estado === 'ok' && lista.viagens.length === 0 && (
            <p className="mapa__vazio" role="status">Nenhuma embarcação em trânsito no momento</p>
          )}
        </main>
      </div>
    </div>
  );
}
