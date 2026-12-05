// ============================================
// APP.JS - Arquivo Principal
// Versão Limpa e Estável
// ============================================

document.addEventListener('DOMContentLoaded', () => {
    console.log('Inicializando sistema...');

    try {
        if (typeof Database !== 'undefined') {
            Database.init();
            console.log('Database inicializado');
        }

        if (typeof Auth !== 'undefined') {
            Auth.init();
            console.log('Auth inicializado');
        }

        if (typeof Turmas !== 'undefined') {
            Turmas.init();
            console.log('Turmas inicializado');
        }

        if (typeof Periodos !== 'undefined') {
            Periodos.init();
            console.log('Periodos inicializado');
        }

        if (typeof Calendar !== 'undefined') {
            Calendar.init();
            console.log('Calendar inicializado');
        }

        if (typeof UI !== 'undefined') {
            setTimeout(() => {
                UI.renderListasCadastros();
            }, 150);
        }

        setTimeout(() => {
            atualizarInfoRapida();
        }, 250);

        console.log('Sistema inicializado com sucesso!');

    } catch (error) {
        console.error('Erro na inicialização:', error);
    }
});

/**
 * Atualiza o nome do usuário na interface
 */
function atualizarNomeUsuario(nome, perfil) {
    const welcomeUserName = document.getElementById('welcome-user-name');
    if (welcomeUserName) {
        welcomeUserName.textContent = nome || 'Usuário';
    }
    if (nome) {
        document.body.setAttribute('data-usuario-nome', nome);
        try {
            sessionStorage.setItem('portal_usuario_nome', nome);
        } catch (e) {}
    }
}

/**
 * Atualiza as informações rápidas no menu inicial
 */
function atualizarInfoRapida() {
    const dataDisplay = document.getElementById('current-date-display');
    if (dataDisplay) {
        const hoje = new Date();
        const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
        let dataStr = hoje.toLocaleDateString('pt-BR', options);
        dataStr = dataStr.charAt(0).toUpperCase() + dataStr.slice(1);
        const mesesMap = {
            'janeiro': 'Janeiro', 'fevereiro': 'Fevereiro', 'março': 'Março', 'marco': 'Março',
            'abril': 'Abril', 'maio': 'Maio', 'junho': 'Junho', 'julho': 'Julho',
            'agosto': 'Agosto', 'setembro': 'Setembro', 'outubro': 'Outubro',
            'novembro': 'Novembro', 'dezembro': 'Dezembro'
        };
        Object.keys(mesesMap).forEach(function (m) {
            dataStr = dataStr.replace(new RegExp('\\b' + m + '\\b', 'gi'), mesesMap[m]);
        });
        dataDisplay.textContent = dataStr;
    }

    // Contagem de professores
    const profCount = document.getElementById('professores-count');
    if (profCount && typeof Database !== 'undefined') {
        const professores = Database.getData('professores') || [];
        profCount.textContent = professores.length;
    }

    // Contagem de turmas
    const turmasCount = document.getElementById('turmas-count');
    if (turmasCount && typeof Database !== 'undefined') {
        const turmas = Database.getData('turmas') || [];
        turmasCount.textContent = turmas.length;
    }
}

// ===== BACKUP / EXPORT =====
function exportarDados() {
    if (typeof Database !== 'undefined' && Database.exportarBackup) {
        Database.exportarBackup();
        return;
    }
    // Fallback
    const dados = {};
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        dados[key] = localStorage.getItem(key);
    }
    const blob = new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'backup-portal-' + new Date().toISOString().slice(0, 10) + '.json';
    a.click();
    URL.revokeObjectURL(url);
}

function importarDados() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = function (e) {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = function (ev) {
            try {
                const dados = JSON.parse(ev.target.result);
                if (typeof Database !== 'undefined' && Database.importarBackup) {
                    Database.importarBackup(dados);
                } else {
                    Object.keys(dados).forEach(function (key) {
                        localStorage.setItem(key, typeof dados[key] === 'string' ? dados[key] : JSON.stringify(dados[key]));
                    });
                    window.location.reload();
                }
            } catch (err) {
                alert('Arquivo de backup inválido!');
            }
        };
        reader.readAsText(file);
    };
    input.click();
}

// ===== LIMPAR DADOS =====
function limparDadosSistema() {
    if (typeof Database !== 'undefined' && Database.limparDados) {
        Database.limparDados();
    } else if (typeof UI !== 'undefined') {
        UI.showConfirmModal(
            'Limpar Todos os Dados',
            'Tem certeza que deseja limpar todos os dados do sistema?<br><br><span style="color: #dc2626; font-weight: bold;">Esta ação não pode ser desfeita!</span>',
            function () {
                localStorage.clear();
                window.location.reload();
            }
        );
    }
}

// ===== GLOBAL EXPORTS =====
window.exportarDados = exportarDados;
window.importarDados = importarDados;
window.limparDadosSistema = limparDadosSistema;
window.atualizarInfoRapida = atualizarInfoRapida;
window.atualizarNomeUsuario = atualizarNomeUsuario;

// ===== VERSÃO DO SISTEMA =====
const SISTEMA = {
    nome: 'Portal Gestão Escolar',
    versao: '3.2-limpo',
    autor: 'Diego Ferreira',
    ano: new Date().getFullYear()
};

console.log(
    '==========================================\n' +
    ' ' + SISTEMA.nome + ' v' + SISTEMA.versao + '\n' +
    ' (c) ' + SISTEMA.ano + ' ' + SISTEMA.autor + '\n' +
    '=========================================='
);
