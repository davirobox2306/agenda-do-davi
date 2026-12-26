// Agenda do Davi: a tela. Tudo é salvo no PC e, se a planilha estiver ligada, vai para ela também.
'use strict';
const L = window.Logica;
const api = window.agenda;
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const CORES = { 'Data festiva': '#FFB86B', Emprego: '#4C8DF6', Projeto: '#A371F7', 'Conteúdo': '#F778BA', Estudo: '#3FB9C5', Conta: '#E3B341', Pessoal: '#7ED957', Geral: '#8B949E' };
const cor = (area) => CORES[area] || ('hsl(' + ([...String(area)].reduce((a, c) => a + c.charCodeAt(0), 0) % 360) + ' 55% 65%)');
const CHECK = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.2 6.3l2.4 2.4 5-5.4" fill="none" stroke="#10210A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const PADRAO = { avisoMinutos: 10, versoesMax: 15, cobranca: false, cobrancaMinutos: 20, ociosoMinutos: 5,
  distracoes: 'youtube, shorts, tiktok, instagram, kwai', soneca: 10, celular: false, celularChave: '', agua: true, lembreteRotina: '21:00' };
let dados = { versao: 1, tarefas: [], alteradas: {}, excluidas: {}, config: Object.assign({ planilhaLink: '', planilhaChave: '' }, PADRAO) };
let visao = 'hoje';
let semanaVista = L.segunda(L.hoje());
let filtroArea = null;
let foto = null; // para desfazer
let geracao = 1;
let diaVisto = L.hoje();
const avisados = new Set();

// ------------------------------------------------------------ início
(async function iniciar() {
  const r = await api.carregar();
  if (r.dados) {
    dados = Object.assign(dados, r.dados);
    dados.config = Object.assign({}, PADRAO, r.dados.config || {});
  } else if (r.java) {
    importarJava(r.java);
  }
  if (!dados.config.celularChave) { dados.config.celularChave = Math.random().toString(36).slice(2, 8); api.salvar(dados); }
  if (!dados.habitos || !Array.isArray(dados.habitos.lista)) { dados.habitos = window.Habitos.padrao(); api.salvar(dados); }
  if (window.Habitos.atualizar(dados.habitos)) api.salvar(dados);
  $('#ajuda-versao').textContent = 'Agenda do Davi ' + r.versao;
  ligarEventos();
  mostrar('hoje');
  await api.criarVersao(dados.config.versoesMax);
  sincronizar();
  ligarCelular();
  setInterval(aCadaMeioMinuto, 30000);
  // com a tela aberta, busca o que mudou no outro aparelho a cada 2 min; escondida, a cada 5
  setInterval(() => { if (Date.now() - ultimaSync > (document.visibilityState === 'visible' ? 110000 : 290000)) sincronizar(); }, 30000);
  setInterval(vigiar, 15000);
  setTimeout(resumoDoDia, 2500);
  setTimeout(() => cobrar('inicio'), 20000);
})();

function importarJava(j) {
  const lista = j.csv ? L.tarefasDoCsvJava(j.csv) : [];
  dados.tarefas = lista;
  if (j.pendentes) for (const linha of j.pendentes.split(/\r?\n/)) {
    const id = linha.slice(2).trim();
    if (linha.startsWith('A ') && id) dados.alteradas[id] = geracao++;
    if (linha.startsWith('X ') && id) dados.excluidas[id] = geracao++;
  }
  if (j.link && j.chave) { dados.config.planilhaLink = j.link; dados.config.planilhaChave = j.chave; }
  api.salvar(dados);
  if (lista.length || j.link) setTimeout(() => avisar('Trouxe ' + lista.length + ' tarefas' + (j.link ? ' e a ligação da planilha' : '') + ' da versão anterior.'), 600);
}

// ------------------------------------------------------------ salvar e mudar
function marcarAlterada(id) { dados.alteradas[id] = geracao++; delete dados.excluidas[id]; }
function marcarExcluida(id) { dados.excluidas[id] = geracao++; delete dados.alteradas[id]; }
function guardarFoto() { foto = JSON.stringify(dados.tarefas); }
let atrasoSync = null;
async function salvar() {
  await api.salvar(dados);
  render();
  if (planilhaLigada() && temPendencias()) { clearTimeout(atrasoSync); atrasoSync = setTimeout(sincronizar, 3000); }
}
const achar = (id) => dados.tarefas.find((t) => t.id === id);
const temPendencias = () => Object.keys(dados.alteradas).length + Object.keys(dados.excluidas).length + Object.keys((dados.habitos && dados.habitos.mud) || {}).length > 0;
const planilhaLigada = () => !!(dados.config.planilhaLink && dados.config.planilhaChave);

function alternar(id, dia) {
  const t = achar(id); if (!t) return;
  guardarFoto();
  const agora = !L.feitaEm(t, dia);
  L.marcarEm(t, dia, agora);
  marcarAlterada(id);
  salvar();
  if (agora) avisar('Feito: ' + t.titulo);
}
function adiar(id, dias) {
  const t = achar(id); if (!t || L.rotina(t)) return;
  guardarFoto();
  const h = L.hoje();
  t.data = L.somar(!t.data || t.data < h ? h : t.data, dias);
  marcarAlterada(id);
  salvar();
  avisar('Passou para ' + L.descreverDia(t.data) + ': ' + t.titulo);
}
function moverPara(id, dia) {
  const t = achar(id); if (!t || L.rotina(t) || t.data === dia) return;
  guardarFoto();
  t.data = dia;
  marcarAlterada(id);
  salvar();
  avisar('Mudou para ' + L.descreverDia(dia) + ': ' + t.titulo);
}
function excluir(id) {
  const t = achar(id); if (!t) return;
  guardarFoto();
  dados.tarefas = dados.tarefas.filter((x) => x.id !== id);
  marcarExcluida(id);
  salvar();
  avisar('Excluída: ' + t.titulo);
}
function adicionar(t) {
  guardarFoto();
  dados.tarefas.push(t);
  marcarAlterada(t.id);
  salvar();
  avisar('Adicionada: ' + t.titulo + (L.rotina(t) ? ' (' + t.repete + ')' : t.data ? ' · ' + L.descreverDia(t.data) : ''));
}
function desfazer() {
  if (!foto) return;
  const antes = JSON.parse(foto);
  const ids = new Set(antes.map((t) => t.id));
  for (const t of antes) marcarAlterada(t.id);
  for (const t of dados.tarefas) if (!ids.has(t.id)) marcarExcluida(t.id);
  dados.tarefas = antes;
  foto = null;
  salvar();
  avisar('Desfeito.');
}

let avisoTimer = null;
function avisar(texto) {
  $('#aviso-texto').textContent = texto.length > 80 ? texto.slice(0, 77) + '…' : texto;
  $('#aviso-desfazer').hidden = !foto;
  $('#aviso').hidden = false;
  clearTimeout(avisoTimer);
  avisoTimer = setTimeout(() => { $('#aviso').hidden = true; }, 7000);
}

// ------------------------------------------------------------ cartões
function cartao(t, dia, modo) {
  const h = L.hoje();
  const feita = dia ? L.feitaEm(t, dia) : !!t.feita;
  const atr = L.atrasada(t, h);
  const c = atr ? '#FF6B61' : cor(t.tipo);
  const compacto = modo === 'compacto';
  let chips = '';
  if (t.hora) chips += '<span class="chip">' + esc(t.hora) + '</span>';
  if (modo === 'comData' && t.data && !L.rotina(t)) chips += '<span class="chip' + (atr ? ' atrasada' : '') + '">' + esc(L.descreverDia(t.data)) + '</span>';
  if (atr && modo !== 'comData') chips += '<span class="chip atrasada">atrasada · ' + esc(L.descreverDia(t.data)) + '</span>';
  else if (atr) chips += '<span class="chip atrasada">atrasada</span>';
  if (!(compacto && L.rotina(t))) chips += '<span class="chip area" style="--cor:' + esc(cor(t.tipo)) + '">' + esc(t.tipo) + '</span>';
  if (L.rotina(t)) {
    chips += compacto ? '<span class="chip rotina" title="Repete: ' + esc(t.repete) + '">↻</span>' : '<span class="chip rotina">↻ ' + esc(t.repete) + '</span>';
    const s = L.sequencia(t, h);
    if (s >= 2 && !compacto) chips += '<span class="chip seq">' + s + ' dias seguidos</span>';
  }
  if (t.notas && !compacto) chips += '<span class="chip" title="' + esc(t.notas) + '">nota</span>';
  const arrasta = compacto && !L.rotina(t);
  return '<div class="cartao' + (feita ? ' feita' : '') + '" style="--cor:' + esc(c) + '" data-id="' + esc(t.id) + '" data-dia="' + esc(dia || '') + '"'
    + (arrasta ? ' draggable="true"' : '') + (t.notas ? ' title="' + esc(t.notas) + '"' : '') + '>'
    + '<button class="marca" data-acao="alternar" aria-label="' + (feita ? 'Desmarcar' : 'Marcar como feito') + '">' + CHECK + '</button>'
    + '<div class="corpo"><div class="titulo">' + esc(t.titulo) + '</div><div class="chips">' + chips + '</div></div>'
    + (compacto ? '' : '<div class="acoes">' + (L.rotina(t) ? '' : '<button data-acao="amanha">Amanhã</button>')
      + '<button data-acao="editar">Editar</button><button data-acao="excluir" aria-label="Excluir">✕</button></div>')
    + '</div>';
}
const secao = (titulo, classe, lista, dia, modo) => !lista.length ? ''
  : '<div class="secao ' + classe + '">' + titulo + ' ' + lista.length + '</div>' + lista.map((t) => cartao(t, dia, modo)).join('');

// ------------------------------------------------------------ telas
function render() {
  const h = L.hoje();
  diaVisto = h;
  const rolava = document.querySelector('.visao.ativa .rola'), altura = rolava ? rolava.scrollTop : 0;
  renderHoje(h); renderSemana(h); renderTarefas(h); renderRotina(h); renderDinheiro(); renderRelatorio(h);
  const rola = document.querySelector('.visao.ativa .rola');
  if (rola && altura) rola.scrollTop = altura;
  const habs = H.visiveis(dados.habitos).filter((x) => x.tipo !== 'peso'), habsOk = habs.filter((x) => H.valor(x, h)).length;
  const pend = L.F.hoje(dados.tarefas, h).filter((t) => !t.feita).length;
  const rot = L.F.rotinaDoDia(dados.tarefas, h);
  const rotFeita = rot.filter((t) => L.feitaEm(t, h)).length;
  const falta = pend + rot.length - rotFeita;
  $('#b-hoje').textContent = falta ? falta : '';
  $('#b-tarefas').textContent = L.F.faltam(dados.tarefas, h).length || '';
  $('#b-rotina').textContent = rot.length + habs.length ? (rotFeita + habsOk) + '/' + (rot.length + habs.length) : '';
  api.dicaBandeja('Agenda do Davi: ' + falta + (falta === 1 ? ' coisa' : ' coisas') + ' para hoje');
  const areas = [...new Set(['Emprego', 'Projeto', 'Conteúdo', 'Estudo', 'Conta', 'Pessoal', 'Geral'].concat(dados.tarefas.map((t) => t.tipo)))];
  $('#areas').innerHTML = areas.map((a) => '<option value="' + esc(a) + '">').join('');
}

