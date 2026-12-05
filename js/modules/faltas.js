// ============================================
// FALTAS.JS - Gestão de faltas (Líder / Coordenador)
// ============================================

const Faltas = (function () {
    function getTurmaDoUsuario() {
        return document.body.getAttribute('data-turma') ||
            sessionStorage.getItem('portal_usuario_turma') ||
            '';
    }

    function getNomeUsuario() {
        return document.body.getAttribute('data-usuario-nome') ||
            sessionStorage.getItem('portal_usuario_nome') ||
            'Usuário';
    }

    function getPerfil() {
        return document.body.getAttribute('data-perfil') ||
            sessionStorage.getItem('portal_usuario_perfil') ||
            'professor';
    }

    function hojeISO() {
        const h = new Date();
        return h.getFullYear() + '-' +
            String(h.getMonth() + 1).padStart(2, '0') + '-' +
            String(h.getDate()).padStart(2, '0');
    }

    function initPainel() {
        const perfil = getPerfil();
        const turmaSelect = document.getElementById('falta-turma');
        const mesSelect = document.getElementById('falta-mes');
        const anoSelect = document.getElementById('falta-ano');

        // Popular turmas
        if (turmaSelect) {
            const turmas = (typeof Database !== 'undefined') ? (Database.getData('turmas') || []) : [];
            const turmaLider = getTurmaDoUsuario();

            if (perfil === 'lider') {
                turmaSelect.innerHTML = turmaLider
                    ? `<option value="${escapeAttr(turmaLider)}">${escapeHtml(turmaLider)}</option>`
                    : '<option value="">Sem turma vinculada</option>';
                turmaSelect.disabled = true;
            } else {
                turmaSelect.innerHTML = '<option value="">Selecione a turma</option>' +
                    turmas.map(t => `<option value="${escapeAttr(t)}">${escapeHtml(t)}</option>`).join('');
                turmaSelect.disabled = false;
                if (turmaLider) turmaSelect.value = turmaLider;
            }
        }

        // Mês / ano
        if (mesSelect && !mesSelect.options.length) {
            const meses = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
            mesSelect.innerHTML = meses.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('');
            mesSelect.value = String(new Date().getMonth() + 1);
        } else if (mesSelect) {
            mesSelect.value = String(new Date().getMonth() + 1);
        }

        if (anoSelect) {
            const y = new Date().getFullYear();
            anoSelect.innerHTML = '';
            for (let a = y - 1; a <= y + 1; a++) {
                anoSelect.innerHTML += `<option value="${a}">${a}</option>`;
            }
            anoSelect.value = String(y);
        }

        const dataInput = document.getElementById('falta-data');
        if (dataInput && !dataInput.value) dataInput.value = hojeISO();

        popularAlunosSelect();
        renderPainel();
    }

    function popularAlunosSelect() {
        const turmaSelect = document.getElementById('falta-turma');
        const alunoSelect = document.getElementById('falta-aluno');
        if (!alunoSelect) return;

        const turma = turmaSelect ? turmaSelect.value : getTurmaDoUsuario();
        const alunos = (typeof Database !== 'undefined' && turma)
            ? (Database.getAlunosPorTurma(turma) || [])
            : [];

        alunoSelect.innerHTML = '<option value="">Selecione o aluno</option>' +
            alunos.map(a => `<option value="${escapeAttr(a)}">${escapeHtml(a)}</option>`).join('');
    }

    function onTurmaChange() {
        popularAlunosSelect();
        renderPainel();
    }

    function registrarFalta() {
        const turma = document.getElementById('falta-turma')?.value || getTurmaDoUsuario();
        const aluno = document.getElementById('falta-aluno')?.value;
        const data = document.getElementById('falta-data')?.value;
        const motivo = document.getElementById('falta-motivo')?.value?.trim() || '';

        if (!turma || !aluno || !data) {
            if (typeof UI !== 'undefined') UI.showNotification('Selecione turma, aluno e data!', 'erro');
            return;
        }

        const result = Database.adicionarFalta({
            aluno,
            turma,
            data,
            motivo,
            registradoPor: getNomeUsuario(),
            perfil: getPerfil()
        });

        if (result.sucesso) {
            const motivoEl = document.getElementById('falta-motivo');
            if (motivoEl) motivoEl.value = '';
            renderPainel();
        }
    }

    function revogarFalta(id) {
        if (!id) return;
        if (typeof UI !== 'undefined' && UI.showConfirmModal) {
            UI.showConfirmModal(
                'Revogar falta',
                'Tem certeza que deseja remover este registro de falta?',
                function () {
                    Database.removerFalta(id);
                    renderPainel();
                }
            );
        } else if (confirm('Remover este registro de falta?')) {
            Database.removerFalta(id);
            renderPainel();
        }
    }

    function renderPainel() {
        const turma = document.getElementById('falta-turma')?.value || getTurmaDoUsuario();
        const mes = Number(document.getElementById('falta-mes')?.value || (new Date().getMonth() + 1));
        const ano = Number(document.getElementById('falta-ano')?.value || new Date().getFullYear());

        const resumoEl = document.getElementById('faltas-resumo');
        const listaEl = document.getElementById('faltas-lista');
        const tituloTurma = document.getElementById('faltas-turma-titulo');

        if (tituloTurma) {
            tituloTurma.textContent = turma ? ('Turma: ' + turma) : 'Nenhuma turma selecionada';
        }

        if (!turma) {
            if (resumoEl) resumoEl.innerHTML = '<p class="empty-message">Selecione ou vincule uma turma.</p>';
            if (listaEl) listaEl.innerHTML = '';
            return;
        }

        if (typeof Database === 'undefined') return;

        const resumo = Database.resumoFaltasMes(turma, mes, ano);
        const meses = ['', 'Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];

        if (resumoEl) {
            if (!resumo.length) {
                resumoEl.innerHTML = '<p class="empty-message">Nenhum aluno cadastrado nesta turma. Peça à coordenação para cadastrar os alunos.</p>';
            } else {
                resumoEl.innerHTML = `
                    <div class="faltas-resumo-header">
                        <h3>Resumo — ${meses[mes]} de ${ano}</h3>
                        <p class="faltas-hint">Total de faltas por aluno neste mês (para avisar a sala)</p>
                    </div>
                    <div class="table-wrapper faltas-table-wrap">
                        <table class="faltas-table">
                            <thead>
                                <tr>
                                    <th>Aluno</th>
                                    <th>Faltas no mês</th>
                                    <th>Situação</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${resumo.map(r => {
                                    let situacao = 'Regular';
                                    let cls = 'status-ok';
                                    if (r.total >= 5) { situacao = 'Atenção'; cls = 'status-warn'; }
                                    if (r.total >= 10) { situacao = 'Crítico'; cls = 'status-danger'; }
                                    return `<tr>
                                        <td>${escapeHtml(r.aluno)}</td>
                                        <td><strong>${r.total}</strong></td>
                                        <td><span class="falta-status ${cls}">${situacao}</span></td>
                                    </tr>`;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>
                `;
            }
        }

        const faltas = Database.getFaltas({ turma, mes, ano });
        if (listaEl) {
            if (!faltas.length) {
                listaEl.innerHTML = '<p class="empty-message">Nenhuma falta registrada neste mês.</p>';
            } else {
                listaEl.innerHTML = `
                    <h3 class="faltas-lista-titulo">Registros do mês</h3>
                    <div class="table-wrapper faltas-table-wrap">
                        <table class="faltas-table">
                            <thead>
                                <tr>
                                    <th>Data</th>
                                    <th>Aluno</th>
                                    <th>Motivo</th>
                                    <th>Registrado por</th>
                                    <th></th>
                                </tr>
                            </thead>
                            <tbody>
                                ${faltas.map(f => `
                                    <tr>
                                        <td>${formatarDataBR(f.data)}</td>
                                        <td>${escapeHtml(f.aluno)}</td>
                                        <td>${escapeHtml(f.motivo || '—')}</td>
                                        <td>${escapeHtml(f.registradoPor || '—')}</td>
                                        <td>
                                            <button class="btn-small btn-excluir" onclick="Faltas.revogarFalta('${f.id}')" title="Revogar falta">Revogar</button>
                                        </td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                `;
            }
        }
    }

    function formatarDataBR(dataStr) {
        if (!dataStr) return '—';
        const p = dataStr.split('-');
        if (p.length !== 3) return dataStr;
        return p[2] + '/' + p[1] + '/' + p[0];
    }

    function escapeHtml(text) {
        if (!text) return '';
        return String(text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function escapeAttr(text) {
        return escapeHtml(text).replace(/'/g, '&#39;');
    }

    return {
        initPainel,
        onTurmaChange,
        popularAlunosSelect,
        registrarFalta,
        revogarFalta,
        renderPainel
    };
})();

window.Faltas = Faltas;
