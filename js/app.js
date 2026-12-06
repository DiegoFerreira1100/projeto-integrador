// ============================================
// APP.JS - Inicialização
// Os dados NÃO ficam mais no localStorage: tudo vem do Firestore depois do login.
// ============================================

document.addEventListener('DOMContentLoaded', () => {
    // Remove restos das versões antigas (sessão e usuários locais com senha em texto puro)
    Database.limparChavesObsoletas();

    Periodos.init();
    Calendar.init();
    Auth.init(); // decide entre tela de login e sistema, e inicia a leitura dos dados

    // Atualiza as telas quando os dados mudam no servidor (inclusive por outros usuários)
    Database.onChange((tipo) => {
        const secao = Navigation.getCurrentSection();

        if (tipo === 'cadastros') {
            UI.renderListasCadastros();
            Navigation.updateQuickInfo();
            if (secao === 'reservas' || secao === 'monitoria') Reservations.renderAll();
        } else if (tipo === 'marcacoes' || tipo === 'periodos') {
            Calendar.generateAll();
            if (secao === 'cadastros') Periodos.renderizarInterface();
            if (secao === 'reservas' || secao === 'monitoria') Reservations.renderAll();
        }
    });

    // Elementos role="button" (logo/título do cabeçalho) também respondem a Enter e Espaço
    document.addEventListener('keydown', (e) => {
        if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role="button"][tabindex]')) {
            e.preventDefault();
            e.target.click();
        }
    });

    // Fecha o menu de feriado/evento ao clicar fora
    document.addEventListener('click', (e) => {
        if (!e.target.closest('#custom-menu')) UI.fecharMenuContexto();
    });
    // Evita o menu do navegador sobre os dias do calendário (o do sistema é aberto pelo Calendar)
    document.addEventListener('contextmenu', (e) => {
        if (e.target.closest('.calendar-day') && !e.target.closest('.empty')) e.preventDefault();
    });
});

// ===== BACKUP =====
async function exportarDados() {
    try {
        const backup = await Database.exportarBackup();
        const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `backup-portal-${Utils.hojeISO()}.json`;
        a.click();
        URL.revokeObjectURL(url);
        UI.showNotification('Backup exportado com sucesso!', 'sucesso');
    } catch (e) {
        console.error(e);
        UI.showNotification('Não foi possível exportar o backup (verifique suas permissões).', 'erro');
    }
}

function importarDados() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
            let backup;
            try { backup = JSON.parse(ev.target.result); }
            catch (err) { UI.showNotification('Arquivo de backup inválido!', 'erro'); return; }

            UI.showConfirmModal('Importar Backup',
                'Os dados do arquivo serão gravados no sistema online.<br><br>' +
                '<span style="color:#dc2626;">Registros com o mesmo identificador serão sobrescritos.</span>',
                async () => {
                    const r = await Database.importarBackup(backup);
                    UI.showNotification(r.mensagem, r.sucesso ? 'sucesso' : 'erro');
                });
        };
        reader.readAsText(file);
    };
    input.click();
}

window.exportarDados = exportarDados;
window.importarDados = importarDados;
window.atualizarInfoRapida = () => Navigation.updateQuickInfo();

console.log('Portal Escolar v4.0 - EEEP Comendador Miguel Gurgel');
