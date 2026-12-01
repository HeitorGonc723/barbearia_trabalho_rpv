import { formatDateForInput, parseDateFromInput } from './date-format.js';
import { cnpjValido, formatarCnpjDigitado, normalizarCnpj } from './cnpj.js';

const app = document.querySelector('#app');
const toastRegion = document.querySelector('#toast-region');
const navItems = [
  ['dashboard', '⌂', 'Visão geral'],
  ['agendamentos', '◷', 'Agendamentos'],
  ['clientes', '♙', 'Clientes'],
  ['profissionais', '✂', 'Profissionais'],
  ['servicos', '◇', 'Serviços'],
];
const state = {
  usuario: null,
  empresa: null,
  page: 'dashboard',
  companies: [],
  appointments: [],
  customers: [],
  professionals: [],
  services: [],
  filters: { data: '', busca: '', status: 'AGENDADO' },
  error: '',
};

const podeAdministrar = () => state.empresa?.papel === 'ADMIN';

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function toast(message, type = 'success') {
  const element = document.createElement('div');
  element.className = `toast ${type === 'error' ? 'error' : type === 'info' ? 'info' : ''}`;
  element.textContent = message;
  toastRegion.append(element);
  window.setTimeout(() => element.remove(), 4800);
}

function apiError(payload, status) {
  const message = payload?.message;
  if (Array.isArray(message)) return message.join(' · ');
  if (typeof message === 'string') return message;
  if (status === 404) return 'O registro solicitado não foi encontrado.';
  if (status >= 500) return 'O servidor encontrou um problema. Tente novamente em instantes.';
  return 'Não foi possível concluir esta operação.';
}

async function request(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  const usuario = state.usuario;
  if (state.empresa && !path.startsWith('/empresas') && !path.startsWith('/auth/')) {
    headers['x-empresa-id'] = String(state.empresa.id);
  }
  if (options.method && !['GET', 'HEAD'].includes(options.method)) headers['x-navalha-request'] = '1';
  if (options.body && !(options.body instanceof FormData)) headers['Content-Type'] = 'application/json';
  let response;
  try {
    response = await fetch(path, { ...options, headers });
  } catch {
    throw new Error('Não foi possível conectar à API. Verifique a conexão e tente novamente.');
  }
  const text = await response.text();
  let payload = null;
  if (text) {
    try { payload = JSON.parse(text); } catch { payload = text; }
  }
  if (!response.ok) {
    if (response.status === 401 && usuario && state.usuario === usuario && path !== '/auth/login') {
      voltarAoLogin('Sua sessão terminou. Entre novamente.');
    }
    throw Object.assign(new Error(apiError(payload, response.status)), { status: response.status });
  }
  return payload;
}

function localDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat('pt-BR', {
    timeZone: state.empresa.fusoHorario, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const partes = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${partes.year}-${partes.month}-${partes.day}`;
}

function formatDate(value, options = { day: '2-digit', month: 'short' }) {
  return new Intl.DateTimeFormat('pt-BR', { ...options, timeZone: state.empresa.fusoHorario }).format(new Date(value));
}

function formatTime(value) {
  return formatDate(value, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

function money(value) {
  return Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function limparEmpresa() {
  Object.assign(state, {
    empresa: null, appointments: [], customers: [], professionals: [], services: [],
    filters: { data: '', busca: '', status: 'AGENDADO' },
  });
  document.querySelector('.modal-backdrop')?.remove();
}

function voltarAoLogin(mensagem = '') {
  limparEmpresa();
  Object.assign(state, { usuario: null, companies: [], error: '' });
  toastRegion.replaceChildren();
  app.innerHTML = `
    <main class="company-screen">
      <div class="company-heading"><span class="brand-mark">N</span><h1>Entrar no Navalha</h1></div>
      <form id="login-form" class="panel login-panel">
        ${mensagem ? `<p class="inline-error" role="alert">${escapeHtml(mensagem)}</p>` : ''}
        ${field('E-mail', 'email', 'email')}
        ${field('Senha', 'senha', 'password')}
        <button class="button" type="submit">Entrar</button>
      </form>
    </main>`;
  const form = document.querySelector('#login-form');
  form.elements.email.autocomplete = 'username';
  form.elements.email.maxLength = 191;
  form.elements.senha.autocomplete = 'current-password';
  form.elements.senha.maxLength = 128;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submit = form.querySelector('button');
    submit.disabled = true;
    const body = JSON.stringify(Object.fromEntries(new FormData(form)));
    form.elements.senha.value = '';
    try {
      state.usuario = await request('/auth/login', { method: 'POST', body });
      await companyScreen();
    } catch (error) {
      formError(form, error);
      submit.disabled = false;
    }
  });
}

async function iniciar() {
  try {
    state.usuario = await request('/auth/sessao');
    await companyScreen();
  } catch (error) {
    voltarAoLogin(error.status === 401 ? '' : error.message);
  }
}

function renderCompanies() {
  const list = state.companies.length
    ? state.companies.map((company) => `
      <button class="company-choice" data-company="${company.id}">
        <strong>${escapeHtml(company.nome)}</strong>
        <span>${company.ativa ? 'Empresa ativa · ' : 'Inativa · '}${escapeHtml(company.telefone || 'Toque para entrar')}</span>
      </button>`).join('')
    : '<div class="empty-state panel"><strong>Nenhuma empresa disponível para sua conta</strong></div>';

  app.innerHTML = `
    <main class="company-screen">
      <div class="company-heading">
        <span class="brand-mark">N</span>
        <div class="eyebrow">Recepção · operação diária</div>
        <h1>Qual barbearia<br>vamos atender?</h1>
        <p>Escolha uma empresa para abrir a agenda.</p>
      </div>
      <div class="company-list">${list}</div>
      <div class="company-actions">
        ${state.usuario.podeCriarEmpresa ? '<button class="button" data-action="new-company">＋ Cadastrar empresa</button>' : ''}
        <button class="button secondary" data-action="logout">Sair</button>
      </div>
      ${state.error ? `<p class="inline-error" style="max-width:520px;margin:16px auto 0">${escapeHtml(state.error)}</p>` : ''}
    </main>`;
}

function renderShell() {
  app.innerHTML = `
    <div class="layout">
      <aside class="sidebar">
        <div class="brand"><span class="brand-mark">N</span><div class="brand-name">navalha<span class="brand-caption">GESTÃO DA BARBEARIA</span></div></div>
        <div class="nav-label">Atendimento</div>
        <nav class="nav-list" aria-label="Navegação principal">
          ${navItems.map(([id, icon, label]) => `<button class="nav-item ${state.page === id ? 'active' : ''}" data-page="${id}"><span class="nav-icon">${icon}</span>${label}</button>`).join('')}
        </nav>
        <div class="sidebar-bottom">
          <div class="company-chip"><small>Você está operando</small><strong>${escapeHtml(state.empresa.nome)}</strong></div>
          <button class="switch-company" data-action="switch-company"><span class="nav-icon">⇄</span>Alterar empresa</button>
          <button class="switch-company" data-action="logout"><span class="nav-icon">↪</span>Sair</button>
        </div>
      </aside>
      <main class="main-panel">
        <div class="topline">
          <p>Empresa atual: <strong>${escapeHtml(state.empresa.nome)}</strong></p>
          <div class="top-actions">${podeAdministrar() ? '<button class="button secondary" data-action="edit-company">Editar empresa</button>' : ''}<span class="avatar">AT</span></div>
        </div>
        <div id="page-content"><div class="empty-state"><div class="empty-symbol">◌</div><p>Carregando dados...</p></div></div>
      </main>
    </div>`;
}

async function loadData() {
  const empresa = state.empresa;
  const [appointments, customers, professionals, services] = await Promise.all([
    request('/agendamentos'),
    request('/clientes'),
    request('/profissionais'),
    request('/servicos'),
  ]);
  if (state.empresa !== empresa) return;
  state.appointments = appointments;
  state.customers = customers;
  state.professionals = professionals;
  state.services = services;
}

function visibleAppointments() {
  return state.appointments.filter((item) => {
    if (state.filters.data && localDate(new Date(item.inicio)) !== state.filters.data) return false;
    if (state.filters.status && item.status !== state.filters.status) return false;
    const term = state.filters.busca.trim().toLocaleLowerCase('pt-BR');
    if (term) {
      const searchText = `${item.cliente?.nome || ''} ${item.cliente?.telefone || ''} ${item.profissional?.nome || ''}`.toLocaleLowerCase('pt-BR');
      if (!searchText.includes(term)) return false;
    }
    return true;
  });
}

function statusBadge(status) {
  const labels = { AGENDADO: 'Aguardando', CONCLUIDO: 'Concluído', CANCELADO: 'Cancelado', FALTOU: 'Não compareceu' };
  const kind = status === 'AGENDADO' ? 'pending' : status === 'CONCLUIDO' ? 'done' : 'cancelled';
  return `<span class="badge ${kind}">${labels[status] || status}</span>`;
}

function serviceNames(appointment) {
  return (appointment.servicos || []).map((entry) => entry.servico?.nome).filter(Boolean).join(', ') || 'Serviços';
}

function appointmentRows(appointments, actions = false) {
  if (!appointments.length) return `<tr><td colspan="${actions ? 6 : 5}"><div class="empty-state"><div class="empty-symbol">✓</div><strong>Nenhum horário por aqui</strong><p>Assim que houver agendamentos para este filtro, eles aparecerão nesta lista.</p></div></td></tr>`;
  return appointments.map((item) => {
    const delayed = item.status === 'AGENDADO' && new Date(item.fim) < new Date();
    return `<tr>
      <td><span class="time-cell">${formatTime(item.inicio)}</span><span class="secondary-cell">${formatDate(item.inicio, { day: '2-digit', month: '2-digit', year: 'numeric' })}</span></td>
      <td><span class="primary-cell">${escapeHtml(item.cliente?.nome || 'Cliente removido')}</span><span class="secondary-cell">${escapeHtml(item.cliente?.telefone || '')}</span></td>
      <td><span class="primary-cell">${escapeHtml(item.profissional?.nome || '—')}</span><span class="secondary-cell">${escapeHtml(serviceNames(item))}</span></td>
      <td>${statusBadge(item.status)}${delayed ? '<span class="secondary-cell" style="color:var(--red)">Atrasado · precisa de atenção</span>' : ''}</td>
      ${actions ? `<td>${item.status === 'AGENDADO' ? `<button class="table-action" data-finish="${item.id}">Finalizar</button>` : '<span class="muted">—</span>'}</td>` : ''}
    </tr>`;
  }).join('');
}

function renderDashboard() {
  const pending = state.appointments.filter((appointment) => appointment.status === 'AGENDADO');
  const dataHoje = localDate();
  const today = state.appointments.filter((appointment) => localDate(new Date(appointment.inicio)) === dataHoje);
  const late = pending.filter((appointment) => new Date(appointment.fim) < new Date());
  const next = [...pending].sort((a, b) => new Date(a.inicio) - new Date(b.inicio)).slice(0, 8);
  const dateLabel = formatDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long' });
  return `
    <div class="page-heading"><div><div class="eyebrow">Sua recepção, em um só lugar</div><h1>Bom trabalho.</h1><p>${dateLabel}</p></div><button class="button" data-action="new-appointment">＋ Novo agendamento</button></div>
    ${late.length ? `<div class="notice">⚠ <strong>${late.length} atendimento${late.length > 1 ? 's' : ''} passou${late.length > 1 ? 'ram' : ''} do horário</strong> e ainda está${late.length > 1 ? 'ão' : ''} pendente${late.length > 1 ? 's' : ''}. Confira se foi concluído, cancelado ou se o cliente faltou.</div>` : ''}
    <div class="stats">
      <div class="stat-card"><span>Agendamentos de hoje</span><strong>${today.length}</strong><small class="stat-note">Todos os status</small></div>
      <div class="stat-card"><span>Pendentes de finalização</span><strong>${pending.length}</strong><small class="stat-note">Aguardando conclusão ou desfecho</small></div>
      <div class="stat-card"><span>Clientes cadastrados</span><strong>${state.customers.length}</strong><small class="stat-note">Nesta empresa</small></div>
    </div>
    <div class="section-heading"><h2>Próximos atendimentos</h2><button class="table-action" data-page="agendamentos">Ver agenda completa →</button></div>
    <div class="panel table-wrap"><table><thead><tr><th>Horário</th><th>Cliente</th><th>Profissional / serviço</th><th>Status</th><th>Ação</th></tr></thead><tbody>${appointmentRows(next, true)}</tbody></table></div>`;
}

function renderAppointments() {
  const items = visibleAppointments();
  return `
    <div class="page-heading"><div><div class="eyebrow">Agenda da barbearia</div><h1>Agendamentos</h1><p>Encontre horários, acompanhe atendimentos e registre o desfecho.</p></div><button class="button" data-action="new-appointment">＋ Agendar</button></div>
    <div class="toolbar">
      <input class="search" data-filter="busca" type="search" placeholder="Buscar cliente, telefone ou profissional..." value="${escapeHtml(state.filters.busca)}">
      <input class="field" data-filter="data" type="text" inputmode="numeric" maxlength="10" placeholder="DD/MM/AAAA" aria-label="Filtrar por data" value="${formatDateForInput(state.filters.data)}">
      <select class="field" data-filter="status" aria-label="Filtrar por status">
        <option value="">Todos os status</option>
        <option value="AGENDADO" ${state.filters.status === 'AGENDADO' ? 'selected' : ''}>Aguardando</option>
        <option value="CONCLUIDO" ${state.filters.status === 'CONCLUIDO' ? 'selected' : ''}>Concluído</option>
        <option value="CANCELADO" ${state.filters.status === 'CANCELADO' ? 'selected' : ''}>Cancelado</option>
        <option value="FALTOU" ${state.filters.status === 'FALTOU' ? 'selected' : ''}>Não compareceu</option>
      </select>
    </div>
    <div class="panel table-wrap"><table><thead><tr><th>Horário</th><th>Cliente</th><th>Profissional / serviço</th><th>Status</th><th>Ação</th></tr></thead><tbody>${appointmentRows(items, true)}</tbody></table></div>`;
}

function renderCustomers() {
  const term = state.filters.busca.trim().toLocaleLowerCase('pt-BR');
  const customers = state.customers.filter((customer) => !term || `${customer.nome} ${customer.telefone}`.toLocaleLowerCase('pt-BR').includes(term));
  const rows = customers.map((customer) => `<tr><td><span class="primary-cell">${escapeHtml(customer.nome)}</span><span class="secondary-cell">Cliente desde ${formatDate(customer.criadoEm, { month: 'long', year: 'numeric' })}</span></td><td>${escapeHtml(customer.telefone)}</td><td><button class="table-action" data-new-for-customer="${customer.id}">Agendar →</button></td></tr>`).join('');
  return `<div class="page-heading"><div><div class="eyebrow">Relacionamento</div><h1>Clientes</h1><p>Busque por nome ou telefone e cadastre sem sair do atendimento.</p></div><button class="button" data-action="new-customer">＋ Novo cliente</button></div>
    <div class="toolbar"><input class="search" data-filter="busca" type="search" placeholder="Nome ou telefone..." value="${escapeHtml(state.filters.busca)}"></div>
    <div class="panel table-wrap"><table><thead><tr><th>Cliente</th><th>Telefone</th><th>Ação rápida</th></tr></thead><tbody>${rows || '<tr><td colspan="3"><div class="empty-state"><strong>Nenhum cliente encontrado</strong><p>Verifique o nome ou telefone, ou cadastre um novo cliente.</p></div></td></tr>'}</tbody></table></div>`;
}

function renderProfessionals() {
  const admin = podeAdministrar();
  const rows = state.professionals.map((person) => {
    const acao = person.ativo ? 'Desativar' : 'Reativar';
    return `<tr><td><span class="primary-cell">${escapeHtml(person.nome)}</span></td><td><span class="badge ${person.ativo ? 'done' : 'cancelled'}">${person.ativo ? 'Ativo' : 'Inativo'}</span></td>${admin ? `<td><button class="table-action" data-toggle-professional="${person.id}" data-next="${!person.ativo}">${acao}</button></td>` : ''}</tr>`;
  }).join('');
  return `<div class="page-heading"><div><div class="eyebrow">Equipe</div><h1>Profissionais</h1></div>${admin ? '<button class="button" data-action="new-professional">＋ Novo profissional</button>' : ''}</div>
    <div class="panel table-wrap"><table><thead><tr><th>Profissional</th><th>Status</th>${admin ? '<th>Ação</th>' : ''}</tr></thead><tbody>${rows || `<tr><td colspan="${admin ? 3 : 2}"><div class="empty-state"><strong>Nenhum profissional cadastrado</strong></div></td></tr>`}</tbody></table></div>`;
}

function renderServices() {
  const admin = podeAdministrar();
  const rows = state.services.map((service) => `<tr><td><span class="primary-cell">${escapeHtml(service.nome)}</span></td><td>${service.duracaoMin} min</td><td>${money(service.preco)}</td>${admin ? `<td><button class="table-action" data-edit-service="${service.id}">Editar</button></td>` : ''}</tr>`).join('');
  return `<div class="page-heading"><div><div class="eyebrow">Catálogo</div><h1>Serviços</h1></div>${admin ? '<button class="button" data-action="new-service">＋ Novo serviço</button>' : ''}</div>
    <div class="panel table-wrap"><table><thead><tr><th>Serviço</th><th>Duração</th><th>Preço</th>${admin ? '<th>Ação</th>' : ''}</tr></thead><tbody>${rows || `<tr><td colspan="${admin ? 4 : 3}"><div class="empty-state"><strong>Nenhum serviço cadastrado</strong></div></td></tr>`}</tbody></table></div>`;
}

function renderPage() {
  const container = document.querySelector('#page-content');
  if (!container) return;
  const renderers = {
    dashboard: renderDashboard, agendamentos: renderAppointments, clientes: renderCustomers,
    profissionais: renderProfessionals, servicos: renderServices,
  };
  container.innerHTML = (renderers[state.page] || renderDashboard)();
}

function showModal(title, content, eyebrow = 'ATENDIMENTO') {
  document.querySelector('.modal-backdrop')?.remove();
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `<section class="modal" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}"><div class="modal-header"><div><div class="eyebrow">${escapeHtml(eyebrow)}</div><h2>${escapeHtml(title)}</h2></div><button type="button" class="modal-close" aria-label="Fechar" data-close-modal>×</button></div>${content}</section>`;
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop || event.target.closest('[data-close-modal]')) backdrop.remove();
  });
  document.body.append(backdrop);
  backdrop.querySelector('input, select, button')?.focus();
  return backdrop;
}