const noCelular = !!window.agendaDisparar;
/** Sem a ligação, cada aparelho fica com os seus dados: avisa em vez de parecer que sumiu tudo. */
function faltaLigar() {
  if (planilhaLigada()) return '';
  return '<div class="falta-ligar"><div><b>' + (noCelular ? 'Este celular ainda não está ligado ao PC' : 'O PC e o celular ainda não estão ligados') + '</b><br>'
    + (noCelular ? 'Por isso as tarefas e os gráficos do PC não aparecem. No PC: Configurações &gt; Ligar o celular. Aponte a câmera para o QR code.' : 'Ligue a planilha aqui uma vez. Depois o celular liga lendo um QR code.')
    + '</div>' + (noCelular ? '' : '<button class="botao verde" data-acao="ligar">Ligar agora</button>') + '</div>';
}
function renderHoje(h) {
  const comuns = L.F.hoje(dados.tarefas, h);
  const rot = L.F.rotinaDoDia(dados.tarefas, h);
  const atrasadas = comuns.filter((t) => L.atrasada(t, h));
  const doDia = comuns.filter((t) => !L.atrasada(t, h) && !t.feita);
  const feitas = comuns.filter((t) => t.feita && t.data === h)
    .concat(dados.tarefas.filter((t) => !L.rotina(t) && t.feita && t.data !== h && t.concluida && L.iso(new Date(t.concluida)) === h));
  const rotFalta = rot.filter((t) => !L.feitaEm(t, h)), rotFeita = rot.filter((t) => L.feitaEm(t, h));
  const total = atrasadas.length + doDia.length + feitas.length + rot.length;
  const feitasN = feitas.length + rotFeita.length;
  const agora = L.agoraHHMM();
  const prox = doDia.concat(rotFalta).filter((t) => t.hora && t.hora >= agora).sort(L.porHora)[0];
  let sub;
  if (!total) sub = 'Nada marcado para hoje.';
  else if (feitasN === total) sub = 'Tudo feito hoje. Bom trabalho!';
  else sub = (total - feitasN) + (total - feitasN === 1 ? ' coisa falta' : ' coisas faltam') + ' hoje' + (prox ? ' · próxima: ' + prox.hora + ' ' + prox.titulo : '');
  if (atrasadas.length) sub += ' · ' + atrasadas.length + (atrasadas.length === 1 ? ' atrasada' : ' atrasadas');
  const pct = total ? Math.round(100 * feitasN / total) : 0;
  $('#v-hoje').innerHTML = '<div class="topo"><div><h1>' + esc(L.tituloDia(h)) + '</h1><p class="sub">' + esc(sub) + '</p></div>'
    + '<div class="xp" title="Feitas hoje"><div class="barra"><div class="cheio" style="width:calc(' + pct + '% - 2px)"></div></div><span class="num">' + (total ? feitasN + ' / ' + total : '') + '</span></div></div>'
    + '<div class="rola">' + faltaLigar()
    + secao('ATRASADAS', 'vermelho', atrasadas, h, 'normal')
    + secao('HOJE', '', doDia, h, 'normal')
    + secao('ROTINA DE HOJE', 'verde', rotFalta, h, 'normal')
    + (total ? '' : '<div class="vazio">Seu dia está livre. Escreva acima o que vai fazer, por exemplo: estudar CLP 20h</div>')
    + habitosDeHoje(h)
    + secao('FALTA NESTA SEMANA', '', L.F.faltam(dados.tarefas, h).filter((t) => !t.data || t.data > h), null, 'comData')
    + secao('FEITO HOJE', 'apagado', feitas.concat(rotFeita), h, 'normal')
    + '</div>';
}

/** Creatina, louça, jejum (os de sim ou não): sempre em todos os dias da Semana. Só dá para marcar de quando começou até hoje. */
function fixosDoDia(d, h) {
  return '<div class="fixos">' + H.visiveis(dados.habitos).filter((x) => x.tipo === 'calendario').map((x) => {
    const v = H.valor(x, d), trava = d > h || d < x.desde;
    return '<div class="fixo" style="--cor:' + esc(x.cor) + '"><span>' + esc(x.nome) + '</span>' + ['sim', 'nao'].map((k, i) => '<button class="' + (v === k ? k : '') + '" aria-pressed="' + (v === k) + '"'
      + (trava ? ' disabled' : '') + ' data-acao="hab-marcar" data-id="' + esc(x.id) + '" data-dia="' + d + '" data-valor="' + (v === k ? '' : k) + '" title="' + esc(x.rotulos[i]) + '" aria-label="' + esc(x.nome + ': ' + x.rotulos[i]) + '">' + (i ? '✕' : '✓') + '</button>').join('') + '</div>';
  }).join('') + '</div>';
}
function renderSemana(h) {
  const fim = L.somar(semanaVista, 6);
  const esta = semanaVista === L.segunda(h);
  let dias = '';
  for (let i = 0; i < 7; i++) {
    const d = L.somar(semanaVista, i);
    const lista = L.F.doDia(dados.tarefas, d);
    const faltam = lista.filter((t) => !L.feitaEm(t, d)).length;
    dias += '<div class="dia' + (d === h ? ' hoje' : '') + (d < h ? ' passado' : '') + '" data-soltar="' + d + '">'
      + '<div class="dia-cab"><span>' + L.NOMES_CURTOS[i].charAt(0).toUpperCase() + L.NOMES_CURTOS[i].slice(1) + ' <span class="data">' + L.ddmm(d) + (faltam ? ' · ' + faltam : '') + '</span></span>'
      + '<button data-acao="nova-no-dia" data-dia="' + d + '" title="Nova tarefa neste dia" aria-label="Nova tarefa neste dia">+</button></div>'
      + fixosDoDia(d, h)
      + '<div class="rola">' + lista.map((t) => cartao(t, d, 'compacto')).join('') + '</div></div>';
  }
  $('#v-semana').innerHTML = '<div class="semana-topo"><h1>' + (esta ? 'Esta semana · ' : 'Semana de ') + L.ddmm(semanaVista) + ' a ' + L.ddmm(fim) + '</h1>'
    + '<div><button class="botao" data-acao="sem-ant" aria-label="Semana anterior">◀</button> <button class="botao" data-acao="sem-esta">Esta semana</button> <button class="botao" data-acao="sem-prox" aria-label="Próxima semana">▶</button></div></div>'
    + '<p class="dica">Arraste um cartão para outro dia para mudar a data.</p><div class="grade">' + dias + '</div>';
}

function renderTarefas(h) {
  const areas = [...new Set(dados.tarefas.filter((t) => !L.rotina(t)).map((t) => t.tipo))].sort();
  if (filtroArea && !areas.includes(filtroArea)) filtroArea = null;
  const f = (l) => filtroArea ? l.filter((t) => t.tipo === filtroArea) : l;
  const falta = f(L.F.faltam(dados.tarefas, h)), prox = f(L.F.semanaQueVem(dados.tarefas, h)), feitas = f(L.F.feitas(dados.tarefas, h));
  const col = (titulo, c, lista, vazio) => '<div class="coluna"><h2 style="color:' + c + '">' + titulo + ' ' + lista.length + '</h2><div class="rola">'
    + (lista.length ? lista.map((t) => cartao(t, null, 'comData')).join('') : '<div class="vazio">' + vazio + '</div>') + '</div></div>';
  const depois = L.F.maisParaFrente(dados.tarefas, h);
  $('#v-tarefas').innerHTML = '<div class="filtros"><button class="filtro' + (filtroArea ? '' : ' ativo') + '" data-filtro="">Todas</button>'
    + areas.map((a) => '<button class="filtro' + (filtroArea === a ? ' ativo' : '') + '" style="--cor:' + esc(cor(a)) + '" data-filtro="' + esc(a) + '">' + esc(a) + '</button>').join('') + '</div>'
    + '<div class="colunas">' + col('Falta', 'var(--amarelo)', falta, 'Nada faltando. Boa!') + col('Semana que vem', 'var(--azul)', prox, 'Nada marcado para a semana que vem.')
    + col('Feito nesta semana', 'var(--verde)', feitas, 'Ainda nada marcado como feito nesta semana.') + '</div>'
    + '<p class="rodape-tarefas">' + (depois ? 'Mais para frente: ' + depois + (depois === 1 ? ' tarefa' : ' tarefas') + ' (veja na Semana, com ▶)' : '') + '</p>';
}

function renderRotina(h) {
  const lista = L.F.rotinas(dados.tarefas);
  const linhas = lista.map((t) => {
    let q = '', l = '';
    for (let i = 6; i >= 0; i--) {
      const d = L.somar(h, -i);
      const dia = L.ocorreEm(t, d);
      const cls = !dia ? 'folga' : L.feitaEm(t, d) ? 'feito' : '';
      q += '<button class="quadro ' + cls + (d === h ? ' hoje' : '') + '"' + (dia ? ' data-acao="alternar-dia" data-id="' + esc(t.id) + '" data-dia="' + d + '"' : ' disabled')
        + ' title="' + L.NOMES_CURTOS[L.diaSemana(d)] + ' ' + L.ddmm(d) + (dia ? (L.feitaEm(t, d) ? ': feito' : ': não feito') : ': não era dia') + '"></button>';
      l += '<span class="letra' + (d === h ? ' hoje' : '') + '">' + L.NOMES_CURTOS[L.diaSemana(d)].charAt(0).toUpperCase() + '</span>';
    }
    return '<div class="linha-rotina">' + cartao(t, L.ocorreEm(t, h) ? h : null, 'normal') + '<div class="quadros">' + q + l + '</div></div>';
  }).join('');
  $('#v-rotina').innerHTML = '<div class="topo"><div><h1>Rotina</h1><p class="sub">Marque o que fez no dia. Os gráficos ficam no Relatório.</p></div></div>'
    + '<div class="rola">' + diario(h) + (linhas ? '<div class="secao verde">ROTINA COBRADA</div>' + linhas : '') + '</div>';
}

// ------------------------------------------------------------ dia a dia: creatina, louça, jejum... (só conta, nunca cobra)
const H = window.Habitos;
let diaDiario = ''; // dia que está sendo marcado na tela Rotina ('' = hoje)
let modoRel = 'semana', iniRel = L.segunda(L.hoje());
const acharHabito = (id) => H.visiveis(dados.habitos).find((x) => x.id === id);
const nomeValor = (x, v) => (v === 'sim' ? x.rotulos[0] : v === 'nao' ? x.rotulos[1] : 'não marcado');

