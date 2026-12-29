'use strict';
/* ===== CONFIGURAÇÃO ===== */
const SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbx4-2icdiUTBNILxHseb_GZGCLHtxNVFQIZJfVOugp3eAA0c9o27nqgaupiRPUPtcT29g/exec';
const VALOR_PADRAO = 580;   // sugestão de R$ por hora ao cadastrar um cliente; o valor de cada caso fica no cadastro
const TESTE = !SCRIPT_URL || location.search === '?teste'; // ?teste no endereço: dados fictícios, só neste navegador
/* ======================== */

const CATEGORIAS = { 'ESTAG': 'Estagiário(a)', 'ADV JR': 'Advogado(a) júnior', 'ADV PL': 'Advogado(a) pleno', 'ADV SR': 'Advogado(a) sênior', 'SÓC': 'Sócio(a)' };
const MESES = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const brl = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const hm = m => Math.floor(m / 60) + 'h' + String(m % 60).padStart(2, '0');
const valor = x => Math.round(x.minutos * x.valorHora * 100 / 60) / 100;
const somaMin = l => l.reduce((s, x) => s + x.minutos, 0);
const somaVal = l => Math.round(l.reduce((s, x) => s + valor(x), 0) * 100) / 100;
const dataBR = d => d.split('-').reverse().join('/');
const hoje = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const novoId = () => crypto.randomUUID();
const unicos = l => [...new Set(l)].sort((a, b) => a.localeCompare(b, 'pt-BR'));
const porData = (a, b) => a.data.localeCompare(b.data) || a.profissional.localeCompare(b.profissional, 'pt-BR');

let dados = { lancamentos: [], clientes: [], profissionais: [] };
let senha = sessionStorage.getItem('ts-senha') || '';
let editando = null;
let pendentes = null; // ids do envio atual, para uma nova tentativa não duplicar horas

/* ---------- dados ---------- */
async function api(pedido) {
  if (TESTE) return local(pedido);
  let r;
  try {
    r = await (await fetch(SCRIPT_URL, { method: 'POST', body: JSON.stringify({ ...pedido, senha }) })).json();
  } catch {
    throw new Error('Não consegui falar com a planilha. Confira a internet e tente de novo.');
  }
  if (!r.ok) throw new Error(r.erro === 'SENHA' ? 'Senha incorreta.' : r.erro);
  if (r.dados.versao !== 2) throw new Error('O script do Google ainda está na versão antiga. Publique a nova versão para usar o sistema.');
  dados = r.dados;
}
function local(p) {
  const d = JSON.parse(localStorage.getItem('ts-teste2') || 'null') || {
    lancamentos: [],
    clientes: [{ id: 'c1', cliente: 'Cliente Exemplo', caso: 'Consultoria Tributária', valorHora: 580 }, { id: 'c2', cliente: 'Cliente Exemplo', caso: 'Contencioso', valorHora: 580 }, { id: 'c3', cliente: 'Empresa Modelo', caso: 'Consultoria Jurídica', valorHora: 740 }],
    profissionais: [{ id: 'p1', sigla: 'SÓCIO TESTE', categoria: 'SÓC' }, { id: 'p2', sigla: 'SÊNIOR TESTE', categoria: 'ADV SR' }, { id: 'p3', sigla: 'JÚNIOR TESTE', categoria: 'ADV JR' }]
  };
  if (p.acao === 'salvar') p.itens.forEach(i => { const k = d[p.tipo].findIndex(x => x.id === i.id); k < 0 ? d[p.tipo].push(i) : d[p.tipo][k] = i; });
  if (p.acao === 'excluir') d[p.tipo] = d[p.tipo].filter(x => x.id !== p.id);
  localStorage.setItem('ts-teste2', JSON.stringify(d));
  dados = d;
}

