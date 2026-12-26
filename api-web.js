// Agenda do Davi (celular): faz no navegador o papel que o Electron faz no PC.
// Guarda tudo no próprio celular e fala direto com o script da planilha.
'use strict';
(function () {
  const VERSAO = '1.7.0';
  const CHAVE_DADOS = 'agenda-dados';
  const CHAVE_VERSOES = 'agenda-versoes';
  const pronto = () => new Promise((r) => (document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', r, { once: true }) : r()));
  const ouvintes = { 'nova-tarefa': [], 'vai-sair': [], 'janela-focada': [] };
  const disparar = (nome) => ouvintes[nome].forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });

  function linkValido(link) {
    if (/^https:\/\/script\.google(usercontent)?\.com\//.test(link)) return true;
    // só para testar no próprio computador
    return /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && /^http:\/\/(localhost|127\.0\.0\.1):\d+\//.test(link);
  }

  async function avisar(titulo, texto) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return false;
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) { await reg.showNotification(titulo, { body: texto, icon: 'icone-192.png', badge: 'icone-192.png', tag: titulo.slice(0, 40) }); return true; }
      new Notification(titulo, { body: texto, icon: 'icone-192.png' });
      return true;
    } catch (e) { return false; }
  }

  window.agenda = {
    versao: VERSAO,
    carregar: async () => {
      await pronto();
      let dados = null;
      try { dados = JSON.parse(localStorage.getItem(CHAVE_DADOS) || 'null'); } catch (e) { dados = null; }
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      return { dados, java: null, naBandeja: false, versao: VERSAO + ' (celular)' };
    },
    salvar: async (dados) => { localStorage.setItem(CHAVE_DADOS, JSON.stringify(dados)); return true; },
    criarVersao: async (max) => {
      // guarda as últimas cópias no celular, como as versões do PC
      const atual = localStorage.getItem(CHAVE_DADOS); if (!atual) return true;
      let lista = [];
      try { lista = JSON.parse(localStorage.getItem(CHAVE_VERSOES) || '[]'); } catch (e) { lista = []; }
      lista.unshift({ quando: new Date().toISOString(), dados: atual });
      try { localStorage.setItem(CHAVE_VERSOES, JSON.stringify(lista.slice(0, Math.min(max || 5, 5)))); } catch (e) { /* sem espaço: tudo bem */ }
      return true;
    },
    // no celular não tem pasta: baixa uma cópia dos dados
    abrirPasta: async () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([localStorage.getItem(CHAVE_DADOS) || '{}'], { type: 'application/json' }));
      a.download = 'agenda-copia.json'; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      return true;
    },
    // coisas que só existem no PC
    cobrar: async () => false,
    fecharPainel: async () => false,
    ocioso: async () => 0,
    celular: async () => ({ ligado: false, enderecos: [] }),
    planilha: async ({ link, chave, envio }) => {
      if (!linkValido(link)) return { ok: false, erro: 'o link precisa ser o do script do Google (começa com https://script.google.com/)' };
      try {
        let r;
        if (envio) {
          r = await fetch(link, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ chave }, envio)), redirect: 'follow', cache: 'no-store', signal: AbortSignal.timeout(60000) });
        } else {
          r = await fetch(link + (link.includes('?') ? '&' : '?') + 'chave=' + encodeURIComponent(chave) + '&_=' + Date.now(), { redirect: 'follow', cache: 'no-store', signal: AbortSignal.timeout(40000) });
        }
        const texto = (await r.text()).trim();
        if (!texto.startsWith('{')) return { ok: false, erro: 'a planilha não respondeu como esperado. Confira se o script foi implantado como App da Web com acesso "Qualquer pessoa".' };
        const j = JSON.parse(texto);
        if (!j.ok) return { ok: false, erro: 'planilha: ' + (j.erro || 'recusou o pedido') };
        return { ok: true, tarefas: j.tarefas || [], versao: j.versao || 1, habitos: Array.isArray(j.habitos) ? j.habitos : [] };
      } catch (err) {
        if (navigator.onLine === false) return { ok: false, semInternet: true, erro: 'sem internet' };
        return { ok: false, semInternet: true, erro: 'sem conexão com a planilha' };
      }
    },
    avisar: (titulo, texto) => avisar(titulo, texto),
    dicaBandeja: async (texto) => {
      // número no ícone do app (quando o Android permite)
      const m = String(texto).match(/(\d+)/); const n = m ? Number(m[1]) : 0;
      try { if (navigator.setAppBadge) { if (n) await navigator.setAppBadge(n); else await navigator.clearAppBadge(); } } catch (e) { /* sem suporte */ }
      return true;
    },
    iniciarComWindows: async () => false,
    sair: async () => true,
    aoEvento: (nome, fn) => { if (ouvintes[nome]) ouvintes[nome].push(fn); }
  };

  document.addEventListener('visibilitychange', () => disparar(document.visibilityState === 'visible' ? 'janela-focada' : 'vai-sair'));
  window.addEventListener('pagehide', () => disparar('vai-sair'));
  window.agendaDisparar = disparar;
})();