function marcarHabito(id, dia, v) {
  const x = acharHabito(id);
  if (H.marcar(x, dia, v)) salvarHabito(x, dia);
}
/** Salva o dia a dia e manda para o outro aparelho (se a planilha estiver ligada). */
function salvarHabito(x, dia) {
  H.anotar(dados.habitos, x, dia);
  api.salvar(dados); render();
  if (planilhaLigada()) { clearTimeout(atrasoSync); atrasoSync = setTimeout(sincronizar, 3000); }
}
function criarHabito(nome) {
  nome = nome.charAt(0).toUpperCase() + nome.slice(1);
  foto = null;
  const igual = dados.habitos.lista.find((x) => simples(x.nome) === simples(nome));
  if (igual && !igual.oculto) { avisar('Já existe: ' + igual.nome); return; }
  if (igual) { igual.oculto = false; igual.desde = L.hoje(); } else dados.habitos.lista.push(H.criar(nome, { cor: H.corLivre(dados.habitos) }));
  diaDiario = '';
  salvarHabito(dados.habitos.lista.find((x) => simples(x.nome) === simples(nome)), '*');
  avisar('No dia a dia: ' + nome + ' (só conta, não cobra)');
}
function linhaHabito(x, dia, tirar) {
  const v = H.valor(x, dia);
  return '<div class="habito" style="--cor:' + esc(x.cor) + '"><span class="nome">' + esc(x.nome) + '</span>'
    + (tirar ? '<button class="mini" data-acao="hab-tirar" data-id="' + esc(x.id) + '">Tirar</button>' : '')
    + (x.tipo === 'peso' ? campoPeso(x, dia) + '</div>' : '<div class="escolha">' + ['sim', 'nao'].map((k, i) => '<button class="' + (v === k ? k : '') + '" aria-pressed="' + (v === k) + '" data-acao="hab-marcar" data-id="' + esc(x.id) + '" data-dia="' + dia
      + '" data-valor="' + (v === k ? '' : k) + '">' + esc(x.rotulos[i]) + '</button>').join('') + '</div></div>');
}
function habitosDeHoje(h) {
  const lista = H.visiveis(dados.habitos);
  return lista.length ? '<div class="secao">DIA A DIA</div>' + lista.map((x) => linhaHabito(x, h, false)).join('') : '';
}
/** Tela Rotina: um dia por vez, com setas para marcar um dia que ficou para trás. */
function diario(h) {
  const todos = H.visiveis(dados.habitos);
  if (!todos.length) return '';
  const primeiro = todos.map((x) => x.desde).sort()[0];
  if (diaDiario >= h || diaDiario < primeiro) diaDiario = '';
  const dia = diaDiario || h;
  const nome = dia === h ? 'Hoje' : dia === L.somar(h, -1) ? 'Ontem' : L.tituloDia(dia);
  return '<div class="diario-dia"><button class="botao" data-acao="diario-ant" aria-label="Dia anterior"' + (dia <= primeiro ? ' disabled' : '') + '>◀</button><strong>' + esc(nome) + '</strong>'
    + '<button class="botao" data-acao="diario-prox" aria-label="Próximo dia"' + (dia === h ? ' disabled' : '') + '>▶</button></div>'
    + todos.filter((x) => x.desde <= dia).map((x) => linhaHabito(x, dia, true)).join('');
}