function field(label, name, type = 'text', value = '', required = true, placeholder = '') {
  return `<div class="form-field"><label for="${name}">${label}</label><input id="${name}" name="${name}" type="${type}" value="${escapeHtml(value)}" ${required ? 'required' : ''} ${placeholder ? `placeholder="${escapeHtml(placeholder)}"` : ''}></div>`;
}

function formError(form, error) {
  form.querySelector('.inline-error')?.remove();
  const element = document.createElement('div');
  element.className = 'inline-error';
  element.textContent = error.message;
  form.prepend(element);
}

async function refresh() {
  const empresa = state.empresa;
  if (!empresa) return;
  try {
    await loadData();
    if (state.empresa !== empresa) return;
    state.error = '';
  } catch (error) {
    if (state.empresa !== empresa) return;
    state.error = error.message;
    toast(error.message, 'error');
  }
  renderShell();
  renderPage();
}

async function chooseCompany(id) {
  const company = state.companies.find((item) => item.id === Number(id));
  if (!company) return;
  if (!company.ativa) {
    toast('Esta empresa está inativa e não pode ser operada.', 'error');
    return;
  }
  limparEmpresa();
  state.empresa = company;
  state.page = 'dashboard';
  renderShell();
  await refresh();
}

async function companyScreen() {
  const usuario = state.usuario;
  if (!usuario) return;
  state.error = '';
  try {
    const empresas = await request('/empresas');
    if (state.usuario !== usuario) return;
    state.companies = empresas;
  } catch (error) {
    if (state.usuario !== usuario) return;
    state.error = error.message;
  }
  renderCompanies();
}

