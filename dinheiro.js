// Contas do dinheiro (sem tela): ler o CSV do Nubank, separar por categoria, achar o que é fixo e prever o fim do mês.
(function (raiz) {
  'use strict';
  const simples = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

  function numero(v) {
    v = String(v == null ? '' : v).trim().replace(/\s|R\$/g, '');
    if (/,\d{1,2}$/.test(v)) v = v.replace(/\./g, '').replace(',', '.');
    return Number(v);
  }
  function dataIso(v) {
    v = String(v || '').trim();
    let m = v.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    if (m) return m[3] + '-' + m[2] + '-' + m[1];
    m = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? m[0] : '';
  }
  function hash(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return (h >>> 0).toString(16); }
  const mesDe = (data) => data.slice(0, 7);
  function somarMes(mes, n) { const d = new Date(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)) - 1 + n, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
  const diasNoMes = (mes) => new Date(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0).getDate();

  /** Conta Nubank: Data,Valor,Identificador,Descrição (saída negativa). Cartão Nubank: date,title,amount (compra positiva). */
  function importarCsv(texto, lerCsv) {
    const linhas = lerCsv(texto);
    if (linhas.length < 2) return { origem: null, lista: [] };
    const cab = linhas[0].map((c) => simples(c).trim());
    const col = (n) => cab.indexOf(n);
    const lista = [];
    if (col('descricao') >= 0 && col('valor') >= 0 && col('data') >= 0) {
      for (const l of linhas.slice(1)) {
        const data = dataIso(l[col('data')]), valor = numero(l[col('valor')]);
        if (!data || !isFinite(valor) || !valor) continue;
        const descricao = String(l[col('descricao')] || '').trim();
        const ident = col('identificador') >= 0 ? String(l[col('identificador')] || '').trim() : '';
        lista.push({ id: 'c' + (ident || hash(data + descricao + valor)), data, valor, descricao, origem: 'conta' });
      }
      return { origem: 'conta', lista };
    }
    if (col('title') >= 0 && col('amount') >= 0 && col('date') >= 0) {
      const vistos = {};
      for (const l of linhas.slice(1)) {
        const data = dataIso(l[col('date')]), v = numero(l[col('amount')]);
        if (!data || !isFinite(v) || !v) continue;
        const descricao = String(l[col('title')] || '').trim();
        const base = 'k' + hash(data + descricao + v);
        vistos[base] = (vistos[base] || 0) + 1;
        lista.push({ id: base + '-' + vistos[base], data, valor: -v, descricao, origem: 'cartao' });
      }
      return { origem: 'cartao', lista };
    }
    return { origem: null, lista: [] };
  }

  const CATS = [
    ['Fatura do cartão', /pagamento de fatura|pagamento recebido|pagamento da fatura/],
    ['Investimento', /aplicacao|resgate|rdb|caixinha|invest|tesouro|cdb/],
    ['Dízimo/oferta', /igreja|dizimo|oferta|ministerio|paroquia|evangel/],
    ['Mercado', /mercado|supermerc|atacad|assai|carrefour|hortifruti|sacolao|acougue/],
    ['Comida fora', /ifood|restaurant|lanch|padaria|burger|pizza|acai|cafe|mcdonald|subway|habib|sorvet|delivery/],
    ['Transporte', /uber|\b99\b|99app|posto|combust|shell|ipiranga|petrobras|estaciona|onibus|metro|bilhete/],
    ['Assinaturas', /netflix|spotify|youtube|prime video|google|apple|disney|hbo|deezer|openai|chatgpt|anthropic|claude|xbox|playstation|steam/],
    ['Contas da casa', /energia|enel|cemig|copel|equatorial|sabesp|saneamento|agua|internet|claro|vivo|\btim\b|\boi\b|aluguel|condominio|\bgas\b/],
    ['Saúde', /farmac|drogaria|droga|raia|pague menos|clinica|hospital|dentista|laborat|academia/],
    ['Compras', /amazon|mercado ?livre|mercadolivre|shopee|magalu|aliexpress|shein|americanas|kabum|loja/],
    ['Pix/transferência', /transferencia|\bpix\b/]
  ];
  const CATEGORIAS = ['Entrada'].concat(CATS.map((c) => c[0])).concat(['Outros']);

  function chaveDesc(d) { return simples(d).replace(/\d+/g, ' ').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40); }
  function categorizar(l, regras) {
    const k = chaveDesc(l.descricao);
    if (regras && regras[k]) return regras[k];
    const s = simples(l.descricao);
    if (/pagamento recebido|pagamento de fatura/.test(s)) return 'Fatura do cartão';
    if (l.valor > 0 && /recebid|salario|deposito|reembolso|estorno|rendimento/.test(s)) return 'Entrada';
    for (const [c, re] of CATS) if (re.test(s)) return c;
    return l.valor > 0 ? 'Entrada' : 'Outros';
  }

  /** Se já tem o cartão importado, o pagamento da fatura na conta não conta de novo (senão a compra entra duas vezes). */
  function validos(todos, regras) {
    const temCartao = todos.some((l) => l.origem === 'cartao');
    return todos.map((l) => Object.assign({}, l, { cat: categorizar(l, regras) }))
      .filter((l) => !(l.cat === 'Fatura do cartão' && (temCartao || l.origem === 'cartao')));
  }

  function resumoMes(ls, mes) {
    const doMes = ls.filter((l) => mesDe(l.data) === mes);
    const r = { mes, qtd: doMes.length, entradas: 0, saidas: 0, porCat: {}, lista: doMes };
    for (const l of doMes) {
      if (l.valor > 0) r.entradas += l.valor;
      else { r.saidas += -l.valor; r.porCat[l.cat] = (r.porCat[l.cat] || 0) - l.valor; }
    }
    r.saldo = r.entradas - r.saidas;
    return r;
  }

  /** Fixo = aparece em pelo menos 2 dos 3 meses anteriores com valor parecido (até 30% de diferença). */
  function fixas(ls, mes) {
    const meses = [1, 2, 3].map((k) => somarMes(mes, -k));
    const grupos = new Map();
    for (const l of ls) {
      const m = mesDe(l.data);
      if (!meses.includes(m) && m !== mes) continue;
      const k = chaveDesc(l.descricao) + (l.valor > 0 ? '+' : '-');
      if (!grupos.has(k)) grupos.set(k, { k, descricao: l.descricao, cat: l.cat, porMes: {}, dias: [] });
      const g = grupos.get(k);
      g.porMes[m] = (g.porMes[m] || 0) + l.valor;
      if (m !== mes) g.dias.push(Number(l.data.slice(8, 10)));
    }
    const lista = [];
    for (const g of grupos.values()) {
      const vals = meses.filter((m) => g.porMes[m]).map((m) => g.porMes[m]);
      if (vals.length < 2) continue;
      const abs = vals.map(Math.abs), media = abs.reduce((a, b) => a + b, 0) / abs.length;
      if ((Math.max(...abs) - Math.min(...abs)) / media > 0.3) continue;
      const valor = vals.reduce((a, b) => a + b, 0) / vals.length;
      lista.push({ descricao: g.descricao, cat: g.cat, valor, dia: Math.round(g.dias.reduce((a, b) => a + b, 0) / g.dias.length), jaVeio: !!g.porMes[mes] });
    }
    return lista.sort((a, b) => a.dia - b.dia);
  }

  /** Quanto entra, quanto separar (dízimo, investir), o que é fixo e quanto sobra por dia para fechar no verde. */
  function plano(ls, mes, hojeIso, cfg) {
    const atual = resumoMes(ls, mes);
    const anteriores = [1, 2, 3].map((k) => resumoMes(ls, somarMes(mes, -k))).filter((r) => r.qtd > 0);
    const fx = fixas(ls, mes);
    const media = (lista, f) => (lista.length ? lista.reduce((a, r) => a + f(r), 0) / lista.length : 0);
    const entradaFixa = fx.filter((f) => f.valor > 0).reduce((a, f) => a + f.valor, 0);
    const entradaMedia = media(anteriores, (r) => r.entradas);
    const base = Math.max(entradaFixa, entradaMedia, atual.entradas);
    const especiais = ['Investimento', 'Dízimo/oferta'];
    const saidasFixas = fx.filter((f) => f.valor < 0 && !especiais.includes(f.cat));
    const saidaFixa = saidasFixas.reduce((a, f) => a - f.valor, 0);
    const metaDizimo = base * (cfg.dizimo || 0) / 100, metaInvestir = base * (cfg.investir || 0) / 100;
    const livre = base - metaDizimo - metaInvestir - saidaFixa;

    const dias = diasNoMes(mes);
    const ehAtual = hojeIso.slice(0, 7) === mes;
    const diaHoje = ehAtual ? Number(hojeIso.slice(8, 10)) : (mes < hojeIso.slice(0, 7) ? dias : 0);
    const restantes = Math.max(0, dias - diaHoje);
    const pagoDizimo = atual.porCat['Dízimo/oferta'] || 0, investido = atual.porCat['Investimento'] || 0;
    const fixasPagas = saidasFixas.filter((f) => f.jaVeio).reduce((a, f) => a - f.valor, 0);
    const fixasFaltam = saidasFixas.filter((f) => !f.jaVeio).reduce((a, f) => a - f.valor, 0);
    const entradasFaltam = fx.filter((f) => f.valor > 0 && !f.jaVeio).reduce((a, f) => a + f.valor, 0);
    const variavel = Math.max(0, atual.saidas - fixasPagas - pagoDizimo - investido);
    const variavelAnt = media(anteriores, (r) => {
      const fixoMes = saidasFixas.reduce((a, f) => a - f.valor, 0);
      return Math.max(0, r.saidas - fixoMes - (r.porCat['Dízimo/oferta'] || 0) - (r.porCat['Investimento'] || 0));
    });
    const ritmoAtual = diaHoje ? variavel / diaHoje : 0;
    const ritmoAnt = variavelAnt / 30;
    const ritmo = ritmoAtual && ritmoAnt ? (ritmoAtual + ritmoAnt) / 2 : (ritmoAtual || ritmoAnt);
    const entradasPrev = atual.entradas + entradasFaltam;
    const saidasPrev = atual.saidas + fixasFaltam + ritmo * restantes;
    const dizimoFalta = Math.max(0, metaDizimo - pagoDizimo), investirFalta = Math.max(0, metaInvestir - investido);
    const podeGastar = entradasPrev - atual.saidas - fixasFaltam - dizimoFalta - investirFalta;
    return {
      atual, anteriores: anteriores.length, fx, base, entradaFixa, entradaMedia, saidaFixa, metaDizimo, metaInvestir, livre,
      pagoDizimo, investido, dizimoFalta, investirFalta, variavel, ritmo, restantes, ehAtual,
      entradasPrev, saidasPrev, saldoPrev: entradasPrev - saidasPrev - dizimoFalta - investirFalta,
      podeGastar, porDia: restantes ? podeGastar / restantes : podeGastar
    };
  }

  // ------------------------------------------------------------ dinheiro pela planilha: um texto só, cortado em pedaços que cabem na célula
  const LINHA = /^dinheiro-\d+$/, PEDACO = 40000;
  function paraTexto(dd) {
    if (!dd || !((dd.lancamentos || []).length || dd.cfgEm || dd.limpo)) return '';
    const regras = {}; for (const k of Object.keys(dd.regras || {}).sort()) regras[k] = dd.regras[k];
    return JSON.stringify({ v: 1, limpo: dd.limpo || 0, cfgEm: dd.cfgEm || 0, dizimo: dd.dizimo, investir: dd.investir, regras,
      l: dd.lancamentos.slice().sort((a, b) => (a.id < b.id ? -1 : 1)).map((x) => [x.id, x.data, x.valor, x.descricao, x.origem, x.em || 0]) });
  }
  /** O # na frente impede a planilha de ler o pedaço como fórmula, número ou data. */
  function paraLinhas(texto) {
    const r = [];
    for (let i = 0; i < texto.length; i += PEDACO) r.push({ id: 'dinheiro-' + (r.length + 1), titulo: 'Dinheiro (não apagar)', area: 'Agenda', data: '', hora: '', situacao: 'Feito', concluida: '', notas: '#' + texto.slice(i, i + PEDACO), repete: '', feitosEm: '' });
    return r;
  }
  const deLinhas = (ls) => ls.slice().sort((a, b) => Number(a.id.slice(9)) - Number(b.id.slice(9))).map((l) => String(l.notas || '').slice(1)).join('');
  /** Junta os lançamentos dos dois aparelhos sem repetir. "Apagar tudo" vale para o que foi importado antes dele. */
  function juntar(dd, texto) {
    let r; try { r = JSON.parse(texto); } catch (e) { return dd; }
    if (!r || !Array.isArray(r.l)) return dd;
    const deLaVence = (r.cfgEm || 0) > (dd.cfgEm || 0);
    dd.regras = deLaVence ? Object.assign({}, dd.regras, r.regras) : Object.assign({}, r.regras, dd.regras);
    if (deLaVence) { dd.dizimo = Number(r.dizimo) || 0; dd.investir = Number(r.investir) || 0; dd.cfgEm = r.cfgEm; }
    dd.limpo = Math.max(dd.limpo || 0, r.limpo || 0);
    const todos = new Map();
    const por = (x) => { const y = todos.get(x.id); if (!y || (x.em || 0) > (y.em || 0)) todos.set(x.id, x); };
    r.l.forEach((a) => { if (Array.isArray(a) && /^\d{4}-\d{2}-\d{2}$/.test(a[1]) && isFinite(a[2])) por({ id: String(a[0]), data: a[1], valor: Number(a[2]), descricao: String(a[3]), origem: a[4] === 'cartao' ? 'cartao' : 'conta', em: Number(a[5]) || 0 }); });
    (dd.lancamentos || []).forEach(por);
    dd.lancamentos = [...todos.values()].filter((x) => !dd.limpo || (x.em || 0) > dd.limpo).sort((a, b) => a.data.localeCompare(b.data) || (a.id < b.id ? -1 : 1));
    return dd;
  }

  const D = { LINHA, paraTexto, paraLinhas, deLinhas, juntar, importarCsv, categorizar, chaveDesc, validos, resumoMes, fixas, plano, somarMes, mesDe, CATEGORIAS };
  if (typeof module !== 'undefined') module.exports = D; else raiz.Dinheiro = D;
})(this);