// ------------------------------------------------------------ relatório da semana e do mês: cada coisa com o seu número
/** Barras dos últimos períodos. itens: { rot, valor (null = sem dados), dica } */
function barras(itens, max, nome, media) {
  const W = 420, topo = 20, alt = 90, base = topo + alt, col = W / itens.length;
  return '<svg class="barras" viewBox="0 0 ' + W + ' ' + (base + 20) + '" role="img" aria-label="' + esc(nome + ': ' + itens.map((i) => i.rot + ' ' + (i.valor === null ? 'sem dados' : i.valor)).join(', ')) + '">'
    + '<line class="base" x1="0" x2="' + W + '" y1="' + base + '" y2="' + base + '"/>'
    + (media == null ? '' : '<line class="media" x1="0" x2="' + W + '" y1="' + (base - alt * media / max) + '" y2="' + (base - alt * media / max) + '"/>')
    + itens.map((it, i) => {
      const x = i * col + col / 2, a = it.valor ? Math.max(4, alt * it.valor / max) : 0, l = 11, y = base - a;
      return '<g><title>' + esc(it.dica) + '</title><rect class="alvo" x="' + (i * col) + '" y="0" width="' + col + '" height="' + (base + 20) + '"/>'
        + (a ? '<path class="b" d="M' + (x - l) + ' ' + base + 'V' + (y + 4) + 'q0 -4 4 -4h' + (2 * l - 8) + 'q4 0 4 4V' + base + 'z"/>' : '')
        + '<text class="v" x="' + x + '" y="' + (y - 5) + '" text-anchor="middle">' + (it.valor === null ? '–' : it.valor) + '</text>'
        + '<text x="' + x + '" y="' + (base + 15) + '" text-anchor="middle">' + it.rot + '</text></g>';
    }).join('') + '</svg>';
}
/** Calendário só para ver (marcar é na Rotina). */
function calendario(x, p, h) {
  let s = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map((l) => '<i>' + l + '</i>').join('') + '<span></span>'.repeat(L.diaSemana(p.ini));
  for (let d = p.ini; d <= p.fim; d = L.somar(d, 1)) {
    const v = H.valor(x, d), vale = d >= x.desde && d <= h;
    s += '<b class="' + (vale ? v : 'fora') + (d === h ? ' hoje' : '') + '" title="' + L.ddmm(d) + (vale ? ': ' + esc(nomeValor(x, v)) : '') + '">' + Number(d.slice(8)) + '</b>';
  }
  return '<div class="calendario">' + s + '</div>';
}
const kg = (v) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' kg';
/** Pizza: quanto foi sim, quanto foi não e o que ficou sem marcar. */
function pizza(x, p, h) {
  const vale = H.diasValendo(x, p.ini, p.fim, h), sim = H.diasSim(x, p.ini, p.fim);
  if (!vale) return '<p class="suave">Ainda sem dias marcados aqui.</p>';
  let nao = 0;
  for (let d = p.ini; d <= p.fim && d <= h; d = L.somar(d, 1)) if (d >= x.desde && H.valor(x, d) === 'nao') nao++;
  const partes = [[x.rotulos[0], sim, x.cor], [x.rotulos[1], nao, 'color-mix(in srgb, ' + x.cor + ' 42%, #232428)'], ['Não marcou', vale - sim - nao, '#3A3D43']].filter((q) => q[1] > 0);
  const pt = (f) => { const a = 2 * Math.PI * f - Math.PI / 2; return (60 + 56 * Math.cos(a)).toFixed(2) + ' ' + (60 + 56 * Math.sin(a)).toFixed(2); };
  let f = 0;
  const fatias = partes.map(([n, q, c]) => {
    const ini = f, parte = q / vale; f += parte;
    const dica = '<title>' + esc(n) + ': ' + q + ' de ' + vale + ' dias</title>';
    return parte === 1 ? '<circle cx="60" cy="60" r="56" fill="' + c + '">' + dica + '</circle>'
      : '<path d="M60 60L' + pt(ini) + 'A56 56 0 ' + (parte > 0.5 ? 1 : 0) + ' 1 ' + pt(f) + 'Z" fill="' + c + '">' + dica + '</path>';
  }).join('');
  return '<div class="pizza"><svg viewBox="0 0 120 120" role="img" aria-label="' + esc(x.nome + ': ' + partes.map((q) => q[0] + ' ' + q[1]).join(', ') + ' de ' + vale + ' dias') + '">' + fatias + '</svg><ul>'
    + partes.map(([n, q, c]) => '<li><i style="background:' + c + '"></i><span>' + esc(n) + '<small>' + q + (q === 1 ? ' dia' : ' dias') + '</small></span><b>' + Math.round(100 * q / vale) + '%</b></li>').join('') + '</ul></div>';
}
/** Peso: um ponto por dia anotado, ligados por uma linha. */
function linhaPeso(x, ini, fim) {
  const ps = H.pesos(x, ini, fim);
  if (!ps.length) return '<p class="suave">Anota o seu peso aqui em cima que a linha começa.</p>';
  const W = window.innerWidth < 700 ? 400 : 860, topo = 24, alt = 130, base = topo + alt, esq = 44, dir = 60;
  const vs = ps.map((q) => q.v), min = Math.floor(Math.min(...vs) - 1), max = Math.ceil(Math.max(...vs) + 1);
  const t = (d) => L.deIso(d).getTime(), t0 = t(ps[0].d), t1 = t(ps[ps.length - 1].d);
  const X = (d) => (t1 === t0 ? W / 2 : esq + (W - esq - dir) * (t(d) - t0) / (t1 - t0)), Y = (v) => base - alt * (v - min) / (max - min);
  const pts = ps.map((q) => ({ q, x: X(q.d).toFixed(1), y: Y(q.v).toFixed(1) })), ult = pts[pts.length - 1];
  return '<svg class="linha-peso" viewBox="0 0 ' + W + ' ' + (base + 22) + '" role="img" aria-label="' + esc('Peso: ' + ps.map((q) => L.ddmm(q.d) + ' ' + kg(q.v)).join(', ')) + '">'
    + [min, (min + max) / 2, max].map((v) => '<line x1="' + esq + '" x2="' + (W - 10) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/><text x="' + (esq - 8) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + v.toLocaleString('pt-BR') + '</text>').join('')
    + '<polyline points="' + pts.map((k) => k.x + ',' + k.y).join(' ') + '" fill="none" stroke="' + x.cor + '" stroke-width="2" stroke-linejoin="round"/>'
    + pts.map((k) => '<g><title>' + L.ddmm(k.q.d) + ': ' + kg(k.q.v) + '</title><circle cx="' + k.x + '" cy="' + k.y + '" r="12" fill="transparent"/><circle class="ponto-peso" cx="' + k.x + '" cy="' + k.y + '" r="5" fill="' + x.cor + '"/></g>').join('')
    + '<text class="v" x="' + ult.x + '" y="' + (ult.y - 12) + '" text-anchor="middle">' + kg(ult.q.v) + '</text>'
    + '<text x="' + pts[0].x + '" y="' + (base + 17) + '" text-anchor="middle">' + L.ddmm(pts[0].q.d) + '</text>' + (pts.length > 1 ? '<text x="' + ult.x + '" y="' + (base + 17) + '" text-anchor="middle">' + L.ddmm(ult.q.d) + '</text>' : '') + '</svg>';
}
function blocoHabito(x, p, periodos, h) {
  const mes = modoRel === 'mes';
  const cab = '<div class="bloco' + (x.tipo === 'peso' ? ' largo' : '') + '" style="--cor:' + esc(x.cor) + '"><h2 class="com-cor">' + esc(x.nome) + '</h2>';
  if (x.tipo === 'peso') return cab.replace('</h2>', '</h2><div class="registrar"><span>Registrar peso de hoje</span>' + campoPeso(x, h) + '</div>') + linhaPeso(x, periodos[0].ini, p.fim) + '</div>';
  if (x.tipo === 'pizza') return cab + pizza(x, p, h) + '</div>';
  const c = H.constancia(x, h), m = H.media(x, periodos[0].ini, p.fim, h, mes ? 30 : 7);
  const itens = periodos.map((q) => {
    const vale = H.diasValendo(x, q.ini, q.fim, h), n = H.diasSim(x, q.ini, q.fim);
    return { rot: rotPeriodo(q), valor: vale ? n : null, dica: rotPeriodo(q) + ': ' + (vale ? n + ' de ' + vale + ' dias' : 'sem dados') };
  });
  return cab + calendario(x, p, h) + '<p class="constancia"><b>' + c.agora + '</b> ' + (c.agora === 1 ? 'dia seguido' : 'dias seguidos') + ' agora · recorde <b>' + c.recorde + '</b></p>'
    + '<p class="eixo suave separa">Dias por ' + (mes ? 'mês' : 'semana') + (m === null ? ' · a média aparece depois de 7 dias' : ' · <span class="traco"></span>média <b>' + m.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '</b>') + '</p>'
    + barras(itens, mes ? 31 : 7, x.nome + ', dias por ' + (mes ? 'mês' : 'semana'), m) + '</div>';
}
const rotPeriodo = (q) => (modoRel === 'mes' ? nomeMes(q.ini) : L.ddmm(q.ini));
const campoPeso = (x, dia) => {
  const v = H.valor(x, dia);
  return '<label class="peso"><input type="text" inputmode="decimal" data-peso="' + esc(x.id) + '" data-dia="' + dia + '" value="' + (v ? v.toLocaleString('pt-BR') : '') + '" placeholder="ex.: 72,5" aria-label="Peso em kg"> kg</label>';
};
/** Tarefas: quanto de 10 hoje, na semana e no mês. */
function placarTarefas(h) {
  const de = (modo) => { const q = H.periodo(modo, h), t = H.tarefasDe(dados.tarefas, q.ini, q.fim, h); return { feitas: t.feitas.length, total: t.total }; };
  return '<div class="placar">' + [['Hoje', H.tarefasDoDia(dados.tarefas, h)], ['Esta semana', de('semana')], ['Este mês', de('mes')]].map(([n, t]) => {
    const d = H.deDez(t.feitas, t.total);
    return '<div>' + n + '<strong>' + (d === null ? '–' : d + ' <small>de 10</small>') + '</strong><small>' + (t.total ? 'fez ' + t.feitas + ' de ' + t.total : 'nada marcado') + '</small></div>';
  }).join('') + '</div>';
}
function numerosDe(p, h) {
  const conta = (nome, cor, feito, total, un) => ({ nome, cor, tem: !!total, txt: String(feito), sub: 'de ' + total + (un ? ' ' + (total === 1 ? un.replace(/(dia|vez)(es|s)$/, '$1') : un) : '') });
  const t = H.tarefasDe(dados.tarefas, p.ini, p.fim, h);
  const lista = [];
  for (const x of H.visiveis(dados.habitos)) {
    if (x.tipo !== 'peso') { lista.push(conta(x.nome, x.cor, H.diasSim(x, p.ini, p.fim), H.diasValendo(x, p.ini, p.fim, h), 'dias')); continue; }
    const ps = H.pesos(x, p.ini, p.fim), dif = ps.length > 1 ? Math.round((ps[ps.length - 1].v - ps[0].v) * 10) / 10 : 0;
    lista.push({ nome: x.nome, cor: x.cor, tem: ps.length > 0, txt: ps.length ? kg(ps[ps.length - 1].v) : '', sub: dif ? (dif > 0 ? '+' : '−') + kg(Math.abs(dif)) : '' });
  }
  for (const r of L.F.rotinas(dados.tarefas)) { const n = H.rotinaDe(r, p.ini, p.fim, h); lista.push(conta(r.titulo, cor(r.tipo), n.feito, n.total, 'vezes')); }
  lista.push(conta('Tarefas', '#7ED957', t.feitas.length, t.total, ''));
  return lista;
}
function renderRelatorio(h) {
  const mes = modoRel === 'mes', p = H.periodo(modoRel, iniRel), atual = p.ini === H.periodo(modoRel, h).ini;
  const t = H.tarefasDe(dados.tarefas, p.ini, p.fim, h);
  const periodos = (mes ? [5, 4, 3, 2, 1, 0] : [7, 6, 5, 4, 3, 2, 1, 0]).map((k) => H.periodo(modoRel, H.andar(modoRel, p.ini, -k)));
  const rot = (q) => (mes ? nomeMes(q.ini) : L.ddmm(q.ini)), longo = (q) => (mes ? nomeMes(q.ini) : 'Semana de ' + L.ddmm(q.ini));
  const por = mes ? 'por mês' : 'por semana';
  const lista = (ts, vazio) => (ts.length ? '<ul class="lista-rel">' + ts.map((x) => '<li>' + esc(x.titulo) + (x.data ? ' <small class="suave">' + L.ddmm(x.data) + '</small>' : '') + '</li>').join('') + '</ul>' : '<p class="suave">' + vazio + '</p>');
  const ts = periodos.map((q) => H.tarefasDe(dados.tarefas, q.ini, q.fim, h));
  const grafTarefas = barras(periodos.map((q, i) => ({ rot: rot(q), valor: ts[i].total ? ts[i].feitas.length : null, dica: longo(q) + ': ' + (ts[i].total ? ts[i].feitas.length + ' de ' + ts[i].total + ' feitas' : 'sem dados') })), Math.max(1, ...ts.map((x) => x.total)), 'Tarefas feitas ' + por);
  const blocos = H.visiveis(dados.habitos).map((x) => blocoHabito(x, p, periodos, h)).join('');
  const aba = (m, nome) => '<button class="filtro' + (modoRel === m ? ' ativo' : '') + '" data-acao="rel-modo" data-modo="' + m + '">' + nome + '</button>';
  $('#v-relatorio').innerHTML = '<div class="topo"><div><h1>Relatório</h1><p class="sub">' + (mes ? nomeMes(p.ini) : L.ddmm(p.ini) + ' a ' + L.ddmm(p.fim)) + (atual ? ' · até agora' : '') + '</p></div>'
    + '<div class="botoes-din">' + aba('semana', 'Semana') + aba('mes', 'Mês') + '<button class="botao" data-acao="rel-ant" aria-label="Anterior">◀</button><button class="botao" data-acao="rel-prox" aria-label="Próximo"' + (atual ? ' disabled' : '') + '>▶</button></div></div>'
    + '<div class="relatorio rola"><div class="numeros">' + numerosDe(p, h).map((n) => '<div style="--cor:' + esc(n.cor) + '"><span class="com-cor">' + esc(n.nome) + '</span><strong>' + (n.tem ? n.txt + ' <small>' + n.sub + '</small>' : '–') + '</strong></div>').join('') + '</div>'
    + '<div class="graficos">' + blocos + '<div class="bloco largo" style="--cor:#7ED957"><h2 class="com-cor">Tarefas</h2><div class="tarefas-rel">' + placarTarefas(h) + '<div><p class="suave eixo">Tarefas feitas ' + por + '</p>' + grafTarefas + '</div></div></div></div>'
    + '<div class="duas"><div class="bloco"><h2>Tarefas feitas</h2>' + lista(t.feitas, 'Nenhuma.') + '</div><div class="bloco"><h2>Ficou sem fazer</h2>' + lista(t.faltou, 'Nada ficou para trás.') + '</div></div></div>';
}
/** Na primeira vez que abre numa semana ou mês novo, avisa como foi o que passou. */
function avisarRelatorio(h) {
  for (const [modo, campo, titulo] of [['mes', 'mesVisto', 'Como foi seu mês'], ['semana', 'relatorioVisto', 'Como foi sua semana']]) {
    const ini = H.periodo(modo, h).ini;
    if (dados.habitos[campo] === ini) continue;
    dados.habitos[campo] = ini;
    api.salvar(dados);
    const p = H.periodo(modo, L.somar(ini, -1)), ns = numerosDe(p, h).filter((n) => n.tem);
    if (!ns.length) continue;
    modoRel = modo; iniRel = p.ini; render();
    api.avisar(titulo, ns.slice(0, 8).map((n) => n.nome + ': ' + n.txt + ' ' + n.sub).join('\n'));
    return true;
  }
  return false;
}
/** Um lembrete só, no fim do dia, para marcar o dia a dia. */
function lembrarHabitos(h) {
  const quando = dados.config.lembreteRotina;
  if (!quando || dados.habitos.lembrouEm === h || L.agoraHHMM() < quando) return;
  const faltam = H.visiveis(dados.habitos).filter((x) => x.tipo !== 'peso' && !H.valor(x, h));
  dados.habitos.lembrouEm = h;
  api.salvar(dados);
  if (faltam.length) api.avisar('Como foi o dia?', 'Marca lá: ' + faltam.map((x) => x.nome).join(', ') + '.');
}

// ------------------------------------------------------------ dinheiro (extrato e fatura do Nubank em CSV)
const D = window.Dinheiro;
let mesDinheiro = L.hoje().slice(0, 7);
const reais = (v) => (v < 0 ? '-' : '') + 'R$ ' + Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const NOME_MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const nomeMes = (m) => NOME_MES[Number(m.slice(5, 7)) - 1] + '/' + m.slice(2, 4);
function din() {
  if (!dados.dinheiro) dados.dinheiro = { lancamentos: [], regras: {}, dizimo: 10, investir: 10 };
  return dados.dinheiro;
}

/** Salva o dinheiro e manda para o outro aparelho. cfg = mudou categoria, dízimo ou investir. */
function salvarDinheiro(cfg) {
  if (cfg) din().cfgEm = Date.now();
  if (planilhaLigada()) { clearTimeout(atrasoSync); atrasoSync = setTimeout(sincronizar, 3000); }
  return api.salvar(dados);
}
function graficoMeses(ls, mes, p) {
  const meses = [5, 4, 3, 2, 1, 0].map((k) => D.somarMes(mes, -k));
  const rs = meses.map((m) => D.resumoMes(ls, m));
  const max = Math.max(1, ...rs.map((r) => Math.max(r.entradas, r.saidas)), p.ehAtual ? p.saidasPrev : 0, p.ehAtual ? p.entradasPrev : 0);
  const W = 640, H = 170, base = 140, col = W / 6;
  const alt = (v) => Math.round((v / max) * 120);
  let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="grafico" role="img" aria-label="Entradas e saídas dos últimos 6 meses">';
  rs.forEach((r, i) => {
    const x = i * col + col / 2;
    s += '<rect x="' + (x - 26) + '" y="' + (base - alt(r.entradas)) + '" width="24" height="' + alt(r.entradas) + '" rx="4" fill="#7ED957"><title>Entradas ' + reais(r.entradas) + '</title></rect>';
    if (i === 5 && p.ehAtual && p.saidasPrev > r.saidas) {
      s += '<rect x="' + (x + 2) + '" y="' + (base - alt(p.saidasPrev)) + '" width="24" height="' + alt(p.saidasPrev) + '" rx="4" fill="none" stroke="#FF6B61" stroke-dasharray="4 3"><title>Previsão de saídas ' + reais(p.saidasPrev) + '</title></rect>';
    }
    s += '<rect x="' + (x + 2) + '" y="' + (base - alt(r.saidas)) + '" width="24" height="' + alt(r.saidas) + '" rx="4" fill="#FF6B61"><title>Saídas ' + reais(r.saidas) + '</title></rect>';
    s += '<text x="' + x + '" y="' + (base + 18) + '" text-anchor="middle" fill="' + (r.saldo >= 0 ? '#A6F07F' : '#FF8A80') + '" font-size="12">' + nomeMes(r.mes) + (r.qtd ? (r.saldo >= 0 ? ' ▲' : ' ▼') : '') + '</text>';
  });
  return s + '</svg><p class="legenda"><span class="q verde"></span>entradas <span class="q vermelho"></span>saídas <span class="q tracejado"></span>previsão até o fim do mês</p>';
}

function renderDinheiro() {
  const dd = din();
  const ls = D.validos(dd.lancamentos, dd.regras);
  const el = $('#v-dinheiro');
  const topo = '<div class="topo"><div><h1>Dinheiro</h1><p class="sub">Extrato e fatura do Nubank. A meta: fechar todo mês no verde.</p></div>'
    + '<div class="botoes-din"><button class="botao" data-acao="din-ant" aria-label="Mês anterior">◀</button> <strong class="mes">' + nomeMes(mesDinheiro) + '</strong> '
    + '<button class="botao" data-acao="din-prox" aria-label="Próximo mês">▶</button> <button class="botao verde" data-acao="din-importar">Importar CSV do Nubank</button></div></div>';
  if (!dd.lancamentos.length) {
    el.innerHTML = '<div class="dinheiro rola">' + topo + '<div class="ajuda-din"><h2>Como trazer seus gastos do Nubank</h2>'
      + '<p><b>Conta:</b> no app do Nubank, na área da conta, peça para exportar o extrato no formato <b>CSV</b> (o Nubank manda o arquivo por e-mail). Escolha os últimos 3 meses ou mais.</p>'
      + '<p><b>Cartão:</b> na fatura, use a opção de exportar a fatura em <b>CSV</b>. Faça isso com as últimas faturas.</p>'
      + '<p>Depois clique em <b>Importar CSV do Nubank</b> e escolha os arquivos (pode escolher vários de uma vez). Importar o mesmo arquivo de novo não duplica nada.</p>'
      + '<p class="suave">Não precisa de senha nem de login do Nubank: o arquivo fica só neste PC. Com 2 ou 3 meses importados, a agenda já acha suas entradas e saídas fixas e prevê o fim do mês.</p></div></div>';
    return;
  }
  const p = D.plano(ls, mesDinheiro, L.hoje(), dd);
  const r = p.atual;
  const verde = (v) => (v >= 0 ? 'verde' : 'vermelho');
  const cards = '<div class="cards4">'
    + '<div>Entrou<strong>' + reais(r.entradas) + '</strong></div><div>Saiu<strong>' + reais(r.saidas) + '</strong></div>'
    + '<div class="' + verde(r.saldo) + '">Saldo do mês<strong>' + reais(r.saldo) + '</strong></div>'
    + (p.ehAtual ? '<div class="' + verde(p.saldoPrev) + '">Previsão no fim do mês<strong>' + reais(p.saldoPrev) + '</strong></div>' : '<div>Lançamentos<strong>' + r.qtd + '</strong></div>') + '</div>';
  const planoHtml = '<div class="plano"><h2>Plano para fechar no verde</h2>'
    + (p.anteriores < 2 ? '<p class="suave">Importe pelo menos 2 meses anteriores para eu achar o que é fixo e prever melhor.</p>' : '')
    + '<div class="linha-plano"><span>Entrada do mês (base)</span><b>' + reais(p.base) + '</b></div>'
    + '<div class="linha-plano"><span>Dízimo <input class="pct" data-din="dizimo" type="number" min="0" max="100" value="' + esc(dd.dizimo) + '">%</span><b>' + reais(p.metaDizimo) + (p.pagoDizimo ? ' <small>(já foi ' + reais(p.pagoDizimo) + ')</small>' : '') + '</b></div>'
    + '<div class="linha-plano"><span>Investir <input class="pct" data-din="investir" type="number" min="0" max="100" value="' + esc(dd.investir) + '">%</span><b>' + reais(p.metaInvestir) + (p.investido ? ' <small>(já foi ' + reais(p.investido) + ')</small>' : '') + '</b></div>'
    + '<div class="linha-plano"><span>Saídas fixas</span><b>' + reais(p.saidaFixa) + '</b></div>'
    + '<div class="linha-plano total ' + verde(p.livre) + '"><span>Sobra para o dia a dia</span><b>' + reais(p.livre) + '</b></div>'
    + (p.ehAtual ? '<p class="destaque ' + verde(p.porDia) + '">' + (p.porDia >= 0
      ? 'Pode gastar até <b>' + reais(p.porDia) + ' por dia</b> nos ' + p.restantes + ' dias que faltam e ainda fechar no verde.'
      : 'Do jeito que está, o mês fecha <b>no vermelho</b>: faltam ' + reais(-p.podeGastar) + ' para pagar o que é fixo, o dízimo e o que ia investir.') + '</p>' : '')
    + '</div>';
  const cats = Object.entries(r.porCat).sort((a, b) => b[1] - a[1]);
  const maxCat = cats.length ? cats[0][1] : 1;
  const catsHtml = '<div class="bloco"><h2>Para onde foi</h2>' + (cats.length ? cats.map(([c, v]) => '<div class="barra-cat"><span>' + esc(c) + '</span><div><i style="width:' + Math.max(2, Math.round(100 * v / maxCat)) + '%"></i></div><b>' + reais(v) + '</b></div>').join('') : '<p class="suave">Nada saiu neste mês.</p>') + '</div>';
  const fixHtml = '<div class="bloco"><h2>Fixos que eu achei</h2>' + (p.fx.length ? p.fx.map((f) => '<div class="linha-plano"><span>dia ' + f.dia + ' · ' + esc(f.descricao) + ' <small>' + esc(f.cat) + '</small></span><b class="' + (f.valor > 0 ? 'cor-verde' : '') + '">' + reais(f.valor) + (p.ehAtual ? (f.jaVeio ? ' ✓' : ' <small>vem ainda</small>') : '') + '</b></div>').join('') : '<p class="suave">Ainda não dá para saber: preciso de pelo menos 2 meses de extrato.</p>') + '</div>';
  const opcoes = (atual) => D.CATEGORIAS.map((c) => '<option' + (c === atual ? ' selected' : '') + '>' + esc(c) + '</option>').join('');
  const lancs = r.lista.slice().sort((a, b) => b.data.localeCompare(a.data));
  const listaHtml = '<div class="bloco"><h2>Lançamentos de ' + nomeMes(mesDinheiro) + ' (' + lancs.length + ')</h2><p class="suave">Categoria errada? Troque aqui: as próximas com o mesmo nome já vêm certas.</p>'
    + lancs.map((l) => '<div class="lanc"><span class="d">' + L.ddmm(l.data) + '</span><span class="t" title="' + esc(l.descricao) + '">' + esc(l.descricao) + ' <small>' + (l.origem === 'cartao' ? 'cartão' : 'conta') + '</small></span>'
      + '<select data-cat="' + esc(D.chaveDesc(l.descricao)) + '">' + opcoes(l.cat) + '</select><b class="' + (l.valor > 0 ? 'cor-verde' : '') + '">' + reais(l.valor) + '</b></div>').join('')
    + '</div><p class="suave rodape-din"><button class="botao leve pequeno" data-acao="din-apagar">Apagar todos os lançamentos importados</button></p>';
  el.innerHTML = '<div class="dinheiro rola">' + topo + cards + graficoMeses(ls, mesDinheiro, p) + '<div class="duas">' + planoHtml + catsHtml + '</div>' + fixHtml + listaHtml + '</div>';
}

async function importarArquivos(arquivos) {
  const dd = din();
  const ids = new Set(dd.lancamentos.map((l) => l.id));
  let novos = 0, lidos = 0, ruins = [];
  for (const f of arquivos) {
    const texto = await f.text();
    const r = D.importarCsv(texto, L.lerCsv);
    if (!r.origem) { ruins.push(f.name); continue; }
    lidos += r.lista.length;
    for (const l of r.lista) if (!ids.has(l.id)) { ids.add(l.id); l.em = Date.now(); dd.lancamentos.push(l); novos++; }
  }
  dd.lancamentos.sort((a, b) => a.data.localeCompare(b.data));
  if (novos) { const ult = dd.lancamentos[dd.lancamentos.length - 1]; mesDinheiro = ult.data.slice(0, 7) > L.hoje().slice(0, 7) ? L.hoje().slice(0, 7) : ult.data.slice(0, 7); }
  await salvarDinheiro(false);
  render();
  avisar((novos ? novos + ' lançamentos novos' : 'Nada novo') + (lidos - novos > 0 ? ' (' + (lidos - novos) + ' já estavam)' : '') + (ruins.length ? '. Não reconheci: ' + ruins.join(', ') : '.'));
}

function mostrar(v) {
  visao = v;
  document.querySelectorAll('.visao').forEach((s) => s.classList.toggle('ativa', s.id === 'v-' + v));
  document.querySelectorAll('.nav').forEach((b) => b.classList.toggle('ativo', b.dataset.visao === v));
  $('#rapido').style.display = v === 'dinheiro' || v === 'relatorio' ? 'none' : '';
  $('#campo').placeholder = v === 'rotina' ? 'Novo no dia a dia… ex.: ler um pouco (só conta). Com dia ou hora é cobrada: academia seg qua 7h'
    : v === 'tarefas' ? 'Nova tarefa… ex.: revisar portfólio #projeto, pagar conta dia 28'
      : 'O que vai fazer?  ex.: estudar CLP amanhã 20h #estudo  (Enter adiciona)';
  render();
  previa();
}

// ------------------------------------------------------------ caixa de adicionar
function lerCampo() {
  const t = L.interpretar($('#campo').value, visao === 'hoje' ? L.hoje() : '');
  if (visao === 'rotina' && !L.rotina(t)) { t.repete = 'todo dia'; t.data = ''; }
  return t;
}
/** Na tela Rotina, só o nome (sem dia nem hora) vira item do dia a dia, que só conta. */
function nomeDeHabito() {
  if (visao !== 'rotina') return '';
  const t = L.interpretar($('#campo').value, '');
  return !L.rotina(t) && !t.hora && !t.data ? t.titulo : '';
}
function previa() {
  if (!$('#campo').value.trim()) { $('#previa').innerHTML = '&nbsp;'; return; }
  const hab = nomeDeHabito();
  if (hab) { $('#previa').innerHTML = 'Vai criar no dia a dia: <b>' + esc(hab) + '</b> · <span class="v">só conta, não cobra</span> &nbsp;<span class="a">Enter adiciona · Esc limpa</span>'; return; }
  const t = lerCampo();
  $('#previa').innerHTML = 'Vai criar: <b>' + esc(t.titulo || '(escreva o que é)') + '</b> · '
    + (L.rotina(t) ? '<span class="v">repete ' + esc(t.repete) + '</span>' : esc(t.data ? L.descreverDia(t.data) : 'sem data'))
    + (t.hora ? ' · ' + esc(t.hora) : '') + ' · ' + esc(t.tipo) + ' &nbsp;<span class="a">Enter adiciona · Esc limpa</span>';
}

// ------------------------------------------------------------ janela de editar
function editar(t, novo) {
  const dlg = $('#dlg-tarefa'), f = $('#form-tarefa');
  $('#dlg-titulo').textContent = novo ? 'Nova tarefa' : 'Editar tarefa';
  f.titulo.value = t.titulo; f.data.value = t.data || ''; f.hora.value = t.hora || ''; f.tipo.value = t.tipo || 'Geral';
  f.repete.value = t.repete || ''; f.notas.value = t.notas || ''; f.feita.checked = !!t.feita;
  $('#dlg-erro').textContent = '';
  dlg.returnValue = '';
  dlg.showModal();
  dlg.onclose = () => {
    if (dlg.returnValue !== 'ok') return;
    const regra = f.repete.value.trim();
    const c = Object.assign({}, t, { titulo: f.titulo.value.trim(), data: f.data.value, hora: f.hora.value, tipo: f.tipo.value.trim() || 'Geral',
      repete: L.normalizarRegra(regra), notas: f.notas.value.trim() });
    if (!L.rotina(c) && f.feita.checked !== !!t.feita) { c.feita = f.feita.checked; c.concluida = c.feita ? new Date().toISOString() : ''; }
    if (novo) adicionar(c);
    else {
      guardarFoto();
      dados.tarefas = dados.tarefas.map((x) => (x.id === t.id ? c : x));
      marcarAlterada(c.id);
      salvar();
    }
  };
}
$('#form-tarefa').addEventListener('submit', (e) => {
  const f = e.target;
  if (e.submitter && e.submitter.value !== 'ok') return;
  if (!f.titulo.value.trim()) { e.preventDefault(); $('#dlg-erro').textContent = 'Escreva o que é para fazer.'; return; }
  const regra = f.repete.value.trim();
  if (regra && L.diasDaRegra(regra).size === 0) { e.preventDefault(); $('#dlg-erro').textContent = 'Não entendi o "Repete". Use: todo dia, dias úteis ou dias como seg, qua, sex.'; }
});
document.querySelectorAll('.atalhos-data button').forEach((b) => b.addEventListener('click', () => {
  const f = $('#form-tarefa'), h = L.hoje(), v = b.dataset.data;
  f.data.value = v === '' ? '' : v === 'seg' ? L.somar(L.segunda(h), 7) : L.somar(h, Number(v));
}));

// ------------------------------------------------------------ menus
function abrirMenu(menu, x, y) {
  menu.hidden = false;
  const r = menu.getBoundingClientRect();
  menu.style.left = Math.min(x, innerWidth - r.width - 8) + 'px';
  menu.style.top = Math.min(y, innerHeight - r.height - 8) + 'px';
}
function fecharMenus() { document.querySelectorAll('.menu').forEach((m) => { m.hidden = true; }); }
function menuDoCartao(id, dia, x, y) {
  const t = achar(id); if (!t) return;
  const d = dia || L.hoje();
  const m = $('#menu-contexto');
  m.innerHTML = '<button data-m="alternar">' + (L.feitaEm(t, d) ? 'Desmarcar' : 'Marcar como feito') + '</button><button data-m="editar">Editar…</button>'
    + (L.rotina(t) ? '' : '<hr><button data-m="amanha">Passar para amanhã</button><button data-m="semana">Passar 1 semana</button>')
    + '<hr><button data-m="excluir">Excluir</button>';
  m.onclick = (e) => {
    const a = e.target.dataset.m; if (!a) return;
    fecharMenus();
    if (a === 'alternar') alternar(id, d);
    if (a === 'editar') editar(t, false);
    if (a === 'amanha') adiar(id, 1);
    if (a === 'semana') adiar(id, 7);
    if (a === 'excluir') excluir(id);
  };
  abrirMenu(m, x, y);
}

// ------------------------------------------------------------ planilha
let sincronizando = false, deNovo = false, ultimaSync = 0;
function statusPlanilha(texto, estado) {
  $('#sync-texto').textContent = texto;
  $('#sync-ponto').className = 'ponto ' + (estado || '');
}
async function sincronizar() {
  if (!planilhaLigada()) { statusPlanilha('Planilha não ligada', ''); return; }
  if (sincronizando) { deNovo = true; return; }
  sincronizando = true; deNovo = false; ultimaSync = Date.now();
  statusPlanilha('Sincronizando…', 'girando');
  const alt = Object.assign({}, dados.alteradas), exc = Object.assign({}, dados.excluidas);
  const copia = JSON.parse(JSON.stringify(dados.tarefas));
  const pedido = { link: dados.config.planilhaLink, chave: dados.config.planilhaChave };
  let r = await api.planilha(pedido);
  let resultado = null, textoHab = '', textoDin = '';
  const mudHab = Object.assign({}, dados.habitos.mud);
  // o dia a dia viaja numa linha própria, que nunca aparece como tarefa
  const separar = (lista) => { const l = lista.find((t) => t.id === H.LINHA); textoHab = l ? String(l.notas || '') : ''; textoDin = D.deLinhas(lista.filter((t) => D.LINHA.test(t.id))); return lista.filter((t) => t.id !== H.LINHA && !D.LINHA.test(t.id)); };
  if (r.ok) {
    r.tarefas = separar(r.tarefas);
    const habNovo = H.paraTexto(H.juntar(JSON.parse(JSON.stringify(dados.habitos)), textoHab));
    const dinNovo = D.paraTexto(D.juntar(JSON.parse(JSON.stringify(din())), textoDin));
    resultado = L.mesclar(r.tarefas.map(L.daPlanilha).filter(Boolean), copia, new Set(Object.keys(alt)), new Set(Object.keys(exc)));
    if (Object.keys(alt).length || Object.keys(exc).length || habNovo !== textoHab || dinNovo !== textoDin) {
      const linhaHab = { id: H.LINHA, titulo: 'Dia a dia (não apagar)', area: 'Agenda', data: '', hora: '', situacao: 'Feito', concluida: '', notas: habNovo, repete: '', feitosEm: '' };
      r = await api.planilha(Object.assign({}, pedido, { tarefas: resultado.map(L.paraPlanilha).concat(linhaHab, D.paraLinhas(dinNovo)) }));
      if (r.ok) r.tarefas = separar(r.tarefas);
      resultado = r.ok ? L.mesclar(r.tarefas.map(L.daPlanilha).filter(Boolean), resultado, new Set(), new Set()) : null;
    }
  }
  sincronizando = false;
  if (resultado) {
    for (const [id, g] of Object.entries(alt)) if (dados.alteradas[id] === g) delete dados.alteradas[id];
    for (const [id, g] of Object.entries(exc)) if (dados.excluidas[id] === g) delete dados.excluidas[id];
    dados.tarefas = L.mesclar(resultado, dados.tarefas, new Set(Object.keys(dados.alteradas)), new Set(Object.keys(dados.excluidas)));
    const hs = dados.habitos;
    for (const [k, g] of Object.entries(mudHab)) if (hs.mud && hs.mud[k] === g) delete hs.mud[k];
    if (textoHab) { H.juntar(hs, textoHab); hs.ligado = true; }
    if (textoDin) D.juntar(din(), textoDin);
    await api.salvar(dados);
    render();
    const temRotina = dados.tarefas.some(L.rotina);
    statusPlanilha('Planilha em dia às ' + L.agoraHHMM() + (r.versao < 2 && temRotina ? ' (rotina só no PC)' : ''), 'ok');
  } else if (r.semInternet) statusPlanilha('Sem internet: salvo no PC', 'mal');
  else statusPlanilha('Planilha: ' + r.erro, 'erro');
  if (deNovo || (resultado && temPendencias())) { clearTimeout(atrasoSync); atrasoSync = setTimeout(sincronizar, 3000); }
}
function ligarPlanilha() {
  const dlg = $('#dlg-planilha'), f = $('#form-planilha');
  f.link.value = dados.config.planilhaLink || ''; f.chave.value = dados.config.planilhaChave || '';
  $('#planilha-erro').textContent = '';
  dlg.showModal();
}
// colou o aviso inteiro da planilha ("Chave: ... Link: ...")? separa sozinho
$('#form-planilha').addEventListener('input', (e) => {
  const f = $('#form-planilha'), v = e.target.value;
  const link = v.match(/https:\/\/script\.google\.com\/\S+?\/exec/), chave = v.match(/Chave:\s*([0-9a-f]{32})/i);
  if (link && link[0] !== v) f.link.value = link[0]; else if (chave && e.target === f.link) f.link.value = '';
  if (chave) f.chave.value = chave[1];
});
/** PC: mostra o QR code que liga o celular. O link e a chave vão depois do #, que o navegador não manda para site nenhum. */
function ligarCelularQr() {
  if (!window.QR || !$('#dlg-qr')) return;
  if (!planilhaLigada()) { ligarPlanilha(); return; }
  const c = dados.config;
  $('#qr').innerHTML = window.QR('https://davirobox2306.github.io/agenda-do-davi/#ligar=' + encodeURIComponent(c.planilhaLink) + '&' + encodeURIComponent(c.planilhaChave));
  $('#dlg-qr').showModal();
}
$('#form-planilha').addEventListener('submit', async (e) => {
  if (!e.submitter || e.submitter.value !== 'ok') return;
  e.preventDefault();
  const f = e.target, link = f.link.value.trim(), chave = f.chave.value.trim();
  if (!link && !chave) {
    dados.config.planilhaLink = ''; dados.config.planilhaChave = ''; dados.habitos.ligado = false;
    await api.salvar(dados); statusPlanilha('Planilha não ligada', ''); $('#dlg-planilha').close(); return;
  }
  $('#planilha-erro').textContent = 'Testando…';
  const r = await api.planilha({ link, chave });
  if (!r.ok) { $('#planilha-erro').textContent = 'Não deu certo: ' + r.erro; return; }
  if (dados.config.planilhaLink !== link) dados.habitos.ligado = false;
  dados.config.planilhaLink = link; dados.config.planilhaChave = chave;
  await api.salvar(dados);
  $('#dlg-planilha').close();
  avisar('Planilha ligada: ' + r.tarefas.length + ' tarefas lá.');
  await sincronizar();
  ligarCelularQr();
});

// ------------------------------------------------------------ avisos
async function resumoDoDia() {
  const h = L.hoje();
  const comuns = L.F.hoje(dados.tarefas, h);
  const atr = comuns.filter((t) => L.atrasada(t, h)).length;
  const doDia = comuns.filter((t) => !t.feita && t.data === h);
  const rot = L.F.rotinaDoDia(dados.tarefas, h).filter((t) => !L.feitaEm(t, h));
  let txt;
  if (!doDia.length && !rot.length && !atr) {
    const f = L.F.faltam(dados.tarefas, h).length;
    txt = 'Nada marcado para hoje.' + (f ? ' Falta nesta semana: ' + f + '.' : '');
  } else {
    txt = 'Hoje: ' + doDia.length + (doDia.length === 1 ? ' tarefa' : ' tarefas') + (rot.length ? ' e ' + rot.length + ' de rotina' : '')
      + (atr ? ', ' + atr + (atr === 1 ? ' atrasada' : ' atrasadas') : '') + '.';
    const p = doDia.concat(rot).sort(L.porHora)[0];
    if (p) txt += '\nPrimeira: ' + (p.hora ? p.hora + ' ' : '') + p.titulo;
  }
  if (L.diaSemana(h) >= 4) { const n = L.F.semanaQueVem(dados.tarefas, h).length; txt += '\nSemana que vem: ' + n + (n === 1 ? ' tarefa.' : ' tarefas.'); }
  api.avisar('Agenda do Davi', txt);
}
function aCadaMeioMinuto() {
  const h = L.hoje();
  if (h !== diaVisto) { semanaVista = L.segunda(h); iniRel = H.periodo(modoRel, h).ini; diaDiario = ''; render(); }
  if (!avisarRelatorio(h)) lembrarHabitos(h);
  const antes = dados.config.avisoMinutos ?? 10;
  const agora = new Date();
  for (const t of dados.tarefas) {
    if (!t.hora || !L.ocorreEm(t, h) || L.feitaEm(t, h)) continue;
    const chave = t.id + '@' + h;
    if (avisados.has(chave)) continue;
    const [hh, mm] = t.hora.split(':').map(Number);
    const quando = new Date(); quando.setHours(hh, mm, 0, 0);
    const min = Math.round((quando - agora) / 60000);
    if (min <= antes && min >= -1) {
      avisados.add(chave);
      api.avisar(min <= 0 ? 'Agora: ' + t.titulo : 'Em ' + min + ' min: ' + t.titulo, t.hora + (t.notas ? ' · ' + t.notas : ''));
    }
  }
}

// ------------------------------------------------------------ modo chato: cobrar o que falta
const cob = { ultima: 0, ocioso: false, adiadoAte: 0, distracaoAte: {} };
const simples = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

function listaCobranca() {
  const h = L.hoje();
  const ts = dados.tarefas.filter((t) => t.tipo !== 'Data festiva'); // feriado e aniversário não são cobrados
  const atr = ts.filter((t) => L.atrasada(t, h)).sort((a, b) => a.data.localeCompare(b.data));
  const doDia = ts.filter((t) => !L.rotina(t) && !t.feita && t.data === h).sort(L.porHora);
  const rot = L.F.rotinaDoDia(ts, h).filter((t) => !L.feitaEm(t, h));
  const amanha = ts.filter((t) => !L.rotina(t) && !t.feita && t.data === L.somar(h, 1)).sort(L.porHora);
  const sem = ts.filter((t) => !L.rotina(t) && !t.feita && !t.data).sort((a, b) => (a.criada || '').localeCompare(b.criada || ''));
  const item = (t, quando, extra) => Object.assign({ id: t.id, titulo: t.titulo, quando, dia: h, cor: cor(t.tipo) }, extra || {});
  return atr.map((t) => item(t, 'atrasada · era ' + L.descreverDia(t.data), { atrasada: true, cor: '#FF6B61' }))
    .concat(doDia.map((t) => item(t, 'hoje' + (t.hora ? ' · ' + t.hora : ''))))
    .concat(rot.map((t) => item(t, 'rotina de hoje' + (t.hora ? ' · ' + t.hora : ''))))
    .concat(sem.map((t) => item(t, 'sem data · ' + t.tipo)))
    .concat(amanha.map((t) => item(t, 'amanhã' + (t.hora ? ' · ' + t.hora : '') + ' (já vai se preparando)', { dia: '' })));
}

const FRASES = {
  inicio: ['Bom te ver. Olha o que falta:', 'Antes de qualquer coisa, isso aqui:'],
  voltou: ['Voltou! E isso aqui, vai ficar pra quando?', 'Voltou pro PC. Ainda falta:', 'Ei, você sumiu, mas as tarefas não:'],
  tempo: ['Ainda não fez isso aqui, hein:', 'Já passou um tempo. E aí?', 'Lembrete chato de novo:', 'Não esqueci, não. Falta:']
};
const sortear = (l) => l[Math.floor(Math.random() * l.length)];

function cobrar(motivo, extra) {
  const c = dados.config;
  if (!c.cobranca) return false;
  const itens = listaCobranca();
  if (!itens.length) {
    // sem tarefa pendente: ainda assim lembra da água, rapidinho
    if (c.agua && motivo !== 'distracao' && Date.now() - cob.ultima >= (c.cobrancaMinutos || 20) * 60000) {
      cob.ultima = Date.now();
      api.avisar('💧 Bebe água', 'Pausa rápida: um copo d\'água.');
      return true;
    }
    return false;
  }
  cob.ultima = Date.now();
  const n = itens.filter((t) => t.dia).length;
  let titulo, subtitulo;
  if (motivo === 'distracao') {
    titulo = 'Você ainda não fez isso aqui. Vai continuar no ' + extra.app + '?';
    subtitulo = n + (n === 1 ? ' coisa esperando' : ' coisas esperando') + '. Sim ou não?';
  } else {
    titulo = sortear(FRASES[motivo] || FRASES.tempo);
    subtitulo = n + (n === 1 ? ' coisa para fazer' : ' coisas para fazer') + ' · volto a cobrar em ' + c.cobrancaMinutos + ' min';
  }
  api.cobrar({ motivo, titulo, subtitulo, itens, app: extra && extra.app, hwnd: extra && extra.hwnd, soneca: c.soneca, focar: motivo === 'distracao', agua: !!c.agua });
  return true;
}

async function vigiar() {
  const c = dados.config;
  if (!c.cobranca) return;
  const ocioso = await api.ocioso();
  const agora = Date.now();
  if (ocioso >= (c.ociosoMinutos || 5) * 60) { cob.ocioso = true; return; }
  if (cob.ocioso && ocioso < 30) {
    cob.ocioso = false;
    if (agora >= cob.adiadoAte) cobrar('voltou');
    return;
  }
  if (ocioso < 120 && agora >= cob.adiadoAte && agora - cob.ultima >= (c.cobrancaMinutos || 20) * 60000) cobrar('tempo');
}

function nomeDistracao(palavra, titulo) {
  const s = simples(titulo);
  if (s.includes('shorts')) return 'YouTube Shorts';
  const nomes = { youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram', kwai: 'Kwai' };
  return nomes[palavra] || palavra.charAt(0).toUpperCase() + palavra.slice(1);
}

function janelaAtiva({ hwnd, titulo }) {
  const c = dados.config;
  if (!c.cobranca || !titulo) return;
  if (/agenda do davi|falta fazer/i.test(titulo)) return;
  const s = simples(titulo);
  const palavra = String(c.distracoes || '').split(',').map((p) => simples(p).trim()).filter(Boolean).find((p) => s.includes(p));
  if (!palavra) return;
  const agora = Date.now();
  if (agora < (cob.distracaoAte[palavra] || 0)) return;
  cob.distracaoAte[palavra] = agora + 60000; // se ignorar o painel, pergunta de novo em 1 min
  cobrar('distracao', { app: nomeDistracao(palavra, titulo), hwnd, palavra });
  cob.ultimaPalavra = palavra;
}

function acaoDoPainel(a) {
  const c = dados.config;
  if (a.acao === 'feito') {
    const t = achar(a.id);
    if (t && !L.feitaEm(t, a.dia || L.hoje())) alternar(a.id, a.dia || L.hoje());
    if (!listaCobranca().filter((x) => x.dia).length) { api.fecharPainel(); api.avisar('Tudo feito!', 'Agora sim. Pode ir pro YouTube em paz.'); }
  }
  if (a.acao === 'adiar') cob.adiadoAte = Date.now() + (a.minutos || 15) * 60000;
  if (a.acao === 'fechar') cob.ultima = Date.now();
  if (a.acao === 'continuar' && cob.ultimaPalavra) cob.distracaoAte[cob.ultimaPalavra] = Date.now() + (c.soneca || 10) * 60000;
  if (a.acao === 'sair-distracao') mostrar('hoje');
}

// ------------------------------------------------------------ celular
async function ligarCelular() {
  const c = dados.config;
  const r = await api.celular({ ligado: !!c.celular, chave: c.celularChave, porta: 4747 });
  return r;
}
function acaoDoCelular(a) {
  if (a.acao === 'alternar' && achar(a.id)) alternar(a.id, a.dia || L.hoje());
  if (a.acao === 'adiar' && achar(a.id)) adiar(a.id, 1);
  if (a.acao === 'habito') marcarHabito(a.id, String(a.dia || L.hoje()), a.valor);
  if (a.acao === 'adicionar' && String(a.frase || '').trim()) {
    const t = L.interpretar(String(a.frase).slice(0, 300), '');
    if (t.titulo) adicionar(t);
  }
}

// ------------------------------------------------------------ dados mudados por fora (outro programa ou o Claude)
function dadosExternos(d) {
  if (!d || !Array.isArray(d.tarefas)) return;
  const linkAntes = dados.config;
  dados = Object.assign(dados, d);
  dados.config = Object.assign({}, PADRAO, d.config || {});
  H.atualizar(dados.habitos);
  if (!dados.config.celularChave) dados.config.celularChave = linkAntes.celularChave;
  render();
  avisar('A agenda foi atualizada por fora: ' + dados.tarefas.length + ' tarefas.');
}

async function abrirCobranca() {
  const c = dados.config, f = $('#form-cobranca');
  f.cobranca.checked = !!c.cobranca; f.cobrancaMinutos.value = c.cobrancaMinutos; f.ociosoMinutos.value = c.ociosoMinutos;
  f.distracoes.value = c.distracoes; f.soneca.value = c.soneca; f.celular.checked = !!c.celular; f.agua.checked = !!c.agua; f.lembreteRotina.value = c.lembreteRotina || '';
  const r = await ligarCelular();
  $('#celular-link').innerHTML = c.celular && r.ligado
    ? 'No celular (mesmo Wi-Fi), abra no navegador:<br>' + r.enderecos.map((u) => '<b>' + esc(u) + '</b>').join('<br>') + '<br>Depois use "Adicionar à tela inicial".'
    : c.celular ? 'Não consegui abrir a porta 4747 (outro programa usando?).' : 'Desligado.';
  $('#dlg-cobranca').showModal();
}
$('#form-cobranca').addEventListener('submit', async (e) => {
  if (!e.submitter || e.submitter.value !== 'ok') return;
  const f = e.target, c = dados.config;
  const num = (v, min, max, pad) => { const n = Math.round(Number(v)); return n >= min && n <= max ? n : pad; };
  c.cobranca = f.cobranca.checked;
  c.cobrancaMinutos = num(f.cobrancaMinutos.value, 1, 240, 20);
  c.ociosoMinutos = num(f.ociosoMinutos.value, 1, 120, 5);
  c.distracoes = f.distracoes.value.trim();
  c.soneca = num(f.soneca.value, 1, 120, 10);
  c.celular = f.celular.checked;
  c.agua = f.agua.checked;
  c.lembreteRotina = f.lembreteRotina.value;
  await api.salvar(dados);
  await ligarCelular();
  avisar(c.cobranca ? 'Modo chato ligado: cobro a cada ' + c.cobrancaMinutos + ' min.' : 'Modo chato desligado.');
});

// ------------------------------------------------------------ eventos
function ligarEventos() {
  document.querySelectorAll('.nav').forEach((b) => b.addEventListener('click', () => mostrar(b.dataset.visao)));
  const campo = $('#campo');
  campo.addEventListener('input', previa);
  campo.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { campo.value = ''; previa(); }
    if (e.key === 'Enter' && campo.value.trim()) {
      const hab = nomeDeHabito();
      if (hab) { campo.value = ''; previa(); criarHabito(hab); return; }
      const t = lerCampo();
      if (!t.titulo) { avisar('Escreva o que é para fazer.'); return; }
      campo.value = ''; previa();
      adicionar(t);
    }
  });
  $('#bt-detalhes').addEventListener('click', (e) => { e.preventDefault(); const t = lerCampo(); campo.value = ''; previa(); editar(t, true); });
  $('#aviso-desfazer').addEventListener('click', desfazer);
  $('#bt-sync').addEventListener('click', () => (planilhaLigada() ? sincronizar() : ligarPlanilha()));
  $('#bt-config').addEventListener('click', async (e) => {
    const ligado = await api.iniciarComWindows();
    $('#menu-config [data-cfg="windows"]').classList.toggle('marcado', ligado);
    $('#menu-config [data-cfg="chato"]').classList.toggle('marcado', !!dados.config.cobranca);
    const r = $('#bt-config').getBoundingClientRect(); // depois do await o e.currentTarget já é nulo
    const m = $('#menu-config');
    m.hidden = false;
    abrirMenu(m, r.left, Math.max(8, r.top - m.getBoundingClientRect().height - 6));
  });
  $('#menu-config').addEventListener('click', async (e) => {
    const a = e.target.dataset.cfg; if (!a) return;
    fecharMenus();
    if (a === 'planilha') ligarPlanilha();
    if (a === 'qr') ligarCelularQr();
    if (a === 'windows') {
      const agora = !(await api.iniciarComWindows());
      await api.iniciarComWindows(agora);
      avisar(agora ? 'Pronto: quando o PC ligar, a agenda abre perto do relógio e mostra o aviso do dia.' : 'A agenda não vai mais abrir quando o Windows ligar.');
    }
    if (a === 'testar') { resumoDoDia(); if (!cobrar('tempo')) avisar('Nada pendente para cobrar (ou o modo chato está desligado).'); }
    if (a === 'chato') {
      dados.config.cobranca = !dados.config.cobranca;
      await api.salvar(dados);
      if (!dados.config.cobranca) api.fecharPainel();
      avisar(dados.config.cobranca ? 'Modo chato ligado. Vou encher seu saco.' : 'Modo chato desligado.');
    }
    if (a === 'cobranca') abrirCobranca();
    if (a === 'pasta') api.abrirPasta();
    if (a === 'ajuda') $('#dlg-ajuda').showModal();
    if (a === 'sair') { await sairComCuidado(); api.sair(); }
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.menu') && !e.target.closest('#bt-config')) fecharMenus();
    const b = e.target.closest('[data-acao]');
    if (b) {
      const c = b.closest('.cartao');
      const id = c && c.dataset.id, dia = c && c.dataset.dia;
      switch (b.dataset.acao) {
        case 'alternar': alternar(id, dia || L.hoje()); break;
        case 'amanha': adiar(id, 1); break;
        case 'editar': editar(achar(id), false); break;
        case 'excluir': excluir(id); break;
        case 'alternar-dia': alternar(b.dataset.id, b.dataset.dia); break;
        case 'nova-no-dia': editar(L.nova({ data: b.dataset.dia }), true); break;
        case 'ligar': ligarPlanilha(); break;
        case 'sem-ant': semanaVista = L.somar(semanaVista, -7); render(); break;
        case 'sem-prox': semanaVista = L.somar(semanaVista, 7); render(); break;
        case 'sem-esta': semanaVista = L.segunda(L.hoje()); render(); break;
        case 'hab-marcar': marcarHabito(b.dataset.id, b.dataset.dia, b.dataset.valor); break;
        case 'hab-tirar': { const x = acharHabito(b.dataset.id); if (confirm('Tirar "' + x.nome + '" do dia a dia?')) { x.oculto = true; salvarHabito(x, '*'); } break; }
        case 'diario-ant': diaDiario = L.somar(diaDiario || L.hoje(), -1); render(); break;
        case 'diario-prox': diaDiario = L.somar(diaDiario || L.hoje(), 1); render(); break;
        case 'rel-modo': modoRel = b.dataset.modo; iniRel = H.periodo(modoRel, L.hoje()).ini; render(); break;
        case 'rel-ant': iniRel = H.andar(modoRel, iniRel, -1); render(); break;
        case 'rel-prox': iniRel = H.andar(modoRel, iniRel, 1); render(); break;
        case 'din-ant': mesDinheiro = D.somarMes(mesDinheiro, -1); renderDinheiro(); break;
        case 'din-prox': mesDinheiro = D.somarMes(mesDinheiro, 1); renderDinheiro(); break;
        case 'din-importar': $('#arquivo-csv').click(); break;
        case 'din-apagar':
          if (confirm('Apagar todos os lançamentos importados? As categorias que você corrigiu ficam guardadas. Dá para importar os CSV de novo depois.')) {
            din().lancamentos = []; din().limpo = Date.now(); salvarDinheiro(false); renderDinheiro(); avisar('Lançamentos apagados.');
          }
          break;
      }
      return;
    }
    const fb = e.target.closest('[data-filtro]');
    if (fb) { filtroArea = fb.dataset.filtro || null; render(); }
  });
  document.addEventListener('dblclick', (e) => {
    const c = e.target.closest('.cartao');
    if (c && !e.target.closest('button')) editar(achar(c.dataset.id), false);
  });
  document.addEventListener('contextmenu', (e) => {
    const c = e.target.closest('.cartao');
    if (!c) return;
    e.preventDefault();
    menuDoCartao(c.dataset.id, c.dataset.dia, e.clientX, e.clientY);
  });
  // arrastar entre os dias da semana
  document.addEventListener('dragstart', (e) => {
    const c = e.target.closest('.cartao[draggable="true"]'); if (!c) return;
    e.dataTransfer.setData('text/plain', c.dataset.id);
    e.dataTransfer.effectAllowed = 'move';
    c.classList.add('arrastando');
  });
  document.addEventListener('dragend', () => document.querySelectorAll('.arrastando,.solta').forEach((x) => x.classList.remove('arrastando', 'solta')));
  document.addEventListener('dragover', (e) => {
    const d = e.target.closest('[data-soltar]'); if (!d) return;
    e.preventDefault();
    document.querySelectorAll('.solta').forEach((x) => x !== d && x.classList.remove('solta'));
    d.classList.add('solta');
  });
  document.addEventListener('drop', (e) => {
    const d = e.target.closest('[data-soltar]'); if (!d) return;
    e.preventDefault();
    moverPara(e.dataTransfer.getData('text/plain'), d.dataset.soltar);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') fecharMenus();
    if (!e.ctrlKey) return;
    if (e.key === 'n' || e.key === 'N') { e.preventDefault(); if (visao === 'dinheiro' || visao === 'relatorio') mostrar('hoje'); $('#campo').focus(); }
    if ((e.key === 'z' || e.key === 'Z') && document.activeElement !== $('#campo') && !document.querySelector('dialog[open]')) { e.preventDefault(); desfazer(); }
    const n = ['1', '2', '3', '4', '5', '6'].indexOf(e.key);
    if (n >= 0) { e.preventDefault(); mostrar(['hoje', 'semana', 'tarefas', 'rotina', 'dinheiro', 'relatorio'][n]); }
  });
  api.aoEvento('nova-tarefa', () => { mostrar('hoje'); $('#campo').focus(); });
  api.aoEvento('janela-focada', () => { if (L.hoje() !== diaVisto) render(); if (Date.now() - ultimaSync > 15000) sincronizar(); });
  api.aoEvento('vai-sair', () => { sairComCuidado(); });
  $('#arquivo-csv').addEventListener('change', (e) => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) importarArquivos(fs); });
  document.addEventListener('change', (e) => {
    const s = e.target.closest('select[data-cat]');
    if (s) { din().regras[s.dataset.cat] = s.value; salvarDinheiro(true); renderDinheiro(); avisar('Agora "' + s.value + '" para esse tipo de lançamento.'); return; }
    const ps = e.target.closest('input[data-peso]');
    if (ps) {
      const x = acharHabito(ps.dataset.peso);
      if (H.marcar(x, ps.dataset.dia, ps.value)) salvarHabito(x, ps.dataset.dia); else { foto = null; render(); avisar('Peso em kg, por exemplo: 72,5'); }
      return;
    }
    const i = e.target.closest('input[data-din]');
    if (i) { const n = Math.round(Number(i.value)); din()[i.dataset.din] = n >= 0 && n <= 100 ? n : 0; salvarDinheiro(true); renderDinheiro(); }
  });
  api.aoEvento('dados-externos', dadosExternos);
  api.aoEvento('painel-acao', acaoDoPainel);
  api.aoEvento('janela-ativa', janelaAtiva);
  api.aoEvento('celular-acao', acaoDoCelular);
}
async function sairComCuidado() {
  await api.salvar(dados);
  await api.criarVersao(dados.config.versoesMax);
  if (planilhaLigada() && temPendencias() && !sincronizando) await Promise.race([sincronizar(), new Promise((r) => setTimeout(r, 1200))]);
}