function openCompanyForm(company) {
  const sessao = state.usuario;
  const cnpjInicial = formatarCnpjDigitado(company?.cnpj ?? '');
  const modal = showModal(company ? 'Editar empresa' : 'Cadastrar empresa', `<form id="company-form"><div class="form-grid">
    ${field('Nome da barbearia', 'nome', 'text', company?.nome, true, 'Ex.: Barbearia Central')}
    ${field('CNPJ (14 posições)', 'cnpj', 'text', cnpjInicial, true, '00.000.000/0000-00')}
    ${field('Telefone (opcional)', 'telefone', 'tel', company?.telefone ?? '', false, '(11) 3333-4444')}
    ${field('Fuso horário (IANA)', 'fusoHorario', 'text', company?.fusoHorario ?? 'America/Sao_Paulo', true)}
  </div>
  ${company && !cnpjValido(cnpjInicial) ? '<p class="hint">O CNPJ anterior pode ser atualizado com as 14 posições do cadastro oficial.</p>' : ''}
  <div class="form-footer"><button type="button" class="button secondary" data-close-modal>Cancelar</button><button class="button" type="submit">${company ? 'Salvar empresa' : 'Cadastrar e continuar'}</button></div></form>`, 'EMPRESA');
  const form = modal.querySelector('form');
  const cnpj = form.elements.cnpj;
  cnpj.maxLength = 18;
  cnpj.addEventListener('input', () => {
    cnpj.value = formatarCnpjDigitado(cnpj.value);
    cnpj.setCustomValidity('');
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    if (company && cnpj.value === cnpjInicial) {
      delete data.cnpj;
    } else if (cnpjValido(cnpj.value)) {
      data.cnpj = normalizarCnpj(cnpj.value);
    } else {
      cnpj.setCustomValidity('Informe um CNPJ válido com 14 posições.');
      cnpj.reportValidity();
      return;
    }
    data.fusoHorario = data.fusoHorario.trim();
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const salva = await request(company ? `/empresas/${company.id}` : '/empresas', {
        method: company ? 'PATCH' : 'POST',
        body: JSON.stringify(data),
      });
      modal.remove();
      if (state.usuario !== sessao || (company && state.empresa !== company)) return;
      const atualizada = { ...company, ...salva };
      state.companies = [...state.companies.filter((item) => item.id !== atualizada.id), atualizada];
      await chooseCompany(atualizada.id);
      toast(company ? 'Empresa atualizada.' : 'Empresa cadastrada.');
    } catch (error) {
      formError(form, error);
      submit.disabled = false;
    }
  });
}

