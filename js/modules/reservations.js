// ============================================
// RESERVATIONS.JS - Reservas de laboratório + Escala de monitoria
// Correções principais:
//  - turma da monitoria aparecia vazia ("[object Promise]"): funções async usadas sem await
//  - a escala de monitoria não tinha data (valia para todos os dias)
//  - dados agora no Firestore (compartilhados), com aviso se outra pessoa alterou o horário
//  - nomes escapados (sem injeção de HTML)
// ============================================

const Reservations = (function() {
    const esc = Utils.escapar;

    const SLOTS = [
        "07:20 - 08:10", "08:10 - 09:00", "09:20 - 10:10",
        "10:10 - 11:00", "11:00 - 11:50", "12:00 - 13:00",
        "13:10 - 14:00", "14:00 - 14:50", "15:10 - 16:00",
        "16:00 - 16:50"
    ];
    const SLOT_ALMOCO = "12:00 - 13:00";

    const POSTOS_POR_AREA = {
        "Geral": ["Fila (Intervalo da Manhã)", "Fila (Almoço)", "Sucos (Almoço)",
                  "Portaria (Almoço)", "Fila (Intervalo da Tarde)", "Monitor Reserva"],
        "Lei": ["Intervalo do Almoço"],
        "Hardware": ["Intervalo do Almoço"],
        "Multimídia": ["Intervalo do Almoço"]
    };

    let currentLab = "Lab Informática";
    let currentMonitoriaArea = "Geral";

    // Estado exibido na tela, para detectar alteração feita por outra pessoa no meio tempo
    let exibidoReservas = {};   // slot -> { p, t }
    let exibidoMonitoria = {};  // posto -> { m, t }
    let seqReservas = 0;        // descarta renderizações antigas (cliques rápidos em datas)
    let seqMonitoria = 0;

    const dataSelecionada = () => (typeof Calendar !== 'undefined' ? Calendar.getSelectedDate() : Utils.hojeISO());

    // ===== ÍCONES =====
    const svg = (corpo) => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor">${corpo}</svg>`;
    const ICONES_LAB = {
        'Informática': svg('<rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>'),
        'Hardware': svg('<rect x="2" y="4" width="20" height="16" rx="2"/><circle cx="8" cy="10" r="2"/><circle cx="16" cy="10" r="2"/>'),
        'Multimídia': svg('<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M8 12h8M12 8v8"/>')
    };
    const ICONES_AREA = {
        'Geral': svg('<path d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"/>'),
        'Lei': svg('<path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>'),
        'Hardware': ICONES_LAB['Hardware'],
        'Multimídia': ICONES_LAB['Multimídia']
    };

    // ===== LABORATÓRIOS =====
    function changeLab(lab, btn) {
        currentLab = lab;
        document.querySelectorAll('.btn-lab').forEach(b => b.classList.remove('active'));
        if (btn) btn.classList.add('active');

        const display = document.getElementById('current-lab-display');
        if (display) {
            const icon = display.querySelector('.current-lab-icon');
            const name = display.querySelector('.current-lab-name');
            const chave = Object.keys(ICONES_LAB).find(k => lab.includes(k));
            if (icon && chave) icon.innerHTML = ICONES_LAB[chave];
            if (name) name.textContent = lab;
        }
        renderTable();
        UI.showNotification(`Laboratório alterado para ${lab}`, 'sucesso');
    }

    function getCurrentLab() { return currentLab; }

    // ===== MONITORIA POR ÁREA =====
    function changeMonitoriaArea(area, btn) {
        currentMonitoriaArea = area;
        document.querySelectorAll('#monitoria-area-buttons .btn-lab').forEach(b => b.classList.remove('active'));
        if (btn) btn.classList.add('active');

        const display = document.getElementById('current-monitoria-display');
        if (display) {
            const icon = display.querySelector('.current-lab-icon');
            const name = display.querySelector('.current-lab-name');
            if (icon && ICONES_AREA[area]) icon.innerHTML = ICONES_AREA[area];
            if (name) name.textContent = `Monitor ${area}`;
        }
        renderMonitoria();
        UI.showNotification(`Monitoria alterada para ${area}`, 'sucesso');
    }

    function getCurrentMonitoriaArea() { return currentMonitoriaArea; }

    function isDiaBloqueado() {
        return typeof Calendar !== 'undefined' ? Calendar.isDiaBloqueado(dataSelecionada()) : false;
    }

    // ===== OPÇÕES DOS <select> (síncronas: leem do cache) =====
    function gerarOpcoesProfessores(selecionado) {
        const nomes = Database.getData('professores');
        // Mantém visível um valor já gravado mesmo que o cadastro tenha sido removido depois
        if (selecionado && !nomes.includes(selecionado)) nomes.push(selecionado);
        return '<option value="">Selecione um professor</option>' +
            nomes.map(n => `<option value="${esc(n)}" ${n === selecionado ? 'selected' : ''}>👨‍🏫 ${esc(n)}</option>`).join('');
    }

    function gerarOpcoesTurmas(selecionada) {
        const turmas = Database.getData('turmas');
        if (selecionada && !turmas.includes(selecionada)) turmas.push(selecionada);
        return '<option value="">Selecione uma turma</option>' +
            turmas.map(t => `<option value="${esc(t)}" ${t === selecionada ? 'selected' : ''}>🏫 ${esc(t)}</option>`).join('');
    }

    function gerarOpcoesMonitores(selecionado) {
        const porTurma = Database.getMonitoresPorTurma();
        const nomes = [];
        const turmaDe = {};
        Object.entries(porTurma).forEach(([turma, lista]) => {
            (lista || []).forEach(m => {
                if (!nomes.includes(m)) nomes.push(m);
                (turmaDe[m] = turmaDe[m] || []).push(turma);
            });
        });
        nomes.sort((a, b) => a.localeCompare(b, 'pt-BR'));
        if (selecionado && !nomes.includes(selecionado)) nomes.push(selecionado);
        // data-turma guarda a turma do monitor (usada para preencher a turma automaticamente)
        return '<option value="">Selecione um monitor</option>' +
            nomes.map(n => {
                const ts = turmaDe[n] || [];
                return `<option value="${esc(n)}" data-turma="${ts.length === 1 ? esc(ts[0]) : ''}" ${n === selecionado ? 'selected' : ''}>👤 ${esc(n)}</option>`;
            }).join('');
    }

    function avisoBloqueio(idMsg, ancora, bloqueado, data) {
        let msg = document.getElementById(idMsg);
        if (!bloqueado) { msg?.remove(); return; }
        if (!msg) {
            msg = document.createElement('div');
            msg.id = idMsg;
            msg.className = 'blocked-day-message';
            msg.style.cssText = 'background:#fee2e2;color:#dc2626;padding:10px;border-radius:8px;margin:10px 0;text-align:center;font-weight:500;';
            const header = document.querySelector(ancora);
            header?.parentNode?.insertBefore(msg, header.nextSibling);
        }
        const m = Database.getMarcacao(data);
        msg.textContent = `🔒 DIA BLOQUEADO - ${m && m.desc ? m.desc : 'Fora do período letivo'}`;
    }

    // ==================== RESERVAS DE LABORATÓRIO ====================
    async function renderTable() {
        const tbody = document.getElementById('tableBody');
        if (!tbody) return;

        const seq = ++seqReservas;
        const data = dataSelecionada();
        const lab = currentLab;
        const bloqueado = isDiaBloqueado();
        const dis = bloqueado ? 'disabled' : '';

        let doDia = {};
        try {
            doDia = await Database.getReservasPorData(data);
        } catch (e) {
            console.error('Erro ao ler reservas:', e);
            UI.showNotification('Não foi possível carregar as reservas. Verifique a conexão.', 'erro');
        }
        if (seq !== seqReservas) return; // chegou uma renderização mais nova

        exibidoReservas = {};
        const reservasLab = doDia[lab] || {};

        tbody.innerHTML = SLOTS.map((slot, i) => {
            if (slot === SLOT_ALMOCO) {
                return `<tr class="lunch-break-row"><td colspan="4" class="lunch-break">🍱 INTERVALO DE ALMOÇO</td></tr>`;
            }
            const r = reservasLab[slot] || { p: '', t: '' };
            exibidoReservas[slot] = { p: r.p, t: r.t };
            return `
                <tr>
                    <td class="slot-time"><strong>${slot}</strong></td>
                    <td><select id="p-${i}" class="professor-select" onchange="Reservations.saveReserva('${slot}', ${i}, true)" ${dis}>${gerarOpcoesProfessores(r.p)}</select></td>
                    <td><select id="t-${i}" class="turma-select" onchange="Reservations.saveReserva('${slot}', ${i}, true)" ${dis}>${gerarOpcoesTurmas(r.t)}</select></td>
                    <td><button class="btn-save" onclick="Reservations.saveReserva('${slot}', ${i})" ${dis}>💾 Salvar</button></td>
                </tr>`;
        }).join('');

        avisoBloqueio('reserva-bloqueado-msg', '#sec-reservas .section-header', bloqueado, data);
    }

    function piscarBotao(seletor) {
        const btn = document.querySelector(seletor)?.closest('tr')?.querySelector('.btn-save');
        if (!btn) return;
        const original = btn.textContent;
        btn.style.backgroundColor = '#10b981';
        btn.textContent = '✓ Salvo!';
        setTimeout(() => { btn.style.backgroundColor = ''; btn.textContent = original; }, 1500);
    }

    // automatico = true quando disparado pela troca do select (salva sozinho só quando completo)
    async function saveReserva(slot, index, automatico) {
        if (isDiaBloqueado()) {
            UI.showNotification('Não é possível reservar em dias bloqueados!', 'erro');
            renderTable();
            return;
        }

        const data = dataSelecionada();
        const lab = currentLab;
        const professor = document.getElementById(`p-${index}`)?.value || '';
        const turma = document.getElementById(`t-${index}`)?.value || '';

        // Os dois vazios = liberar o horário
        if (!professor && !turma) {
            const antes = exibidoReservas[slot] || { p: '', t: '' };
            if (!antes.p && !antes.t) return;
            if (await alteradoPorOutro(lab, data, slot)) return;
            const r = await Database.removerReserva(lab, data, slot);
            if (r.sucesso) { exibidoReservas[slot] = { p: '', t: '' }; UI.showNotification('Reserva removida.', 'sucesso'); }
            return;
        }

        if (!professor || !turma) {
            if (!automatico) UI.showNotification(!professor ? 'Selecione um professor!' : 'Selecione uma turma!', 'info');
            return; // na troca do select, espera o outro campo
        }

        if (await alteradoPorOutro(lab, data, slot)) return;

        const r = await Database.setReserva(lab, data, slot, professor, turma);
        if (!r.sucesso) return;
        exibidoReservas[slot] = { p: professor, t: turma };
        piscarBotao(`#p-${index}`);
        UI.showNotification(`Reserva salva: ${professor} - ${turma}`, 'sucesso');
    }

    // Confere se outra pessoa mudou este horário depois que a tela foi carregada
    async function alteradoPorOutro(lab, data, slot) {
        try {
            const atual = await Database.getReserva(lab, data, slot);
            const visto = exibidoReservas[slot] || { p: '', t: '' };
            if (atual.p !== visto.p || atual.t !== visto.t) {
                UI.showNotification('Este horário acabou de ser alterado por outra pessoa. A tela foi atualizada.', 'info');
                renderTable();
                return true;
            }
        } catch (e) {
            console.error(e);
        }
        return false;
    }

    // ==================== MONITORIA ====================
    async function renderMonitoria() {
        const tbody = document.getElementById('tableBodyMonitoria');
        if (!tbody) return;

        const seq = ++seqMonitoria;
        const area = currentMonitoriaArea;
        const data = dataSelecionada();
        const postos = POSTOS_POR_AREA[area] || [];
        const bloqueado = isDiaBloqueado();
        const dis = bloqueado ? 'disabled' : '';

        if (postos.length === 0) {
            tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;padding:30px;">📋 Nenhum posto configurado para esta área</td></tr>';
            return;
        }

        let doDia = {};
        try {
            doDia = await Database.getMonitoriaPorData(data, area);
        } catch (e) {
            console.error('Erro ao ler monitoria:', e);
            UI.showNotification('Não foi possível carregar a escala. Verifique a conexão.', 'erro');
        }
        if (seq !== seqMonitoria) return;

        exibidoMonitoria = {};
        tbody.innerHTML = postos.map((posto, i) => {
            const e = doDia[posto] || { m: '', t: '' };
            exibidoMonitoria[posto] = { m: e.m, t: e.t };
            return `
                <tr>
                    <td class="posto-nome"><strong>${esc(posto)}</strong></td>
                    <td><select id="mon-${i}" class="monitor-select" onchange="Reservations.aoEscolherMonitor(${i}); Reservations.saveMonitoria(${i}, true)" ${dis}>${gerarOpcoesMonitores(e.m)}</select></td>
                    <td><select id="mt-${i}" class="turma-monitor-select" onchange="Reservations.saveMonitoria(${i}, true)" ${dis}>${gerarOpcoesTurmas(e.t)}</select></td>
                    <td><button class="btn-save" onclick="Reservations.saveMonitoria(${i})" ${dis}>💾 Salvar</button></td>
                </tr>`;
        }).join('');

        avisoBloqueio('monitoria-bloqueado-msg', '#sec-monitoria .section-header', bloqueado, data);
    }

    // Ao escolher o monitor, preenche a turma dele se a turma ainda estiver vazia
    function aoEscolherMonitor(index) {
        const sel = document.getElementById(`mon-${index}`);
        const turmaSel = document.getElementById(`mt-${index}`);
        if (!sel || !turmaSel || turmaSel.value) return;
        const turma = sel.selectedOptions[0]?.dataset.turma;
        if (turma) turmaSel.value = turma;
    }

    async function saveMonitoria(index, automatico) {
        if (isDiaBloqueado()) {
            UI.showNotification('Não é possível alterar a escala em dias bloqueados!', 'erro');
            renderMonitoria();
            return;
        }

        const area = currentMonitoriaArea;
        const data = dataSelecionada();
        const posto = (POSTOS_POR_AREA[area] || [])[index];
        if (!posto) return;

        const monitor = document.getElementById(`mon-${index}`)?.value || '';
        const turma = document.getElementById(`mt-${index}`)?.value || '';

        if (!monitor) {
            // Sem monitor = limpar o posto (só se havia alguém); na troca automática ignora turma solta
            const antes = exibidoMonitoria[posto] || { m: '', t: '' };
            if (antes.m) {
                const r = await Database.removerMonitoria(area, data, posto);
                if (r.sucesso) { exibidoMonitoria[posto] = { m: '', t: '' }; UI.showNotification('Posto liberado.', 'sucesso'); }
            } else if (!automatico) {
                UI.showNotification('Selecione um monitor!', 'info');
            }
            return;
        }

        const r = await Database.setMonitoria(area, data, posto, monitor, turma);
        if (!r.sucesso) return;
        exibidoMonitoria[posto] = { m: monitor, t: turma };
        piscarBotao(`#mon-${index}`);
        UI.showNotification(`Escala salva: ${monitor} em ${posto}`, 'sucesso');
    }

    // ==================== GERAL ====================
    function renderAll() {
        // só redesenha a tela que está aberta
        const reservasAberta = document.getElementById('sec-reservas')?.classList.contains('active');
        const monitoriaAberta = document.getElementById('sec-monitoria')?.classList.contains('active');
        if (reservasAberta) renderTable();
        if (monitoriaAberta) renderMonitoria();
    }

    async function limparReservasDoDia(data) {
        const r = await Database.limparReservasDoDia(data);
        if (r.sucesso) UI.showNotification(`Reservas do dia ${Utils.formatarData(data)} removidas`, 'sucesso');
        renderAll();
    }

    async function exportarReservas() {
        try {
            const reservas = await Database.getTodasReservas();
            const blob = new Blob([JSON.stringify(reservas, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `reservas-${Utils.hojeISO()}.json`;
            a.click();
            URL.revokeObjectURL(url);
            UI.showNotification('Reservas exportadas com sucesso!', 'sucesso');
        } catch (e) {
            console.error(e);
            UI.showNotification('Não foi possível exportar as reservas.', 'erro');
        }
    }

    return {
        SLOTS, POSTOS_POR_AREA,
        changeLab, getCurrentLab,
        changeMonitoriaArea, getCurrentMonitoriaArea,
        renderTable, renderMonitoria, renderAll,
        saveReserva, saveMonitoria, aoEscolherMonitor,
        isDiaBloqueado, limparReservasDoDia, exportarReservas,
        gerarOpcoesProfessores, gerarOpcoesTurmas, gerarOpcoesMonitores
    };
})();

window.Reservations = Reservations;
