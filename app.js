'use strict';
/*
  Quiz do CAPS
  Página estática, sem banco de dados. O navegador de quem apresenta guarda o jogo e mostra o telão;
  os celulares conversam com ele por um servidor público de mensagens (MQTT pela internet).
  A resposta certa só sai do computador de quem apresenta na hora de revelar.
*/

const SERVIDORES = ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt'];
const PREFIXO = 'quiz-da-resenha/v1/'; // nome interno das mensagens: não mudar, senão quem está com a versão antiga não se acha
const NOME = 'Quiz do CAPS';
// quem já usou o site antes tem o nome velho guardado no navegador: vira o nome novo
const nomeDoQuiz = (t) => (!t || t === 'Quiz da Resenha' ? NOME : t);
const LETRAS = 'ABCDEF';
const MAX_RESPOSTAS = 6;
const TEMPOS = [10, 15, 20, 30, 45, 60, 90];
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const app = document.getElementById('app');
const params = new URLSearchParams(location.search);
const SALA = limparCodigo(params.get('sala'));
const PAPEL = !SALA ? 'inicio' : params.get('apresentador') === '1' ? 'apresentador' : 'celular';

/* ---------------- utilidades ---------------- */

function limparCodigo(t) { return String(t || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); }
function limparNome(t) { return String(t || '').replace(/\s+/g, ' ').trim().slice(0, 20); }
function limparTitulo(t) { return String(t || '').replace(/\s+/g, ' ').trim().slice(0, 60); }

function el(tag, props, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k === 'value') e.value = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (typeof v === 'boolean') e[k] = v;
    else e.setAttribute(k, v);
  }
  for (const f of filhos.flat()) if (f != null && f !== false) e.append(f instanceof Node ? f : String(f));
  return e;
}
const $ = (sel, raiz = document) => raiz.querySelector(sel);

const guardar = {
  ler(k, padrao) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : padrao; } catch { return padrao; } },
  gravar(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem espaço: segue sem guardar */ } },
  apagar(k) { try { localStorage.removeItem(k); } catch { /* nada */ } },
};

function idNovo(n) {
  const b = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(b, (x) => ALFABETO[x % ALFABETO.length]).join('');
}

let avisoTempo;
function avisar(texto) {
  const a = $('#aviso');
  a.textContent = texto;
  a.classList.add('visivel');
  clearTimeout(avisoTempo);
  avisoTempo = setTimeout(() => a.classList.remove('visivel'), 3800);
}

function corDoNome(nome) {
  let h = 0;
  for (const ch of nome) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return 'var(--c' + (h % 6) + ')';
}
function avatar(nome, extra) {
  return el('span', { class: 'avatar' + (extra ? ' ' + extra : ''), style: '--cor:' + corDoNome(nome), 'aria-hidden': 'true' },
    (Array.from(nome)[0] || '?').toUpperCase());
}
const corResposta = (k) => 'var(--c' + (k % 6) + ')';
const plural = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);
function juntarNomes(nomes) {
  if (nomes.length <= 1) return nomes.join('');
  return nomes.slice(0, -1).join(', ') + ' e ' + nomes[nomes.length - 1];
}

// Monta a tela só quando ela muda; nas outras vezes só atualiza os pedaços que mexem.
function montar(chave, construir, atualizar) {
  if (app.dataset.chave !== chave) {
    app.replaceChildren();
    app.dataset.chave = chave;
    construir(app);
    window.scrollTo(0, 0);
  }
  if (atualizar) atualizar(app);
}

// Garrafa de vodka Slova (desenho). "alto" é a altura em pixels; mini = versão pequena para textos.
let garrafaN = 0;
function svgGarrafa(alto, classe) {
  const n = ++garrafaN;
  const largo = Math.round(alto * 70 / 130);
  return `<svg class="${classe}" width="${largo}" height="${alto}" viewBox="0 0 70 130" aria-hidden="true">
      <defs>
        <linearGradient id="vidro${n}" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#eaf7ff" stop-opacity=".95"/><stop offset=".5" stop-color="#b4d8ee" stop-opacity=".8"/><stop offset="1" stop-color="#f2fbff" stop-opacity=".95"/>
        </linearGradient>
        <linearGradient id="liquido${n}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#f4fbff"/><stop offset="1" stop-color="#bfe1f5"/>
        </linearGradient>
        <linearGradient id="tampa${n}" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#8e0f22"/><stop offset=".45" stop-color="#e2324a"/><stop offset="1" stop-color="#8e0f22"/>
        </linearGradient>
      </defs>
      <rect x="25" y="2" width="20" height="15" rx="2.5" fill="url(#tampa${n})"/>
      <path d="M29 4v11M33 4v11M37 4v11M41 4v11" stroke="#000" stroke-opacity=".18" stroke-width="1.1"/>
      <rect x="24" y="15.5" width="22" height="4" rx="1.5" fill="#d9dee6"/>
      <path d="M27 19V38C27 46 8 48 8 58V118Q8 127 17 127H53Q62 127 62 118V58C62 48 43 46 43 38V19Z"
        fill="url(#vidro${n})" stroke="#9cc9e3" stroke-width="1.5"/>
      <path d="M11 64H59V117Q59 124 52 124H18Q11 124 11 117Z" fill="url(#liquido${n})" opacity=".65"/>
      <rect x="11" y="73" width="48" height="36" rx="3" fill="#fff" stroke="#ffd34d" stroke-width="1.5"/>
      <rect x="11" y="73" width="48" height="7" rx="3" fill="#c8102e"/>
      <text x="35" y="97" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-weight="900" font-size="12.5" fill="#c8102e">SLOVA</text>
      <text x="35" y="105" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-weight="700" font-size="5.2" letter-spacing="1.6" fill="#1a1440">VODKA</text>
      <path d="M14 62V116" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".6"/>
      <path d="M30 21V36" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".6"/>
      <path d="M55 41l1.4 3.6 3.6 1.4-3.6 1.4-1.4 3.6-1.4-3.6-3.6-1.4 3.6-1.4z" fill="#fff"/>
    </svg>`;
}
const garrafa = (alto) => el('div', { html: svgGarrafa(alto, 'garrafa') });
const garrafaMini = () => el('span', { class: 'garrafa-mini', html: svgGarrafa(26, 'garrafa-mini-svg') });
const palco = (filho) => el('div', { class: 'palco' }, filho); // raios de luz girando atrás

// Uma foto por tela. Cada tela usa a sua; as do jogo são baixadas antes para aparecerem na hora.
const fotoUrl = (foto) => foto + '?v=' + (window.VERSAO_QUIZ || '');
function preCarregarFotos(...fotos) {
  for (const foto of fotos) { const img = new Image(); img.decoding = 'async'; img.src = fotoUrl(foto); }
}
// Legenda escrita embaixo de cada foto (a brincadeira de cada uma).
const LEGENDAS = {
  'img/resenha.jpg': 'o 8º membro do BTS 💜',
  'img/telao.jpg': 'O amor é lindo 💋💕',
  'img/entrar.jpg': 'Babado 👀🔥',
  'img/espera.jpg': 'Pirua 💅😛',
  'img/resposta.jpg': 'Louca de stella 🍺🥴',
  'img/final.jpg': 'Sei nem oque falar 😂🎉',
  'img/perguntas.jpg': 'Gostosa 🔥💦',
};
function polaroide(foto = 'img/resenha.jpg', extra) {
  const legenda = LEGENDAS[foto] || 'a resenha ✨';
  return el('figure', { class: 'polaroide' + (extra ? ' ' + extra : '') },
    el('img', { src: fotoUrl(foto), alt: 'Foto da galera da resenha', decoding: 'async' }),
    el('figcaption', { class: legenda.length > 18 ? 'longa' : '' }, legenda));
}
const fotoCelular = (foto, extra) => el('div', { class: 'foto-cel' }, polaroide(foto, extra));

