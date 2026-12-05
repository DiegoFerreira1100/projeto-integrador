// ============================================
// PERIODOS.JS - Gestão de Períodos Letivos (dados no Firestore)
// Correções: datas em horário local (segunda-feira não vira domingo),
// vários períodos ativos ao mesmo tempo, seletor de ano preenchido.
// ============================================

const Periodos = (function() {
    const esc = Utils.escapar;

    const DIAS_SEMANA = [
        { id: 1, nome: 'Segunda', abreviado: 'SEG' },
        { id: 2, nome: 'Terça', abreviado: 'TER' },
        { id: 3, nome: 'Quarta', abreviado: 'QUA' },
        { id: 4, nome: 'Quinta', abreviado: 'QUI' },
        { id: 5, nome: 'Sexta', abreviado: 'SEX' },
        { id: 6, nome: 'Sábado', abreviado: 'SÁB' }
    ];

    const MESES = [
        'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
        'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
    ];

    // ===== INICIALIZAÇÃO =====
    function init() {
        popularControles();
    }

    // O select de ano do "Controle de Visualização" estava vazio (a função que
    // o preenchia nunca existiu), então o botão Aplicar sempre dava erro.
    function popularControles() {
        const mes = document.getElementById('controle-mes');
        const ano = document.getElementById('controle-ano');
        if (!mes || !ano) return;

        const hoje = new Date();
        if (ano.options.length === 0) {
            for (let a = hoje.getFullYear() - 2; a <= hoje.getFullYear() + 4; a++) ano.add(new Option(a, a));
        }
        mes.value = hoje.getMonth();
        ano.value = hoje.getFullYear();
    }

    function getPeriodos() {
        return Database.getPeriodos();
    }

    // ===== RENDERIZAÇÃO =====
    function renderizarInterface() {
        const container = document.getElementById('periodos-container');
        if (!container) return;

        const periodos = getPeriodos();
        if (periodos.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <span class="empty-icon">📅</span>
                    <p>Nenhum período letivo cadastrado</p>
                    <p class="empty-hint">Clique em "Novo Período" para começar</p>
                </div>`;
            return;
        }

        container.innerHTML = periodos.map(p => {
            const dias = (p.diasSemana || []).map(d => (DIAS_SEMANA.find(x => x.id === d) || {}).abreviado || '').join(', ');
            const id = esc(p.id);
            return `
                <div class="periodo-card ${p.ativo ? 'ativo' : 'inativo'}">
                    <div class="periodo-header">
                        <div class="periodo-titulo">
                            <h4>${esc(p.nome)}</h4>
                            <span class="periodo-tipo-badge">${esc(p.tipo || 'Personalizado')}</span>
                        </div>
                        <span class="periodo-status">${p.ativo ? '✅ Ativo' : '⏸️ Inativo'}</span>
                    </div>
                    <div class="periodo-datas"><span>📅 ${Utils.formatarData(p.dataInicio)} - ${Utils.formatarData(p.dataFim)}</span></div>
                    <div class="periodo-dias">
                        <span class="periodo-dias-label">Dias com aula:</span>
                        <span class="periodo-dias-valor">${dias}</span>
                    </div>
                    ${p.observacoes ? `<div class="periodo-obs"><small>📝 ${esc(p.observacoes)}</small></div>` : ''}
                    <div class="periodo-acoes">
                        <button class="btn-small ${p.ativo ? 'btn-desativar' : 'btn-ativar'}" data-periodo-acao="ativar" data-id="${id}">
                            ${p.ativo ? '🔴 Desativar' : '🟢 Ativar'}
                        </button>
                        <button class="btn-small btn-duplicar" data-periodo-acao="duplicar" data-id="${id}">📋 Duplicar</button>
                        <button class="btn-small btn-excluir" data-periodo-acao="excluir" data-id="${id}">🗑️ Excluir</button>
                    </div>
                </div>`;
        }).join('');
    }

    document.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-periodo-acao]');
        if (!btn) return;
        const { periodoAcao, id } = btn.dataset;
        if (periodoAcao === 'ativar') ativarPeriodo(id);
        else if (periodoAcao === 'duplicar') duplicarPeriodo(id);
        else if (periodoAcao === 'excluir') excluirPeriodo(id);
    });

    // ===== CONTROLES DE MÊS/ANO =====
    function aplicarMesAno() {
        const mes = document.getElementById('controle-mes')?.value;
        const ano = document.getElementById('controle-ano')?.value;

        if (mes === '' || mes == null || !ano) {
            UI.showNotification('Escolha o mês e o ano!', 'erro');
            return;
        }
        Calendar.setMonth(mes);
        Calendar.setYear(ano);
        UI.showNotification(`Visualização alterada para ${MESES[mes]} ${ano}`, 'sucesso');
    }

    // ===== MODAIS =====
    const gradeDias = () => DIAS_SEMANA.map(d => `
        <label class="dia-checkbox">
            <input type="checkbox" value="${d.id}" ${d.id <= 5 ? 'checked' : ''}> ${d.nome}
        </label>`).join('');

    function abrirModal(html) {
        const modal = document.createElement('div');
        modal.className = 'modal-overlay';
        modal.innerHTML = `<div class="modal-box periodo-modal">${html}</div>`;
        document.body.appendChild(modal);
        return modal;
    }

    function mostrarModalNovoPeriodo() {
        abrirModal(`
            <h3>➕ Novo Período Letivo</h3>
            <div class="form-group">
                <label>Nome do Período</label>
                <input type="text" id="periodo-nome" placeholder="Ex: 1º Semestre ${new Date().getFullYear()}">
            </div>
            <div class="form-row">
                <div class="form-group"><label>Data Início</label><input type="date" id="periodo-inicio"></div>
                <div class="form-group"><label>Data Fim</label><input type="date" id="periodo-fim"></div>
            </div>
            <div class="form-group">
                <label>Dias da Semana (com aula)</label>
                <div class="dias-semana-grid">${gradeDias()}</div>
            </div>
            <div class="form-group">
                <label>Observações (opcional)</label>
                <input type="text" id="periodo-obs" placeholder="Ex: Semestre com feriados">
            </div>
            <div class="modal-footer">
                <button class="btn-secondary" onclick="Periodos.fecharModal(this)">Cancelar</button>
                <button class="btn-primary" onclick="Periodos.salvarNovoPeriodo(this)">Salvar Período</button>
            </div>`);
    }

    function mostrarModalSemestre() {
        const ano = new Date().getFullYear();
        abrirModal(`
            <h3>📆 Adicionar Semestre</h3>
            <div class="form-group">
                <label>Selecione o Semestre</label>
                <select id="semestre-select">
                    <option value="1">1º Semestre (Fev - Jun)</option>
                    <option value="2">2º Semestre (Jul - Nov)</option>
                </select>
            </div>
            <div class="form-group">
                <label>Ano</label>
                <input type="number" id="semestre-ano" value="${ano}" min="2020" max="2040">
            </div>
            <div class="form-group">
                <label>Dias da Semana (com aula)</label>
                <div class="dias-semana-grid">${gradeDias()}</div>
            </div>
            <div class="modal-footer">
                <button class="btn-secondary" onclick="Periodos.fecharModal(this)">Cancelar</button>
                <button class="btn-primary" onclick="Periodos.salvarSemestre(this)">Adicionar Semestre</button>
            </div>`);
    }

    function mostrarModalMesCompleto() {
        const hoje = new Date();
        abrirModal(`
            <h3>📅 Adicionar Mês Inteiro</h3>
            <div class="form-group">
                <label>Selecione o Mês</label>
                <select id="mes-select">
                    ${MESES.map((m, i) => `<option value="${i}" ${i === hoje.getMonth() ? 'selected' : ''}>${m}</option>`).join('')}
                </select>
            </div>
            <div class="form-group">
                <label>Ano</label>
                <input type="number" id="mes-ano" value="${hoje.getFullYear()}" min="2020" max="2040">
            </div>
            <div class="form-group">
                <label>Dias da Semana (com aula)</label>
                <div class="dias-semana-grid">${gradeDias()}</div>
            </div>
            <div class="modal-footer">
                <button class="btn-secondary" onclick="Periodos.fecharModal(this)">Cancelar</button>
                <button class="btn-primary" onclick="Periodos.salvarMesCompleto(this)">Adicionar Mês</button>
            </div>`);
    }

    // ===== SALVAR =====
    function diasMarcados(modal) {
        return [...modal.querySelectorAll('.dias-semana-grid input:checked')].map(cb => parseInt(cb.value, 10));
    }

    function novoId() {
        return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    }

    // O primeiro período criado já nasce ativo; os demais, inativos
    function nascerAtivo() {
        return !getPeriodos().some(p => p.ativo);
    }

    async function gravarNovo(btn, periodo) {
        const r = await Database.salvarPeriodo(periodo);
        if (r.sucesso) {
            fecharModal(btn);
            UI.showNotification(`${periodo.nome} adicionado com sucesso!`, 'sucesso');
        }
    }

    function salvarNovoPeriodo(btn) {
        const modal = btn.closest('.modal-overlay');
        const nome = Utils.limparNome(modal.querySelector('#periodo-nome').value);
        const inicio = modal.querySelector('#periodo-inicio').value;
        const fim = modal.querySelector('#periodo-fim').value;
        const obs = Utils.limparNome(modal.querySelector('#periodo-obs').value);
        const dias = diasMarcados(modal);

        if (!nome || !inicio || !fim || dias.length === 0) {
            UI.showNotification('Preencha todos os campos obrigatórios!', 'erro');
            return;
        }
        if (inicio > fim) { // datas ISO comparam corretamente como texto
            UI.showNotification('Data de início não pode ser maior que data fim!', 'erro');
            return;
        }
        gravarNovo(btn, {
            id: novoId(), nome, tipo: 'Personalizado', dataInicio: inicio, dataFim: fim,
            diasSemana: dias, observacoes: obs, ativo: nascerAtivo(), criadoEm: new Date().toISOString()
        });
    }

    function salvarSemestre(btn) {
        const modal = btn.closest('.modal-overlay');
        const semestre = modal.querySelector('#semestre-select').value;
        const ano = parseInt(modal.querySelector('#semestre-ano').value, 10);
        const dias = diasMarcados(modal);

        if (!ano || dias.length === 0) {
            UI.showNotification('Informe o ano e ao menos um dia da semana!', 'erro');
            return;
        }
        const primeiro = semestre === '1';
        gravarNovo(btn, {
            id: novoId(),
            nome: `${primeiro ? '1º' : '2º'} Semestre ${ano}`,
            tipo: 'Semestre',
            dataInicio: primeiro ? `${ano}-02-01` : `${ano}-07-01`,
            dataFim: primeiro ? `${ano}-06-30` : `${ano}-11-30`,
            diasSemana: dias, observacoes: `Semestre letivo ${ano}`,
            ativo: nascerAtivo(), criadoEm: new Date().toISOString()
        });
    }

    function salvarMesCompleto(btn) {
        const modal = btn.closest('.modal-overlay');
        const mes = parseInt(modal.querySelector('#mes-select').value, 10);
        const ano = parseInt(modal.querySelector('#mes-ano').value, 10);
        const dias = diasMarcados(modal);

        if (!ano || dias.length === 0) {
            UI.showNotification('Informe o ano e ao menos um dia da semana!', 'erro');
            return;
        }
        const ultimoDia = new Date(ano, mes + 1, 0).getDate();
        const mm = String(mes + 1).padStart(2, '0');
        gravarNovo(btn, {
            id: novoId(),
            nome: `${MESES[mes]} ${ano}`,
            tipo: 'Mês',
            dataInicio: `${ano}-${mm}-01`,
            dataFim: `${ano}-${mm}-${String(ultimoDia).padStart(2, '0')}`,
            diasSemana: dias, observacoes: `Mês completo de ${MESES[mes]}`,
            ativo: nascerAtivo(), criadoEm: new Date().toISOString()
        });
    }

    async function duplicarPeriodo(id) {
        const p = getPeriodos().find(x => x.id === id);
        if (!p) return;
        const r = await Database.salvarPeriodo({
            ...p, id: novoId(), nome: `${p.nome} (cópia)`, ativo: false, criadoEm: new Date().toISOString()
        });
        if (r.sucesso) UI.showNotification('Período duplicado com sucesso!', 'sucesso');
    }

    // Agora é possível manter VÁRIOS períodos ativos (ex.: os dois semestres do ano)
    async function ativarPeriodo(id) {
        const p = getPeriodos().find(x => x.id === id);
        if (!p) return;
        const r = await Database.salvarPeriodo({ ...p, ativo: !p.ativo });
        if (r.sucesso) UI.showNotification(`Período "${p.nome}" ${p.ativo ? 'desativado' : 'ativado'}!`, 'sucesso');
    }

    function excluirPeriodo(id) {
        const p = getPeriodos().find(x => x.id === id);
        if (!p) return;
        UI.showConfirmModal('Excluir Período',
            `Tem certeza que deseja excluir o período <strong>${esc(p.nome)}</strong>?`,
            async () => {
                const r = await Database.excluirPeriodo(id);
                if (r.sucesso) UI.showNotification('Período removido!', 'sucesso');
            });
    }

    // ===== CONSULTAS =====
    function getPeriodosAtivos() {
        return getPeriodos().filter(p => p.ativo);
    }

    // Compat.: primeiro período ativo
    function getPeriodoAtivo() {
        return getPeriodosAtivos()[0];
    }

    // Dia letivo = dentro de ALGUM período ativo E em um dia da semana com aula.
    // Sem nenhum período ativo, todos os dias são liberados (comportamento original).
    function isDiaLetivo(dateStr) {
        const ativos = getPeriodosAtivos();
        if (ativos.length === 0) return true;

        const diaSemana = Utils.lerISO(dateStr).getDay(); // local: segunda continua segunda
        if (diaSemana === 0) return false;

        return ativos.some(p =>
            dateStr >= p.dataInicio && dateStr <= p.dataFim && (p.diasSemana || []).includes(diaSemana));
    }

    function fecharModal(btn) {
        btn.closest('.modal-overlay')?.remove();
    }

    return {
        init, popularControles,
        isDiaLetivo, getPeriodoAtivo, getPeriodosAtivos,
        renderizarInterface,
        mostrarModalNovoPeriodo, mostrarModalSemestre, mostrarModalMesCompleto,
        salvarNovoPeriodo, salvarSemestre, salvarMesCompleto,
        duplicarPeriodo, ativarPeriodo, excluirPeriodo,
        aplicarMesAno, fecharModal
    };
})();

window.Periodos = Periodos;
