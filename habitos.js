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
    return { v: 2, lembrouEm: '', relatorioVisto: '', lista: [criar('Tomar creatina'), criar('Lavar a louça'), criar('Jejum'),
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
    return mudou;
  }
  const visiveis = (hs) => ((hs && hs.lista) || []).filter((x) => !x.oculto);
  const valor = (x, dia) => (x.dias && x.dias[dia]) || '';
  function marcar(x, dia, v) {
    if (!x || !/^\d{4}-\d{2}-\d{2}$/.test(dia) || dia > L.hoje() || dia < x.desde) return false;
    if (!x.dias) x.dias = {};
    const guardar = () => { (x.quando = x.quando || {})[dia] = Date.now(); return true; };
    if (x.tipo === 'peso') {
      const t = String(v == null ? '' : v).trim(), n = Math.round(Number(t.replace(',', '.')) * 10) / 10;
      if (!t) delete x.dias[dia]; else if (n >= 20 && n <= 400) x.dias[dia] = n; else return false;
      return guardar();
    }
    if (v === 'sim' || v === 'nao') x.dias[dia] = v; else delete x.dias[dia];
    return guardar();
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

  // ------------------------------------------------------------ passar entre PC e celular
  // Cada linha: { i: item, d: dia ('' = o próprio item), v: valor, q: quando mudou }. Vale a mudança mais nova.
  // O item é achado pelo nome, porque o id é diferente em cada aparelho.
  const chaveDe = (nome) => String(nome).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').trim();
  const DIA = /^\d{4}-\d{2}-\d{2}$/;
  const texto = (v) => String(v == null ? '' : v);
  const ficha = (x) => JSON.stringify({ nome: x.nome, rotulos: x.rotulos, tipo: x.tipo, cor: x.cor, desde: x.desde, oculto: !!x.oculto });
  function linhas(hs) {
    const s = [];
    for (const x of hs.lista) {
      const i = chaveDe(x.nome), q = x.quando || {};
      s.push({ i, d: '', v: ficha(x), q: x.mudou || 0 });
      for (const d of new Set([...Object.keys(x.dias || {}), ...Object.keys(q)])) s.push({ i, d, v: texto((x.dias || {})[d]), q: q[d] || 0 });
    }
    return s;
  }
  function lerFicha(v) {
    let f = null;
    try { f = JSON.parse(v); } catch (e) { return null; }
    if (!f || !f.nome || !DIA.test(f.desde) || !['calendario', 'pizza', 'peso'].includes(f.tipo) || !Array.isArray(f.rotulos) || f.rotulos.length !== 2) return null;
    return { nome: texto(f.nome), rotulos: f.rotulos.map(texto), tipo: f.tipo, cor: /^#[0-9a-f]{6}$/i.test(f.cor) ? f.cor : CORES[0], desde: f.desde, oculto: !!f.oculto };
  }
  /** Traz para cá o que está mais novo do outro lado. Devolve true se mudou algo. */
  function juntar(hs, remotas) {
    let mudou = false;
    const de = new Map(hs.lista.map((x) => [chaveDe(x.nome), x]));
    for (const r of remotas) {
      if (r.d) continue;
      const f = lerFicha(r.v), q = Number(r.q) || 0;
      if (!f || chaveDe(f.nome) !== r.i) continue;
      const x = de.get(r.i);
      if (!x) { const n = criar(f.nome, Object.assign(f, { mudou: q })); hs.lista.push(n); de.set(r.i, n); mudou = true; continue; }
      if (q < (x.mudou || 0)) continue;
      if (q === (x.mudou || 0) && x.desde < f.desde) f.desde = x.desde; // ninguém mexeu: vale quem começou antes
      if (ficha(x) !== ficha(f)) mudou = true;
      Object.assign(x, f, { mudou: q });
    }
    for (const r of remotas) {
      const x = r.d && DIA.test(r.d) && de.get(r.i), q = Number(r.q) || 0;
      if (!x) continue;
      if (!x.dias) x.dias = {};
      if (!x.quando) x.quando = {};
      const aqui = texto(x.dias[r.d]), la = texto(r.v), qa = x.quando[r.d] || 0;
      if (q < qa || (q === qa && !la)) continue;
      if (q) x.quando[r.d] = q;
      if (aqui === la) continue;
      if (!la) delete x.dias[r.d];
      else if (x.tipo === 'peso') { if (!(Number(la) >= 20 && Number(la) <= 400)) continue; x.dias[r.d] = Number(la); }
      else if (la === 'sim' || la === 'nao') x.dias[r.d] = la;
      else continue;
      mudou = true;
    }
    return mudou;
  }
  /** O que está aqui e ainda não está lá (ou lá está mais velho). Chamar depois de juntar. */
  function faltaMandar(hs, remotas) {
    const la = new Map(remotas.map((r) => [r.i + '|' + r.d, r]));
    return linhas(hs).filter((r) => {
      const o = la.get(r.i + '|' + r.d);
      if (!o) return !!(r.v || r.q);
      return r.q > (Number(o.q) || 0) || (r.q === (Number(o.q) || 0) && r.v !== o.v);
    });
  }

  const H = { juntar, faltaMandar, criar, padrao, corLivre, atualizar, constancia, media, tarefasDoDia, deDez, pesos, visiveis, valor, marcar, diasSim, diasValendo, tarefasDe, rotinaDe, periodo, andar };
  if (typeof module !== 'undefined') module.exports = H; else raiz.Habitos = H;
})(this);
