// Agenda do Davi (celular): ajustes de toque, avisos e atualização automática. Usa as mesmas funções da tela do PC (app.js).
'use strict';
(function () {
  const $ = (s) => document.querySelector(s);

  // barra de cima: logo, situação da planilha, sincronizar e menu
  const topo = document.createElement('header');
  topo.id = 'topo-celular';
  topo.append($('.logo'), $('#sync'), $('#bt-sync'), $('#bt-config'));
  $('#app').prepend(topo);
  $('#bt-sync').textContent = '↻';
  $('#bt-sync').setAttribute('aria-label', 'Sincronizar agora');
  $('#bt-config').textContent = '⋮';
  $('#bt-config').setAttribute('aria-label', 'Menu');
  document.querySelectorAll('#lateral .nav').forEach((b) => b.removeAttribute('title'));

  // toque no cartão abre as opções (marcar, editar, passar para amanhã, excluir)
  document.addEventListener('click', (e) => {
    const c = e.target.closest('.cartao');
    if (!c || e.target.closest('button')) return;
    const x = e.clientX, y = e.clientY;
    setTimeout(() => menuDoCartao(c.dataset.id, c.dataset.dia, x, y), 0);
  });

  // trocar de tela começa do alto; a Semana abre no dia de hoje
  document.querySelectorAll('#lateral .nav').forEach((b) => b.addEventListener('click', () => {
    window.scrollTo(0, 0);
    const d = b.dataset.visao === 'semana' && $('#v-semana .dia.hoje');
    if (d) window.scrollTo(0, d.getBoundingClientRect().top - topo.offsetHeight - 8);
  }));

  // aviso do dia: no celular só uma vez por dia, não toda vez que abre
  const resumoOriginal = resumoDoDia;
  resumoDoDia = async function () {
    const h = window.Logica.hoje();
    if (localStorage.getItem('agenda-resumo') === h) return;
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    localStorage.setItem('agenda-resumo', h);
    return resumoOriginal();
  };

  // itens do menu que só existem no celular
  let pedidoInstalar = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); pedidoInstalar = e; $('#menu-config [data-cfg="instalar"]').hidden = false; });
  window.addEventListener('appinstalled', () => { pedidoInstalar = null; $('#menu-config [data-cfg="instalar"]').hidden = true; });
  $('#menu-config').addEventListener('click', async (e) => {
    const a = e.target.dataset.cfg;
    if (a === 'avisos') {
      if (!('Notification' in window)) { avisar('Este navegador não mostra avisos.'); return; }
      const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      if (p !== 'granted') { avisar('Os avisos estão bloqueados. Libere nas configurações do Android, em Apps > Agenda do Davi > Notificações.'); return; }
      localStorage.setItem('agenda-resumo', window.Logica.hoje());
      await resumoOriginal();
      avisar('Avisos ligados: mostram o resumo do dia e lembram 10 min antes, com a agenda aberta.');
    }
    if (a === 'atualizar') procurarAtualizacao(true);
    if (a === 'instalar' && pedidoInstalar) { pedidoInstalar.prompt(); pedidoInstalar = null; }
  });

  // leu o QR code do PC: liga este celular na mesma planilha, sempre perguntando antes
  async function ligarPeloQr() {
    const m = location.hash.match(/^#ligar=([^&]+)&([^&]+)$/); if (!m) return;
    history.replaceState(null, '', location.pathname); // a chave não fica no endereço
    let link, chave; try { link = decodeURIComponent(m[1]); chave = decodeURIComponent(m[2]); } catch (e) { return; }
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(link)) { avisar('Esse código não é da agenda.'); return; }
    if (!confirm('Ligar este celular à agenda do PC? Só confirme se você acabou de ler o código na tela do seu PC.')) return;
    avisar('Ligando ao PC…');
    const r = await window.agenda.planilha({ link, chave });
    if (!r.ok) { avisar('Não deu certo: ' + r.erro); return; }
    if (dados.config.planilhaLink !== link) dados.habitos.ligado = false;
    dados.config.planilhaLink = link; dados.config.planilhaChave = chave;
    await window.agenda.salvar(dados);
    await sincronizar();
    render(); avisar('Pronto: celular e PC ligados.');
  }
  setTimeout(ligarPeloQr, 600);
  window.addEventListener('hashchange', ligarPeloQr);

  // atalho "Nova tarefa" do ícone
  if (new URLSearchParams(location.search).get('nova')) setTimeout(() => window.agendaDisparar('nova-tarefa'), 400);

  // ------------------------------------------------------------ atualização automática
  let registro = null;
  let trocando = false;
  const ocupado = () => !!document.querySelector('dialog[open]') || !!$('#campo').value.trim();
  function recarregar() {
    if (trocando) return;
    if (ocupado() && document.visibilityState === 'visible') { setTimeout(recarregar, 5000); return; }
    trocando = true;
    sessionStorage.setItem('agenda-atualizou', '1');
    Promise.resolve(typeof sairComCuidado === 'function' ? sairComCuidado() : null).finally(() => location.reload());
  }
  async function procurarAtualizacao(mostrarResultado) {
    if (!registro) { if (mostrarResultado) avisar('Atualização automática não disponível neste navegador.'); return; }
    try { await registro.update(); } catch (e) { if (mostrarResultado) avisar('Sem internet para procurar atualização.'); return; }
    if (mostrarResultado && !registro.installing && !registro.waiting) avisar('Você já está na versão mais nova (' + window.agenda.versao + ').');
  }
  if ('serviceWorker' in navigator) {
    let controle = navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (controle) recarregar(); controle = navigator.serviceWorker.controller; });
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => { registro = r; }).catch(() => {});
    });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') procurarAtualizacao(false); });
    setInterval(() => procurarAtualizacao(false), 30 * 60000);
  }
  if (sessionStorage.getItem('agenda-atualizou')) {
    sessionStorage.removeItem('agenda-atualizou');
    setTimeout(() => avisar('Agenda atualizada para a versão ' + window.agenda.versao + '.'), 1500);
  }
})();
