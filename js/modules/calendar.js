// ============================================
// CALENDAR.JS - Calendário (reservas e monitoria)
// Correções: "hoje" em horário local (antes usava UTC e errava à noite),
// controles de mês/ano não se reiniciam nem acumulam ouvintes,
// marcações de feriado/evento gravadas no Firestore.
// ============================================

const Calendar = (function() {
    let selectedDate = Utils.hojeISO();
    let diaParaMarcar = null; // data (AAAA-MM-DD) do dia clicado com o botão direito

    const MESES = [
        "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
        "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
    ];

    // ===== INICIALIZAÇÃO =====
    function init() {
        initControls('reserva');
        initControls('monitoria');
        generateAll();
        updateDateDisplay();
    }

    // Idempotente: só monta as opções uma vez e NÃO volta para o mês atual
    // a cada vez que o usuário abre a tela (antes isso acontecia).
    function initControls(prefix) {
        const mSel = document.getElementById(`${prefix}-month`);
        const ySel = document.getElementById(`${prefix}-year`);
        if (!mSel || !ySel) return;

        if (mSel.options.length === 0) {
            MESES.forEach((m, i) => mSel.add(new Option(m, i)));
            const ano = new Date().getFullYear();
            for (let a = ano - 2; a <= ano + 4; a++) ySel.add(new Option(a, a));

            const [aSel, mesSel] = selectedDate.split('-');
            mSel.value = parseInt(mesSel, 10) - 1;
            ySel.value = aSel;
        }
        // onchange (atribuição) em vez de addEventListener: não acumula ouvintes
        mSel.onchange = () => sincronizarControles(prefix);
        ySel.onchange = () => sincronizarControles(prefix);
    }

    // Os dois calendários (reservas e monitoria) mostram sempre o mesmo mês
    function sincronizarControles(origem) {
        const m = document.getElementById(`${origem}-month`)?.value;
        const y = document.getElementById(`${origem}-year`)?.value;
        ['reserva', 'monitoria'].forEach(p => {
            const ms = document.getElementById(`${p}-month`);
            const ys = document.getElementById(`${p}-year`);
            if (ms && m != null) ms.value = m;
            if (ys && y != null) ys.value = y;
        });
        generateAll();
    }

    function generateAll() {
        generateGeneric('calendar-grid', 'reserva-month', 'reserva-year');
        generateGeneric('monitoria-grid', 'monitoria-month', 'monitoria-year');
    }

    function generateReservaCalendar() { generateGeneric('calendar-grid', 'reserva-month', 'reserva-year'); }
    function generateMonitoriaCalendar() { generateGeneric('monitoria-grid', 'monitoria-month', 'monitoria-year'); }

    function generateGeneric(gridId, monthId, yearId) {
        const grid = document.getElementById(gridId);
        const monthSel = document.getElementById(monthId);
        const yearSel = document.getElementById(yearId);
        if (!grid || !monthSel || !yearSel || monthSel.value === '') return;

        const month = parseInt(monthSel.value, 10);
        const year = parseInt(yearSel.value, 10);

        grid.innerHTML = '';

        const firstDay = new Date(year, month, 1).getDay();
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        const startOffset = firstDay; // semana começa no domingo (igual ao cabeçalho DOM..SÁB)

        const vazio = () => {
            const c = document.createElement('div');
            c.className = 'calendar-day empty';
            return c;
        };

        for (let i = 0; i < startOffset; i++) grid.appendChild(vazio());

        for (let d = 1; d <= daysInMonth; d++) {
            const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            grid.appendChild(criarCelulaDia(dateStr, d));
        }

        while (grid.children.length < 42) grid.appendChild(vazio());
    }

    function ehCoordenador() {
        return document.body.getAttribute('data-perfil') === 'coordenador';
    }

    function criarCelulaDia(dateStr, dia) {
        const cell = document.createElement('div');
        cell.className = 'calendar-day';
        cell.setAttribute('data-date', dateStr);
        if (dateStr === selectedDate) cell.classList.add('selected');
        if (dateStr === Utils.hojeISO()) cell.classList.add('today');

        const isLetivo = typeof Periodos !== 'undefined' ? Periodos.isDiaLetivo(dateStr) : true;
        const marcacao = Database.getMarcacao(dateStr);

        if (!isLetivo) {
            cell.classList.add('status-feriado', 'dia-nao-letivo');
        } else if (marcacao) {
            if (marcacao.type === 'feriado') cell.classList.add('status-feriado');
            else if (marcacao.type === 'evento') cell.classList.add('status-evento');
        }

        const num = document.createElement('span');
        num.className = 'day-number';
        num.textContent = dia;
        cell.appendChild(num);

        if (marcacao && isLetivo && marcacao.desc) {
            const label = document.createElement('span');
            label.className = 'day-label';
            label.textContent = marcacao.desc.length > 8 ? marcacao.desc.substring(0, 7) + '…' : marcacao.desc;
            cell.appendChild(label);
        } else if (!isLetivo) {
            const label = document.createElement('span');
            label.className = 'day-label';
            label.textContent = 'Bloq.';
            cell.appendChild(label);
        }

        cell.onclick = (e) => {
            e.stopPropagation();
            selecionarDia(dateStr);
        };

        // Menu de feriado/evento: só coordenador, só em dia letivo
        if (ehCoordenador() && isLetivo) {
            cell.oncontextmenu = (e) => {
                e.preventDefault();
                e.stopPropagation();
                abrirMenuDia(dateStr, e.pageX, e.pageY);
                return false;
            };

            // Celular/tablet não têm botão direito: toque longo (0,6 s) abre o mesmo menu
            let timer = null;
            const cancelar = () => { clearTimeout(timer); timer = null; };
            cell.addEventListener('touchstart', (e) => {
                const t = e.touches[0];
                timer = setTimeout(() => abrirMenuDia(dateStr, t.pageX, t.pageY), 600);
            }, { passive: true });
            ['touchend', 'touchmove', 'touchcancel'].forEach(ev => cell.addEventListener(ev, cancelar, { passive: true }));
        }

        return cell;
    }

    function abrirMenuDia(dateStr, x, y) {
        const menu = document.getElementById('custom-menu');
        if (!menu) return;
        diaParaMarcar = dateStr;
        menu.style.display = 'block';
        menu.style.left = x + 'px';
        menu.style.top = y + 'px';

        const rect = menu.getBoundingClientRect(); // mantém o menu dentro da tela
        if (rect.right > window.innerWidth) menu.style.left = (window.innerWidth - rect.width - 10) + 'px';
        if (rect.bottom > window.innerHeight) menu.style.top = (window.innerHeight - rect.height - 10) + 'px';
    }

    // ===== BLOQUEIO =====
    function isDiaBloqueado(dateStr) {
        dateStr = dateStr || selectedDate;
        if (typeof Periodos !== 'undefined' && !Periodos.isDiaLetivo(dateStr)) return true;
        const m = Database.getMarcacao(dateStr);
        return !!(m && m.type !== 'letivo');
    }

    function selecionarDia(dateStr) {
        selectedDate = dateStr;
        updateDateDisplay();
        generateAll();
        if (typeof Reservations !== 'undefined') Reservations.renderAll();
    }

    async function applyStatus(status) {
        const dateStr = diaParaMarcar;
        fecharMenu();
        if (!dateStr) return;

        if (!ehCoordenador()) {
            UI.showNotification('Apenas coordenadores podem marcar feriados/eventos!', 'erro');
            return;
        }

        if (status === 'letivo') {
            const r = await Database.setMarcacao(dateStr, 'letivo');
            if (r.sucesso) UI.showNotification('Dia marcado como letivo!', 'sucesso');
            return;
        }

        const rotulo = status === 'feriado' ? 'do feriado' : 'do evento';
        const desc = prompt(`Descrição ${rotulo} (${Utils.formatarData(dateStr)}):`, '');
        if (!desc || !desc.trim()) return;

        const r = await Database.setMarcacao(dateStr, status, Utils.limparNome(desc));
        if (!r.sucesso) return;

        UI.showNotification(`${status === 'feriado' ? 'Feriado' : 'Evento'} marcado com sucesso!`, 'sucesso');

        if (confirm('Deseja remover todas as reservas e escalas deste dia?')) {
            const lim = await Database.limparReservasDoDia(dateStr);
            if (lim.sucesso) UI.showNotification(`Reservas do dia ${Utils.formatarData(dateStr)} removidas!`, 'sucesso');
        }
        if (typeof Reservations !== 'undefined') Reservations.renderAll();
    }

    function fecharMenu() {
        const menu = document.getElementById('custom-menu');
        if (menu) menu.style.display = 'none';
        diaParaMarcar = null;
    }

    function updateDateDisplay() {
        const fmt = Utils.formatarData(selectedDate);
        [['selected-date-label', 'Horários para'], ['selected-monitoria-date-label', 'Escala para']].forEach(([id, txt]) => {
            const el = document.getElementById(id);
            if (el) el.textContent = `${txt}: ${fmt}`;
        });
    }

    function getSelectedDate() { return selectedDate; }

    // ===== CONTROLE DE MÊS/ANO =====
    function setMonth(month) {
        ['reserva', 'monitoria'].forEach(p => {
            const el = document.getElementById(`${p}-month`);
            if (el) el.value = month;
        });
        generateAll();
    }

    function setYear(year) {
        ['reserva', 'monitoria'].forEach(p => {
            const el = document.getElementById(`${p}-year`);
            if (el) el.value = year;
        });
        generateAll();
    }

    function getCurrentMonth() {
        const el = document.getElementById('reserva-month');
        return el && el.value !== '' ? parseInt(el.value, 10) : new Date().getMonth();
    }

    function getCurrentYear() {
        const el = document.getElementById('reserva-year');
        return el && el.value !== '' ? parseInt(el.value, 10) : new Date().getFullYear();
    }

    function goToToday() {
        const hoje = new Date();
        setMonth(hoje.getMonth());
        setYear(hoje.getFullYear());
        selecionarDia(Utils.hojeISO());
    }

    return {
        init, initControls, generateAll, generateReservaCalendar, generateMonitoriaCalendar,
        selecionarDia, applyStatus, getSelectedDate, isDiaBloqueado,
        updateDateDisplay, fecharMenu, setMonth, setYear, getCurrentMonth, getCurrentYear, goToToday
    };
})();

window.Calendar = Calendar;
