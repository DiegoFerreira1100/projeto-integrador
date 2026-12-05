// ============================================
// TURMAS.JS - Wrapper leve sobre Database
// Mantido apenas por compatibilidade
// ============================================

const Turmas = (function() {
    
    function init() {
        // Lista é renderizada pelo UI.renderListasCadastros
        if (typeof UI !== 'undefined' && UI.renderTurmas) {
            UI.renderTurmas();
        }
    }

    function cadastrarTurma() {
        // Delega para Database (fonte única)
        if (typeof Database !== 'undefined') {
            return Database.cadastrarTurma('new-turma-simples');
        }
        if (typeof UI !== 'undefined') {
            UI.showNotification('Módulo Database não disponível', 'erro');
        }
    }

    function removerTurma(index) {
        if (typeof Database !== 'undefined') {
            return Database.removerTurma(index);
        }
    }

    function renderizarLista() {
        if (typeof UI !== 'undefined' && UI.renderTurmas) {
            UI.renderTurmas();
        }
    }

    function getTurmas() {
        if (typeof Database !== 'undefined') {
            return Database.getData('turmas') || [];
        }
        return [];
    }

    return {
        init,
        cadastrarTurma,
        removerTurma,
        renderizarLista,
        getTurmas
    };
})();

window.Turmas = Turmas;