// Confete em canvas. modo "chuva" cai do alto; "canhao" sai dos dois cantos de baixo.
function confete(modo = 'chuva', qtd = 140) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const tela = el('canvas', { class: 'confete', 'aria-hidden': 'true' });
  document.body.append(tela);
  const ctx = tela.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const L = innerWidth, A = innerHeight;
  tela.width = L * dpr; tela.height = A * dpr;
  const cores = ['#ffd34d', '#ffe58a', '#e4573f', '#179fb0', '#e99a1f', '#8459cf', '#33a058', '#d1418f', '#ffffff'];
  const sorteio = (a, b) => a + Math.random() * (b - a);
  const pecas = Array.from({ length: qtd }, (_, i) => {
    const canhao = modo === 'canhao';
    const esquerda = i % 2 === 0;
    return {
      x: canhao ? (esquerda ? -10 : L + 10) : sorteio(0, L),
      y: canhao ? A + 10 : sorteio(-A * 0.6, -20),
      vx: canhao ? (esquerda ? 1 : -1) * sorteio(3, 11) : sorteio(-1.5, 1.5),
      vy: canhao ? -sorteio(11, 21) : sorteio(2, 5),
      g: canhao ? 0.32 : 0.05,
      w: sorteio(6, 12), h: sorteio(8, 16), a: sorteio(0, Math.PI), va: sorteio(-0.22, 0.22),
      cor: cores[(Math.random() * cores.length) | 0],
    };
  });
  const inicio = performance.now();
  (function quadro(t) {
    const passou = t - inicio;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, L, A);
    ctx.globalAlpha = Math.max(0, 1 - Math.max(0, passou - 3600) / 900);
    for (const p of pecas) {
      p.vy = Math.min(p.vy + p.g, 7); p.vx *= 0.985; p.x += p.vx; p.y += p.vy; p.a += p.va;
      ctx.save();
      ctx.translate(p.x, p.y); ctx.rotate(p.a);
      ctx.fillStyle = p.cor;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.a * 1.7))); // vira no ar
      ctx.restore();
    }
    if (passou < 4500) requestAnimationFrame(quadro); else tela.remove();
  })(inicio);
}

function classificar(jogadores, placar) {
  const lista = jogadores.map((j) => ({ id: j.id, nome: j.nome, pontos: placar[j.id] || 0 }))
    .sort((a, b) => b.pontos - a.pontos || a.nome.localeCompare(b.nome, 'pt-BR'));
  let pos = 0, anterior = null;
  lista.forEach((j, i) => { if (j.pontos !== anterior) { pos = i + 1; anterior = j.pontos; } j.pos = pos; });
  return lista;
}
function medalha(j) { return j.pontos > 0 && j.pos <= 3 ? ['🥇', '🥈', '🥉'][j.pos - 1] : j.pos + 'º'; }
function listaRanking(lista, total, meuId, limite) {
  return el('ol', { class: 'ranking' }, ...lista.slice(0, limite || lista.length).map((j, i) =>
    el('li', { class: (j.pos === 1 && j.pontos > 0 ? 'primeiro' : '') + (j.id === meuId ? ' eu' : ''), style: '--i:' + i },
      el('span', { class: 'pos' }, medalha(j)), avatar(j.nome),
      el('span', { class: 'nome' }, j.nome),
      el('span', { class: 'pts' }, `${j.pontos} de ${total}`))));
}

function preencherPessoas(caixa, jogadores, opcoes = {}) {
  const assinatura = jogadores.map((j) => j.id + ':' + j.nome).join('|');
  if (caixa.dataset.assinatura !== assinatura) {
    caixa.dataset.assinatura = assinatura;
    caixa.replaceChildren(...jogadores.map((j) => el('span', { class: 'pessoa', 'data-id': j.id },
      avatar(j.nome), j.nome,
      opcoes.tirar ? el('button', { class: 'tirar', title: 'Tirar ' + j.nome, 'aria-label': 'Tirar ' + j.nome, onclick: () => opcoes.tirar(j) }, '×') : null)));
    if (!jogadores.length) caixa.append(el('span', { class: 'suave' }, 'Ninguém entrou ainda.'));
  }
  if (opcoes.respondidos) {
    caixa.querySelectorAll('.pessoa').forEach((p) => p.classList.toggle('apagada', !opcoes.respondidos[p.dataset.id]));
  }
}

function atualizarCronometro(resta, total) {
  const cr = $('#crono');
  if (!cr) return;
  const fracao = Math.max(0, Math.min(1, resta / total));
  const s = Math.max(0, Math.ceil(resta / 1000));
  cr.firstChild.textContent = s;
  cr.style.setProperty('--p', fracao);
  cr.classList.toggle('acabando', s <= 5);
  const b = $('#barra');
  if (b) b.style.transform = `scaleX(${fracao})`;
}

let travaTela = null;
async function manterTelaLigada() {
  try {
    if ('wakeLock' in navigator && document.visibilityState === 'visible' && !travaTela) {
      travaTela = await navigator.wakeLock.request('screen');
      travaTela.addEventListener('release', () => { travaTela = null; });
    }
  } catch { /* o aparelho não deixou: segue normal */ }
}
document.addEventListener('visibilitychange', () => { if (PAPEL !== 'inicio') manterTelaLigada(); });
// Botão "voltar" do navegador: ele mostra a página congelada como estava (ex.: "Conectando…" travado
// e a conexão já fechada). Recarrega para montar tudo de novo; o jogo está guardado no navegador.
window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });

function copiar(texto) {
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(texto).then(() => avisar('Link copiado!'), () => prompt('Copie o link:', texto));
  } else prompt('Copie o link:', texto);
}

/* ---------------- conexão (MQTT) ---------------- */

let estadoConexao = 'tentando';
const TEXTO_STATUS = { ok: 'conectado', tentando: 'conectando…', caiu: 'sem conexão, tentando de novo…' };
function mostrarStatus(s) {
  estadoConexao = s;
  document.querySelectorAll('.status').forEach((x) => { x.className = 'status ' + s; x.textContent = TEXTO_STATUS[s]; });
}
const statusEl = () => el('span', { class: 'status ' + estadoConexao }, TEXTO_STATUS[estadoConexao]);
const topico = (nome) => PREFIXO + SALA + '/' + nome;

function conectar(indice, { aoConectar, aoMensagem, aoStatus }) {
  const c = mqtt.connect(SERVIDORES[indice], {
    clientId: 'quiz_' + idNovo(12), clean: true, connectTimeout: 8000, reconnectPeriod: 2500, keepalive: 30,
  });
  const decodificar = new TextDecoder();
  c.on('connect', () => { aoStatus?.('ok'); aoConectar?.(c); });
  c.on('reconnect', () => aoStatus?.('tentando'));
  c.on('offline', () => aoStatus?.('caiu'));
  c.on('error', () => { /* o próprio cliente tenta de novo */ });
  c.on('message', (t, dados) => {
    let m;
    try { m = JSON.parse(decodificar.decode(dados)); } catch { return; }
    if (m && typeof m === 'object') aoMensagem?.(t, m);
  });
  return c;
}

