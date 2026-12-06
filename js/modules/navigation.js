// ============================================
// NAVEGAÇÃO entre seções
// Correção: o nome em "Bem-vindo, ..." era sobrescrito por "servidor" porque lia
// uma sessão antiga do localStorage que não existe mais.
// ============================================

const Navigation = (function() {

    const SECOES = { menu: 'main-menu', cadastros: 'sec-cadastros', reservas: 'sec-reservas', monitoria: 'sec-monitoria' };

    function showSection(id) {
        // Tela de configurações é só para coordenador (a proteção real está nas regras do Firestore)
        if (id === 'cadastros' && typeof Auth !== 'undefined' && !Auth.ehCoordenador()) {
            UI.showNotification('Apenas coordenadores acessam esta área.', 'erro');
            return;
        }

        document.querySelectorAll('.app-section').forEach(s => s.classList.remove('active'));

        const targetId = SECOES[id] || (id.startsWith('sec-') ? id : `sec-${id}`);
        const target = document.getElementById(targetId);
        if (!target) {
            console.error('Seção não encontrada:', targetId);
            return;
        }
        target.classList.add('active');

        if (id === 'monitoria') initMonitoria();
        else if (id === 'cadastros') initCadastros();
        else if (id === 'reservas') initReservas();
        else if (id === 'menu') initMenu();

        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function initMonitoria() {
        Calendar.initControls('monitoria');
        Calendar.generateMonitoriaCalendar();
        Calendar.updateDateDisplay();
        Reservations.renderMonitoria();
        updateCurrentMonitoriaDisplay();
    }

    function initCadastros() {
        UI.renderListasCadastros();
        Periodos.popularControles();
        Periodos.renderizarInterface();
    }

    function initReservas() {
        Calendar.initControls('reserva');
        Calendar.generateReservaCalendar();
        Calendar.updateDateDisplay();
        Reservations.renderTable();
        updateCurrentLabDisplay();
    }

    function initMenu() {
        updateQuickInfo();
        updateWelcomeUser();
    }

    function updateCurrentLabDisplay() {
        const display = document.getElementById('current-lab-display');
        if (!display) return;
        const lab = Reservations.getCurrentLab();
        const name = display.querySelector('.current-lab-name');
        if (name) name.textContent = lab;
    }

    function updateCurrentMonitoriaDisplay() {
        const display = document.getElementById('current-monitoria-display');
        if (!display) return;
        const area = Reservations.getCurrentMonitoriaArea();
        const names = { Geral: 'Monitoria Geral', Lei: 'Monitor Lei', Hardware: 'Monitor Hardware', Multimídia: 'Monitor Multimeios' };
        const name = display.querySelector('.current-lab-name');
        if (name) name.textContent = names[area] || 'Monitoria Geral';
    }

    function updateQuickInfo() {
        const dataEl = document.getElementById('current-date-display');
        if (dataEl) {
            const hoje = new Date();
            dataEl.textContent = '';
            const principal = document.createElement('span');
            principal.className = 'info-date-main';
            principal.textContent = hoje.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' });   // ex.: 6 de dezembro
            const semana = document.createElement('span');
            semana.className = 'info-date-weekday';
            semana.textContent = hoje.toLocaleDateString('pt-BR', { weekday: 'long' }) + ', ' + hoje.getFullYear();   // ex.: domingo, 2026
            dataEl.append(principal, semana);
        }
        const prof = document.getElementById('professores-count');
        if (prof) prof.textContent = Database.getData('professores').length;
        const turmas = document.getElementById('turmas-count');
        if (turmas) turmas.textContent = Database.getData('turmas').length;
    }

    function updateWelcomeUser() {
        const el = document.getElementById('welcome-user-name');
        const usuario = typeof Auth !== 'undefined' ? Auth.getUsuario() : null;
        if (el) el.textContent = usuario && usuario.nome ? usuario.nome : 'servidor';
    }

    function openLab(labName) {
        const botoes = [...document.querySelectorAll('.btn-lab')];
        const alvo = botoes.find(b => b.textContent.includes(labName.replace('Lab ', '')));
        Reservations.changeLab(labName, alvo || null);
        showSection('reservas');
    }

    function goBack() { showSection('menu'); }

    function getCurrentSection() {
        const ativa = document.querySelector('.app-section.active');
        if (!ativa) return null;
        return Object.keys(SECOES).find(k => SECOES[k] === ativa.id) || ativa.id;
    }

    return {
        showSection, openLab, goBack, getCurrentSection,
        updateQuickInfo, updateWelcomeUser, updateCurrentLabDisplay, updateCurrentMonitoriaDisplay,
        initMonitoria, initCadastros, initReservas, initMenu
    };
})();

window.Navigation = Navigation;