function openCustomerForm({ inline = false, onCreated, customerId } = {}) {
  const modal = showModal('Cadastrar cliente', `<form id="customer-form"><div class="form-grid">
    ${field('Nome completo', 'nome', 'text', '', true, 'Nome do cliente')}
    ${field('Telefone com DDD', 'telefone', 'tel', '', true, '11999999999')}
  </div><p class="hint" style="margin-top:11px">Use apenas números, incluindo o DDD. Um telefone só pode ser cadastrado uma vez nesta empresa.</p><div class="form-footer"><button type="button" class="button secondary" data-close-modal>Cancelar</button><button class="button">Salvar cliente</button></div></form>`, 'CADASTRO RÁPIDO');
  modal.querySelector('form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    try {
      const customer = await request('/clientes', { method: 'POST', body: JSON.stringify(data) });
      modal.remove();
      toast('Cliente cadastrado.');
      await refresh();
      if (onCreated) onCreated(customer);
      if (inline && customerId) toast('Cliente selecionado para o atendimento.');
    } catch (error) { formError(form, error); }
  });
}

function openAppointmentForm(prefilledCustomerId) {
  if (!state.customers.length && !prefilledCustomerId) {
    openCustomerForm({ onCreated: (customer) => openAppointmentForm(customer.id) });
    toast('Cadastre o cliente primeiro. Ao salvar, o agendamento continuará.', 'info');
    return;
  }
  const today = localDate();
  const defaultCustomer = state.customers.find(
    (customer) => String(customer.id) === String(prefilledCustomerId)
  );
  const serviceOptions = state.services.map((service) => `
    <div class="service-option">
      <label><input type="checkbox" name="servicoIds" value="${service.id}" data-duration="${service.duracaoMin}" data-price="${service.preco}">
        <span class="primary-cell">${escapeHtml(service.nome)}<span class="secondary-cell">${service.duracaoMin} min</span></span></label>
      <span>${money(service.preco)}</span>
    </div>`).join('');
  const pros = state.professionals.filter((person) => person.ativo).map((person) => `<option value="${person.id}">${escapeHtml(person.nome)}</option>`).join('');
  const modal = showModal('Novo agendamento', `<form id="appointment-form">
    <div class="form-grid">
      <div class="form-field full"><label for="clienteBusca">Cliente</label>
        <div class="customer-picker">
          <input id="clienteBusca" name="clienteBusca" type="search" class="search" role="combobox" aria-autocomplete="list" aria-haspopup="listbox" aria-expanded="false" aria-controls="cliente-suggestions" placeholder="Digite o nome ou telefone..." autocomplete="off" required value="${defaultCustomer ? escapeHtml(`${defaultCustomer.nome} · ${defaultCustomer.telefone}`) : ''}">
          <input id="clienteId" name="clienteId" type="hidden" value="${defaultCustomer ? defaultCustomer.id : ''}">
          <div id="cliente-suggestions" class="customer-suggestions" role="listbox" hidden></div>
        </div>
        <details class="inline-create"><summary>Cliente novo? Cadastrar sem sair do agendamento</summary><div class="form-grid">
          ${field('Nome completo', 'novoNome', 'text', '', false, 'Nome do cliente')}
          ${field('Telefone com DDD', 'novoTelefone', 'tel', '', false, '11999999999')}
          <div class="form-field full"><button type="button" class="button secondary small" data-create-inline-customer>Salvar e selecionar cliente</button></div>
        </div></details>
      </div>
      <div class="form-field"><label for="profissionalId">Profissional</label><select id="profissionalId" name="profissionalId" required><option value="">Selecione</option>${pros}</select></div>
      <div class="form-field"><label for="data">Data</label><input id="data" name="data" type="text" inputmode="numeric" maxlength="10" pattern="[0-9]{2}/[0-9]{2}/[0-9]{4}" placeholder="DD/MM/AAAA" value="${formatDateForInput(today)}" required></div>
      <div class="form-field full"><label>Serviços</label><div class="service-options">${serviceOptions || '<p class="hint">Cadastre ao menos um serviço antes de agendar.</p>'}</div><span class="hint" id="duration-hint">Selecione o(s) serviço(s) para consultar horários.</span></div>
      <div class="form-field full"><label>Horários livres <span class="hint">(09h–18h, intervalos de 15 min)</span></label><div id="slot-list" class="slot-list"><span class="hint">Escolha profissional, serviços e data.</span></div><input type="hidden" name="inicio" required></div>
    </div>
    <div class="form-footer"><button type="button" class="button secondary" data-close-modal>Cancelar</button><button class="button" ${!state.services.length || !state.professionals.some((person) => person.ativo) ? 'disabled' : ''}>Confirmar agendamento</button></div>
  </form>`, 'NOVO ATENDIMENTO');
  const form = modal.querySelector('#appointment-form');
  const slots = modal.querySelector('#slot-list');
  const customerSearch = form.elements.clienteBusca;
  const customerId = form.elements.clienteId;
  const customerSuggestions = modal.querySelector('#cliente-suggestions');
  const selectedIds = () => [...form.querySelectorAll('input[name="servicoIds"]:checked')].map((input) => input.value);
  let selectedSlot = null;
  let activeCustomerSuggestion = -1;
  let consultaAtual = 0;

  function hideCustomerSuggestions() {
    customerSuggestions.hidden = true;
    customerSearch.setAttribute('aria-expanded', 'false');
    customerSearch.removeAttribute('aria-activedescendant');
    activeCustomerSuggestion = -1;
  }

  function selectCustomer(id) {
    const customer = state.customers.find((item) => String(item.id) === String(id));
    if (!customer) return;
    customerId.value = String(customer.id);
    customerSearch.value = `${customer.nome} · ${customer.telefone}`;
    customerSearch.setCustomValidity('');
    hideCustomerSuggestions();
  }

  function showCustomerSuggestions() {
    const term = customerSearch.value.trim().toLocaleLowerCase('pt-BR');
    customerId.value = '';
    activeCustomerSuggestion = -1;
    customerSearch.removeAttribute('aria-activedescendant');
    if (!term) {
      hideCustomerSuggestions();
      return;
    }

    const matches = state.customers.filter((customer) =>
      `${customer.nome} ${customer.telefone}`.toLocaleLowerCase('pt-BR').includes(term)
    );
    customerSuggestions.innerHTML = matches.length
      ? matches.map((customer) => `
        <button id="cliente-option-${customer.id}" class="customer-suggestion" type="button" role="option" aria-selected="false" data-customer-id="${customer.id}">
          <strong>${escapeHtml(customer.nome)}</strong>
          <span>${escapeHtml(customer.telefone)}</span>
        </button>`).join('')
      : '<div class="customer-suggestions-empty">Nenhum cliente encontrado.</div>';
    customerSuggestions.hidden = false;
    customerSearch.setAttribute('aria-expanded', 'true');
    customerSuggestions.querySelectorAll('[data-customer-id]').forEach((option) => {
      option.addEventListener('click', () => selectCustomer(option.dataset.customerId));
    });
  }

  function moveCustomerSuggestion(direction) {
    const options = [...customerSuggestions.querySelectorAll('[data-customer-id]')];
    if (!options.length) return;
    activeCustomerSuggestion = (activeCustomerSuggestion + direction + options.length) % options.length;
    options.forEach((option, index) => option.setAttribute('aria-selected', String(index === activeCustomerSuggestion)));
    customerSearch.setAttribute('aria-activedescendant', options[activeCustomerSuggestion].id);
    options[activeCustomerSuggestion].scrollIntoView({ block: 'nearest' });
  }

  customerSearch.addEventListener('input', () => {
    customerSearch.setCustomValidity('');
    showCustomerSuggestions();
  });
  customerSearch.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' && !customerSuggestions.hidden) {
      event.preventDefault();
      moveCustomerSuggestion(1);
    } else if (event.key === 'ArrowUp' && !customerSuggestions.hidden) {
      event.preventDefault();
      moveCustomerSuggestion(-1);
    } else if (event.key === 'Enter' && activeCustomerSuggestion >= 0) {
      event.preventDefault();
      const option = customerSuggestions.querySelectorAll('[data-customer-id]')[activeCustomerSuggestion];
      selectCustomer(option.dataset.customerId);
    } else if (event.key === 'Escape') {
      hideCustomerSuggestions();
    }
  });
  modal.addEventListener('click', (event) => {
    if (!event.target.closest('.customer-picker')) hideCustomerSuggestions();
  });

  modal.querySelector('[data-create-inline-customer]').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    const nome = form.elements.novoNome.value.trim();
    const telefone = form.elements.novoTelefone.value.trim();
    if (!nome || !telefone) {
      toast('Preencha nome e telefone do cliente.', 'error');
      return;
    }
    button.disabled = true;
    try {
      const customer = await request('/clientes', { method: 'POST', body: JSON.stringify({ nome, telefone }) });
      customerId.value = String(customer.id);
      customerSearch.value = `${customer.nome} · ${customer.telefone}`;
      customerSearch.setCustomValidity('');
      hideCustomerSuggestions();
      form.elements.novoNome.value = '';
      form.elements.novoTelefone.value = '';
      toast('Cliente cadastrado e selecionado.');
      await loadData();
    } catch (error) {
      formError(form, error);
    } finally { button.disabled = false; }
  });

  async function findSlots() {
    const consulta = ++consultaAtual;
    selectedSlot = null;
    form.elements.inicio.value = '';
    const services = selectedIds();
    const profissionalId = form.elements.profissionalId.value;
    const enteredDate = form.elements.data.value.trim();
    const date = parseDateFromInput(enteredDate);
    if (!services.length || !profissionalId || !date) {
      form.elements.data.setCustomValidity(date === null ? 'Informe uma data válida no formato DD/MM/AAAA.' : '');
      slots.innerHTML = date === null
        ? '<span class="inline-error">Informe uma data válida no formato DD/MM/AAAA.</span>'
        : '<span class="hint">Escolha profissional, serviços e data.</span>';
      return;
    }
    form.elements.data.setCustomValidity('');
    form.elements.data.value = formatDateForInput(date);
    const duration = [...form.querySelectorAll('input[name="servicoIds"]:checked')].reduce((sum, input) => sum + Number(input.dataset.duration), 0);
    modal.querySelector('#duration-hint').textContent = `Duração estimada: ${duration} min · Total: ${money([...form.querySelectorAll('input[name="servicoIds"]:checked')].reduce((sum, input) => sum + Number(input.dataset.price), 0))}`;
    slots.innerHTML = '<span class="hint">Consultando disponibilidade...</span>';
    const query = new URLSearchParams({ profissionalId, data: date, servicoIds: services.join(',') });
    try {
      const result = await request(`/agendamentos/disponibilidade?${query}`);
      if (consulta !== consultaAtual || !form.isConnected) return;
      slots.innerHTML = result.horarios.length
        ? result.horarios.map((iso) => `<button type="button" class="slot" data-slot="${iso}">${formatTime(iso)}</button>`).join('')
        : '<span class="hint">Não há horários livres para esta duração e data. Tente outra data ou profissional.</span>';
      slots.querySelectorAll('[data-slot]').forEach((button) => button.addEventListener('click', () => {
        slots.querySelector('.selected')?.classList.remove('selected');
        button.classList.add('selected');
        selectedSlot = button.dataset.slot;
        form.elements.inicio.value = selectedSlot;
      }));
    } catch (error) {
      if (consulta !== consultaAtual || !form.isConnected) return;
      slots.innerHTML = `<span class="inline-error">${escapeHtml(error.message)}</span>`;
    }
  }

  form.querySelectorAll('select, input[name="data"], input[type="checkbox"]').forEach((input) => input.addEventListener('change', findSlots));
  form.elements.data.addEventListener('input', () => form.elements.data.setCustomValidity(''));
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!customerId.value) {
      customerSearch.setCustomValidity('Selecione um cliente nas opções da lista.');
      customerSearch.reportValidity();
      return;
    }
    const date = parseDateFromInput(form.elements.data.value);
    if (!date) {
      form.elements.data.setCustomValidity('Informe uma data válida no formato DD/MM/AAAA.');
      form.elements.data.reportValidity();
      return;
    }
    if (!selectedSlot) {
      toast('Escolha um horário disponível antes de confirmar.', 'error');
      return;
    }
    const payload = {
      clienteId: Number(customerId.value),
      profissionalId: Number(form.elements.profissionalId.value),
      inicio: selectedSlot,
      servicoIds: selectedIds().map(Number),
    };
    const submit = form.querySelector('button[type="submit"], .form-footer .button:not(.secondary)');
    submit.disabled = true;
    try {
      await request('/agendamentos', { method: 'POST', body: JSON.stringify(payload) });
      modal.remove();
      state.filters = { data: '', busca: '', status: 'AGENDADO' };
      await refresh();
      toast('Horário agendado. Confira os detalhes na agenda.');
    } catch (error) {
      formError(form, error);
      submit.disabled = false;
    }
  });
}

