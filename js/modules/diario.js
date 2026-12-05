// ============================================
// DIARIO.JS - Diário de aulas (Líder de turma)
// 9 aulas por dia letivo + matéria + conteúdo
// ============================================

const Diario = (function () {
    const NUM_AULAS = 9;
    const STORAGE_PREFIX = 'diario-';

    function getTurmaUsuario() {
        return document.body.getAttribute('data-turma') ||
            sessionStorage.getItem('portal_usuario_turma') ||
            '';
    }

    function getPerfil() {
        return document.body.getAttribute('data-perfil') || 'professor';
    }

    function storageKey(turma, dateStr) {
        return STORAGE_PREFIX + turma + '-' + dateStr;
    }

    function carregarDia(turma, dateStr) {
        try {
            const raw = localStorage.getItem(storageKey(turma, dateStr));
            if (!raw) return criarDiaVazio();
            const data = JSON.parse(raw);
            if (!data.aulas || !Array.isArray(data.aulas)) return criarDiaVazio();
            // Garante 9 slots
            while (data.aulas.length < NUM_AULAS) {
                data.aulas.push({ materia: '', conteudo: '' });
            }
            return data;
        } catch (e) {
            return criarDiaVazio();
        }
    }

    function criarDiaVazio() {
        const aulas = [];
        for (let i = 0; i < NUM_AULAS; i++) {
            aulas.push({ materia: '', conteudo: '' });
        }
        return { aulas: aulas, atualizadoEm: null };
    }

    function salvarDia(turma, dateStr, aulas) {
        const payload = {
            turma: turma,
            data: dateStr,
            aulas: aulas,
            atualizadoEm: new Date().toISOString(),
            autor: document.body.getAttribute('data-usuario-nome') || 'Líder'
        };
        localStorage.setItem(storageKey(turma, dateStr), JSON.stringify(payload));
        return payload;
    }

    function initPainel() {
        popularTurmas();
        popularMesAno();
        const turma = getTurmaUsuario();
        const sel = document.getElementById('diario-turma');
        if (sel && turma) {
            sel.value = turma;
            // Líder só vê a própria turma
            if (getPerfil() === 'lider') {
                sel.disabled = true;
            }
        }
        renderCalendarioDias();
        document.getElementById('diario-editor').style.display = 'none';
    }

    function popularTurmas() {
        const sel = document.getElementById('diario-turma');
        if (!sel) return;
        const turmas = (typeof Database !== 'undefined') ? (Database.getData('turmas') || []) : [];
        const turmaUser = getTurmaUsuario();
        const perfil = getPerfil();

        if (perfil === 'lider' && turmaUser) {
            sel.innerHTML = `<option value="${escapeAttr(turmaUser)}">${escapeHtml(turmaUser)}</option>`;
            sel.value = turmaUser;
            sel.disabled = true;
        } else {
            sel.disabled = false;
            sel.innerHTML = '<option value="">Selecione a turma</option>' +
                turmas.map(t => `<option value="${escapeAttr(t)}">${escapeHtml(t)}</option>`).join('');
            if (turmaUser) sel.value = turmaUser;
        }
    }

    function popularMesAno() {
        const mesSel = document.getElementById('diario-mes');
        const anoSel = document.getElementById('diario-ano');
        if (!mesSel || !anoSel) return;

        const MESES = [
            'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
            'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
        ];
        const hoje = new Date();

        if (mesSel.options.length === 0) {
            MESES.forEach((m, i) => {
                mesSel.add(new Option(m, i));
            });
        }
        mesSel.value = hoje.getMonth();

        if (anoSel.options.length === 0) {
            const y = hoje.getFullYear();
            for (let i = y - 1; i <= y + 2; i++) {
                anoSel.add(new Option(i, i));
            }
        }
        anoSel.value = hoje.getFullYear();
    }

    function onFiltroChange() {
        document.getElementById('diario-editor').style.display = 'none';
        renderCalendarioDias();
    }

    /** Lista dias letivos do mês (conforme Periodos) */
    function listarDiasLetivosDoMes(year, month) {
        const dias = [];
        const last = new Date(year, month + 1, 0).getDate();
        for (let d = 1; d <= last; d++) {
            const dateStr = year + '-' + String(month + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
            let letivo = true;
            if (typeof Periodos !== 'undefined' && Periodos.isDiaLetivo) {
                letivo = Periodos.isDiaLetivo(dateStr);
            } else {
                // Fallback: bloqueia domingo
                const wd = new Date(year, month, d).getDay();
                letivo = wd !== 0;
            }
            if (letivo) dias.push(dateStr);
        }
        return dias;
    }

    function renderCalendarioDias() {
        const container = document.getElementById('diario-dias-lista');
        if (!container) return;

        const turma = document.getElementById('diario-turma')?.value || '';
        const mes = parseInt(document.getElementById('diario-mes')?.value, 10);
        const ano = parseInt(document.getElementById('diario-ano')?.value, 10);

        if (!turma) {
            container.innerHTML = '<div class="empty-state"><p>Selecione uma turma para ver os dias de aula.</p></div>';
            return;
        }

        if (isNaN(mes) || isNaN(ano)) {
            container.innerHTML = '<div class="empty-state"><p>Selecione mês e ano.</p></div>';
            return;
        }

        const diasLetivos = listarDiasLetivosDoMes(ano, mes);
        if (diasLetivos.length === 0) {
            container.innerHTML = '<div class="empty-state"><p>Nenhum dia letivo neste mês (conforme o período ativo).</p></div>';
            return;
        }

        const DIAS_NOME = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

        let html = '<div class="diario-dias-grid">';
        diasLetivos.forEach(dateStr => {
            const [y, m, d] = dateStr.split('-').map(Number);
            const dt = new Date(y, m - 1, d);
            const diaNome = DIAS_NOME[dt.getDay()];
            const salvo = carregarDia(turma, dateStr);
            const preenchidas = salvo.aulas.filter(a => (a.conteudo && a.conteudo.trim()) || (a.materia && a.materia.trim())).length;
            const statusClass = preenchidas > 0 ? 'tem-conteudo' : 'sem-conteudo';
            const statusTxt = preenchidas > 0 ? (preenchidas + ' aula(s) com registro') : 'Sem registro';

            html += `
                <button type="button" class="diario-dia-card ${statusClass}" onclick="Diario.abrirDia('${dateStr}')">
                    <span class="diario-dia-num">${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}</span>
                    <span class="diario-dia-nome">${diaNome}</span>
                    <span class="diario-dia-status">${statusTxt}</span>
                </button>
            `;
        });
        html += '</div>';
        container.innerHTML = html;
    }

    function abrirDia(dateStr) {
        const turma = document.getElementById('diario-turma')?.value || '';
        if (!turma) {
            if (typeof UI !== 'undefined') UI.showNotification('Selecione a turma!', 'info');
            return;
        }

        const editor = document.getElementById('diario-editor');
        const titulo = document.getElementById('diario-editor-titulo');
        const body = document.getElementById('diario-aulas-form');
        if (!editor || !body) return;

        const [y, m, d] = dateStr.split('-').map(Number);
        const DIAS_NOME = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
        const dt = new Date(y, m - 1, d);
        const label = DIAS_NOME[dt.getDay()] + ', ' + String(d).padStart(2, '0') + '/' + String(m).padStart(2, '0') + '/' + y;

        if (titulo) titulo.textContent = 'Aulas de ' + label + ' — Turma ' + turma;

        const data = carregarDia(turma, dateStr);
        editor.dataset.date = dateStr;
        editor.dataset.turma = turma;

        let html = '';
        for (let i = 0; i < NUM_AULAS; i++) {
            const aula = data.aulas[i] || { materia: '', conteudo: '' };
            html += `
                <div class="diario-aula-card">
                    <div class="diario-aula-header">
                        <strong>Aula ${i + 1}</strong>
                    </div>
                    <div class="form-group">
                        <label>Matéria</label>
                        <input type="text" class="auth-input diario-materia" data-idx="${i}"
                               placeholder="Ex: Matemática, Português..." value="${escapeAttr(aula.materia || '')}">
                    </div>
                    <div class="form-group">
                        <label>Conteúdo passado na aula</label>
                        <textarea class="auth-input diario-conteudo" data-idx="${i}" rows="3"
                                  placeholder="Descreva o conteúdo para quem faltou poder acompanhar...">${escapeHtml(aula.conteudo || '')}</textarea>
                    </div>
                </div>
            `;
        }
        body.innerHTML = html;
        editor.style.display = 'block';
        editor.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function salvarDiaAtual() {
        const editor = document.getElementById('diario-editor');
        if (!editor) return;
        const dateStr = editor.dataset.date;
        const turma = editor.dataset.turma;
        if (!dateStr || !turma) return;

        const materias = document.querySelectorAll('.diario-materia');
        const conteudos = document.querySelectorAll('.diario-conteudo');
        const aulas = [];
        for (let i = 0; i < NUM_AULAS; i++) {
            aulas.push({
                materia: materias[i] ? materias[i].value.trim() : '',
                conteudo: conteudos[i] ? conteudos[i].value.trim() : ''
            });
        }

        salvarDia(turma, dateStr, aulas);
        renderCalendarioDias();

        if (typeof UI !== 'undefined') {
            UI.showNotification('Diário do dia salvo com sucesso!', 'sucesso');
        }
    }

    function fecharEditor() {
        const editor = document.getElementById('diario-editor');
        if (editor) editor.style.display = 'none';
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
        onFiltroChange,
        renderCalendarioDias,
        abrirDia,
        salvarDiaAtual,
        fecharEditor,
        carregarDia,
        NUM_AULAS
    };
})();

window.Diario = Diario;