function testarServidor(indice, ms = 7000) {
  return new Promise((ok) => {
    let c = null;
    const fim = (v) => { clearTimeout(t); try { c?.end(true); } catch { /* nada */ } ok(v); };
    const t = setTimeout(() => fim(false), ms);
    try {
      c = mqtt.connect(SERVIDORES[indice], { clientId: 'quiz_t' + idNovo(10), connectTimeout: ms, reconnectPeriod: 0 });
    } catch { fim(false); return; }
    c.on('connect', () => fim(true));
    c.on('error', () => fim(false));
  });
}

/* ---------------- página inicial ---------------- */

function telaInicio() {
  const ultima = guardar.ler('quiz_ultima_sala', null);
  const temUltima = ultima && guardar.ler('quiz_sala_' + ultima.codigo, null);
  const banco = guardar.ler('quiz_perguntas', null);
  app.replaceChildren(el('div', { class: 'tela inicio' }, el('div', { class: 'inicio-foto entra', style: '--i:3' }, polaroide()),
    el('div', { class: 'inicio-conteudo centro pilha' },
    el('div', { class: 'entra' }, garrafa(150)),
    el('div', { class: 'rotulo entra', style: '--i:1' }, 'Perguntas no telão, respostas no celular'),
    el('h1', { class: 'titulo-grande dourado entra', style: '--i:1' }, NOME),
    el('form', { class: 'cartao pilha entra', style: 'text-align:left;--i:2', onsubmit: (e) => { e.preventDefault(); criarSala(); } },
      el('label', { class: 'rotulo', for: 'nome-quiz' }, 'Nome do quiz'),
      el('input', { id: 'nome-quiz', class: 'campo', maxlength: 60, value: nomeDoQuiz(banco?.titulo) }),
      el('button', { class: 'botao bloco', id: 'criar', type: 'submit' }, 'Criar sala (sou quem apresenta)'),
      temUltima ? el('p', { class: 'pequeno suave centro', style: 'margin-bottom:0' }, 'ou ',
        el('a', { href: `?sala=${ultima.codigo}&s=${ultima.servidor}&apresentador=1` }, 'voltar para a sala ' + ultima.codigo)) : null),
    el('form', { class: 'cartao pilha entra', style: 'text-align:left;--i:3', onsubmit: (e) => {
      e.preventDefault();
      const c = limparCodigo($('#codigo').value);
      if (c.length < 4) return avisar('Digite o código que aparece no telão.');
      location.href = '?sala=' + c;
    } },
      el('label', { class: 'rotulo', for: 'codigo' }, 'Vai jogar? Digite o código'),
      el('div', { class: 'linha fixa' },
        el('input', { id: 'codigo', class: 'campo campo-codigo', placeholder: 'ABCDE', maxlength: 8, autocomplete: 'off', autocapitalize: 'characters' }),
        el('button', { class: 'botao fantasma', type: 'submit' }, 'Entrar'))))));
}

async function criarSala() {
  const b = $('#criar');
  b.disabled = true; b.textContent = 'Conectando…';
  const titulo = nomeDoQuiz(limparTitulo($('#nome-quiz').value));
  let servidor = -1;
  for (let i = 0; i < SERVIDORES.length && servidor < 0; i++) if (await testarServidor(i)) servidor = i;
  if (servidor < 0) {
    b.disabled = false; b.textContent = 'Criar sala (sou quem apresenta)';
    return avisar('Não consegui conectar. Confira a internet e tente de novo.');
  }
  const banco = guardar.ler('quiz_perguntas', null);
  const base = Array.isArray(banco?.perguntas) && banco.perguntas.length ? banco.perguntas : perguntasExemplo();
  const perguntas = base.map(normalizarPergunta);
  const codigo = idNovo(5);
  guardar.gravar('quiz_sala_' + codigo, {
    codigo, servidor, titulo, perguntas, fase: 'sala', rodada: 0, atual: -1, fimEm: 0, jogo: [], jogadores: [], fora: [], respostas: {},
  });
  guardar.gravar('quiz_perguntas', { titulo, perguntas });
  guardar.gravar('quiz_ultima_sala', { codigo, servidor });
  location.href = `?sala=${codigo}&s=${servidor}&apresentador=1`;
}

/* ---------------- perguntas ---------------- */

function normalizarPergunta(p) {
  const respostas = (Array.isArray(p?.respostas) ? p.respostas : []).slice(0, MAX_RESPOSTAS).map((r) => String(r ?? '').slice(0, 80));
  while (respostas.length < 2) respostas.push('');
  const certa = Number.isInteger(p?.certa) && p.certa >= 0 && p.certa < respostas.length ? p.certa : -1;
  return {
    id: typeof p?.id === 'string' && p.id ? p.id.slice(0, 20) : idNovo(8),
    texto: String(p?.texto ?? '').slice(0, 200),
    tempo: TEMPOS.includes(Number(p?.tempo)) ? Number(p.tempo) : 20,
    respostas, certa,
  };
}
const perguntaNova = () => normalizarPergunta({ respostas: ['', '', '', ''] });
function perguntasExemplo() {
  return [
    { texto: 'Exemplo: quem chegou mais atrasado nos encontros deste ano?', respostas: ['Ana', 'Bruno', 'Carla', 'Diego'], certa: 1, tempo: 20 },
    { texto: 'Exemplo: qual foi a comida mais pedida nas festas?', respostas: ['Pizza', 'Churrasco', 'Feijoada'], certa: 1, tempo: 20 },
  ];
}

/* ---------------- quem apresenta (telão) ---------------- */

let H = null;
let clienteH = null, ultimoEnvio = 0, envioMarcado = null, vistaH = 'telao';

function salvarH() { guardar.gravar('quiz_sala_' + SALA, H); }
function salvarPerguntas() {
  salvarH();
  guardar.gravar('quiz_perguntas', { titulo: H.titulo, perguntas: H.perguntas });
  const erro = $('#erro-editor');
  if (erro) erro.textContent = validar().erro || '';
}

function iniciarApresentador() {
  H = guardar.ler('quiz_sala_' + SALA, null);
  if (!H) return telaSemAcesso();
  H.titulo = nomeDoQuiz(H.titulo);
  H.perguntas =(Array.isArray(H.perguntas) ? H.perguntas : []).map(normalizarPergunta);
  if (!H.perguntas.length) H.perguntas.push(perguntaNova());
  for (const k of ['jogo', 'jogadores', 'fora']) if (!Array.isArray(H[k])) H[k] = [];
  if (!H.respostas || typeof H.respostas !== 'object') H.respostas = {};
  vistaH = H.fase === 'sala' && validar().erro ? 'perguntas' : 'telao';
  guardar.gravar('quiz_ultima_sala', { codigo: H.codigo, servidor: H.servidor });

  clienteH = conectar(H.servidor, {
    aoConectar: (c) => { c.subscribe([topico('entrar'), topico('resposta')], { qos: 1 }); publicarJa(); },
    aoMensagem: (t, m) => {
      if (t.endsWith('/entrar')) receberEntrada(m);
      else if (t.endsWith('/resposta')) receberResposta(m);
    },
    aoStatus: mostrarStatus,
  });
  setInterval(tiqueH, 250);
  manterTelaLigada();
  desenharH();
}