function openProfessionalForm() {
  const modal = showModal('Adicionar profissional', `<form id="professional-form">${field('Nome completo', 'nome', 'text', '', true, 'Nome do profissional')}<div class="form-footer"><button type="button" class="button secondary" data-close-modal>Cancelar</button><button class="button">Adicionar</button></div></form>`, 'EQUIPE');
  modal.querySelector('form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    try {
      await request('/profissionais', { method: 'POST', body: JSON.stringify({ nome: form.elements.nome.value }) });
      modal.remove();
      await refresh();
      toast('Profissional adicionado.');
    } catch (error) { formError(form, error); }
  });
}

function openServiceForm(service) {
  const editing = Boolean(service);
  const modal = showModal(editing ? 'Editar serviço' : 'Novo serviço', `<form id="service-form"><div class="form-grid">
    ${field('Nome', 'nome', 'text', service?.nome || '', true, 'Ex.: Corte tradicional')}
    ${field('Preço (R$)', 'preco', 'number', service?.preco ?? '', true)}
    ${field('Duração (minutos)', 'duracaoMin', 'number', service?.duracaoMin ?? '', true)}
  </div><p class="hint" style="margin-top:12px">O novo preço é aplicado a futuros agendamentos. O histórico mantém o valor originalmente cobrado.</p><div class="form-footer"><button type="button" class="button secondary" data-close-modal>Cancelar</button><button class="button">Salvar serviço</button></div></form>`, 'CATÁLOGO');
  const form = modal.querySelector('form');
  form.elements.preco.min = '0.01';
  form.elements.preco.step = '0.01';
  form.elements.duracaoMin.min = '5';
  form.elements.duracaoMin.step = '1';
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      const payload = {
        nome: form.elements.nome.value.trim(),
        preco: Number(form.elements.preco.value),
        duracaoMin: Number(form.elements.duracaoMin.value),
      };
      await request(editing ? `/servicos/${service.id}` : '/servicos', { method: editing ? 'PATCH' : 'POST', body: JSON.stringify(payload) });
      modal.remove();
      await refresh();
      toast(editing ? 'Serviço atualizado.' : 'Serviço cadastrado.');
    } catch (error) { formError(form, error); }
  });
}

