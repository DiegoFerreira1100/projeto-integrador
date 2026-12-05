// ============================================
// RELATORIOS.JS - Geração de Relatórios
// Correções:
//  - data/lab/posto eram extraídos "quebrando" a chave do localStorage em '-'
//    (data saía como "2026" e a coluna Posto mostrava a área)
//  - dados agora vêm do Firestore e respeitam o(s) período(s) ativo(s)
//  - janela aberta no clique (não é bloqueada como pop-up) e nomes escapados
// ============================================

const Relatorios = (function() {
    const esc = Utils.escapar;

    function mostrarMenuRelatorios() {
        const modal = document.createElement('div');
        modal.className = 'modal-overlay';
        modal.innerHTML = `
            <div class="modal-box relatorio-modal">
                <h3>📊 Relatórios</h3>
                <p class="modal-description">Selecione o tipo de relatório desejado</p>
                <div class="relatorio-opcoes">
                    <div class="relatorio-card" onclick="Relatorios.gerarRelatorio('laboratorios')">
                        <span class="relatorio-icon">🧪</span><h4>Uso dos Laboratórios</h4><p>Reservas por laboratório e período</p>
                    </div>
                    <div class="relatorio-card" onclick="Relatorios.gerarRelatorio('monitores')">
                        <span class="relatorio-icon">👥</span><h4>Escala de Monitores</h4><p>Postos ocupados por data</p>
                    </div>
                    <div class="relatorio-card" onclick="Relatorios.gerarRelatorio('professores')">
                        <span class="relatorio-icon">👨‍🏫</span><h4>Professores</h4><p>Frequência de uso dos laboratórios</p>
                    </div>
                    <div class="relatorio-card" onclick="Relatorios.gerarRelatorio('geral')">
                        <span class="relatorio-icon">📈</span><h4>Relatório Geral</h4><p>Visão completa do período</p>
                    </div>
                </div>
                <div class="modal-footer">
                    <button class="btn-secondary" onclick="Relatorios.fecharModal(this)">Fechar</button>
                </div>
            </div>`;
        document.body.appendChild(modal);
    }

    async function gerarRelatorio(tipo) {
        document.querySelector('.modal-overlay')?.remove();

        // Abre a janela AGORA (dentro do clique). Depois de um await o navegador bloquearia.
        const janela = window.open('', '_blank');
        if (!janela) {
            UI.showNotification('O navegador bloqueou a janela do relatório. Permita pop-ups para este site.', 'erro');
            return;
        }
        janela.document.write('<p style="font-family:sans-serif;padding:2rem">Gerando relatório...</p>');

        try {
            const dados = await coletarDados();
            const html = gerarHTMLRelatorio(tipo, dados);
            janela.document.open();
            janela.document.write(montarPagina(html));
            janela.document.close();
        } catch (e) {
            console.error('Erro ao gerar relatório:', e);
            janela.close();
            UI.showNotification('Não foi possível gerar o relatório. Verifique a conexão e as permissões.', 'erro');
        }
    }

    // Lê do Firestore e filtra pelos períodos ativos (sem período ativo = tudo)
    async function coletarDados() {
        const ativos = typeof Periodos !== 'undefined' ? Periodos.getPeriodosAtivos() : [];
        const noPeriodo = (data) => ativos.length === 0 || ativos.some(p => data >= p.dataInicio && data <= p.dataFim);

        const [todasRes, todasMon] = await Promise.all([Database.getTodasReservas(), Database.getTodasMonitorias()]);

        const reservas = {};
        const professores = new Set();
        const turmas = new Set();
        todasRes.filter(r => r.data && noPeriodo(r.data)).forEach(r => {
            (reservas[r.lab] = reservas[r.lab] || []).push({
                data: r.data, slot: r.slot, professor: r.professor || '', turma: r.turma || ''
            });
            if (r.professor) professores.add(r.professor);
            if (r.turma) turmas.add(r.turma);
        });

        const monitoria = todasMon.filter(e => e.data && noPeriodo(e.data)).map(e => ({
            data: e.data, area: e.area || '', posto: e.posto || '', monitor: e.monitor || '', turma: e.turma || ''
        }));

        return { reservas, monitoria, professores, turmas, periodos: ativos };
    }

    function gerarHTMLRelatorio(tipo, dados) {
        const hoje = new Date().toLocaleDateString('pt-BR');
        const periodoTxt = dados.periodos.length === 0
            ? 'Todos os registros (nenhum período letivo ativo)'
            : dados.periodos.map(p => `${esc(p.nome)} (${Utils.formatarData(p.dataInicio)} - ${Utils.formatarData(p.dataFim)})`).join(' | ');

        let conteudo = `
            <div class="relatorio-header"><h1>📊 Relatório Escolar</h1><p>Gerado em: ${hoje}</p></div>
            <div class="relatorio-info"><h3>📅 Período: ${periodoTxt}</h3></div>`;

        switch (tipo) {
            case 'laboratorios': conteudo += relatorioLaboratorios(dados); break;
            case 'monitores': conteudo += relatorioMonitores(dados); break;
            case 'professores': conteudo += relatorioProfessores(dados); break;
            case 'geral': conteudo += relatorioGeral(dados); break;
            default: conteudo += '<p>Tipo de relatório não reconhecido</p>';
        }
        return conteudo;
    }

    const ordenar = (a, b) => a.data.localeCompare(b.data) || a.slot.localeCompare(b.slot);

    function relatorioLaboratorios(dados) {
        let html = '<h2>🧪 Uso dos Laboratórios</h2>';
        const labs = Object.keys(dados.reservas).sort();
        if (labs.length === 0) return html + '<p class="relatorio-vazio">Nenhuma reserva encontrada</p>';

        labs.forEach(lab => {
            const lista = dados.reservas[lab].slice().sort(ordenar);
            const dias = new Set(lista.map(r => r.data)).size;
            html += `
                <div class="relatorio-secao">
                    <h3>${esc(lab)}</h3>
                    <p class="relatorio-resumo">Total: ${lista.length} reservas | ${dias} dias</p>
                    <table class="relatorio-tabela">
                        <thead><tr><th>Data</th><th>Horário</th><th>Professor</th><th>Turma</th></tr></thead>
                        <tbody>${lista.map(r => `
                            <tr><td>${Utils.formatarData(r.data)}</td><td>${esc(r.slot)}</td>
                                <td>${esc(r.professor) || '-'}</td><td>${esc(r.turma) || '-'}</td></tr>`).join('')}
                        </tbody>
                    </table>
                </div>`;
        });
        return html;
    }

    function relatorioMonitores(dados) {
        let html = '<h2>👥 Escala de Monitores</h2>';
        if (dados.monitoria.length === 0) return html + '<p class="relatorio-vazio">Nenhuma escala de monitoria encontrada</p>';

        const lista = dados.monitoria.slice().sort((a, b) =>
            a.data.localeCompare(b.data) || a.area.localeCompare(b.area) || a.posto.localeCompare(b.posto));
        return html + `
            <table class="relatorio-tabela">
                <thead><tr><th>Data</th><th>Área</th><th>Posto</th><th>Monitor</th><th>Turma</th></tr></thead>
                <tbody>${lista.map(e => `
                    <tr><td>${Utils.formatarData(e.data)}</td><td>${esc(e.area)}</td>
                        <td><strong>${esc(e.posto)}</strong></td><td>${esc(e.monitor) || '-'}</td><td>${esc(e.turma) || '-'}</td></tr>`).join('')}
                </tbody>
            </table>`;
    }

    function relatorioProfessores(dados) {
        const uso = {};
        Object.entries(dados.reservas).forEach(([lab, lista]) => {
            lista.forEach(r => {
                if (!r.professor) return;
                const u = uso[r.professor] = uso[r.professor] || { total: 0, labs: {} };
                u.total++;
                u.labs[lab] = (u.labs[lab] || 0) + 1;
            });
        });

        let html = '<h2>👨‍🏫 Frequência de Uso por Professor</h2>';
        const nomes = Object.keys(uso).sort((a, b) => uso[b].total - uso[a].total || a.localeCompare(b, 'pt-BR'));
        if (nomes.length === 0) return html + '<p class="relatorio-vazio">Nenhum dado de professor encontrado</p>';

        return html + `
            <table class="relatorio-tabela">
                <thead><tr><th>Professor</th><th>Total de Reservas</th><th>Detalhamento</th></tr></thead>
                <tbody>${nomes.map(n => `
                    <tr><td><strong>${esc(n)}</strong></td>
                        <td><span class="relatorio-total">${uso[n].total}</span></td>
                        <td>${Object.entries(uso[n].labs).map(([l, q]) => `${esc(l)}: ${q}`).join(' | ')}</td></tr>`).join('')}
                </tbody>
            </table>`;
    }

    function relatorioGeral(dados) {
        const totalRes = Object.values(dados.reservas).reduce((acc, l) => acc + l.length, 0);
        const card = (valor, rotulo) => `
            <div class="relatorio-card-estatistica">
                <span class="estatistica-valor">${valor}</span><span class="estatistica-label">${rotulo}</span>
            </div>`;
        return `
            <h2>📈 Relatório Geral</h2>
            <div class="relatorio-cards">
                ${card(Object.keys(dados.reservas).length, 'Laboratórios usados')}
                ${card(dados.professores.size, 'Professores')}
                ${card(dados.turmas.size, 'Turmas')}
                ${card(totalRes, 'Reservas de laboratório')}
                ${card(dados.monitoria.length, 'Escalas de monitoria')}
            </div>
            <h3>Reservas por Laboratório</h3>
            <table class="relatorio-tabela">
                <thead><tr><th>Laboratório</th><th>Quantidade</th></tr></thead>
                <tbody>${Object.entries(dados.reservas).sort().map(([lab, l]) =>
                    `<tr><td>${esc(lab)}</td><td>${l.length}</td></tr>`).join('') || '<tr><td colspan="2">Nenhuma reserva</td></tr>'}
                </tbody>
            </table>`;
    }

    function montarPagina(corpo) {
        const estilos = `
            body{font-family:Inter,Arial,sans-serif;padding:2rem;background:#f8fafc;color:#0f172a;line-height:1.6}
            .relatorio-header{text-align:center;margin-bottom:2rem;padding-bottom:1rem;border-bottom:2px solid #10b981}
            .relatorio-header h1{font-size:2rem;margin-bottom:.5rem}
            .relatorio-info{background:#fff;padding:1rem;border-radius:.5rem;margin-bottom:2rem;border-left:4px solid #10b981}
            .relatorio-tabela{width:100%;border-collapse:collapse;margin:1rem 0;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.1)}
            .relatorio-tabela th{background:#f0fdf4;padding:.75rem;text-align:left;border-bottom:2px solid #10b981}
            .relatorio-tabela td{padding:.75rem;border-bottom:1px solid #e2e8f0}
            .relatorio-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:1rem;margin:2rem 0}
            .relatorio-card-estatistica{background:#fff;padding:1.5rem;border-radius:.5rem;text-align:center;border:1px solid #e2e8f0}
            .estatistica-valor{display:block;font-size:2rem;font-weight:700;color:#10b981}
            .estatistica-label{color:#64748b;font-size:.9rem}
            .relatorio-total{background:#10b981;color:#fff;padding:.2rem .5rem;border-radius:1rem;font-size:.85rem}
            .relatorio-vazio{text-align:center;padding:2rem;background:#fff;border-radius:.5rem;color:#94a3b8}
            .btn-print{position:fixed;bottom:2rem;right:2rem;background:#10b981;color:#fff;border:none;padding:1rem 2rem;border-radius:2rem;font-weight:600;cursor:pointer}
            @media print{.btn-print{display:none}}`;
        return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório - Portal Escolar</title>
            <style>${estilos}</style></head><body>${corpo}
            <button class="btn-print" onclick="window.print()">🖨️ Imprimir / Salvar PDF</button></body></html>`;
    }

    function fecharModal(btn) {
        btn.closest('.modal-overlay')?.remove();
    }

    return { mostrarMenuRelatorios, gerarRelatorio, fecharModal };
})();

window.Relatorios = Relatorios;