function estadoPublico() {
  const e = {
    v: 1, codigo: H.codigo, titulo: H.titulo, fase: H.fase, rodada: H.rodada, n: H.atual, total: H.jogo.length,
    jogadores: H.jogadores.map((j) => ({ id: j.id, nome: j.nome })), fora: H.fora.slice(-50),
  };
  if (H.fase === 'pergunta' || H.fase === 'resposta') {
    const q = H.jogo[H.atual];
    const reg = H.respostas[H.atual] || {};
    e.pergunta = { texto: q.texto, respostas: q.respostas, tempo: q.tempo };
    if (H.fase === 'pergunta') {
      e.restante = Math.max(0, H.fimEm - Date.now());
      e.ja = Object.keys(reg);
    } else {
      e.certa = q.certa;
      e.escolhas = Object.fromEntries(Object.entries(reg).map(([id, x]) => [id, x.r]));
    }
  }
  if (H.fase === 'resposta' || H.fase === 'final') e.placar = placarAte(H.atual);
  return e;
}

function publicarJa() {
  clearTimeout(envioMarcado); envioMarcado = null;
  if (!clienteH?.connected) return; // ao reconectar, publica de novo
  ultimoEnvio = Date.now();
  clienteH.publish(topico('estado'), JSON.stringify(estadoPublico()), { qos: 1, retain: true });
}
function publicarLogo() { if (!envioMarcado) envioMarcado = setTimeout(publicarJa, 250); }

function placarAte(ultima) {
  const p = {};
  for (let n = 0; n <= ultima && n < H.jogo.length; n++) {
    const certa = H.jogo[n].certa;
    for (const [id, x] of Object.entries(H.respostas[n] || {})) if (x.r === certa) p[id] = (p[id] || 0) + 1;
  }
  return p;
}

function receberEntrada(m) {
  const id = typeof m.id === 'string' ? m.id.slice(0, 40) : '';
  let nome = limparNome(m.nome);
  if (!id || !nome) return;
  if (H.fora.includes(id)) return publicarLogo();
  const j = H.jogadores.find((x) => x.id === id);
  const base = nome;
  for (let k = 2; H.jogadores.some((x) => x.id !== id && x.nome.toLowerCase() === nome.toLowerCase()); k++) {
    nome = base.slice(0, 17) + ' ' + k; // dois com o mesmo nome: o segundo vira "Nome 2"
  }
  if (!j || j.nome !== nome) {
    if (j) j.nome = nome; else H.jogadores.push({ id, nome });
    salvarH();
    desenharH();
  }
  publicarLogo();
}

function receberResposta(m) {
  if (H.fase !== 'pergunta' || m.n !== H.atual || m.rodada !== H.rodada) return;
  if (!H.jogadores.some((j) => j.id === m.id)) return;
  const q = H.jogo[H.atual];
  if (!Number.isInteger(m.r) || m.r < 0 || m.r >= q.respostas.length) return;
  if (Date.now() > H.fimEm + 1500) return;
  const reg = (H.respostas[H.atual] ||= {});
  if (reg[m.id]) return publicarLogo(); // vale a primeira; só confirma de novo
  reg[m.id] = { r: m.r, em: Date.now() };
  salvarH();
  publicarLogo();
  desenharH();
  conferirTodosResponderam();
}

function conferirTodosResponderam() {
  const reg = H.respostas[H.atual] || {};
  if (H.fase === 'pergunta' && H.jogadores.length && H.jogadores.every((j) => reg[j.id])) {
    const n = H.atual, r = H.rodada;
    setTimeout(() => { if (H.fase === 'pergunta' && H.atual === n && H.rodada === r) revelar(); }, 900);
  }
}

function validar() {
  const jogo = [];
  let erro = '';
  H.perguntas.forEach((p, i) => {
    const texto = p.texto.trim();
    const respostas = [];
    let certa = -1;
    p.respostas.forEach((r, k) => {
      const t = r.trim();
      if (!t) return;
      if (k === p.certa) certa = respostas.length;
      respostas.push(t);
    });
    if (!texto && !respostas.length) return; // pergunta em branco: ignora
    if (!texto) erro ||= `Pergunta ${i + 1}: falta escrever a pergunta.`;
    else if (respostas.length < 2) erro ||= `Pergunta ${i + 1}: coloque pelo menos 2 respostas.`;
    else if (certa < 0) erro ||= `Pergunta ${i + 1}: marque qual resposta é a certa.`;
    else jogo.push({ texto, respostas, certa, tempo: p.tempo });
  });
  if (!erro && !jogo.length) erro = 'Escreva pelo menos uma pergunta.';
  return { jogo, erro };
}

function comecar() {
  const { jogo, erro } = validar();
  if (erro) return avisar('Falta arrumar as perguntas. ' + erro);
  // dá para começar com a sala vazia (jogar sozinho / testar); quem chegar depois ainda entra
  H.jogo = jogo;
  H.respostas = {};
  H.rodada = (H.rodada || 0) + 1;
  abrirPergunta(0);
}
function abrirPergunta(n) {
  H.fase = 'pergunta';
  H.atual = n;
  H.fimEm = Date.now() + H.jogo[n].tempo * 1000;
  salvarH(); publicarJa(); desenharH();
}
function revelar() {
  if (H.fase !== 'pergunta') return;
  H.fase = 'resposta';
  salvarH(); publicarJa(); desenharH();
}
function proxima() {
  if (H.atual + 1 < H.jogo.length) return abrirPergunta(H.atual + 1);
  H.fase = 'final';
  salvarH(); publicarJa(); desenharH();
}
function jogarDeNovo() {
  if (!confirm('Começar de novo com as mesmas pessoas? A pontuação volta a zero.')) return;
  H.fase = 'sala'; H.atual = -1; H.jogo = []; H.respostas = {};
  vistaH = 'telao';
  salvarH(); publicarJa(); desenharH();
}
function tirar(j) {
  if (!confirm(`Tirar ${j.nome} da sala?`)) return;
  H.jogadores = H.jogadores.filter((x) => x.id !== j.id);
  H.fora.push(j.id);
  salvarH(); publicarJa(); desenharH();
  conferirTodosResponderam();
}

function tiqueH() {
  if (H.fase !== 'pergunta') return;
  const resta = H.fimEm - Date.now();
  atualizarCronometro(resta, H.jogo[H.atual].tempo * 1000);
  if (resta <= 0) return revelar();
  if (Date.now() - ultimoEnvio > 4000) publicarJa(); // mantém o relógio dos celulares certinho
}

function telaCheia() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.().catch(() => {});
}
function topoH() {
  return el('div', { class: 'topo larga' },
    el('span', { class: 'marca' }, garrafaMini(), el('span', { class: 'marca-txt' }, H.titulo)),
    statusEl(),
    el('span', { class: 'espaco' }),
    el('span', { class: 'suave pequeno' }, 'Sala ' + H.codigo),
    el('button', { class: 'botao discreto peq', onclick: telaCheia }, '⛶ Tela cheia'));
}

function desenharH() {
  if (H.fase === 'sala') return vistaH === 'perguntas' ? telaEditor() : telaSalaTelao();
  if (H.fase === 'pergunta') return telaPerguntaTelao();
  if (H.fase === 'resposta') return telaRespostaTelao();
  return telaFinalTelao();
}

function linkConvite() { return location.origin + location.pathname + '?sala=' + H.codigo + '&s=' + H.servidor; }
function avisoEnderecoLocal() {
  const local = location.protocol === 'file:' || /^(localhost|127\.|\[::1\])/.test(location.hostname);
  return local ? el('div', { class: 'alerta pequeno' }, 'Este endereço é só de teste: os celulares não conseguem abrir. Use o endereço publicado do quiz.') : null;
}