/* ---------- utilidades de tela ---------- */
let tAviso;
function avisar(t) { $('aviso').textContent = t; $('aviso').classList.add('on'); clearTimeout(tAviso); tAviso = setTimeout(() => $('aviso').classList.remove('on'), 3500); }
function opcoes(sel, lista, vazio, manter = sel.value) {
  sel.innerHTML = (vazio != null ? `<option value="">${vazio}</option>` : '') + lista.map(x => `<option>${esc(x)}</option>`).join('');
  sel.value = lista.includes(manter) ? manter : (vazio != null ? '' : lista[0] || '');
}
async function ocupado(botao, texto, fn) {
  const antes = botao.textContent; botao.disabled = true; botao.textContent = texto;
  try { return await fn(); } finally { botao.disabled = false; botao.textContent = antes; }
}
// Clientes do cadastro + clientes que já têm horas (mesmo se removidos do cadastro)
const clientesTodos = () => unicos([...dados.clientes, ...dados.lancamentos].map(x => x.cliente));
const casosDe = (cliente, fontes) => unicos(fontes.filter(x => x.cliente === cliente).map(x => x.caso));

function abrir(aba) {
  document.querySelectorAll('.aba').forEach(s => s.hidden = s.id !== 'aba-' + aba);
  document.querySelectorAll('[data-aba]').forEach(b => b.dataset.aba === aba ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  scrollTo(0, 0);
}

/* ---------- lançar ---------- */
function desenharForm() {
  const fontes = editando ? [...dados.clientes, editando] : dados.clientes;
  opcoes($('l-cliente'), unicos(fontes.map(c => c.cliente)), 'Escolha o cliente');
  desenharCasos();
  const marcados = profsMarcados().map(p => p.sigla);
  let profs = [...dados.profissionais].sort((a, b) => a.sigla.localeCompare(b.sigla, 'pt-BR'));
  if (editando && !profs.some(p => p.sigla === editando.profissional)) profs.push({ sigla: editando.profissional, categoria: editando.categoria });
  $('l-profs').innerHTML = profs.map(p => `<label><input type="${editando ? 'radio' : 'checkbox'}" name="prof" value="${esc(p.sigla)}" data-cat="${esc(p.categoria)}"${marcados.includes(p.sigla) ? ' checked' : ''}><span>${esc(p.sigla)}<small>${esc(p.categoria)}</small></span></label>`).join('') || '<p class="dica">Adicione os profissionais em Cadastros.</p>';
}
function desenharCasos() {
  const cli = $('l-cliente').value, casos = casosDe(cli, editando ? [...dados.clientes, editando] : dados.clientes);
  opcoes($('l-caso'), casos, casos.length === 1 ? null : cli ? 'Escolha o caso' : 'Escolha o cliente primeiro');
}
const profsMarcados = () => [...document.querySelectorAll('[name=prof]:checked')].map(i => ({ sigla: i.value, categoria: i.dataset.cat }));
const taxaCadastro = () => (dados.clientes.find(c => c.cliente === $('l-cliente').value && c.caso === $('l-caso').value) || {}).valorHora || 0;
// ao lançar, vale o valor do cadastro; ao editar, o valor daquele lançamento
const taxaForm = () => editando ? Number($('l-valor').value) : taxaCadastro();
function trocouCaso() {
  if (editando) $('l-valor').value = $('l-cliente').value === editando.cliente && $('l-caso').value === editando.caso ? editando.valorHora : taxaCadastro() || '';
  previa();
}
const minutosForm = () => Number($('l-h').value || 0) * 60 + Number($('l-m').value || 0);
function previa() {
  const m = minutosForm(), n = profsMarcados().length || 1, t = taxaForm(), ok = t > 0 && m > 0 && Number.isInteger(m);
  $('previa-det').textContent = ok ? `${n > 1 ? n + ' profissionais × ' : ''}${hm(m)} × ${brl(t)}/h` : t > 0 ? `Valor da hora: ${brl(t)}` : 'O valor da hora vem do cadastro do cliente';
  $('previa-val').textContent = brl(ok ? Math.round(valor({ minutos: m, valorHora: t }) * n * 100) / 100 : 0);
}
function erroForm() {
  const m = minutosForm(), min = Number($('l-m').value || 0), h = Number($('l-h').value || 0);
  if (!$('l-cliente').value) return ['l-cliente', 'Escolha o cliente.'];
  if (!$('l-caso').value) return ['l-caso', 'Escolha o caso de faturamento.'];
  if (!profsMarcados().length) return [null, 'Marque quem trabalhou.'];
  if (!$('l-ativ').value.trim()) return ['l-ativ', 'Escreva o resumo do trabalho realizado.'];
  if (!$('l-data').value) return ['l-data', 'Informe a data.'];
  if (!Number.isInteger(m) || h < 0 || min < 0 || min > 59 || m <= 0 || m > 1440) return ['l-h', 'Informe o tempo gasto em horas e minutos (de 1 minuto a 24 horas).'];
  if (!(taxaForm() > 0)) return [editando ? 'l-valor' : null, 'Informe o valor da hora deste caso (em Cadastros).'];
}
$('f-lanc').addEventListener('submit', async e => {
  e.preventDefault();
  const erro = erroForm();
  $('erro-lanc').textContent = erro ? erro[1] : '';
  if (erro) { if (erro[0]) $(erro[0]).focus(); return; }
  const base = { data: $('l-data').value, cliente: $('l-cliente').value, caso: $('l-caso').value, atividade: $('l-ativ').value.trim(), minutos: minutosForm(), valorHora: taxaForm() };
  pendentes = pendentes || {};
  const itens = profsMarcados().map(p => ({
    ...base, profissional: p.sigla,
    // na edição, sem trocar de pessoa, vale a categoria da época do lançamento
    categoria: editando && editando.profissional === p.sigla ? editando.categoria : p.categoria,
    id: editando ? editando.id : (pendentes[p.sigla] = pendentes[p.sigla] || novoId())
  }));
  try {
    await ocupado($('salvar'), 'Salvando…', () => api({ acao: 'salvar', tipo: 'lancamentos', itens }));
    const era = editando;
    avisar(era ? 'Lançamento atualizado.' : itens.length > 1 ? `${itens.length} lançamentos salvos.` : 'Lançamento salvo.');
    limparForm(); desenhar();
    if (era) abrir('lista');
  } catch (err) { $('erro-lanc').textContent = err.message; }
});
function limparForm() {
  editando = null; pendentes = null;
  $('l-ativ').value = $('l-h').value = $('l-m').value = ''; $('erro-lanc').textContent = '';
  document.querySelectorAll('[name=prof]').forEach(i => i.checked = false);
  $('titulo-form').textContent = 'Lançar horas'; $('salvar').textContent = 'Lançar';
  $('cancelar').hidden = $('campo-valor').hidden = true; $('dica-prof').hidden = false;
  desenharForm(); previa();
}
function editar(l) {
  limparForm(); editando = l; desenharForm();
  $('l-cliente').value = l.cliente; desenharCasos(); $('l-caso').value = l.caso;
  document.querySelectorAll('[name=prof]').forEach(i => i.checked = i.value === l.profissional);
  $('l-ativ').value = l.atividade; $('l-data').value = l.data;
  $('l-h').value = Math.floor(l.minutos / 60); $('l-m').value = l.minutos % 60;
  $('titulo-form').textContent = 'Editar lançamento'; $('salvar').textContent = 'Salvar alterações';
  $('campo-valor').hidden = false; $('l-valor').value = l.valorHora; $('cancelar').hidden = false; $('dica-prof').hidden = true;
  previa(); abrir('lancar');
}
$('cancelar').onclick = () => { limparForm(); abrir('lista'); };
$('l-cliente').onchange = () => { desenharCasos(); trocouCaso(); };
$('l-caso').onchange = trocouCaso;
$('f-lanc').addEventListener('input', previa);
$('atalhos').innerHTML = [15, 30, 45, 60, 90, 120, 180].map(m => `<button type="button" data-m="${m}">${m < 60 ? m + ' min' : hm(m).replace('h00', 'h')}</button>`).join('');
$('atalhos').onclick = e => { const m = +e.target.dataset.m; if (!m) return; $('l-h').value = Math.floor(m / 60); $('l-m').value = m % 60; previa(); };

function desenharMes() {
  const mes = hoje().slice(0, 7), l = dados.lancamentos.filter(x => x.data.startsWith(mes));
  $('mes-tit').textContent = 'Horas em ' + new Date(mes + '-15T12:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  $('mes-total').textContent = hm(somaMin(l)); $('mes-sub').textContent = brl(somaVal(l)) + ' em honorários';
  const g = unicos(l.map(x => x.profissional)).map(p => [p, somaMin(l.filter(x => x.profissional === p))]).sort((a, b) => b[1] - a[1]);
  $('mes-barras').innerHTML = g.map(([p, m]) => `<div class="barra"><div><span>${esc(p)}</span><b>${hm(m)}</b></div><i style="width:${m / g[0][1] * 100}%"></i></div>`).join('');
  $('ultimos').innerHTML = dados.lancamentos.slice(-4).reverse().map(x => `<li><b>${esc(x.cliente)}<em style="font-style:normal">${hm(x.minutos)}</em></b><span>${esc(x.profissional)}: ${esc(x.atividade)}</span></li>`).join('') || '<li><span>Nada lançado ainda.</span></li>';
}

/* ---------- lançamentos ---------- */
function desenharLista() {
  const l = dados.lancamentos.filter(x => (!$('q-mes').value || x.data.startsWith($('q-mes').value)) && (!$('q-cliente').value || x.cliente === $('q-cliente').value) && (!$('q-prof').value || x.profissional === $('q-prof').value)).sort((a, b) => porData(b, a));
  $('q-soma').textContent = `${hm(somaMin(l))} · ${brl(somaVal(l))}`;
  $('tab-lista').tBodies[0].innerHTML = l.map(x => `<tr><td class="nw">${dataBR(x.data)}</td><td>${esc(x.cliente)}<small>${esc(x.caso)}</small></td><td class="nw">${esc(x.profissional)}<small>${esc(x.categoria)}</small></td><td class="ativ">${esc(x.atividade)}</td><td class="n">${hm(x.minutos)}</td><td class="n">${brl(valor(x))}<small>${brl(x.valorHora)}/h</small></td><td class="acoes"><button class="link" data-editar="${esc(x.id)}">Editar</button><button class="link" data-tipo="lancamentos" data-excluir="${esc(x.id)}">Excluir</button></td></tr>`).join('') || '<tr><td colspan="7" class="vazio">Nenhum lançamento com esses filtros.</td></tr>';
}
['q-mes', 'q-cliente', 'q-prof'].forEach(i => $(i).onchange = desenharLista);
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.aba) { if (editando) limparForm(); abrir(b.dataset.aba); }
  if (b.dataset.editar) editar(dados.lancamentos.find(x => x.id === b.dataset.editar));
  if (b.dataset.excluir) {
    if (!b.dataset.certeza) { // dois cliques para excluir
      b.dataset.certeza = 1; const t = b.textContent; b.textContent = 'Confirmar?';
      setTimeout(() => { if (!b.disabled) { delete b.dataset.certeza; b.textContent = t; } }, 4000); return;
    }
    try { await ocupado(b, 'Excluindo…', () => api({ acao: 'excluir', tipo: b.dataset.tipo, id: b.dataset.excluir })); avisar('Excluído.'); desenhar(); }
    catch (err) { avisar(err.message); }
  }
});