async function finishAppointment(id) {
  const appointment = state.appointments.find((item) => item.id === Number(id));
  if (!appointment) return;
  const modal = showModal('Como terminou o atendimento?', `<p class="muted" style="font-size:12px">Cliente: <strong>${escapeHtml(appointment.cliente?.nome || '—')}</strong> · ${formatDate(appointment.inicio, { day: '2-digit', month: 'long' })} às ${formatTime(appointment.inicio)}. Escolha um desfecho; essa ação não pode ser desfeita.</p><div class="form-grid"><button class="button" data-status="CONCLUIDO">✓ Concluído</button><button class="button secondary" data-status="FALTOU">Cliente faltou</button><button class="button danger" data-status="CANCELADO">Cancelar horário</button></div>`, 'FINALIZAR ATENDIMENTO');
  modal.querySelectorAll('[data-status]').forEach((button) => button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      await request(`/agendamentos/${appointment.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: button.dataset.status }) });
      modal.remove();
      await refresh();
      toast('Desfecho registrado. O histórico foi preservado.');
    } catch (error) {
      button.disabled = false;
      const errorElement = document.createElement('div');
      errorElement.className = 'inline-error';
      errorElement.textContent = error.message;
      modal.querySelector('.modal-header').after(errorElement);
    }
  }));
}

document.addEventListener('click', async (event) => {
  const pageButton = event.target.closest('[data-page]');
  if (pageButton) {
    state.page = pageButton.dataset.page;
    state.filters = { data: '', busca: '', status: state.page === 'agendamentos' ? 'AGENDADO' : '' };
    renderShell();
    renderPage();
    return;
  }
  const action = event.target.closest('[data-action]')?.dataset.action;
  if (action === 'new-company' && state.usuario?.podeCriarEmpresa) openCompanyForm();
  if (action === 'edit-company' && podeAdministrar()) openCompanyForm(state.empresa);
  if (action === 'switch-company') {
    limparEmpresa();
    app.innerHTML = '<main class="loading-screen"><p>Buscando suas empresas…</p></main>';
    await companyScreen();
  }
  if (action === 'logout') {
    try {
      await request('/auth/logout', { method: 'POST' });
      voltarAoLogin();
    } catch (error) {
      if (state.usuario) toast(error.message, 'error');
    }
    return;
  }
  if (action === 'new-appointment') openAppointmentForm();
  if (action === 'new-customer') openCustomerForm();
  if (action === 'new-professional' && podeAdministrar()) openProfessionalForm();
  if (action === 'new-service' && podeAdministrar()) openServiceForm();
  const companyId = event.target.closest('[data-company]')?.dataset.company;
  if (companyId) await chooseCompany(companyId);
  const finishId = event.target.closest('[data-finish]')?.dataset.finish;
  if (finishId) finishAppointment(finishId);
  const customerId = event.target.closest('[data-new-for-customer]')?.dataset.newForCustomer;
  if (customerId) openAppointmentForm(customerId);
  const serviceId = event.target.closest('[data-edit-service]')?.dataset.editService;
  if (serviceId && podeAdministrar()) openServiceForm(state.services.find((service) => service.id === Number(serviceId)));
  const professionalToggle = event.target.closest('[data-toggle-professional]');
  if (professionalToggle && podeAdministrar()) {
    professionalToggle.disabled = true;
    try {
      await request(`/profissionais/${professionalToggle.dataset.toggleProfessional}`, {
        method: 'PATCH', body: JSON.stringify({ ativo: professionalToggle.dataset.next === 'true' }),
      });
      await refresh();
      toast(professionalToggle.dataset.next === 'true' ? 'Profissional reativado.' : 'Profissional desativado; o histórico permanece.');
    } catch (error) {
      professionalToggle.disabled = false;
      toast(error.message, 'error');
    }
  }
});

document.addEventListener('input', (event) => {
  const filter = event.target.dataset.filter;
  if (!filter) return;
  if (filter === 'data') {
    event.target.setCustomValidity('');
    return;
  }
  state.filters[filter] = event.target.value;
  if (filter === 'busca' && ['clientes', 'agendamentos'].includes(state.page)) {
    const position = event.target.selectionStart;
    renderPage();
    const next = document.querySelector(`[data-filter="${filter}"]`);
    next?.focus();
    next?.setSelectionRange(position, position);
  }
});
document.addEventListener('change', (event) => {
  const filter = event.target.dataset.filter;
  if (!filter) return;
  if (filter === 'data') {
    const date = parseDateFromInput(event.target.value);
    if (date === null) {
      event.target.setCustomValidity('Informe uma data válida no formato DD/MM/AAAA.');
      event.target.reportValidity();
      return;
    }
    event.target.setCustomValidity('');
    state.filters.data = date;
  } else {
    state.filters[filter] = event.target.value;
  }
  renderPage();
});

iniciar();