function telaSalaTelao() {
  montar('h-sala', (c) => {
    const link = linkConvite();
    const qr = qrcode(0, 'M');
    qr.addData(link);
    qr.make();
    c.append(topoH(), el('div', { class: 'tela larga sala-telao com-foto' },
      el('div', { class: 'qr entra', html: qr.createSvgTag({ cellSize: 8, margin: 0, scalable: true, alt: 'QR code para entrar' }) }),
      el('div', { class: 'pilha entra', style: '--i:1' },
        el('div', { class: 'rotulo' }, 'Aponte a câmera do celular para o QR code'),
        el('div', { class: 'suave' }, 'ou abra o link e use o código'),
        el('div', { class: 'codigo' }, H.codigo),
        el('div', { class: 'linha' }, el('span', { class: 'link-convite' }, link),
          el('button', { class: 'botao fantasma peq', onclick: () => copiar(link) }, 'Copiar link')),
        avisoEnderecoLocal(),
        el('hr', { class: 'divisor' }),
        el('div', { class: 'rotulo', id: 'qtd-pessoas' }),
        el('div', { class: 'pessoas', id: 'pessoas' }),
        el('hr', { class: 'divisor' }),
        el('div', { class: 'linha' },
          el('button', { class: 'botao discreto', onclick: () => { vistaH = 'perguntas'; desenharH(); } }, '✏️ Perguntas'),
          el('span', { class: 'espaco' }),
          el('span', { class: 'suave', id: 'dica-comecar' }),
          el('button', { class: 'botao grande', id: 'comecar', onclick: comecar }, 'Começar quiz ▶'))),
      el('div', { class: 'slot-foto' }, polaroide('img/telao.jpg', 'foto-telao'))));
  }, (c) => {
    $('#qtd-pessoas', c).textContent = 'Na sala · ' + H.jogadores.length;
    preencherPessoas($('#pessoas', c), H.jogadores, { tirar });
    const { jogo, erro } = validar();
    $('#comecar', c).classList.toggle('pulsa', !erro && H.jogadores.length > 0);
    $('#dica-comecar', c).textContent = erro ? 'Falta arrumar as perguntas'
      : !H.jogadores.length ? 'Ninguém entrou ainda · dá pra começar sozinho' : plural(jogo.length, 'pergunta pronta', 'perguntas prontas');
  });
}

function telaEditor() {
  montar('h-editor', (c) => {
    c.append(topoH(), el('div', { class: 'tela larga com-lado editor-lado' }, el('div', { class: 'pilha' },
      el('div', { class: 'alerta ouro' }, '🙈 Aqui aparecem as respostas certas. Não deixe esta tela no telão.'),
      el('div', { class: 'cartao pilha' },
        el('label', { class: 'rotulo', for: 'titulo' }, 'Nome do quiz'),
        el('input', { id: 'titulo', class: 'campo', maxlength: 60, value: H.titulo, oninput: (e) => {
          H.titulo = limparTitulo(e.target.value) || NOME;
          document.querySelectorAll('.marca-txt').forEach((m) => { m.textContent = H.titulo; });
          salvarPerguntas(); publicarLogo();
        } })),
      el('div', { class: 'rotulo' }, 'Perguntas: escreva as respostas e marque qual é a certa'),
      el('div', { id: 'editor' }),
      el('div', { class: 'linha' },
        el('button', { class: 'botao discreto', onclick: () => {
          H.perguntas.push(perguntaNova()); salvarPerguntas(); desenharEditor(`p${H.perguntas.length - 1}`);
        } }, '+ Nova pergunta'),
        el('span', { class: 'espaco' }),
        el('button', { class: 'botao fantasma peq', onclick: baixarPerguntas }, '⬇ Guardar num arquivo'),
        el('label', { class: 'botao fantasma peq' }, '⬆ Abrir arquivo',
          el('input', { type: 'file', accept: '.json,application/json', class: 'oculto', onchange: carregarPerguntas }))),
      el('hr', { class: 'divisor' }),
      el('div', { class: 'linha' },
        el('span', { class: 'suave', id: 'erro-editor' }),
        el('span', { class: 'espaco' }),
        el('button', { class: 'botao grande', onclick: () => { vistaH = 'telao'; desenharH(); } }, 'Pronto: mostrar a sala ▶'))),
      el('div', { class: 'lado-foto' }, polaroide('img/perguntas.jpg', 'foto-lado'))));
    desenharEditor();
  }, (c) => { $('#erro-editor', c).textContent = validar().erro || ''; });
}

function desenharEditor(foco) {
  const caixa = $('#editor');
  caixa.replaceChildren(...H.perguntas.map((p, i) => el('div', { class: 'perg' },
    el('div', { class: 'perg-topo' },
      el('span', { class: 'num' }, i + 1),
      el('textarea', { class: 'campo', rows: 2, maxlength: 200, placeholder: 'Escreva a pergunta', 'aria-label': `Pergunta ${i + 1}`,
        'data-foco': `p${i}`, value: p.texto, oninput: (e) => { p.texto = e.target.value; salvarPerguntas(); } }),
      el('button', { class: 'icone', title: 'Subir', 'aria-label': `Subir a pergunta ${i + 1}`, disabled: i === 0, onclick: () => moverPergunta(i) }, '↑'),
      el('button', { class: 'icone', title: 'Apagar pergunta', 'aria-label': `Apagar a pergunta ${i + 1}`, onclick: () => apagarPergunta(i) }, '🗑')),
    el('ul', { class: 'alts-ed' }, ...p.respostas.map((r, k) => el('li', { class: 'alt-ed' + (p.certa === k ? ' certa' : '') },
      el('span', { class: 'letra', style: '--cor:' + corResposta(k) }, LETRAS[k]),
      el('input', { class: 'campo', maxlength: 80, placeholder: 'Resposta ' + LETRAS[k], 'aria-label': `Pergunta ${i + 1}, resposta ${LETRAS[k]}`,
        'data-foco': `p${i}r${k}`, value: r, oninput: (e) => { p.respostas[k] = e.target.value; salvarPerguntas(); } }),
      el('label', { class: 'marcar-certa' },
        el('input', { type: 'radio', name: 'certa-' + p.id, checked: p.certa === k, onchange: (e) => {
          p.certa = k; salvarPerguntas();
          e.target.closest('.alts-ed').querySelectorAll('.alt-ed').forEach((li, kk) => li.classList.toggle('certa', kk === k));
        } }), 'Certa'),
      p.respostas.length > 2 ? el('button', { class: 'icone', title: 'Tirar resposta', 'aria-label': `Tirar a resposta ${LETRAS[k]}`, onclick: () => tirarResposta(p, k) }, '×') : null))),
    el('div', { class: 'perg-pe' },
      p.respostas.length < MAX_RESPOSTAS ? el('button', { class: 'mais', onclick: () => {
        p.respostas.push(''); salvarPerguntas(); desenharEditor(`p${i}r${p.respostas.length - 1}`);
      } }, '+ resposta') : null,
      el('span', { class: 'espaco' }),
      el('label', { class: 'suave pequeno linha fixa' }, 'Tempo',
        el('select', { class: 'campo', onchange: (e) => { p.tempo = Number(e.target.value); salvarPerguntas(); } },
          ...TEMPOS.map((t) => el('option', { value: t, selected: t === p.tempo }, t + ' segundos'))))))));
  if (foco) caixa.querySelector(`[data-foco="${foco}"]`)?.focus();
}

