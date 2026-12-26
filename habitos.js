// Dia a dia (creatina, louça, jejum...): só conta, nunca cobra nem fica atrasado. E as contas do relatório, uma para cada coisa.
(function (raiz) {
  'use strict';
  const L = typeof module !== 'undefined' ? require('./logica.js') : raiz.Logica;

  // Cada dia guarda 'sim' ou 'nao' (ou o número, no peso); sem nada = não marcou. "rotulos" troca o texto dos botões.
  // tipo = como aparece no relatório: 'calendario' (com constância), 'pizza' ou 'peso' (pontos ligados por linha).
  const CORES = ['#9B6BF2', '#4C8DF6', '#E0702E', '#C98500', '#D55181', '#1F9E8F'];
  const CONHECIDOS = {
    'Tomar creatina': { cor: '#9B6BF2', tipo: 'calendario' },
    'Lavar a louça': { cor: '#D55181', tipo: 'calendario' },
    Jejum: { cor: '#C98500', tipo: 'calendario' },
    'Água': { cor: '#4C8DF6', tipo: 'pizza' },
    Peso: { cor: '#E0702E', tipo: 'peso' }
  };
  function criar(nome, campos) {
    return Object.assign({ id: 'h' + Math.random().toString(16).slice(2, 10), nome, rotulos: ['Sim', 'Não'], tipo: 'calendario', cor: CORES[0],
      desde: L.hoje(), oculto: false, dias: {} }, CONHECIDOS[nome], campos || {});
  }
  function padrao() {
    return { v: 3, lembrouEm: '', relatorioVisto: '', lista: [criar('Tomar creatina'), criar('Lavar a louça'), criar('Jejum'),
      criar('Água', { rotulos: ['Bebi muita', 'Bebi pouca'] }), criar('Peso')] };
  }
  /** Cor menos usada, para um item novo não repetir a de outro. */
  function corLivre(hs) {
    const usos = (c) => visiveis(hs).filter((x) => x.cor === c).length;
    return CORES.slice().sort((a, b) => usos(a) - usos(b))[0];
  }
  /** Dados da versão anterior: põe cor e tipo no que não tem e acrescenta o peso. Devolve true se mudou. */
  function atualizar(hs) {
    let mudou = false;
    for (const x of hs.lista) {
      if (x.cor && x.tipo) continue;
      const k = CONHECIDOS[x.nome] || {};
      x.tipo = x.tipo || k.tipo || 'calendario'; x.cor = x.cor || k.cor || corLivre(hs); mudou = true;
    }
    if (!hs.v) { hs.v = 2; mudou = true; if (!hs.lista.some((x) => x.tipo === 'peso')) hs.lista.push(criar('Peso')); }
    // creatina, louça e jejum são fixos: aparecem em todos os dias da Semana
    if (hs.v < 3) {
      hs.v = 3; mudou = true;
      for (const nome of ['Tomar creatina', 'Lavar a louça', 'Jejum']) {
        const x = hs.lista.find((y) => chave(y.nome) === chave(nome));
        if (!x) hs.lista.push(criar(nome)); else x.oculto = false;
      }
    }
    return mudou;
  }

  // ------------------------------------------------------------ dia a dia pela planilha: vai tudo numa linha só, nas Notas
  const LINHA = 'diaadia';
  const chave = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').trim();
  /** Anota o que mudou neste aparelho e ainda não foi. dia = '*' quando mudou o item (criou, tirou). */
  function anotar(hs, x, dia) { if (!hs.mud) hs.mud = {}; hs.mud[chave(x.nome) + '|' + dia] = (hs.ger = (hs.ger || 0) + 1); }
  const corte = () => L.somar(L.hoje(), -800); // a célula da planilha tem limite de tamanho
  function paraTexto(hs) {
    const c = corte();
    return JSON.stringify({ v: 1, l: hs.lista.slice().sort((a, b) => (chave(a.nome) < chave(b.nome) ? -1 : 1)).map((x) => [x.nome, x.tipo, x.cor, x.desde, x.oculto ? 1 : 0, x.rotulos,
      Object.keys(x.dias || {}).filter((d) => d >= c).sort().map((d) => d.slice(2).replace(/-/g, '') + (x.dias[d] === 'sim' ? 's' : x.dias[d] === 'nao' ? 'n' : x.dias[d])).join(' ')]) });
  }
  function deTexto(texto) {
    try {
      const j = JSON.parse(texto);
      if (!Array.isArray(j.l)) return null;
      return j.l.filter((a) => Array.isArray(a) && chave(a[0])).map((a) => {
        const dias = {};
        for (const p of String(a[6] || '').split(' ')) {
          const m = p.match(/^(\d\d)(\d\d)(\d\d)(s|n|\d+(\.\d+)?)$/); if (!m) continue;
          dias['20' + m[1] + '-' + m[2] + '-' + m[3]] = m[4] === 's' ? 'sim' : m[4] === 'n' ? 'nao' : Number(m[4]);
        }
        return { nome: String(a[0]), tipo: ['calendario', 'pizza', 'peso'].includes(a[1]) ? a[1] : 'calendario', cor: /^#[0-9a-f]{6}$/i.test(a[2]) ? a[2] : CORES[0],
          desde: /^\d{4}-\d{2}-\d{2}$/.test(a[3]) ? a[3] : L.hoje(), oculto: !!a[4],
          rotulos: Array.isArray(a[5]) && a[5].length === 2 ? a[5].map(String) : ['Sim', 'Não'], dias };
      });
    } catch (e) { return null; }
  }
  /** Junta o que veio da planilha: o que mudou aqui e ainda não foi vence; o resto vem de lá. */
  function juntar(hs, texto) {
    const deLa = deTexto(texto);
    if (!deLa) return hs;
    const primeira = !hs.ligado, mud = hs.mud || {}, c = corte();
    for (const r of deLa) {
      const k = chave(r.nome), x = hs.lista.find((y) => chave(y.nome) === k);
      if (!x) { hs.lista.push(criar(r.nome, r)); continue; }
      const dias = {}, daqui = x.dias || {};
      for (const d of Object.keys(r.dias)) if (!mud[k + '|' + d]) dias[d] = r.dias[d];
      for (const d of Object.keys(daqui)) if (primeira || d < c || mud[k + '|' + d]) dias[d] = daqui[d];
      x.dias = dias;
      if (!mud[k + '|*']) Object.assign(x, { tipo: r.tipo, cor: r.cor, rotulos: r.rotulos, oculto: r.oculto, desde: primeira && x.desde < r.desde ? x.desde : r.desde });
    }
    return hs;
  }
  const visiveis = (hs) => ((hs && hs.lista) || []).filter((x) => !x.oculto);
  const valor = (x, dia) => (x.dias && x.dias[dia]) || '';
  function marcar(x, dia, v) {
    if (!x || !/^\d{4}-\d{2}-\d{2}$/.test(dia) || dia > L.hoje() || dia < x.desde) return false;
    if (!x.dias) x.dias = {};
    if (x.tipo === 'peso') {
      const t = String(v == null ? '' : v).trim(), n = Math.round(Number(t.replace(',', '.')) * 10) / 10;
      if (!t) delete x.dias[dia]; else if (n >= 20 && n <= 400) x.dias[dia] = n; else return false;
      return true;
    }
    if (v === 'sim' || v === 'nao') x.dias[dia] = v; else delete x.dias[dia];
    return true;
  }
  function diasSim(x, ini, fim) {
    let n = 0;
    for (let d = ini; d <= fim; d = L.somar(d, 1)) if (valor(x, d) === 'sim') n++;
    return n;
  }
  /** Dias que já contam no período: de quando começou até ontem, e hoje só depois de marcado. */
  function diasValendo(x, ini, fim, h) {
    let n = 0;
    for (let d = ini; d <= fim && d <= h; d = L.somar(d, 1)) if (d >= x.desde && (d < h || valor(x, d))) n++;
    return n;
  }
  /** Dias seguidos até agora (hoje sem marcar não quebra) e o recorde. */
  function constancia(x, h) {
    let agora = 0, recorde = 0, n = 0;
    for (let d = valor(x, h) ? h : L.somar(h, -1); d >= x.desde && valor(x, d) === 'sim'; d = L.somar(d, -1)) agora++;
    for (let d = x.desde; d <= h; d = L.somar(d, 1)) { n = valor(x, d) === 'sim' ? n + 1 : 0; recorde = Math.max(recorde, n); }
    return { agora, recorde };
  }
  /** Média de dias "sim" em cada "tamanho" dias (7 = por semana, 30 = por mês). Só depois de 7 dias, senão engana. */
  function media(x, ini, fim, h, tamanho) {
    const vale = diasValendo(x, ini, fim, h);
    return vale < 7 ? null : tamanho * diasSim(x, ini, fim) / vale;
  }
  /** Tarefas de um dia só: aqui o que ainda falta hoje já aparece no total. */
  function tarefasDoDia(tarefas, dia) {
    const ts = tarefas.filter((t) => t.tipo !== 'Data festiva' && !L.rotina(t) && (t.data ? t.data === dia : t.feita && t.concluida && L.iso(new Date(t.concluida)) === dia));
    return { feitas: ts.filter((t) => t.feita).length, total: ts.length };
  }
  /** "Tanto de 10". 10 só para quem fez tudo, 0 só para quem não fez nada. */
  function deDez(feito, total) {
    if (!total) return null;
    const n = Math.round(10 * feito / total);
    return n === 10 && feito < total ? 9 : n === 0 && feito > 0 ? 1 : n;
  }
  /** Pesos anotados no período, em ordem de data. */
  const pesos = (x, ini, fim) => Object.keys(x.dias || {}).filter((d) => d >= ini && d <= fim).sort().map((d) => ({ d, v: x.dias[d] }));
  /** Tarefas do período: feitas e as que passaram do dia sem fazer. O que é de hoje em diante ainda não conta. */
  function tarefasDe(tarefas, ini, fim, h) {
    const feitas = [], faltou = [];
    for (const t of tarefas) {
      if (t.tipo === 'Data festiva' || L.rotina(t)) continue;
      const ref = t.data || (t.feita && t.concluida ? L.iso(new Date(t.concluida)) : '');
      if (!ref || ref < ini || ref > fim) continue;
      if (t.feita) feitas.push(t); else if (ref < h) faltou.push(t);
    }
    return { feitas, faltou, total: feitas.length + faltou.length };
  }
  /** Rotina cobrada (academia seg qua sex...): quantas vezes fez das que eram dia. */
  function rotinaDe(t, ini, fim, h) {
    const comeco = t.criada ? L.iso(new Date(t.criada)) : '';
    let feito = 0, total = 0;
    for (let d = ini; d <= fim && d <= h; d = L.somar(d, 1)) {
      if (d < comeco || !L.ocorreEm(t, d)) continue;
      if (L.feitaEm(t, d)) { feito++; total++; } else if (d < h) total++;
    }
    return { feito, total };
  }
  /** Semana (segunda a domingo) ou mês que contém o dia. */
  function periodo(modo, dia) {
    if (modo !== 'mes') { const ini = L.segunda(dia); return { ini, fim: L.somar(ini, 6) }; }
    const ini = dia.slice(0, 8) + '01';
    return { ini, fim: L.somar(L.somar(ini, 31).slice(0, 8) + '01', -1) };
  }
  function andar(modo, ini, n) {
    if (modo !== 'mes') return L.somar(ini, 7 * n);
    const d = L.deIso(ini.slice(0, 8) + '01'); d.setMonth(d.getMonth() + n); return L.iso(d);
  }

  const H = { LINHA, anotar, paraTexto, juntar, criar, padrao, corLivre, atualizar, constancia, media, tarefasDoDia, deDez, pesos, visiveis, valor, marcar, diasSim, diasValendo, tarefasDe, rotinaDe, periodo, andar };
  if (typeof module !== 'undefined') module.exports = H; else raiz.Habitos = H;
})(this);
