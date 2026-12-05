// ============================================
// UI.JS - Interface do Usuário
// Todo texto vindo do usuário passa por Utils.escapar antes de entrar no HTML.
// Botões das listas usam data-atributos + um único ouvinte de clique
// (antes: nomes dentro de onclick="...('${nome}')", que quebrava com apóstrofo).
// ============================================

const UI = (function() {
    const esc = Utils.escapar;

    // ===== AUTENTICAÇÃO =====
    function toggleAuth(type) {
        const loginForm = document.getElementById('login-form');
        const signupForm = document.getElementById('signup-form');
        if (!loginForm || !signupForm) return;
        loginForm.style.display = type === 'signup' ? 'none' : 'block';
        signupForm.style.display = type === 'signup' ? 'block' : 'none';
    }

    function togglePassword(inputId) {
        const input = document.getElementById(inputId);
        if (input) input.type = input.type === 'password' ? 'text' : 'password';
    }

    function checkPasswordStrength(val) {
        const bar = document.getElementById('strength-bar');
        if (!bar) return;
        if (val.length === 0) bar.className = 'strength-bar';
        else if (val.length < 6) bar.className = 'strength-bar strength-weak';
        else if (val.length < 8) bar.className = 'strength-bar strength-medium';
        else bar.className = 'strength-bar strength-strong';
    }

    // ===== LISTAS DE CADASTRO =====
    function renderListasCadastros() {
        renderProfessores();
        renderTurmas();
        renderMonitoresPorTurma();
    }

    function renderProfessores() {
        const el = document.getElementById('list-professores');
        if (!el) return;
        const itens = Database.getData('professores');
        el.innerHTML = itens.length === 0
            ? '<li class="empty-message">Nenhum professor cadastrado</li>'
            : itens.map(nome => `
                <li class="list-item">
                    <span class="item-nome">👨‍🏫 ${esc(nome)}</span>
                    <button class="btn-delete" data-acao="remover-professor" data-nome="${esc(nome)}" title="Remover professor">
                        <span class="delete-icon">×</span>
                    </button>
                </li>`).join('');
    }

    function renderTurmas() {
        const el = document.getElementById('list-turmas-simples');
        if (!el) return;
        const itens = Database.getData('turmas');
        el.innerHTML = itens.length === 0
            ? '<li class="empty-message">Nenhuma turma cadastrada</li>'
            : itens.map(turma => `
                <li class="list-item">
                    <span class="item-nome">🏫 ${esc(turma)}</span>
                    <button class="btn-delete" data-acao="remover-turma" data-turma="${esc(turma)}" title="Remover turma">
                        <span class="delete-icon">×</span>
                    </button>
                </li>`).join('');
    }

    function renderMonitoresPorTurma() {
        const container = document.getElementById('monitores-container');
        if (!container) return;

        const turmas = Database.getData('turmas');
        if (turmas.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <span class="empty-icon">📚</span>
                    <p>Nenhuma turma cadastrada</p>
                    <p class="empty-hint">Cadastre uma turma primeiro</p>
                </div>`;
            return;
        }

        // Preserva o que o usuário já digitou nos campos ao redesenhar
        const digitado = {};
        container.querySelectorAll('.monitor-input').forEach(i => { digitado[i.dataset.turma] = i.value; });

        container.innerHTML = turmas.map((turma, idx) => {
            const monitores = Database.getMonitoresPorTurma(turma);
            const lista = monitores.length === 0
                ? '<p class="empty-monitores">Nenhum monitor cadastrado</p>'
                : monitores.map(m => `
                    <div class="monitor-item">
                        <span class="monitor-nome">👤 ${esc(m)}</span>
                        <button class="btn-delete-small" data-acao="remover-monitor" data-turma="${esc(turma)}" data-nome="${esc(m)}" title="Remover monitor">×</button>
                    </div>`).join('');
            return `
                <div class="turma-monitores-card">
                    <div class="turma-header">
                        <h4>📖 ${esc(turma)}</h4>
                        <span class="monitores-count">${monitores.length} monitor(es)</span>
                    </div>
                    <div class="monitores-list">${lista}</div>
                    <div class="add-monitor-form">
                        <input type="text" id="monitor-input-${idx}" class="monitor-input" data-turma="${esc(turma)}"
                               placeholder="Nome do monitor" value="${esc(digitado[turma] || '')}">
                        <button class="btn-add-monitor" data-acao="add-monitor" data-turma="${esc(turma)}" data-input="monitor-input-${idx}">
                            + Adicionar
                        </button>
                    </div>
                </div>`;
        }).join('');
    }

    // Ouvinte único para os botões das listas
    document.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-acao]');
        if (!btn) return;
        const { acao, nome, turma, input } = btn.dataset;
        if (acao === 'remover-professor') Database.removerProfessor(nome);
        else if (acao === 'remover-turma') Database.removerTurma(turma);
        else if (acao === 'remover-monitor') Database.removerMonitor(turma, nome);
        else if (acao === 'add-monitor') Database.cadastrarMonitor(turma, input);
    });

    // Enter nos campos de cadastro
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        const alvo = e.target;
        if (alvo.id === 'new-professor') Database.cadastrarProfessor('new-professor');
        else if (alvo.id === 'new-turma-simples') Database.cadastrarTurma('new-turma-simples');
        else if (alvo.classList && alvo.classList.contains('monitor-input')) Database.cadastrarMonitor(alvo.dataset.turma, alvo.id);
    });

    // ===== MODAL DE CONFIRMAÇÃO =====
    // titulo: texto puro. mensagemHtml: HTML (quem chama deve escapar nomes com Utils.escapar)
    function showConfirmModal(titulo, mensagemHtml, onConfirm, textoConfirmar) {
        document.querySelector('.confirm-modal-overlay')?.remove();

        const overlay = document.createElement('div');
        overlay.className = 'confirm-modal-overlay';
        overlay.innerHTML = `
            <div class="confirm-modal" role="dialog" aria-modal="true">
                <h3 class="confirm-modal-title"></h3>
                <div class="confirm-modal-message">${mensagemHtml}</div>
                <div class="confirm-modal-actions">
                    <button class="confirm-modal-btn confirm-modal-btn-cancel">Cancelar</button>
                    <button class="confirm-modal-btn confirm-modal-btn-confirm"></button>
                </div>
            </div>`;
        overlay.querySelector('.confirm-modal-title').textContent = titulo;
        overlay.querySelector('.confirm-modal-btn-confirm').textContent = textoConfirmar || 'Confirmar';

        const fechar = () => overlay.remove();
        overlay.querySelector('.confirm-modal-btn-cancel').addEventListener('click', fechar);
        overlay.querySelector('.confirm-modal-btn-confirm').addEventListener('click', () => {
            fechar();
            if (typeof onConfirm === 'function') onConfirm();
        });
        overlay.addEventListener('click', (e) => { if (e.target === overlay) fechar(); });

        document.body.appendChild(overlay);
        overlay.querySelector('.confirm-modal-btn-cancel').focus();
    }

    // ===== NOTIFICAÇÕES =====
    function showNotification(mensagem, tipo = 'info', duracao = 3500) {
        const container = document.getElementById('toast-container');
        if (!container) return;

        while (container.children.length > 4) container.removeChild(container.firstChild);

        const icones = { sucesso: '✅ ', erro: '❌ ', info: 'ℹ️ ' };
        const toast = document.createElement('div');
        toast.className = `toast ${tipo}`;
        toast.textContent = (icones[tipo] || '📌 ') + mensagem;
        container.appendChild(toast);

        setTimeout(() => {
            toast.style.animation = 'fadeOut 0.3s ease forwards';
            setTimeout(() => toast.remove(), 300);
        }, duracao);
    }

    // ===== UTILITÁRIOS =====
    function fecharMenuContexto() {
        const menu = document.getElementById('custom-menu');
        if (menu) menu.style.display = 'none';
    }

    return {
        toggleAuth, togglePassword, checkPasswordStrength,
        renderListasCadastros, renderProfessores, renderTurmas, renderMonitoresPorTurma,
        showConfirmModal, showNotification,
        fecharMenuContexto,
        formatarData: Utils.formatarData
    };
})();

window.UI = UI;
