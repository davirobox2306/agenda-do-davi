// Agenda do Davi: a tela. Tudo é salvo no PC e, se a planilha estiver ligada, vai para ela também.
'use strict';
const L = window.Logica;
const api = window.agenda;
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const CORES = { Emprego: '#4C8DF6', Projeto: '#A371F7', 'Conteúdo': '#F778BA', Estudo: '#3FB9C5', Conta: '#E3B341', Pessoal: '#7ED957', Geral: '#8B949E' };
const cor = (area) => CORES[area] || ('hsl(' + ([...String(area)].reduce((a, c) => a + c.charCodeAt(0), 0) % 360) + ' 55% 65%)');
const CHECK = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.2 6.3l2.4 2.4 5-5.4" fill="none" stroke="#10210A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

let dados = { versao: 1, tarefas: [], alteradas: {}, excluidas: {}, config: { planilhaLink: '', planilhaChave: '', avisoMinutos: 10, versoesMax: 15 } };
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
    dados.config = Object.assign({ avisoMinutos: 10, versoesMax: 15 }, r.dados.config || {});
  } else if (r.java) {
    importarJava(r.java);
  }
  $('#ajuda-versao').textContent = 'Agenda do Davi ' + r.versao;
  ligarEventos();
  mostrar('hoje');
  await api.criarVersao(dados.config.versoesMax);
  sincronizar();
  setInterval(aCadaMeioMinuto, 30000);
  setInterval(sincronizar, 5 * 60000);
  setTimeout(resumoDoDia, 2500);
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
const temPendencias = () => Object.keys(dados.alteradas).length + Object.keys(dados.excluidas).length > 0;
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
  renderHoje(h); renderSemana(h); renderTarefas(h); renderRotina(h); renderDinheiro();
  const pend = L.F.hoje(dados.tarefas, h).filter((t) => !t.feita).length;
  const rot = L.F.rotinaDoDia(dados.tarefas, h);
  const rotFeita = rot.filter((t) => L.feitaEm(t, h)).length;
  const falta = pend + rot.length - rotFeita;
  $('#b-hoje').textContent = falta ? falta : '';
  $('#b-tarefas').textContent = L.F.faltam(dados.tarefas, h).length || '';
  $('#b-rotina').textContent = rot.length ? rotFeita + '/' + rot.length : '';
  api.dicaBandeja('Agenda do Davi: ' + falta + (falta === 1 ? ' coisa' : ' coisas') + ' para hoje');
  const areas = [...new Set(['Emprego', 'Projeto', 'Conteúdo', 'Estudo', 'Conta', 'Pessoal', 'Geral'].concat(dados.tarefas.map((t) => t.tipo)))];
  $('#areas').innerHTML = areas.map((a) => '<option value="' + esc(a) + '">').join('');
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
    + '<div class="rola">'
    + secao('ATRASADAS', 'vermelho', atrasadas, h, 'normal')
    + secao('HOJE', '', doDia, h, 'normal')
    + secao('ROTINA DE HOJE', 'verde', rotFalta, h, 'normal')
    + secao('FEITO HOJE', 'apagado', feitas.concat(rotFeita), h, 'normal')
    + (total ? '' : '<div class="vazio">Seu dia está livre. Escreva acima o que vai fazer, por exemplo: estudar CLP 20h</div>')
    + '</div>';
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
  $('#v-rotina').innerHTML = '<div class="topo"><div><h1>Rotina</h1><p class="sub">Coisas do dia a dia que se repetem. Marque o que fez; os quadradinhos mostram os últimos 7 dias e dá para clicar neles.</p></div></div>'
    + '<div class="rola">' + (linhas || '<div class="vazio">Ainda não tem rotina. Escreva acima, por exemplo: beber água todo dia 10h, ou academia seg qua sex 7h.</div>') + '</div>';
}

function renderDinheiro() {
  $('#v-dinheiro').innerHTML = '<div class="dinheiro"><div class="topo"><div><h1>Dinheiro</h1><p class="sub">Vem na próxima versão: entradas, saídas e o saldo do mês, verde quando sobra e vermelho quando falta.</p></div></div>'
    + '<div class="cards3"><div>Entradas<strong>[R$ valor]</strong></div><div>Saídas<strong>[R$ valor]</strong></div><div class="saldo">Saldo<strong>[no verde]</strong></div></div></div>';
}