function tirarResposta(p, k) {
  p.respostas.splice(k, 1);
  if (p.certa === k) p.certa = -1; else if (p.certa > k) p.certa--;
  salvarPerguntas(); desenharEditor();
}
function apagarPergunta(i) {
  const p = H.perguntas[i];
  const temAlgo = p.texto.trim() || p.respostas.some((r) => r.trim());
  if (temAlgo && !confirm(`Apagar a pergunta ${i + 1}?`)) return;
  H.perguntas.splice(i, 1);
  if (!H.perguntas.length) H.perguntas.push(perguntaNova());
  salvarPerguntas(); desenharEditor();
}
function moverPergunta(i) {
  if (i <= 0) return;
  [H.perguntas[i - 1], H.perguntas[i]] = [H.perguntas[i], H.perguntas[i - 1]];
  salvarPerguntas(); desenharEditor(`p${i - 1}`);
}

function baixarPerguntas() {
  const dados = JSON.stringify({
    titulo: H.titulo,
    perguntas: H.perguntas.map(({ texto, tempo, respostas, certa }) => ({ texto, tempo, respostas, certa })),
  }, null, 2);
  const url = URL.createObjectURL(new Blob([dados], { type: 'application/json' }));
  const a = el('a', { href: url, download: 'perguntas-quiz.json' });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
async function carregarPerguntas(e) {
  const arquivo = e.target.files[0];
  e.target.value = '';
  if (!arquivo) return;
  try {
    const d = JSON.parse(await arquivo.text());
    const lista = Array.isArray(d) ? d : d?.perguntas;
    if (!Array.isArray(lista) || !lista.length) throw new Error('vazio');
    if (!confirm(`Trocar as perguntas de agora pelas ${lista.length} do arquivo?`)) return;
    H.perguntas = lista.slice(0, 100).map((p) => normalizarPergunta({ ...p, id: undefined }));
    if (typeof d?.titulo === 'string' && limparTitulo(d.titulo)) {
      H.titulo = limparTitulo(d.titulo);
      $('#titulo').value = H.titulo;
      document.querySelectorAll('.marca-txt').forEach((m) => { m.textContent = H.titulo; });
    }
    salvarPerguntas(); desenharEditor(); publicarLogo();
    avisar('Perguntas carregadas!');
  } catch {
    avisar('Esse arquivo não é de perguntas do quiz.');
  }
}

function alternativasTelao(q, revelada, contagem) {
  const maior = Math.max(1, ...(contagem || [0]));
  return el('div', { class: 'alternativas' }, ...q.respostas.map((r, k) => el('div', {
    class: 'alternativa' + (revelada ? (k === q.certa ? ' certa' : ' apagada') : ''), style: `--cor:${corResposta(k)};--i:${k}`,
  },
    revelada ? el('span', { class: 'preenche', 'data-w': Math.round((contagem[k] / maior) * 100) }) : null,
    el('span', { class: 'letra' }, LETRAS[k]),
    el('span', { class: 'txt' }, r),
    revelada ? el('span', { class: 'qtd', title: plural(contagem[k], 'pessoa', 'pessoas') }, contagem[k]) : null)));
}

function telaPerguntaTelao() {
  const q = H.jogo[H.atual];
  montar(`h-p-${H.rodada}-${H.atual}`, (c) => {
    c.append(topoH(), el('div', { class: 'tela larga' },
      el('div', { class: 'cabeca-perg' },
        el('div', { class: 'rotulo' }, `Pergunta ${H.atual + 1} de ${H.jogo.length}`),
        el('span', { class: 'espaco' }),
        el('div', { class: 'cronometro', id: 'crono' }, el('span'))),
      el('div', { class: 'texto-pergunta' }, q.texto),
      alternativasTelao(q, false),
      el('div', { class: 'barra-tempo' }, el('i', { id: 'barra' })),
      el('div', { class: 'rodape-telao' },
        el('div', { class: 'rotulo', id: 'qtd-resp' }),
        el('div', { class: 'pessoas', id: 'pessoas', style: 'flex:1' }),
        el('button', { class: 'botao fantasma', onclick: revelar }, 'Mostrar resposta'))));
    atualizarCronometro(H.fimEm - Date.now(), q.tempo * 1000);
  }, (c) => {
    const reg = H.respostas[H.atual] || {};
    const n = H.jogadores.filter((j) => reg[j.id]).length;
    $('#qtd-resp', c).textContent = `${n} de ${H.jogadores.length} responderam`;
    preencherPessoas($('#pessoas', c), H.jogadores, { respondidos: reg });
  });
}

function telaRespostaTelao() {
  const q = H.jogo[H.atual];
  const reg = H.respostas[H.atual] || {};
  const contagem = q.respostas.map(() => 0);
  const acertaram = [];
  for (const j of H.jogadores) {
    const x = reg[j.id];
    if (!x) continue;
    contagem[x.r]++;
    if (x.r === q.certa) acertaram.push(j.nome);
  }
  const ultima = H.atual + 1 >= H.jogo.length;
  montar(`h-r-${H.rodada}-${H.atual}`, (c) => {
    c.append(topoH(), el('div', { class: 'tela larga com-lado' }, el('div', {},
      el('div', { class: 'cabeca-perg' }, el('div', { class: 'rotulo' }, `Pergunta ${H.atual + 1} de ${H.jogo.length} · resposta certa`)),
      el('div', { class: 'texto-pergunta' }, q.texto),
      alternativasTelao(q, true, contagem),
      el('div', { class: 'acertaram' }, acertaram.length
        ? [el('strong', { class: 'dourado' }, `Acertaram (${acertaram.length}): `), juntarNomes(acertaram)]
        : 'Ninguém acertou essa! 😅'),
      el('div', { class: 'rodape-telao' },
        el('span', { class: 'espaco' }),
        el('button', { class: 'botao grande', onclick: proxima }, ultima ? ['Ver quem mais acertou ', garrafaMini()] : 'Próxima pergunta →'))),
      el('div', { class: 'lado-foto' }, polaroide('img/resposta.jpg', 'foto-lado'))));
    requestAnimationFrame(() => requestAnimationFrame(() => {
      c.querySelectorAll('.preenche').forEach((p) => { p.style.width = p.dataset.w + '%'; });
    }));
    if (acertaram.length) setTimeout(() => confete('chuva', 110), 450);
  });
}

function telaFinalTelao() {
  const total = H.jogo.length;
  const lista = classificar(H.jogadores, placarAte(total - 1));
  const primeiros = lista.filter((j) => j.pos === 1 && j.pontos > 0);
  montar('h-final-' + H.rodada, (c) => {
    if (primeiros.length) {
      confete('canhao', 220);
      setTimeout(() => confete('chuva', 160), 1300);
    }
    c.append(topoH(), el('div', { class: 'tela larga com-lado' }, el('div', { class: 'centro pilha' },
    palco(garrafa(170)),
    el('div', { class: 'rotulo' }, 'Quem mais acertou'),
    el('div', { class: 'vencedor' + (primeiros.length ? ' brilho' : '') },
      primeiros.length ? juntarNomes(primeiros.map((j) => j.nome)) : 'Ninguém pontuou 😅'),
    primeiros.length ? el('div', { class: 'suave' },
      `${plural(primeiros[0].pontos, 'acerto', 'acertos')} de ${total}` + (primeiros.length > 1 ? ' · empate!' : '')) : null,
    listaRanking(lista, total),
    el('div', { class: 'linha', style: 'justify-content:center' },
      el('button', { class: 'botao fantasma', onclick: jogarDeNovo }, '↺ Jogar de novo'),
      el('a', { class: 'botao discreto', href: location.pathname }, 'Página inicial'))),
    el('div', { class: 'lado-foto' }, polaroide('img/final.jpg', 'foto-lado'))));
  });
}

function telaSemAcesso() {
  app.replaceChildren(el('div', { class: 'tela estreita centro pilha' },
    garrafa(110),
    el('h2', {}, 'Este link é de quem apresenta'),
    el('p', { class: 'suave' }, `Ele só funciona no aparelho que criou a sala ${SALA}.`),
    el('div', { class: 'linha', style: 'justify-content:center' },
      el('a', { class: 'botao', href: '?sala=' + SALA }, 'Entrar para jogar'),
      el('a', { class: 'botao fantasma', href: location.pathname }, 'Página inicial'))));
}

/* ---------------- celular ---------------- */

let E = null;
let clienteC = null, eu = null, minha = null, fimLocal = 0, ultimaEntrada = 0, ultimoReenvio = 0;
const chaveEu = 'quiz_eu_' + SALA;
const chaveMinha = 'quiz_minha_' + SALA;

async function iniciarCelular() {
  eu = guardar.ler(chaveEu, null);
  if (!eu?.id || !eu?.nome) eu = null;
  minha = guardar.ler(chaveMinha, null);
  telaConectando();
  const pedido = Number(params.get('s'));
  const ordem = SERVIDORES.map((_, i) => i).sort((a, b) => (b === pedido) - (a === pedido));
  for (const i of ordem) {
    if (await procurarSala(i)) {
      setInterval(tiqueC, 250);
      if (eu) manterTelaLigada();
      return;
    }
  }
  telaNaoAchou();
}

function procurarSala(i) {
  return new Promise((ok) => {
    let achou = false;
    const c = conectar(i, {
      aoConectar: (cc) => {
        cc.subscribe(topico('estado'), { qos: 1 });
        if (achou) { enviarEntrada(); reenviarResposta(); } // voltou depois de cair
      },
      aoMensagem: (t, m) => {
        if (m.v !== 1 || m.codigo !== SALA || !Array.isArray(m.jogadores)) return;
        if (!achou) {
          achou = true;
          clearTimeout(limite);
          clienteC = c;
          ok(true);
          if (eu) enviarEntrada();
        }
        receberEstado(m);
      },
      aoStatus: mostrarStatus,
    });
    const limite = setTimeout(() => { if (!achou) { c.end(true); ok(false); } }, 9000);
  });
}

function receberEstado(m) {
  E = m;
  if (m.fase === 'pergunta') fimLocal = Date.now() + (Number(m.restante) || 0);
  if (eu && Array.isArray(m.fora) && m.fora.includes(eu.id)) {
    eu = null;
    guardar.apagar(chaveEu);
    avisar('Você saiu da sala. Se quiser, entre de novo.');
  }
  desenharC();
}

const dentro = () => !!(eu && E && E.jogadores.some((j) => j.id === eu.id));
const meuNome = () => E?.jogadores.find((j) => j.id === eu?.id)?.nome || eu?.nome || '';
const respondiAgora = () => (minha && E && minha.rodada === E.rodada && minha.n === E.n ? minha : null);

function enviarEntrada() {
  if (!clienteC?.connected || !eu) return;
  ultimaEntrada = Date.now();
  clienteC.publish(topico('entrar'), JSON.stringify({ id: eu.id, nome: eu.nome }), { qos: 1 });
}
function reenviarResposta() {
  const x = respondiAgora();
  if (!x || !eu || !clienteC?.connected || E?.fase !== 'pergunta') return;
  ultimoReenvio = Date.now();
  clienteC.publish(topico('resposta'), JSON.stringify({ id: eu.id, rodada: x.rodada, n: x.n, r: x.r }), { qos: 1 });
}

function tiqueC() {
  if (!E) return;
  if (eu && !dentro() && Date.now() - ultimaEntrada > 3000) enviarEntrada();
  if (E.fase === 'pergunta') {
    const x = respondiAgora();
    if (x && eu && !(E.ja || []).includes(eu.id) && Date.now() - ultimoReenvio > 3000) reenviarResposta();
    desenharC();
  }
}

function entrar(e) {
  e.preventDefault();
  const nome = limparNome($('#meu-nome').value);
  if (!nome) return avisar('Escreva seu nome.');
  eu = { id: idNovo(12), nome };
  guardar.gravar(chaveEu, eu);
  enviarEntrada();
  manterTelaLigada();
  desenharC();
}

function responder(k) {
  if (!E || E.fase !== 'pergunta' || !dentro() || respondiAgora() || fimLocal <= Date.now()) return;
  minha = { rodada: E.rodada, n: E.n, r: k };
  guardar.gravar(chaveMinha, minha);
  navigator.vibrate?.(30);
  reenviarResposta();
  desenharC();
}

function rodapeC() {
  return el('div', { class: 'rodape-cel' }, statusEl(),
    el('span', { class: 'suave pequeno', id: 'quem-sou' }, 'Sala ' + SALA + (dentro() ? ' · ' + meuNome() : '')));
}

function desenharC() {
  if (!E) return telaConectando();
  if (!eu) return telaEntrar();
  if (!dentro()) return telaEntrando();
  const quem = $('#quem-sou');
  if (quem) quem.textContent = 'Sala ' + SALA + ' · ' + meuNome();
  if (E.fase === 'sala') return telaEsperaC();
  if (E.fase === 'pergunta' && E.pergunta) return telaPerguntaC();
  if (E.fase === 'resposta' && E.pergunta) return telaRespostaC();
  return telaFinalC();
}

function telaConectando() {
  montar('c-conectando', (c) => c.append(el('div', { class: 'tela estreita centro pilha' },
    garrafa(110),
    el('h2', {}, `Procurando a sala ${SALA}…`),
    el('p', { class: 'suave' }, 'Só um instante.'))));
}

function telaNaoAchou() {
  montar('c-nao-achou', (c) => c.append(el('div', { class: 'tela estreita centro pilha' },
    el('div', { class: 'veredito' }, '🔎'),
    el('h2', {}, `Não achei a sala ${SALA}`),
    el('p', { class: 'suave' }, 'Confira o código no telão e tente de novo. Se a internet estiver fraca, atualize a página.'),
    el('form', { class: 'cartao linha fixa', onsubmit: (e) => {
      e.preventDefault();
      const cod = limparCodigo($('#codigo').value);
      if (cod.length >= 4) location.href = '?sala=' + cod;
    } },
      el('input', { id: 'codigo', class: 'campo campo-codigo', placeholder: 'ABCDE', maxlength: 8, autocomplete: 'off', autocapitalize: 'characters' }),
      el('button', { class: 'botao', type: 'submit' }, 'Entrar')))));
}

function telaEntrar() {
  montar('c-entrar', (c) => c.append(el('div', { class: 'tela estreita centro pilha' },
    garrafa(110),
    el('div', { class: 'rotulo' }, 'Você foi convidado(a) para'),
    el('h1', { class: 'titulo-grande dourado', id: 'titulo-sala' }),
    el('form', { class: 'cartao pilha', style: 'text-align:left', onsubmit: entrar },
      el('label', { class: 'rotulo', for: 'meu-nome' }, 'Seu nome'),
      el('input', { id: 'meu-nome', class: 'campo', maxlength: 20, placeholder: 'Como a galera te chama', autocomplete: 'nickname', required: true }),
      el('button', { class: 'botao bloco', type: 'submit' }, 'Entrar')),
    el('p', { class: 'suave pequeno', id: 'ja-entraram' }),
    fotoCelular('img/entrar.jpg'),
    rodapeC())),
  (c) => {
    $('#titulo-sala', c).textContent = E.titulo;
    $('#ja-entraram', c).textContent = E.fase !== 'sala' ? 'O quiz já começou, mas ainda dá pra entrar!'
      : E.jogadores.length ? plural(E.jogadores.length, 'pessoa já entrou', 'pessoas já entraram') : 'Seja a primeira pessoa a entrar!';
  });
}

function telaEntrando() {
  montar('c-entrando', (c) => c.append(el('div', { class: 'tela estreita centro pilha' },
    garrafa(110),
    el('h2', {}, 'Entrando na sala…'),
    el('p', { class: 'suave' }, 'Só um instante.'),
    rodapeC())));
}

function telaEsperaC() {
  montar('c-espera', (c) => c.append(el('div', { class: 'tela estreita centro pilha' },
    el('div', { class: 'rotulo', id: 'titulo-sala' }),
    el('div', { id: 'meu-avatar', style: 'display:flex;justify-content:center' }),
    el('h2', { class: 'dourado', id: 'ola', style: 'font-size:2rem' }),
    el('p', { class: 'suave' }, 'Aguarde o quiz começar. Deixe esta tela aberta e fique de olho no telão.'),
    fotoCelular('img/espera.jpg', 'foto-quadrada'),
    el('div', { class: 'cartao' },
      el('div', { class: 'rotulo', id: 'qtd' }),
      el('div', { class: 'pessoas centro', id: 'pessoas', style: 'margin-top:12px' })),
    rodapeC())),
  (c) => {
    const nome = meuNome();
    $('#titulo-sala', c).textContent = E.titulo;
    $('#ola', c).textContent = `Você está dentro, ${nome}!`;
    $('#meu-avatar', c).replaceChildren(avatar(nome, 'grande'));
    $('#qtd', c).textContent = 'Na sala · ' + E.jogadores.length;
    $('#quem-sou', c).textContent = 'Sala ' + SALA + ' · ' + nome;
    preencherPessoas($('#pessoas', c), E.jogadores);
  });
}

function telaPerguntaC() {
  const q = E.pergunta;
  montar(`c-p-${E.rodada}-${E.n}`, (c) => {
    c.append(el('div', { class: 'tela estreita' },
      el('div', { class: 'cabeca-perg' },
        el('div', { class: 'rotulo' }, `Pergunta ${E.n + 1} de ${E.total}`),
        el('span', { class: 'espaco' }),
        el('div', { class: 'cronometro peq', id: 'crono' }, el('span'))),
      el('div', { class: 'texto-pergunta cel' }, q.texto),
      el('div', { class: 'cel-alts', id: 'cel-alts' }, ...q.respostas.map((r, k) => el('button', {
        class: 'alternativa', style: `--cor:${corResposta(k)};--i:${k}`, 'data-k': k, onclick: () => responder(k),
      }, el('span', { class: 'letra' }, LETRAS[k]), el('span', { class: 'txt' }, r)))),
      el('p', { class: 'nota centro', id: 'nota' }),
      rodapeC()));
  }, (c) => {
    const x = respondiAgora();
    const acabou = fimLocal <= Date.now();
    c.querySelectorAll('#cel-alts .alternativa').forEach((b) => {
      const k = Number(b.dataset.k);
      b.disabled = !!x || acabou;
      b.classList.toggle('escolhida', !!x && x.r === k);
      b.classList.toggle('apagada', x ? x.r !== k : acabou);
    });
    $('#nota', c).textContent = x
      ? ((E.ja || []).includes(eu.id) ? '✓ Resposta registrada! Agora é esperar o tempo acabar.' : 'Enviando sua resposta…')
      : acabou ? '⏰ Tempo esgotado!' : 'Toque na sua resposta.';
    $('#quem-sou', c).textContent = 'Sala ' + SALA + ' · ' + meuNome();
    atualizarCronometro(fimLocal - Date.now(), (q.tempo || 20) * 1000);
  });
}

function telaRespostaC() {
  const q = E.pergunta;
  const escolha = E.escolhas?.[eu.id];
  const respondeu = Number.isInteger(escolha);
  const acertou = respondeu && escolha === E.certa;
  const pontos = E.placar?.[eu.id] || 0;
  montar(`c-r-${E.rodada}-${E.n}`, (c) => {
    if (acertou) { setTimeout(() => confete('chuva', 90), 250); navigator.vibrate?.([40, 60, 40]); }
    else if (respondeu) navigator.vibrate?.(200);
    c.append(el('div', { class: 'tela estreita centro pilha' },
    el('div', { class: 'veredito ' + (acertou ? 'pula' : 'treme') }, acertou ? '✅' : respondeu ? '❌' : '⏰'),
    el('h2', { style: 'font-size:2.4rem;color:' + (acertou ? 'var(--ok)' : respondeu ? 'var(--perigo)' : 'var(--ouro)') },
      acertou ? 'Acertou!' : respondeu ? 'Errou!' : 'Não deu tempo'),
    el('div', { class: 'rotulo' }, 'A resposta certa era'),
    el('div', { class: 'alternativa certa', style: '--cor:' + corResposta(E.certa) },
      el('span', { class: 'letra' }, LETRAS[E.certa]), el('span', { class: 'txt' }, q.respostas[E.certa])),
    el('p', { class: 'suave' }, `Você tem ${plural(pontos, 'acerto', 'acertos')} até agora.`),
    rodapeC()));
  });
}

function telaFinalC() {
  const lista = classificar(E.jogadores, E.placar || {});
  const eu1 = lista.find((j) => j.id === eu.id);
  const empatado = lista.filter((j) => j.pos === eu1.pos).length > 1;
  const ganhou = eu1.pos === 1 && eu1.pontos > 0;
  montar('c-final-' + E.rodada, (c) => {
    if (ganhou) confete('canhao', 140);
    c.append(el('div', { class: 'tela estreita centro pilha' },
    palco(garrafa(130)),
    el('div', { class: 'rotulo' }, E.titulo),
    el('h2', { class: 'dourado', style: 'font-size:2.2rem' },
      ganhou ? [empatado ? 'Você ganhou (empatado)! ' : 'Você ganhou! ', garrafaMini()] : `Você ficou em ${eu1.pos}º lugar` + (empatado ? ' (empatado)' : '')),
    el('p', { class: 'suave' }, `${plural(eu1.pontos, 'acerto', 'acertos')} de ${E.total}`),
    listaRanking(lista, E.total, eu.id, 10),
    rodapeC()));
  });
}

/* ---------------- começo ---------------- */

if (typeof mqtt === 'undefined' || typeof qrcode === 'undefined') {
  app.replaceChildren(el('div', { class: 'tela estreita centro pilha' },
    el('h2', {}, 'A página não carregou direito'),
    el('p', { class: 'suave' }, 'Atualize a página. Se continuar, confira a internet.')));
} else if (PAPEL === 'inicio') telaInicio();
else if (PAPEL === 'apresentador') { iniciarApresentador(); preCarregarFotos('img/perguntas.jpg', 'img/resposta.jpg', 'img/final.jpg'); }
else { iniciarCelular(); preCarregarFotos('img/entrar.jpg', 'img/espera.jpg'); }