/* ---------- cobrança ---------- */
function mesesRef(de, ate) {
  const f = m => MESES[+m.slice(5) - 1], a = de.slice(0, 4), b = ate.slice(0, 4);
  return de === ate ? `${f(de)}/${a}` : a === b ? `${f(de)}-${f(ate)}/${b}` : `${f(de)}/${a}-${f(ate)}/${b}`;
}
function cobranca() {
  const cliente = $('c-cliente').value, caso = $('c-caso').value, de = $('c-de').value, ate = $('c-ate').value;
  if (!cliente || !caso || !de || !ate) return null;
  const linhas = dados.lancamentos.filter(x => x.cliente === cliente && x.caso === caso && x.data.slice(0, 7) >= de && x.data.slice(0, 7) <= ate).sort(porData);
  // um subtotal por profissional (e por categoria ou valor da hora, se mudou no período)
  const grupos = new Map();
  linhas.forEach(x => { const k = x.profissional + '|' + x.categoria + '|' + x.valorHora; grupos.set(k, [...(grupos.get(k) || []), x]); });
  const profs = [...grupos.values()].map(l => ({ nome: l[0].profissional, categoria: l[0].categoria, valorHora: l[0].valorHora, minutos: somaMin(l), valor: somaVal(l) }));
  return { cliente, caso, ref: mesesRef(de, ate), linhas, profs, minutos: somaMin(linhas), total: somaVal(linhas) };
}
function desenharCobranca() {
  const c = cobranca(), invertido = $('c-de').value > $('c-ate').value && $('c-ate').value;
  $('erro-cob').textContent = invertido ? 'O mês final precisa ser igual ou posterior ao inicial.' : '';
  $('baixar').disabled = !c || !c.linhas.length;
  if (!c || !c.linhas.length) {
    $('folha').innerHTML = `<div class="folha vazio">${c ? 'Não há horas lançadas para este caso no período.' : 'Escolha cliente, caso e período para ver a cobrança.'}</div>`; return;
  }
  $('folha').innerHTML = `<div class="folha"><div class="folha-topo"><img src="assets/logo-claro.png" alt="Ventura Advogados"><div><b>${esc(c.cliente)}</b>${esc(c.caso)}<br>${c.ref}</div></div>
  <div class="rola"><table><thead><tr><th>Data</th><th>Profissional</th><th>Atividade</th><th class="n">Tempo</th><th class="n">Valor</th></tr></thead><tbody>${c.linhas.map(x => `<tr><td class="nw">${dataBR(x.data)}</td><td class="nw">${esc(x.profissional)}<small>${esc(x.categoria)}</small></td><td class="ativ">${esc(x.atividade)}</td><td class="n">${hm(x.minutos)}</td><td class="n">${brl(valor(x))}</td></tr>`).join('')}</tbody></table></div>
  <h2>Cálculo de honorários</h2>
  <div class="rola"><table><thead><tr><th>Profissional</th><th>Categoria</th><th class="n">Horas</th><th class="n">Valor da hora</th><th class="n">Honorários</th></tr></thead><tbody>${c.profs.map(p => `<tr><td>${esc(p.nome)}</td><td>${esc(CATEGORIAS[p.categoria] || p.categoria)}</td><td class="n">${hm(p.minutos)}</td><td class="n">${brl(p.valorHora)}</td><td class="n">${brl(p.valor)}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="2">Total</td><td class="n">${hm(c.minutos)}</td><td></td><td class="n">${brl(c.total)}</td></tr></tfoot></table></div></div>`;
}
$('c-cliente').onchange = () => { casosCobranca(); desenharCobranca(); };
$('c-de').onchange = () => { if ($('c-ate').value < $('c-de').value) $('c-ate').value = $('c-de').value; desenharCobranca(); };
['c-caso', 'c-ate'].forEach(i => $(i).onchange = desenharCobranca);
function casosCobranca() { opcoes($('c-caso'), casosDe($('c-cliente').value, [...dados.clientes, ...dados.lancamentos])); }

let excelPronto;
const carregarExcel = () => excelPronto = excelPronto || new Promise((ok, erro) => {
  const s = document.createElement('script'); s.src = 'assets/exceljs.min.js'; s.onload = ok;
  s.onerror = () => { excelPronto = null; erro(new Error('Não consegui carregar o gerador de Excel. Tente de novo.')); }; document.head.append(s);
});
async function gerarExcel(c) {
  await carregarExcel();
  const logo = await (await fetch('assets/logo-claro.png')).arrayBuffer();
  const wb = new ExcelJS.Workbook(); wb.creator = 'Ventura Advogados';
  const ws = wb.addWorksheet(c.ref.replace(/\//g, ' '), {
    views: [{ showGridLines: false, state: 'frozen', ySplit: 5 }],
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true, printTitlesRow: '5:5', margins: { left: .4, right: .4, top: .5, bottom: .5, header: .2, footer: .2 } }
  });
  ws.columns = [12, 18, 66, 14, 12, 15, 17].map(width => ({ width }));
  const fio = { style: 'thin', color: { argb: 'FFBFC1D1' } }, borda = { top: fio, left: fio, bottom: fio, right: fio };
  const cor = argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
  const MOEDA = '"R$" #,##0.00', TEMPO = '[h]:mm';
  const por = (linha, vals, o = {}) => vals.forEach((v, k) => {
    const x = ws.getCell(linha, k + 1); x.value = v; x.border = borda;
    x.font = { name: 'Calibri', size: 11, bold: !!o.negrito, color: { argb: o.letra || 'FF15153B' } };
    x.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }; if (o.fundo) x.fill = cor(o.fundo);
  });
  const faixa = (linha, texto, o) => { por(linha, [texto, '', '', '', '', '', ''], { negrito: true, ...o }); ws.mergeCells(linha, 1, linha, 7); };

  ws.mergeCells('A1:G1'); ws.getRow(1).height = 62;
  ws.addImage(wb.addImage({ buffer: logo, extension: 'png' }), { tl: { nativeCol: 2, nativeColOff: 1866000, nativeRow: 0, nativeRowOff: 90000 }, ext: { width: 290, height: 56 } });
  faixa(2, 'TIME SHEET - ' + c.cliente.toUpperCase(), { fundo: 'FFBE1E2D', letra: 'FFFFFFFF' }); ws.getRow(2).height = 24;
  faixa(3, 'CASO DE FATURAMENTO: ' + c.caso, { fundo: 'FFF6DDE0' });
  faixa(4, 'MÊS DE REFERÊNCIA: ' + c.ref, { fundo: 'FFF6DDE0' });
  por(5, ['Data', 'Profissional', 'Atividade', 'Categoria', 'Tempo', 'Valor da hora', 'Valor'], { negrito: true, fundo: 'FF00003A', letra: 'FFFFFFFF' });

  let n = 6;
  c.linhas.forEach(x => {
    por(n, [new Date(x.data + 'T00:00:00Z'), x.profissional, x.atividade, x.categoria, x.minutos / 1440, x.valorHora, { formula: `ROUND(E${n}*24*F${n},2)`, result: valor(x) }]);
    ws.getCell(n, 1).numFmt = 'dd/mm/yyyy'; ws.getCell(n, 5).numFmt = TEMPO; ws.getCell(n, 6).numFmt = ws.getCell(n, 7).numFmt = MOEDA;
    ws.getCell(n, 3).alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    ws.getRow(n).height = Math.min(405, 6 + 15 * x.atividade.split('\n').reduce((s, t) => s + Math.max(1, Math.ceil(t.length / 60)), 0));
    n++;
  });
  const u = n - 1;
  por(n, ['Horas trabalhadas:', '', '', '', { formula: `SUM(E6:E${u})`, result: c.minutos / 1440 }, '', { formula: `SUM(G6:G${u})`, result: c.total }], { negrito: true, fundo: 'FFF6DDE0' });
  ws.mergeCells(n, 1, n, 4); ws.getCell(n, 1).alignment = { horizontal: 'right', vertical: 'middle' };
  ws.getCell(n, 5).numFmt = TEMPO; ws.getCell(n, 7).numFmt = MOEDA;

  n += 2;
  faixa(n++, 'CÁLCULO DE HONORÁRIOS', { fundo: 'FFBE1E2D', letra: 'FFFFFFFF' });
  por(n, ['Profissional', '', 'Categoria profissional', '', 'Tempo', 'Valor da hora', 'Honorários'], { negrito: true, fundo: 'FF00003A', letra: 'FFFFFFFF' });
  ws.mergeCells(n, 1, n, 2); ws.mergeCells(n, 3, n, 4); n++;
  const p0 = n;
  c.profs.forEach(p => {
    const crit = (col) => `SUMIFS(${col}$6:${col}$${u},$B$6:$B$${u},A${n},$D$6:$D$${u},"${p.categoria}",$F$6:$F$${u},F${n})`;
    por(n, [p.nome, '', (CATEGORIAS[p.categoria] || p.categoria).toUpperCase(), '', { formula: crit('E'), result: p.minutos / 1440 }, p.valorHora, { formula: crit('G'), result: p.valor }]);
    ws.mergeCells(n, 1, n, 2); ws.mergeCells(n, 3, n, 4);
    ws.getCell(n, 5).numFmt = TEMPO; ws.getCell(n, 6).numFmt = ws.getCell(n, 7).numFmt = MOEDA; n++;
  });
  por(n, ['VALOR TOTAL:', '', '', '', { formula: `SUM(E${p0}:E${n - 1})`, result: c.minutos / 1440 }, '', { formula: `SUM(G${p0}:G${n - 1})`, result: c.total }], { negrito: true, fundo: 'FFF6DDE0' });
  ws.mergeCells(n, 1, n, 4); ws.getCell(n, 1).alignment = { horizontal: 'right', vertical: 'middle' };
  ws.getCell(n, 5).numFmt = TEMPO; ws.getCell(n, 7).numFmt = MOEDA; ws.getRow(n).height = 24;
  return wb.xlsx.writeBuffer();
}
$('baixar').onclick = async () => {
  const c = cobranca();
  try {
    await ocupado($('baixar'), 'Gerando…', async () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([await gerarExcel(c)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      a.download = `${c.cliente} - ${c.caso} - Time Sheet - ${c.ref.toLowerCase()}`.replace(/[\\/:*?"<>|]/g, ' ') + '.xlsx';
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    });
    avisar('Planilha baixada.');
  } catch (err) { $('erro-cob').textContent = err.message; }
};

/* ---------- cadastros ---------- */
function desenharCadastros() {
  const item = (tipo, x, a, b, extra = '') => `<li><div>${esc(a)}<small>${esc(b)}</small></div>${extra}<button class="link" data-tipo="${tipo}" data-excluir="${esc(x.id)}" aria-label="Remover ${esc(a)}, ${esc(b)}">Remover</button></li>`;
  $('cad-cli').innerHTML = [...dados.clientes].sort((a, b) => (a.cliente + a.caso).localeCompare(b.cliente + b.caso, 'pt-BR')).map(x => item('clientes', x, x.cliente, x.caso, `<label class="taxa">R$/hora <input type="number" min="1" step="0.01" value="${x.valorHora}" data-taxa="${esc(x.id)}" aria-label="Valor da hora de ${esc(x.cliente)}, ${esc(x.caso)}"></label>`)).join('');
  $('cad-prof').innerHTML = [...dados.profissionais].sort((a, b) => a.sigla.localeCompare(b.sigla, 'pt-BR')).map(x => item('profissionais', x, x.sigla, CATEGORIAS[x.categoria] || x.categoria)).join('');
  $('dl-cli').innerHTML = unicos(dados.clientes.map(x => x.cliente)).map(x => `<option value="${esc(x)}">`).join('');
}
$('cad-cli').addEventListener('change', async e => {
  const c = dados.clientes.find(x => x.id === e.target.dataset.taxa), v = Number(e.target.value);
  if (!c) return;
  if (!(v > 0)) { e.target.value = c.valorHora; return avisar('Informe um valor maior que zero.'); }
  e.target.disabled = true;
  try { await api({ acao: 'salvar', tipo: 'clientes', itens: [{ ...c, valorHora: v }] }); avisar('Valor da hora atualizado para os próximos lançamentos.'); }
  catch (err) { avisar(err.message); }
  desenhar();
});
$('n-valor').value = $('n-valor').defaultValue = VALOR_PADRAO;
$('n-cliente').onchange = () => { const c = dados.clientes.find(x => mesmo(x.cliente, limpo('n-cliente'))); if (c) $('n-valor').value = c.valorHora; };
$('n-cat').innerHTML = Object.entries(CATEGORIAS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
function cadastro(form, tipo, montar, igual) {
  $(form).addEventListener('submit', async e => {
    e.preventDefault();
    const item = montar();
    if (Object.values(item).some(v => !v)) return avisar('Preencha todos os campos.');
    if (dados[tipo].some(x => igual(x, item))) return avisar('Esse cadastro já existe.');
    try { await ocupado(e.submitter || $(form).querySelector('.btn'), 'Salvando…', () => api({ acao: 'salvar', tipo, itens: [{ id: novoId(), ...item }] })); $(form).reset(); avisar('Cadastro salvo.'); desenhar(); }
    catch (err) { avisar(err.message); }
  });
}
const limpo = id => $(id).value.trim().replace(/\s+/g, ' ');
const mesmo = (a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }) === 0;
cadastro('f-cli', 'clientes', () => {
  const nome = limpo('n-cliente'), ja = dados.clientes.find(x => mesmo(x.cliente, nome));
  return { cliente: ja ? ja.cliente : nome, caso: limpo('n-caso'), valorHora: Number($('n-valor').value) }; // maiúsculas e minúsculas diferentes são o mesmo cliente
}, (x, i) => mesmo(x.cliente, i.cliente) && mesmo(x.caso, i.caso));
cadastro('f-prof', 'profissionais', () => ({ sigla: limpo('n-sigla').toUpperCase(), categoria: $('n-cat').value }), (x, i) => mesmo(x.sigla, i.sigla));

/* ---------- início ---------- */
function desenhar() {
  desenharForm(); previa(); desenharMes();
  opcoes($('q-cliente'), clientesTodos(), 'Todos'); opcoes($('q-prof'), unicos(dados.lancamentos.map(x => x.profissional)), 'Todos'); desenharLista();
  opcoes($('c-cliente'), clientesTodos()); casosCobranca(); desenharCobranca();
  desenharCadastros();
}
async function entrar() {
  await api({ acao: 'carregar' });
  $('entrada').hidden = true; $('app').hidden = false;
  desenhar(); abrir('lancar');
}
$('f-senha').addEventListener('submit', async e => {
  e.preventDefault(); senha = $('senha').value; $('erro-senha').textContent = '';
  try { await ocupado(e.submitter || $('f-senha').querySelector('.btn'), 'Entrando…', entrar); sessionStorage.setItem('ts-senha', senha); $('senha').value = ''; }
  catch (err) { $('erro-senha').textContent = err.message; }
});
$('sair').onclick = () => { sessionStorage.removeItem('ts-senha'); location.reload(); };
$('l-data').value = hoje(); $('q-mes').value = $('c-de').value = $('c-ate').value = hoje().slice(0, 7);
if (TESTE) { $('aviso-teste').hidden = false; $('sair').hidden = true; entrar(); }
else if (senha) entrar().catch(() => { $('entrada').hidden = false; });
else $('entrada').hidden = false;