function mostrar(v) {
  visao = v;
  document.querySelectorAll('.visao').forEach((s) => s.classList.toggle('ativa', s.id === 'v-' + v));
  document.querySelectorAll('.nav').forEach((b) => b.classList.toggle('ativo', b.dataset.visao === v));
  $('#rapido').style.display = v === 'dinheiro' ? 'none' : '';
  $('#campo').placeholder = v === 'rotina' ? 'Nova rotina… ex.: beber água todo dia 10h, academia seg qua sex 7h'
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
function previa() {
  if (!$('#campo').value.trim()) { $('#previa').innerHTML = '&nbsp;'; return; }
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
  let resultado = null;
  if (r.ok) {
    resultado = L.mesclar(r.tarefas.map(L.daPlanilha).filter(Boolean), copia, new Set(Object.keys(alt)), new Set(Object.keys(exc)));
    if (Object.keys(alt).length || Object.keys(exc).length) {
      r = await api.planilha(Object.assign({}, pedido, { tarefas: resultado.map(L.paraPlanilha) }));
      resultado = r.ok ? L.mesclar(r.tarefas.map(L.daPlanilha).filter(Boolean), resultado, new Set(), new Set()) : null;
    }
  }
  sincronizando = false;
  if (resultado) {
    for (const [id, g] of Object.entries(alt)) if (dados.alteradas[id] === g) delete dados.alteradas[id];
    for (const [id, g] of Object.entries(exc)) if (dados.excluidas[id] === g) delete dados.excluidas[id];
    dados.tarefas = L.mesclar(resultado, dados.tarefas, new Set(Object.keys(dados.alteradas)), new Set(Object.keys(dados.excluidas)));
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
$('#form-planilha').addEventListener('submit', async (e) => {
  if (!e.submitter || e.submitter.value !== 'ok') return;
  e.preventDefault();
  const f = e.target, link = f.link.value.trim(), chave = f.chave.value.trim();
  if (!link && !chave) {
    dados.config.planilhaLink = ''; dados.config.planilhaChave = '';
    await api.salvar(dados); statusPlanilha('Planilha não ligada', ''); $('#dlg-planilha').close(); return;
  }
  $('#planilha-erro').textContent = 'Testando…';
  const r = await api.planilha({ link, chave });
  if (!r.ok) { $('#planilha-erro').textContent = 'Não deu certo: ' + r.erro; return; }
  dados.config.planilhaLink = link; dados.config.planilhaChave = chave;
  await api.salvar(dados);
  $('#dlg-planilha').close();
  avisar('Planilha ligada: ' + r.tarefas.length + ' tarefas lá.');
  sincronizar();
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
  if (h !== diaVisto) { semanaVista = L.segunda(h); render(); }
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

// ------------------------------------------------------------ eventos
function ligarEventos() {
  document.querySelectorAll('.nav').forEach((b) => b.addEventListener('click', () => mostrar(b.dataset.visao)));
  const campo = $('#campo');
  campo.addEventListener('input', previa);
  campo.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { campo.value = ''; previa(); }
    if (e.key === 'Enter' && campo.value.trim()) {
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
    const r = e.currentTarget.getBoundingClientRect(); // ler antes do await: depois dele o botão some do evento
    const ligado = await api.iniciarComWindows();
    $('#menu-config [data-cfg="windows"]').classList.toggle('marcado', ligado);
    abrirMenu($('#menu-config'), r.left, r.top - 250);
  });
  $('#menu-config').addEventListener('click', async (e) => {
    const a = e.target.dataset.cfg; if (!a) return;
    fecharMenus();
    if (a === 'planilha') ligarPlanilha();
    if (a === 'windows') {
      const agora = !(await api.iniciarComWindows());
      await api.iniciarComWindows(agora);
      avisar(agora ? 'Pronto: quando o PC ligar, a agenda abre perto do relógio e mostra o aviso do dia.' : 'A agenda não vai mais abrir quando o Windows ligar.');
    }
    if (a === 'testar') resumoDoDia();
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
        case 'sem-ant': semanaVista = L.somar(semanaVista, -7); render(); break;
        case 'sem-prox': semanaVista = L.somar(semanaVista, 7); render(); break;
        case 'sem-esta': semanaVista = L.segunda(L.hoje()); render(); break;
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
    if (e.key === 'n' || e.key === 'N') { e.preventDefault(); if (visao === 'dinheiro') mostrar('hoje'); $('#campo').focus(); }
    if ((e.key === 'z' || e.key === 'Z') && document.activeElement !== $('#campo') && !document.querySelector('dialog[open]')) { e.preventDefault(); desfazer(); }
    const n = ['1', '2', '3', '4', '5'].indexOf(e.key);
    if (n >= 0) { e.preventDefault(); mostrar(['hoje', 'semana', 'tarefas', 'rotina', 'dinheiro'][n]); }
  });
  api.aoEvento('nova-tarefa', () => { mostrar('hoje'); $('#campo').focus(); });
  api.aoEvento('janela-focada', () => { if (L.hoje() !== diaVisto) render(); if (Date.now() - ultimaSync > 60000) sincronizar(); });
  api.aoEvento('vai-sair', () => { sairComCuidado(); });
}
async function sairComCuidado() {
  await api.salvar(dados);
  await api.criarVersao(dados.config.versoesMax);
  if (planilhaLigada() && temPendencias() && !sincronizando) await Promise.race([sincronizar(), new Promise((r) => setTimeout(r, 1200))]);
}
