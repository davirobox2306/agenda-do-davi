// Regras da agenda (sem tela): datas, rotina, frases da caixa de adicionar, filtros e junção com a planilha.
(function (raiz) {
  'use strict';

  // ------------------------------------------------------------ datas (sempre 'AAAA-MM-DD', hora local)
  function iso(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function deIso(s) { const p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2], 12); }
  function hoje() { return iso(new Date()); }
  function somar(s, dias) { const d = deIso(s); d.setDate(d.getDate() + dias); return iso(d); }
  function diaSemana(s) { return (deIso(s).getDay() + 6) % 7; } // 0 = segunda ... 6 = domingo
  function segunda(s) { return somar(s, -diaSemana(s)); }
  const NOMES_CURTOS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
  const NOMES = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  function ddmm(s) { return s.slice(8, 10) + '/' + s.slice(5, 7); }
  function descreverDia(s) {
    const h = hoje();
    const nome = NOMES_CURTOS[diaSemana(s)] + ' ' + ddmm(s);
    if (s === h) return 'hoje';
    if (s === somar(h, 1)) return 'amanhã';
    if (s === somar(h, -1)) return 'ontem';
    return nome;
  }
  function tituloDia(s) {
    const d = deIso(s);
    const n = NOMES[diaSemana(s)];
    return n.charAt(0).toUpperCase() + n.slice(1) + ', ' + d.getDate() + ' de ' + MESES[d.getMonth()];
  }
  function agoraHHMM() { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }

  function simples(s) { return s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, ''); }

  // ------------------------------------------------------------ rotina
  const BUSCA = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'];
  function diasDaRegra(regra) {
    const d = new Set();
    if (!regra || !regra.trim()) return d;
    const s = simples(regra);
    if (/todo dia|todos os dias|diari/.test(s)) { for (let i = 0; i < 7; i++) d.add(i); return d; }
    if (s.includes('uteis')) [0, 1, 2, 3, 4].forEach((i) => d.add(i));
    if (s.includes('fim de semana') || s.includes('fds')) { d.add(5); d.add(6); }
    for (const p of s.split(/[^a-z]+/)) for (let i = 0; i < 7; i++) if (p.length >= 3 && p.startsWith(BUSCA[i])) d.add(i);
    return d;
  }
  function normalizarRegra(regra) {
    if (!regra || !regra.trim()) return '';
    const d = diasDaRegra(regra);
    if (d.size === 0) return regra.trim();
    if (d.size === 7) return 'todo dia';
    if (d.size === 5 && [0, 1, 2, 3, 4].every((i) => d.has(i))) return 'dias úteis';
    return [0, 1, 2, 3, 4, 5, 6].filter((i) => d.has(i)).map((i) => NOMES_CURTOS[i]).join(', ');
  }
  function rotina(t) { return !!(t.repete && t.repete.trim()); }
  function ocorreEm(t, dia) {
    if (!rotina(t)) return t.data === dia;
    if (t.data && dia < t.data) return false;
    return diasDaRegra(t.repete).has(diaSemana(dia));
  }
  function feitaEm(t, dia) { return rotina(t) ? (t.feitosEm || []).includes(dia) : !!t.feita; }
  function marcarEm(t, dia, feita) {
    if (!rotina(t)) {
      t.feita = feita;
      t.concluida = feita ? new Date().toISOString() : '';
      return;
    }
    const s = new Set(t.feitosEm || []);
    if (feita) s.add(dia); else s.delete(dia);
    const limite = somar(hoje(), -90);
    t.feitosEm = [...s].filter((x) => x >= limite).sort();
  }
  function sequencia(t, h) {
    if (!rotina(t)) return 0;
    let n = 0;
    let d = h;
    if (!feitaEm(t, d)) d = somar(d, -1);
    for (let i = 0; i < 120; i++, d = somar(d, -1)) {
      if (!ocorreEm(t, d)) { if (t.data && d < t.data) break; continue; }
      if (feitaEm(t, d)) n++; else break;
    }
    return n;
  }
  function atrasada(t, h) { return !rotina(t) && !t.feita && !!t.data && t.data < h; }
  function diaConclusao(t) { return t.concluida ? iso(new Date(t.concluida)) : t.data; }

  // ------------------------------------------------------------ ordem
  function porHora(a, b) {
    if (!a.hora && !b.hora) return a.titulo.localeCompare(b.titulo, 'pt-BR');
    if (!a.hora) return 1;
    if (!b.hora) return -1;
    return a.hora.localeCompare(b.hora);
  }
  function porData(a, b) {
    if (!a.data && !b.data) return (a.criada || '').localeCompare(b.criada || '');
    if (!a.data) return 1;
    if (!b.data) return -1;
    return a.data.localeCompare(b.data) || porHora(a, b);
  }

  // ------------------------------------------------------------ filtros das telas
  const F = {
    hoje: (ts, h) => ts.filter((t) => !rotina(t) && (t.data === h || atrasada(t, h)))
      .sort((a, b) => (atrasada(b, h) - atrasada(a, h)) || porHora(a, b)),
    rotinaDoDia: (ts, d) => ts.filter((t) => rotina(t) && ocorreEm(t, d)).sort(porHora),
    rotinas: (ts) => ts.filter(rotina).sort(porHora),
    doDia: (ts, d) => ts.filter((t) => ocorreEm(t, d)).sort(porHora),
    feitas: (ts, h) => {
      const s = segunda(h), f = somar(s, 6);
      return ts.filter((t) => !rotina(t) && t.feita).filter((t) => { const d = diaConclusao(t); return d && d >= s && d <= f; }).sort(porData);
    },
    faltam: (ts, h) => {
      const f = somar(segunda(h), 6);
      return ts.filter((t) => !rotina(t) && !t.feita && (!t.data || t.data <= f)).sort(porData);
    },
    semanaQueVem: (ts, h) => {
      const s = somar(segunda(h), 7), f = somar(s, 6);
      return ts.filter((t) => !rotina(t) && !t.feita && t.data && t.data >= s && t.data <= f).sort(porData);
    },
    maisParaFrente: (ts, h) => {
      const lim = somar(segunda(h), 13);
      return ts.filter((t) => !rotina(t) && !t.feita && t.data && t.data > lim).length;
    }
  };

  // ------------------------------------------------------------ tarefa nova
  function novoId() { return Math.random().toString(16).slice(2, 10); }
  function nova(campos) {
    return Object.assign({ id: novoId(), titulo: '', data: '', hora: '', feita: false, tipo: 'Geral', notas: '',
      criada: new Date().toISOString(), concluida: '', repete: '', feitosEm: [] }, campos || {});
  }

  // ------------------------------------------------------------ frases da caixa de adicionar
  const AREAS = { emprego: 'Emprego', trabalho: 'Emprego', projeto: 'Projeto', conteudo: 'Conteúdo', estudo: 'Estudo',
    conta: 'Conta', pessoal: 'Pessoal', geral: 'Geral', casa: 'Pessoal' };
  const DIA = '(segunda|terca|quarta|quinta|sexta|sabado|domingo|seg|ter|qua|qui|sex|sab|dom)(-feira)?';
  const R = {
    area: /#(\S+)/,
    todoDia: /\b(todo dia|todos os dias|diariamente)\b/,
    uteis: /\b(nos |em )?dias uteis\b/,
    fds: /\b(todo |no |nos )?(fim|fins) de semana\b/,
    todaDias: new RegExp('\\b(tod[ao]s? (as |os )?)' + DIA + '((\\s*(,|e)\\s*|\\s+)' + DIA + ')*\\b'),
    listaDias: new RegExp('\\b' + DIA + '((\\s*(,|e)\\s*|\\s+)' + DIA + ')+\\b'),
    hora: /\b(as |a )?([01]?\d|2[0-3])(h([0-5]\d)?|:([0-5]\d))(?![\w/])/,
    horaAs: /\bas ([01]?\d|2[0-3])\b(?![:/h])/,
    data: /\b(dia )?(\d{1,2})\/(\d{1,2})(\/(\d{2,4}))?\b/,
    diaN: /\bdia (\d{1,2})\b/,
    depois: /\bdepois de amanha\b/,
    amanha: /\bamanha\b/,
    hoje: /\b(hoje|hj)\b/,
    semanaQueVem: /\b(semana que vem|proxima semana)\b/,
    umDia: new RegExp('\\b(na |nesta |no |neste |proxima |proximo )?' + DIA + '\\b')
  };
  function interpretar(frase, base) {
    const h = hoje();
    const t = nova({ data: base || '' });
    const orig = frase.trim();
    let s = simples(orig);
    if (s.length !== orig.length) s = orig.toLowerCase();
    const apagar = (m) => { s = s.slice(0, m.index) + '\u0000'.repeat(m[0].length) + s.slice(m.index + m[0].length); };
    let m = s.match(R.area);
    if (m) { const a = simples(m[1]); t.tipo = AREAS[a] || (m[1].charAt(0).toUpperCase() + m[1].slice(1)); apagar(m); }
    let regra = '';
    for (const p of [R.todoDia, R.uteis, R.fds, R.todaDias, R.listaDias]) {
      m = s.match(p);
      if (m) { regra = normalizarRegra(m[0].includes('semana') && !m[0].includes('uteis') ? 'fim de semana' : m[0]); apagar(m); break; }
    }
    if (regra) { t.repete = regra; t.data = ''; }
    m = s.match(R.hora);
    if (m) { t.hora = String(m[2]).padStart(2, '0') + ':' + (m[4] || m[5] || '00'); apagar(m); }
    else { m = s.match(R.horaAs); if (m) { t.hora = String(m[1]).padStart(2, '0') + ':00'; apagar(m); } }
    if (!regra) {
      let d = '';
      if ((m = s.match(R.data))) {
        let ano = m[5] ? Number(m[5]) : Number(h.slice(0, 4));
        if (ano < 100) ano += 2000;
        const dt = new Date(ano, Number(m[3]) - 1, Number(m[2]), 12);
        if (dt.getMonth() === Number(m[3]) - 1) { d = iso(dt); if (!m[5] && d < somar(h, -7)) d = (ano + 1) + d.slice(4); }
      } else if ((m = s.match(R.diaN))) {
        const n = Number(m[1]);
        const dt = deIso(h); dt.setDate(n);
        d = iso(dt); if (d < h) { dt.setMonth(dt.getMonth() + 1); d = iso(dt); }
      } else if ((m = s.match(R.depois))) d = somar(h, 2);
      else if ((m = s.match(R.amanha))) d = somar(h, 1);
      else if ((m = s.match(R.hoje))) d = h;
      else if ((m = s.match(R.semanaQueVem))) d = somar(segunda(h), 7);
      else if ((m = s.match(R.umDia))) {
        const alvo = BUSCA.findIndex((b) => m[2].startsWith(b));
        let dd = (alvo - diaSemana(h) + 7) % 7;
        if (dd === 0 && m[1] && m[1].startsWith('proxim')) dd = 7;
        d = somar(h, dd);
      }
      if (m && d) { t.data = d; apagar(m); }
    }
    let titulo = '';
    for (let i = 0; i < orig.length; i++) titulo += s[i] === '\u0000' ? ' ' : orig[i];
    titulo = titulo.replace(/\s+/g, ' ').trim()
      .replace(/(\s+(às|as|a|na|no|de|em|e|,|-))+$/i, '')
      .replace(/^((às|as|na|no|de|em|,|-)\s+)+/i, '').trim();
    t.titulo = titulo ? titulo.charAt(0).toUpperCase() + titulo.slice(1) : '';
    return t;
  }

  // ------------------------------------------------------------ planilha do Google (script "Agenda.gs")
  function paraPlanilha(t) {
    return { id: t.id, titulo: t.titulo, area: t.tipo, data: t.data || '', hora: t.hora || '',
      situacao: t.feita ? 'Feito' : 'Falta', concluida: t.feita && t.concluida ? iso(new Date(t.concluida)) : '',
      notas: t.notas || '', repete: t.repete || '', feitosEm: (t.feitosEm || []).join(';') };
  }
  function daPlanilha(m) {
    if (!m || !String(m.titulo || '').trim()) return null;
    const t = nova({ id: String(m.id || '') || novoId(), titulo: String(m.titulo).trim(), tipo: String(m.area || '') || 'Geral',
      data: /^\d{4}-\d{2}-\d{2}$/.test(m.data || '') ? m.data : '', hora: /^\d{1,2}:\d{2}/.test(m.hora || '') ? String(m.hora).padStart(5, '0').slice(0, 5) : '',
      feita: String(m.situacao) === 'Feito', notas: String(m.notas || '') });
    t.concluida = t.feita && /^\d{4}-\d{2}-\d{2}$/.test(m.concluida || '') ? new Date(m.concluida + 'T12:00:00').toISOString() : '';
    if ('repete' in m) {
      t.repete = normalizarRegra(String(m.repete || ''));
      t.feitosEm = String(m.feitosEm || '').split(/[;,\s]+/).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)).sort();
    } else {
      t.repete = null; // script antigo: a rotina fica guardada só no PC
    }
    return t;
  }
  /** O que mudou no PC vence; o que foi excluído no PC sai; o resto vem da planilha. */
  function mesclar(remota, local, alteradas, excluidas) {
    const doPc = new Map(local.map((t) => [t.id, t]));
    const saida = [];
    const vistas = new Set();
    for (const r of remota) {
      if (excluidas.has(r.id) || vistas.has(r.id)) continue;
      vistas.add(r.id);
      const l = doPc.get(r.id);
      let t;
      if (l && alteradas.has(r.id)) t = l;
      else {
        t = r;
        if (l) {
          if (t.repete === null) { t.repete = l.repete; t.feitosEm = (l.feitosEm || []).slice(); }
          t.criada = l.criada || t.criada;
          if (t.feita && l.feita && l.concluida && t.concluida && iso(new Date(l.concluida)) === iso(new Date(t.concluida))) t.concluida = l.concluida;
          if (t.feita && !t.concluida && l.feita) t.concluida = l.concluida;
        }
      }
      if (t.repete === null) t.repete = '';
      saida.push(t);
    }
    for (const l of local) if (alteradas.has(l.id) && !excluidas.has(l.id) && !vistas.has(l.id)) { vistas.add(l.id); saida.push(l); }
    return saida;
  }

  // ------------------------------------------------------------ CSV (para trazer os dados da versão Java)
  function lerCsv(texto) {
    if (texto.charCodeAt(0) === 0xfeff) texto = texto.slice(1);
    const linhas = []; let atual = []; let campo = ''; let aspas = false;
    for (let i = 0; i < texto.length; i++) {
      const c = texto[i];
      if (aspas) {
        if (c === '"') { if (texto[i + 1] === '"') { campo += '"'; i++; } else aspas = false; } else campo += c;
      } else if (c === '"') aspas = true;
      else if (c === ',') { atual.push(campo); campo = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && texto[i + 1] === '\n') i++;
        atual.push(campo); campo = '';
        if (!(atual.length === 1 && atual[0] === '')) linhas.push(atual);
        atual = [];
      } else campo += c;
    }
    if (campo || atual.length) { atual.push(campo); linhas.push(atual); }
    return linhas;
  }
  function tarefasDoCsvJava(texto) {
    const linhas = lerCsv(texto);
    if (!linhas.length) return [];
    const col = {}; linhas[0].forEach((n, i) => { col[n.trim()] = i; });
    const v = (l, n) => (col[n] === undefined || col[n] >= l.length ? '' : l[col[n]].trim());
    const lista = [];
    for (const l of linhas.slice(1)) {
      if (!v(l, 'titulo')) continue;
      const conc = v(l, 'concluida');
      lista.push(nova({ id: v(l, 'id') || novoId(), titulo: v(l, 'titulo'), data: v(l, 'data'), hora: v(l, 'hora'),
        feita: v(l, 'feita') === 'sim', tipo: v(l, 'tipo') || 'Geral', notas: v(l, 'notas'),
        criada: v(l, 'criada') ? new Date(v(l, 'criada')).toISOString() : new Date().toISOString(),
        concluida: conc ? new Date(conc).toISOString() : '', repete: normalizarRegra(v(l, 'repete')),
        feitosEm: v(l, 'feitosEm').split(/[;,\s]+/).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)) }));
    }
    return lista;
  }

  const L = { iso, deIso, hoje, somar, diaSemana, segunda, ddmm, descreverDia, tituloDia, agoraHHMM, NOMES_CURTOS,
    diasDaRegra, normalizarRegra, rotina, ocorreEm, feitaEm, marcarEm, sequencia, atrasada, F, nova, interpretar,
    paraPlanilha, daPlanilha, mesclar, tarefasDoCsvJava, porHora };
  if (typeof module !== 'undefined') module.exports = L; else raiz.Logica = L;
})(this);
