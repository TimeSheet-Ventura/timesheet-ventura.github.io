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
const porData = (a, b) => a.data.localeCompare(b.data);

let dados = { lancamentos: [], clientes: [], profissionais: [], sugestoes: [] };
const rascunhos = {}; // ajustes ainda não aprovados nas sugestões
let fila = Promise.resolve(); // um pedido por vez, para uma resposta antiga não apagar a mais nova
let senha = sessionStorage.getItem('ts-senha') || '';
let editando = null;
let pendentes = null; // ids do envio atual, para uma nova tentativa não duplicar horas

/* ---------- dados ---------- */
function api(pedido) {
  const vez = fila.then(() => TESTE ? local(pedido) : remoto(pedido));
  fila = vez.catch(() => {});
  return vez;
}
async function remoto(pedido) {
  let r;
  try {
    r = await (await fetch(SCRIPT_URL, { method: 'POST', body: JSON.stringify({ ...pedido, senha }) })).json();
  } catch {
    throw new Error('Não consegui falar com a planilha. Confira a internet e tente de novo.');
  }
  if (!r.ok) throw new Error(r.erro === 'SENHA' ? 'Senha incorreta.' : r.erro);
  if (!(r.dados.versao >= 2)) throw new Error('O script do Google ainda está na versão antiga. Publique a nova versão para usar o sistema.');
  dados = { sugestoes: [], ...r.dados };
}
function local(p) {
  const d = JSON.parse(localStorage.getItem('ts-teste3') || 'null') || {
    lancamentos: [],
    clientes: [{ id: 'c1', cliente: 'Cliente Exemplo', caso: 'Consultoria Tributária', valorHora: 580 }, { id: 'c2', cliente: 'Cliente Exemplo', caso: 'Contencioso', valorHora: 580 }, { id: 'c3', cliente: 'Empresa Modelo', caso: 'Consultoria Jurídica', valorHora: 740 }],
    profissionais: [{ id: 'p1', sigla: 'SÓCIO TESTE', categoria: 'SÓC' }, { id: 'p2', sigla: 'SÊNIOR TESTE', categoria: 'ADV SR' }, { id: 'p3', sigla: 'JÚNIOR TESTE', categoria: 'ADV JR' }],
    sugestoes: [
      { id: 's1', grupo: 'g1', tipo: 'email', data: '2026-12-10', cliente: 'Cliente Exemplo', caso: 'Contencioso', profissional: 'JÚNIOR TESTE', categoria: 'ADV JR', atividade: 'Finalização da impugnação e envio da minuta ao cliente.', minutos: 120, alerta: '', origem: 'Exemplo | Impugnação' },
      { id: 's2', grupo: 'g1', tipo: 'revisao', data: '2026-12-10', cliente: 'Cliente Exemplo', caso: 'Contencioso', profissional: 'SÓCIO TESTE', categoria: 'SÓC', atividade: 'Revisão da impugnação enviada ao cliente.', minutos: 30, alerta: '', origem: 'Exemplo | Impugnação' },
      { id: 's3', grupo: 'g2', tipo: 'email', data: '2026-12-12', cliente: 'Cliente Exemplo', caso: '', profissional: 'SEM CADASTRO', categoria: '', atividade: 'Confirmação de recebimento de documentos.', minutos: 120, alerta: 'Mera confirmação de recebimento: avalie descartar ou reduzir.', origem: 'Exemplo | Documentos' }]
  };
  if (p.acao === 'salvar') p.itens.forEach(i => { const k = d[p.tipo].findIndex(x => x.id === i.id); k < 0 ? d[p.tipo].push(i) : d[p.tipo][k] = i; });
  if (p.acao === 'excluir') d[p.tipo] = d[p.tipo].filter(x => x.id !== p.id);
  if (p.acao === 'decidir') { d.sugestoes = d.sugestoes.filter(x => x.id !== p.id); if (p.aprovar) d.lancamentos.push({ ...p.item, id: p.id }); }
  localStorage.setItem('ts-teste3', JSON.stringify(d));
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

/* ---------- sugestões ---------- */
const comAjustes = s => ({ ...s, ...rascunhos[s.id] });
const taxaDe = s => (dados.clientes.find(c => c.cliente === s.cliente && c.caso === s.caso) || dados.clientes.find(c => c.cliente === s.cliente) || {}).valorHora || 0;
const rotuloAprovar = s => `Aprovar ${hm(s.minutos)} · ${brl(valor({ minutos: s.minutos, valorHora: taxaDe(s) }))}`;
function desenharSugestoes() {
  const todas = dados.sugestoes;
  $('s-conta').hidden = !todas.length; $('s-conta').textContent = todas.length;
  opcoes($('s-cliente'), unicos(todas.map(s => s.cliente)), 'Todos'); opcoes($('s-prof'), unicos(todas.map(s => comAjustes(s).profissional)), 'Todos');
  // o filtro por pessoa mostra o e-mail inteiro (trabalho + revisão)
  const p = $('s-prof').value, grupos = new Map();
  todas.filter(s => !$('s-cliente').value || s.cliente === $('s-cliente').value).forEach(s => grupos.set(s.grupo, [...(grupos.get(s.grupo) || []), comAjustes(s)]));
  const lista = [...grupos.values()].filter(g => !p || g.some(s => s.profissional === p)).sort((a, b) => porData(a[0], b[0]));
  const linhas = lista.flat();
  $('s-soma').textContent = linhas.length ? `${linhas.length} ${linhas.length > 1 ? 'pendentes' : 'pendente'} · ${hm(somaMin(linhas))}` : '';
  const op = (v, atual, texto = v) => `<option value="${esc(v)}"${v === atual ? ' selected' : ''}>${esc(texto)}</option>`;
  $('s-lista').innerHTML = lista.map(g => `<article class="email"><header><b>${esc(g[0].cliente)}</b><span>${dataBR(g[0].data)}</span><span>${esc(g[0].origem)}</span></header>
    ${[...new Set(g.map(s => s.alerta).filter(Boolean))].map(a => `<p class="alerta">${esc(a)}</p>`).join('')}
    ${g.map(s => {
      const casos = casosDe(s.cliente, dados.clientes), sem = !dados.profissionais.some(x => x.sigla === s.profissional);
      return `<div class="sug" data-sug="${esc(s.id)}"><h3>${s.tipo === 'revisao' ? 'Revisão do sócio' : 'Trabalho'}</h3>
      <label class="campo">Data<input type="date" data-campo="data" value="${esc(s.data)}"></label>
      <label class="campo">Profissional<select data-campo="profissional">${sem ? op(s.profissional, s.profissional, s.profissional + ' (sem cadastro)') : ''}${dados.profissionais.map(x => x.sigla).sort().map(x => op(x, s.profissional)).join('')}</select></label>
      <label class="campo">Caso de faturamento<select data-campo="caso">${casos.includes(s.caso) ? '' : op('', '', 'Escolha o caso (novos: em Cadastros)')}${casos.map(x => op(x, s.caso)).join('')}</select></label>
      <div class="campo"><label for="h-${esc(s.id)}">Tempo</label><div class="tempo"><input id="h-${esc(s.id)}" type="number" min="0" max="24" data-campo="h" value="${Math.floor(s.minutos / 60)}" aria-label="Horas"><span>h</span><input type="number" min="0" max="59" data-campo="m" value="${s.minutos % 60}" aria-label="Minutos"><span>min</span></div></div>
      <label class="campo larga">Resumo do trabalho realizado<textarea rows="2" maxlength="3000" data-campo="atividade">${esc(s.atividade)}</textarea></label>
      <div class="sug-acoes"><button class="btn" data-aprovar="${esc(s.id)}">${rotuloAprovar(s)}</button><p class="erro" role="alert"></p><button class="link" data-descartar="${esc(s.id)}">Descartar</button></div></div>`;
    }).join('')}</article>`).join('') || '<div class="folha vazio">Nenhuma sugestão pendente.</div>';
}
['s-cliente', 's-prof'].forEach(i => $(i).onchange = desenharSugestoes);
$('s-lista').addEventListener('input', e => {
  const el = e.target.closest('[data-sug]'), campo = e.target.dataset.campo; if (!el || !campo) return;
  const id = el.dataset.sug, r = rascunhos[id] = rascunhos[id] || {}, v = c => Number(el.querySelector(`[data-campo=${c}]`).value || 0);
  if (campo === 'h' || campo === 'm') r.minutos = v('h') * 60 + v('m'); else r[campo] = e.target.value;
  if (campo === 'caso') el.parentElement.querySelectorAll('[data-sug]').forEach(o => { // o caso do e-mail vale também para a revisão
    const s = o.querySelector('[data-campo=caso]'); if (o === el || s.value) return;
    s.value = r.caso; (rascunhos[o.dataset.sug] = rascunhos[o.dataset.sug] || {}).caso = r.caso;
  });
  el.parentElement.querySelectorAll('[data-aprovar]').forEach(b => b.textContent = rotuloAprovar(comAjustes(dados.sugestoes.find(s => s.id === b.dataset.aprovar))));
});
$('s-lista').addEventListener('click', async e => {
  const b = e.target.closest('[data-aprovar],[data-descartar]'); if (!b) return;
  const el = b.closest('[data-sug]'), id = el.dataset.sug, aprovar = !!b.dataset.aprovar, s = comAjustes(dados.sugestoes.find(x => x.id === id)), erro = el.querySelector('.erro');
  const p = dados.profissionais.find(x => x.sigla === s.profissional), min = Number(el.querySelector('[data-campo=m]').value || 0);
  erro.textContent = !aprovar ? '' : !p ? 'Cadastre este profissional em Cadastros ou escolha outro.' : !s.caso ? 'Escolha o caso de faturamento.' : !s.data ? 'Informe a data.' : !s.atividade.trim() ? 'Escreva o resumo do trabalho.'
    : !Number.isInteger(s.minutos) || s.minutos <= 0 || s.minutos > 1440 || min < 0 || min > 59 ? 'Informe um tempo entre 1 minuto e 24 horas.' : !(taxaDe(s) > 0) ? 'Falta o valor da hora deste caso em Cadastros.' : '';
  if (erro.textContent) return;
  const item = aprovar && { data: s.data, cliente: s.cliente, caso: s.caso, profissional: s.profissional, categoria: p.categoria, atividade: s.atividade.trim(), minutos: s.minutos, valorHora: taxaDe(s) };
  el.querySelectorAll('button').forEach(x => x.disabled = true); b.textContent = aprovar ? 'Aprovando…' : 'Descartando…';
  try { await api({ acao: 'decidir', id, aprovar, item }); delete rascunhos[id]; avisar(aprovar ? 'Aprovado e lançado.' : 'Sugestão descartada.'); desenhar(); }
  catch (err) { el.querySelectorAll('button').forEach(x => x.disabled = false); el.querySelector('[data-aprovar]').textContent = rotuloAprovar(s); el.querySelector('[data-descartar]').textContent = 'Descartar'; erro.textContent = err.message; }
});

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
  // Como no modelo do escritório: honorários por categoria. Se o valor da hora mudou no período, uma linha para cada valor.
  const taxas = [...new Set(linhas.map(x => x.valorHora))].sort((a, b) => a - b);
  const categorias = Object.keys(CATEGORIAS).flatMap(categoria => taxas.map(valorHora => {
    const minutos = somaMin(linhas.filter(x => x.categoria === categoria && x.valorHora === valorHora));
    return { categoria, valorHora, minutos, valor: valor({ minutos, valorHora }) };
  })).filter(c => taxas.length === 1 || c.minutos);
  return { cliente, caso, ref: mesesRef(de, ate), linhas, taxas, categorias, minutos: somaMin(linhas), total: Math.round(taxas.reduce((s, valorHora) => s + valor({ minutos: somaMin(linhas.filter(x => x.valorHora === valorHora)), valorHora }), 0) * 100) / 100 };
}
function desenharCobranca() {
  const c = cobranca(), invertido = $('c-de').value > $('c-ate').value && $('c-ate').value;
  $('erro-cob').textContent = invertido ? 'O mês final precisa ser igual ou posterior ao inicial.' : '';
  $('baixar').disabled = !c || !c.linhas.length;
  if (!c || !c.linhas.length) {
    $('folha').innerHTML = `<div class="folha vazio">${c ? 'Não há horas lançadas para este caso no período.' : 'Escolha cliente, caso e período para ver a cobrança.'}</div>`; return;
  }
  $('folha').innerHTML = `<div class="folha"><div class="folha-topo"><img src="assets/logo-claro.png" alt="Ventura Advogados"><div><b>${esc(c.cliente)}</b>${esc(c.caso)}<br>${c.ref}</div></div>
  <div class="rola"><table><thead><tr><th>Data</th><th>Profissional</th><th>Atividade</th><th>Categoria</th><th class="n">Tempo</th></tr></thead><tbody>${c.linhas.map(x => `<tr><td class="nw">${dataBR(x.data)}</td><td class="nw">${esc(x.profissional)}</td><td class="ativ">${esc(x.atividade)}</td><td class="nw">${esc(x.categoria)}</td><td class="n">${hm(x.minutos)}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="4" class="n">Horas trabalhadas</td><td class="n">${hm(c.minutos)}</td></tr></tfoot></table></div>
  <h2>Cálculo de honorários</h2>
  <div class="rola"><table><thead><tr><th>Categoria profissional</th><th class="n">Valor da hora</th><th class="n">Tempo</th><th class="n">Honorários</th></tr></thead><tbody>${c.categorias.map(p => `<tr><td>${esc(CATEGORIAS[p.categoria])}</td><td class="n">${brl(p.valorHora)}</td><td class="n">${hm(p.minutos)}</td><td class="n">${brl(p.valor)}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="2">Valor total</td><td class="n">${hm(c.minutos)}</td><td class="n">${brl(c.total)}</td></tr></tfoot></table></div></div>`;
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
  // Mesmo formato do Time Sheet que o escritório já envia aos clientes
  const ws = wb.addWorksheet(c.ref.replace(/\//g, ' '), {
    views: [{ showGridLines: false }],
    headerFooter: { oddFooter: '&L&8&F&C&8Página &P de &N' },
    pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true, printTitlesRow: '5:5', margins: { left: .24, right: .24, top: .75, bottom: .75, header: .3, footer: .3 } }
  });
  ws.columns = [12.7, 19, 64, 16, 14.7].map(width => ({ width }));
  const VERM = 'FFC00000', ROSA = 'FFE6B9B8', ROSA2 = 'FFDA9694', MOEDA = '"R$" #,##0.00', TEMPO = '[h]:mm:ss';
  const NOMES = { 'ESTAG': 'ESTAGIÁRIO', 'ADV JR': 'ADVOGADO JÚNIOR', 'ADV PL': 'ADVOGADO PLENO', 'ADV SR': 'ADVOGADO SÊNIOR', 'SÓC': 'SÓCIO' };
  // o = { negrito, fundo, letra, grade (linhas finas), base (linha grossa embaixo) }; a moldura externa é sempre grossa
  const por = (linha, vals, o = {}) => vals.forEach((v, k) => {
    const x = ws.getCell(linha, k + 1), f = o.grade ? { style: 'thin' } : undefined, g = { style: 'medium' };
    x.value = v === '' ? null : v;
    x.font = { name: 'Calibri', size: 11, bold: !!o.negrito, color: { argb: o.letra || 'FF000000' } };
    x.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    x.border = { left: k ? f : g, right: k === 4 ? g : f, top: f, bottom: o.base ? g : f };
    if (o.fundo) x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: o.fundo } };
  });
  const faixa = (linha, texto, o) => { por(linha, [texto, '', '', '', ''], { negrito: true, grade: true, ...o }); ws.mergeCells(linha, 1, linha, 5); };
  const alinhar = (linha, col, horizontal) => ws.getCell(linha, col).alignment = { vertical: 'middle', horizontal };

  por(1, ['', '', '', '', ''], { base: true }); ws.mergeCells('A1:E1'); ws.getRow(1).height = 75.75;
  for (let k = 1; k <= 5; k++) ws.getCell(1, k).border = { left: { style: 'medium' }, right: { style: 'medium' }, top: { style: 'medium' }, bottom: { style: 'medium' } };
  ws.addImage(wb.addImage({ buffer: logo, extension: 'png' }), { tl: { nativeCol: 2, nativeColOff: 560000, nativeRow: 0, nativeRowOff: 190000 }, ext: { width: 311, height: 60 } });
  faixa(2, 'TIME SHEET - ' + c.cliente.toUpperCase(), { fundo: VERM, letra: 'FFFFFFFF' }); ws.getRow(2).height = 23.25;
  faixa(3, 'CASO DE FATURAMENTO: ' + c.caso, { fundo: ROSA });
  faixa(4, 'MÊS DE REFERÊNCIA: ' + c.ref, { fundo: ROSA });
  por(5, ['Data', 'Profissional', 'Atividade', 'Categoria', 'Tempo'], { negrito: true, fundo: ROSA, grade: true });

  let n = 6;
  c.linhas.forEach(x => {
    por(n, [new Date(x.data + 'T00:00:00Z'), x.profissional, x.atividade, x.categoria, x.minutos / 1440], { grade: true });
    ws.getCell(n, 1).numFmt = 'dd/mm/yyyy'; ws.getCell(n, 5).numFmt = TEMPO;
    ws.getRow(n).height = Math.min(405, 4 + 14.4 * x.atividade.split('\n').reduce((s, t) => s + Math.max(1, Math.ceil(t.length / 58)), 0));
    n++;
  });
  const u = n - 1;
  por(n, ['Horas trabalhadas:', '', '', '', { formula: `SUM(E6:E${u})`, result: c.minutos / 1440 }], { negrito: true, fundo: ROSA2, grade: true, base: true });
  ws.mergeCells(n, 1, n, 4); alinhar(n, 1, 'right'); ws.getCell(n, 5).numFmt = TEMPO; ws.getCell(n, 5).fill = { type: 'pattern', pattern: 'none' }; n++;
  faixa(n++, 'CÁLCULO DE HONORÁRIOS', { fundo: ROSA, grade: false });
  por(n, ['CATEGORIA PROFISSIONAL', '', 'VALOR DA HORA', 'TEMPO', 'HONORÁRIOS'], { negrito: true });
  ws.mergeCells(n, 1, n, 2); alinhar(n, 1, 'left'); alinhar(n, 5, 'right'); n++;
  const p0 = n;
  c.categorias.forEach(p => {
    // com um só valor de hora, o tempo é calculado pela própria planilha; com vários, vai o número de cada valor
    const tempo = c.taxas.length === 1 ? { formula: `SUMIF($D$6:$D$${u},A${n},$E$6:$E$${u})`, result: p.minutos / 1440 } : p.minutos / 1440;
    por(n, [p.categoria, NOMES[p.categoria], p.valorHora, tempo, { formula: `D${n}*24*C${n}`, result: p.valor }]);
    alinhar(n, 1, 'left'); alinhar(n, 2, 'left'); alinhar(n, 5, 'right');
    ws.getCell(n, 3).numFmt = ws.getCell(n, 5).numFmt = MOEDA; ws.getCell(n, 4).numFmt = TEMPO; n++;
  });
  por(n, ['VALOR TOTAL:', '', '', '', { formula: `SUM(E${p0}:E${n - 1})`, result: c.total }], { negrito: true, base: true });
  ws.mergeCells(n, 1, n, 4); alinhar(n, 1, 'right'); alinhar(n, 5, 'right'); ws.getCell(n, 5).numFmt = MOEDA; ws.getRow(n).height = 18.75;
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
  desenharForm(); previa(); desenharMes(); desenharSugestoes();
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
