// ============================================
// DATABASE.JS - Camada de dados (Firebase Firestore)
//
// ANTES: tudo ficava no localStorage do navegador (cada computador tinha
// seus próprios dados e nada era compartilhado entre professores).
// AGORA: tudo fica no Firestore. Os cadastros, marcações e períodos são
// mantidos em cache em tempo real (onSnapshot), então as leituras continuam
// síncronas; as gravações são assíncronas e retornam { sucesso }.
//
// Coleções:
//   cadastros/geral   -> { turmas: [..], monitores: { turma: [..] } }
//   professores/{id}  -> { nome, uid? }
//   marcacoes/{data}  -> { type: 'feriado'|'evento', desc }
//   periodos/{id}     -> período letivo
//   reservas/{id}     -> { lab, data, slot, professor, turma }
//   monitoria/{id}    -> { area, data, posto, monitor, turma }
// ============================================

const Database = (function() {

    const LABS = ['Lab Informática', 'Lab Hardware', 'Lab Multimídia'];
    const LIMITE_LOTE = 400; // o Firestore aceita até 500 operações por lote

    // Chaves antigas do localStorage (versões anteriores do sistema)
    const CHAVES_OBSOLETAS = ['portal_sessao', 'portal_usuarios', 'portal_tema',
                              'ultima_verificacao', 'configDiasBloqueados'];
    const CHAVES_LEGADO = ['portalEscolarDB', 'periodosLetivos'];

    // ===== ESTADO =====
    let usuario = null;
    let unsubs = [];
    const ouvintes = [];
    const avisados = {};
    const cache = {
        profDocs: [],        // [{ id, nome, uid }]
        turmas: [],
        monitores: {},
        marcacoes: {},
        periodos: []
    };

    // ===== HELPERS =====
    function col(nome) { return window.db.collection(nome); }
    function agora() { return new Date().toISOString(); }

    function avisar(msg, tipo) {
        if (typeof UI !== 'undefined' && UI.showNotification) UI.showNotification(msg, tipo || 'erro');
        else console.warn(msg);
    }

    function tratarErro(e, contexto) {
        console.error('Erro Firestore (' + contexto + '):', e);
        let msg = 'Erro ao ' + contexto + '. Tente novamente.';
        if (e && e.code === 'permission-denied') msg = 'Você não tem permissão para ' + contexto + '.';
        else if (e && (e.code === 'unavailable' || e.code === 'deadline-exceeded')) msg = 'Sem conexão com o servidor. Verifique a internet.';
        avisar(msg, 'erro');
    }

    async function executar(contexto, fn) {
        try {
            const dados = await fn();
            return { sucesso: true, dados };
        } catch (e) {
            tratarErro(e, contexto);
            return { sucesso: false, erro: e };
        }
    }

    function notificar(tipo) {
        ouvintes.forEach(cb => {
            try { cb(tipo); } catch (e) { console.error('Erro em ouvinte do Database:', e); }
        });
    }

    function onChange(cb) { if (typeof cb === 'function') ouvintes.push(cb); }

    // Divide operações em lotes (batch) de até 400 itens
    async function gravarEmLotes(operacoes) {
        for (let i = 0; i < operacoes.length; i += LIMITE_LOTE) {
            const lote = window.db.batch();
            operacoes.slice(i, i + LIMITE_LOTE).forEach(op => {
                if (op.tipo === 'delete') lote.delete(op.ref);
                else lote.set(op.ref, op.dados, op.opcoes || {});
            });
            await lote.commit();
        }
    }

    // ===== CICLO DE VIDA =====
    // Chamado pelo Auth depois do login (as regras do Firestore exigem usuário logado)
    function iniciar(user) {
        encerrar();
        usuario = user || null;

        const erroLeitura = nome => e => {
            console.error('Erro ao ler ' + nome + ':', e);
            if (!avisados[nome]) {
                avisados[nome] = true;
                avisar('Não foi possível carregar "' + nome + '". Verifique sua conexão e suas permissões.', 'erro');
            }
        };

        unsubs.push(col('cadastros').doc('geral').onSnapshot(snap => {
            const d = snap.exists ? snap.data() : {};
            cache.turmas = Array.isArray(d.turmas) ? d.turmas.slice() : [];
            cache.monitores = (d.monitores && typeof d.monitores === 'object') ? d.monitores : {};
            notificar('cadastros');
        }, erroLeitura('cadastros')));

        unsubs.push(col('professores').onSnapshot(snap => {
            cache.profDocs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            notificar('cadastros');
        }, erroLeitura('professores')));

        unsubs.push(col('marcacoes').onSnapshot(snap => {
            const m = {};
            snap.forEach(d => { m[d.id] = d.data(); });
            cache.marcacoes = m;
            notificar('marcacoes');
        }, erroLeitura('marcacoes')));

        unsubs.push(col('periodos').onSnapshot(snap => {
            cache.periodos = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            notificar('periodos');
        }, erroLeitura('periodos')));
    }

    function encerrar() {
        unsubs.forEach(u => { try { u(); } catch (e) {} });
        unsubs = [];
        usuario = null;
        Object.keys(avisados).forEach(k => delete avisados[k]);
        cache.profDocs = []; cache.turmas = []; cache.monitores = {};
        cache.marcacoes = {}; cache.periodos = [];
    }

    // Todo professor que entra no sistema aparece automaticamente na lista de professores
    async function registrarProfessorLogado(user) {
        if (!user || user.perfil !== 'professor' || !user.uid || !user.nome) return;
        try {
            await col('professores').doc(user.uid).set({ nome: user.nome, uid: user.uid }, { merge: true });
        } catch (e) {
            console.warn('Não foi possível registrar o professor na lista:', e.code || e);
        }
    }

    // ===== LEITURAS (síncronas, a partir do cache) =====
    function nomesProfessores() {
        const nomes = [];
        cache.profDocs.forEach(p => {
            if (p.nome && !nomes.some(n => Utils.mesmoNome(n, p.nome))) nomes.push(Utils.limparNome(p.nome));
        });
        return nomes.sort((a, b) => a.localeCompare(b, 'pt-BR'));
    }

    function turmasOrdenadas() {
        return cache.turmas.slice().sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
    }

    function getData(tipo) {
        if (tipo === 'professores') return nomesProfessores();
        if (tipo === 'turmas') return turmasOrdenadas();
        if (tipo === 'monitores') return cache.monitores;
        if (tipo === 'periodos') return getPeriodos();
        if (tipo === 'db') return { professores: nomesProfessores(), turmas: turmasOrdenadas(), monitores: cache.monitores };
        return [];
    }

    function getMonitoresPorTurma(turma) {
        if (turma) return (cache.monitores[turma] || []).slice();
        return cache.monitores;
    }

    // ===== CADASTROS (professores / turmas / monitores) =====
    // Lê-modifica-grava dentro de uma transação, para dois coordenadores
    // editando ao mesmo tempo não sobrescreverem um ao outro.
    async function mutarCadastros(fn) {
        const ref = col('cadastros').doc('geral');
        await window.db.runTransaction(async tx => {
            const snap = await tx.get(ref);
            const d = snap.exists ? snap.data() : {};
            const atual = {
                turmas: Array.isArray(d.turmas) ? d.turmas.slice() : [],
                monitores: (d.monitores && typeof d.monitores === 'object') ? { ...d.monitores } : {}
            };
            fn(atual);
            tx.set(ref, atual);
        });
    }

    function lerCampo(inputId) {
        const input = document.getElementById(inputId);
        return { input, valor: input ? Utils.limparNome(input.value) : '' };
    }

    async function cadastrarProfessor(inputId) {
        const { input, valor } = lerCampo(inputId);
        if (!input) return { sucesso: false };
        if (!valor) { avisar('Digite um nome válido!', 'erro'); return { sucesso: false }; }
        if (nomesProfessores().some(n => Utils.mesmoNome(n, valor))) {
            avisar('Este professor já está cadastrado!', 'erro');
            return { sucesso: false };
        }
        const r = await executar('cadastrar professor', () =>
            col('professores').add({ nome: valor, criadoEm: agora(), criadoPor: usuario ? usuario.uid : null }));
        if (r.sucesso) {
            input.value = '';
            avisar('Professor adicionado com sucesso!', 'sucesso');
        }
        return { sucesso: r.sucesso };
    }

    function removerProfessor(nome) {
        const docs = cache.profDocs.filter(p => Utils.mesmoNome(p.nome, nome));
        if (docs.length === 0) return { sucesso: false };
        const temConta = docs.some(p => p.uid);
        let msg = `Tem certeza que deseja remover o professor <strong>${Utils.escapar(nome)}</strong>?`;
        if (temConta) {
            msg += '<br><br><span style="color:#f59e0b;">Atenção: este professor tem conta no sistema. ' +
                   'Ele volta para a lista automaticamente no próximo login (o acesso dele não é afetado).</span>';
        }
        UI.showConfirmModal('Remover Professor', msg, async () => {
            const r = await executar('remover professor', () =>
                gravarEmLotes(docs.map(p => ({ tipo: 'delete', ref: col('professores').doc(p.id) }))));
            if (r.sucesso) avisar('Professor removido com sucesso!', 'sucesso');
        });
        return { sucesso: true };
    }

    async function cadastrarTurma(inputId) {
        const { input, valor } = lerCampo(inputId);
        if (!input) return { sucesso: false };
        if (!valor) { avisar('Digite uma turma válida!', 'erro'); return { sucesso: false }; }
        if (cache.turmas.some(t => Utils.mesmoNome(t, valor))) {
            avisar('Esta turma já está cadastrada!', 'erro');
            return { sucesso: false };
        }
        const r = await executar('cadastrar turma', () => mutarCadastros(c => {
            if (!c.turmas.some(t => Utils.mesmoNome(t, valor))) c.turmas.push(valor);
            if (!c.monitores[valor]) c.monitores[valor] = [];
        }));
        if (r.sucesso) {
            input.value = '';
            avisar(`Turma "${valor}" adicionada com sucesso!`, 'sucesso');
        }
        return { sucesso: r.sucesso };
    }

    function removerTurma(turma) {
        if (!cache.turmas.includes(turma)) return { sucesso: false };
        UI.showConfirmModal(
            'Remover Turma',
            `Tem certeza que deseja remover a turma <strong>${Utils.escapar(turma)}</strong>?<br><br>` +
            '<span style="color:#ef4444;">Atenção: os monitores desta turma também serão removidos. ' +
            'Reservas e escalas já gravadas continuam no histórico.</span>',
            async () => {
                const r = await executar('remover turma', () => mutarCadastros(c => {
                    c.turmas = c.turmas.filter(t => t !== turma);
                    delete c.monitores[turma];
                }));
                if (r.sucesso) avisar('Turma removida com sucesso!', 'sucesso');
            });
        return { sucesso: true };
    }

    async function cadastrarMonitor(turma, inputId) {
        const { input, valor } = lerCampo(inputId);
        if (!input) return { sucesso: false };
        if (!valor) { avisar('Digite um nome válido!', 'erro'); return { sucesso: false }; }
        if ((cache.monitores[turma] || []).some(m => Utils.mesmoNome(m, valor))) {
            avisar('Este monitor já está cadastrado nesta turma!', 'erro');
            return { sucesso: false };
        }
        const r = await executar('cadastrar monitor', () => mutarCadastros(c => {
            if (!c.monitores[turma]) c.monitores[turma] = [];
            if (!c.monitores[turma].some(m => Utils.mesmoNome(m, valor))) c.monitores[turma].push(valor);
        }));
        if (r.sucesso) {
            input.value = '';
            avisar('Monitor adicionado com sucesso!', 'sucesso');
        }
        return { sucesso: r.sucesso };
    }

    function removerMonitor(turma, monitor) {
        UI.showConfirmModal(
            'Remover Monitor',
            `Tem certeza que deseja remover o monitor <strong>${Utils.escapar(monitor)}</strong> ` +
            `da turma <strong>${Utils.escapar(turma)}</strong>?`,
            async () => {
                const r = await executar('remover monitor', () => mutarCadastros(c => {
                    c.monitores[turma] = (c.monitores[turma] || []).filter(m => m !== monitor);
                }));
                if (r.sucesso) avisar('Monitor removido com sucesso!', 'sucesso');
            });
        return { sucesso: true };
    }

    // ===== RESERVAS DE LABORATÓRIO =====
    function idReserva(lab, data, slot) {
        return `${Utils.slug(lab)}_${data}_${String(slot).slice(0, 5).replace(':', '')}`;
    }

    // Retorna { 'Lab X': { '07:20 - 08:10': { p, t } } } para a data
    async function getReservasPorData(data) {
        const snap = await col('reservas').where('data', '==', data).get();
        const out = {};
        LABS.forEach(l => { out[l] = {}; });
        snap.forEach(d => {
            const r = d.data();
            if (!out[r.lab]) out[r.lab] = {};
            out[r.lab][r.slot] = { p: r.professor || '', t: r.turma || '' };
        });
        return out;
    }

    async function getReserva(lab, data, slot) {
        const snap = await col('reservas').doc(idReserva(lab, data, slot)).get();
        if (!snap.exists) return { p: '', t: '' };
        const r = snap.data();
        return { p: r.professor || '', t: r.turma || '' };
    }

    async function setReserva(lab, data, slot, professor, turma) {
        return executar('salvar a reserva', () => col('reservas').doc(idReserva(lab, data, slot)).set({
            lab, data, slot, professor, turma,
            atualizadoEm: agora(),
            atualizadoPor: usuario ? usuario.uid : null
        }));
    }

    async function removerReserva(lab, data, slot) {
        return executar('remover a reserva', () => col('reservas').doc(idReserva(lab, data, slot)).delete());
    }

    async function limparReservasDoDia(data) {
        return executar('remover as reservas do dia', async () => {
            const [r, m] = await Promise.all([
                col('reservas').where('data', '==', data).get(),
                col('monitoria').where('data', '==', data).get()
            ]);
            const ops = [];
            r.forEach(d => ops.push({ tipo: 'delete', ref: d.ref }));
            m.forEach(d => ops.push({ tipo: 'delete', ref: d.ref }));
            await gravarEmLotes(ops);
            return ops.length;
        });
    }

    // ===== MONITORIA (agora POR DATA - antes a escala valia para todos os dias) =====
    function idMonitoria(area, data, posto) {
        return `${Utils.slug(area)}_${data}_${Utils.slug(posto)}`;
    }

    // Retorna { posto: { m, t } } da área na data
    async function getMonitoriaPorData(data, area) {
        const snap = await col('monitoria').where('data', '==', data).get();
        const out = {};
        snap.forEach(d => {
            const e = d.data();
            if (e.area === area) out[e.posto] = { m: e.monitor || '', t: e.turma || '' };
        });
        return out;
    }

    async function setMonitoria(area, data, posto, monitor, turma) {
        return executar('salvar a escala', () => col('monitoria').doc(idMonitoria(area, data, posto)).set({
            area, data, posto, monitor, turma,
            atualizadoEm: agora(),
            atualizadoPor: usuario ? usuario.uid : null
        }));
    }

    async function removerMonitoria(area, data, posto) {
        return executar('remover da escala', () => col('monitoria').doc(idMonitoria(area, data, posto)).delete());
    }

    // ===== MARCAÇÕES (feriados / eventos) =====
    function getMarcacao(data) {
        return cache.marcacoes[data] || null;
    }

    async function setMarcacao(data, tipo, descricao) {
        if (tipo === 'letivo') {
            return executar('marcar o dia como letivo', () => col('marcacoes').doc(data).delete());
        }
        return executar('salvar a marcação', () => col('marcacoes').doc(data).set({
            data, type: tipo, desc: descricao || '', dataRegistro: agora()
        }));
    }

    // ===== PERÍODOS LETIVOS =====
    function getPeriodos() {
        return cache.periodos.slice().sort((a, b) => String(a.dataInicio).localeCompare(String(b.dataInicio)));
    }

    async function salvarPeriodo(periodo) {
        return executar('salvar o período', () => col('periodos').doc(periodo.id).set(periodo));
    }

    async function salvarPeriodos(lista) {
        return executar('salvar os períodos', () =>
            gravarEmLotes(lista.map(p => ({ tipo: 'set', ref: col('periodos').doc(p.id), dados: p }))));
    }

    async function excluirPeriodo(id) {
        return executar('excluir o período', () => col('periodos').doc(id).delete());
    }

    // ===== LEITURA COMPLETA (relatórios e backup) =====
    async function lerColecao(nome) {
        const snap = await col(nome).get();
        return snap.docs.map(d => ({ id: d.id, ...d.data() }));
    }

    async function getTodasReservas() { return lerColecao('reservas'); }
    async function getTodasMonitorias() { return lerColecao('monitoria'); }

    // ===== BACKUP =====
    async function exportarBackup() {
        const [cadastros, professores, marcacoes, periodos, reservas, monitoria] = await Promise.all(
            ['cadastros', 'professores', 'marcacoes', 'periodos', 'reservas', 'monitoria'].map(lerColecao));
        return {
            metadata: { formato: 'portal-escolar-firestore', versao: '4.0', exportadoEm: agora() },
            cadastros, professores, marcacoes, periodos, reservas, monitoria
        };
    }

    async function importarBackup(backup) {
        try {
            if (backup && backup.metadata && backup.metadata.formato === 'portal-escolar-firestore') {
                const ops = [];
                const mapa = { cadastros: 'cadastros', professores: 'professores', marcacoes: 'marcacoes',
                               periodos: 'periodos', reservas: 'reservas', monitoria: 'monitoria' };
                let total = 0;
                Object.keys(mapa).forEach(nome => {
                    (Array.isArray(backup[nome]) ? backup[nome] : []).forEach(item => {
                        if (!item || !item.id) return;
                        const { id, ...dados } = item;
                        ops.push({ tipo: 'set', ref: col(nome).doc(String(id)), dados });
                        total++;
                    });
                });
                await gravarEmLotes(ops);
                return { sucesso: true, mensagem: `Backup importado (${total} registros).` };
            }
            // Backup no formato antigo (localStorage): { db, reservas: { chave: valor } }
            if (backup && (backup.db || backup.reservas)) {
                const dados = lerLegadoDeBackup(backup);
                const resumo = await enviarLegado(dados);
                return { sucesso: true, mensagem: `Backup antigo importado (${resumo.total} registros).` };
            }
            return { sucesso: false, mensagem: 'Arquivo de backup não reconhecido.' };
        } catch (e) {
            tratarErro(e, 'importar o backup');
            return { sucesso: false, mensagem: 'Erro ao importar o backup.' };
        }
    }

    // ===== MIGRAÇÃO DO LOCALSTORAGE (dados das versões antigas) =====
    const RE_RES = /^res-(.+?)-(\d{4}-\d{2}-\d{2})-(.+)$/;
    const RE_MARK = /^mark-(\d{4}-\d{2}-\d{2})$/;
    const RE_MON_DATADA = /^mon-(.+)-(\d{4}-\d{2}-\d{2})$/;

    function parseJSON(txt) { try { return JSON.parse(txt); } catch (e) { return null; } }

    // Converte pares chave/valor do formato antigo em registros novos
    function lerLegadoDeEntradas(entradas, db, periodosCfg) {
        const out = { db: db || null, reservas: [], monitoria: [], marcacoes: [], periodos: [], descartados: 0 };
        entradas.forEach(([chave, valor]) => {
            let m;
            if ((m = RE_RES.exec(chave))) {
                if (valor && (valor.p || valor.t)) {
                    out.reservas.push({ lab: m[1], data: m[2], slot: m[3], professor: valor.p || '', turma: valor.t || '' });
                }
            } else if ((m = RE_MARK.exec(chave))) {
                if (valor && valor.type) out.marcacoes.push({ data: m[1], type: valor.type, desc: valor.desc || '' });
            } else if (chave.startsWith('mon-')) {
                if ((m = RE_MON_DATADA.exec(chave)) && valor && valor.m) {
                    out.monitoria.push({ area: valor.area || 'Geral', data: m[2], posto: m[1], monitor: valor.m, turma: valor.t || '' });
                } else {
                    // Escalas antigas não tinham data (valiam para todos os dias): não dá para migrar
                    out.descartados++;
                }
            }
        });
        if (periodosCfg && Array.isArray(periodosCfg.periodos)) out.periodos = periodosCfg.periodos.filter(p => p && p.id);
        return out;
    }

    function lerLegadoLocal() {
        const entradas = [];
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k && /^(res|mon|mark)-/.test(k)) entradas.push([k, parseJSON(localStorage.getItem(k))]);
        }
        return lerLegadoDeEntradas(entradas, parseJSON(localStorage.getItem('portalEscolarDB')),
                                   parseJSON(localStorage.getItem('periodosLetivos')));
    }

    function lerLegadoDeBackup(backup) {
        const entradas = Object.entries(backup.reservas || {});
        return lerLegadoDeEntradas(entradas, backup.db, null);
    }

    function resumoLegado(d) {
        const prof = d.db && Array.isArray(d.db.professores) ? d.db.professores.length : 0;
        const turmas = d.db && Array.isArray(d.db.turmas) ? d.db.turmas.length : 0;
        return {
            professores: prof, turmas,
            reservas: d.reservas.length, marcacoes: d.marcacoes.length,
            periodos: d.periodos.length, monitoria: d.monitoria.length, descartados: d.descartados,
            total: prof + turmas + d.reservas.length + d.marcacoes.length + d.periodos.length + d.monitoria.length
        };
    }

    function temDadosLocais() {
        const r = resumoLegado(lerLegadoLocal());
        return r.total > 0 ? r : null;
    }

    async function enviarLegado(d) {
        const ops = [];
        const profs = d.db && Array.isArray(d.db.professores) ? d.db.professores : [];
        profs.forEach(nome => {
            const n = Utils.limparNome(typeof nome === 'object' ? nome.nome : nome);
            if (n && !nomesProfessores().some(x => Utils.mesmoNome(x, n))) {
                ops.push({ tipo: 'set', ref: col('professores').doc('legado-' + Utils.slug(n)), dados: { nome: n, criadoEm: agora() } });
            }
        });
        d.reservas.forEach(r => ops.push({ tipo: 'set', ref: col('reservas').doc(idReserva(r.lab, r.data, r.slot)),
            dados: { ...r, atualizadoEm: agora(), atualizadoPor: usuario ? usuario.uid : null } }));
        d.monitoria.forEach(e => ops.push({ tipo: 'set', ref: col('monitoria').doc(idMonitoria(e.area, e.data, e.posto)),
            dados: { ...e, atualizadoEm: agora(), atualizadoPor: usuario ? usuario.uid : null } }));
        d.marcacoes.forEach(m => ops.push({ tipo: 'set', ref: col('marcacoes').doc(m.data),
            dados: { data: m.data, type: m.type, desc: m.desc, dataRegistro: agora() } }));
        d.periodos.forEach(p => ops.push({ tipo: 'set', ref: col('periodos').doc(String(p.id)), dados: p }));

        await gravarEmLotes(ops);

        // Turmas e monitores: junta com o que já existe online
        const turmasLegado = d.db && Array.isArray(d.db.turmas) ? d.db.turmas : [];
        const monLegado = d.db && d.db.monitores && !Array.isArray(d.db.monitores) ? d.db.monitores : {};
        if (turmasLegado.length || Object.keys(monLegado).length) {
            await mutarCadastros(c => {
                turmasLegado.forEach(t => {
                    if (t && !c.turmas.some(x => Utils.mesmoNome(x, t))) c.turmas.push(t);
                    if (t && !c.monitores[t]) c.monitores[t] = [];
                });
                Object.entries(monLegado).forEach(([turma, lista]) => {
                    if (!Array.isArray(lista)) return;
                    if (!c.turmas.includes(turma)) c.turmas.push(turma);
                    const atual = c.monitores[turma] || [];
                    lista.forEach(mon => { if (mon && !atual.some(x => Utils.mesmoNome(x, mon))) atual.push(mon); });
                    c.monitores[turma] = atual;
                });
            });
        }
        return resumoLegado(d);
    }

    // Envia os dados do localStorage para o Firestore e só então apaga as chaves antigas
    async function migrarDadosLocais() {
        try {
            const dados = lerLegadoLocal();
            const resumo = await enviarLegado(dados);
            limparLegadoLocal();
            return { sucesso: true, resumo };
        } catch (e) {
            tratarErro(e, 'enviar os dados locais');
            return { sucesso: false };
        }
    }

    function limparLegadoLocal() {
        for (let i = localStorage.length - 1; i >= 0; i--) {
            const k = localStorage.key(i);
            if (k && (/^(res|mon|mark)-/.test(k) || CHAVES_LEGADO.includes(k) || CHAVES_OBSOLETAS.includes(k))) {
                localStorage.removeItem(k);
            }
        }
    }

    // Remove só chaves sem nenhum uso (sessão/usuários locais antigos, com senhas em texto)
    function limparChavesObsoletas() {
        CHAVES_OBSOLETAS.forEach(k => localStorage.removeItem(k));
    }

    // ===== API PÚBLICA =====
    return {
        LABS,
        iniciar, encerrar, onChange,
        registrarProfessorLogado,
        getData, getMonitoresPorTurma,
        cadastrarProfessor, removerProfessor,
        cadastrarTurma, removerTurma,
        cadastrarMonitor, removerMonitor,
        getReservasPorData, getReserva, setReserva, removerReserva, limparReservasDoDia,
        getMonitoriaPorData, setMonitoria, removerMonitoria,
        getMarcacao, setMarcacao,
        getPeriodos, salvarPeriodo, salvarPeriodos, excluirPeriodo,
        getTodasReservas, getTodasMonitorias,
        exportarBackup, importarBackup,
        temDadosLocais, migrarDadosLocais, limparChavesObsoletas
    };
})();

window.Database = Database;
