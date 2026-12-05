// ============================================
// FIREBASE-DATA.JS - Gerenciamento centralizado de dados no Firestore
// Unifica turmas, professores, monitores, alunos
// ============================================

const FirebaseData = (function() {
    
    // ===== TURMAS =====
    async function getTurmas() {
        try {
            const snapshot = await window.db.collection('turmas').orderBy('nome').get();
            return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        } catch (error) {
            console.error('Erro ao buscar turmas:', error);
            return [];
        }
    }
    
    async function adicionarTurma(nome) {
        const id = nome.toLowerCase().replace(/\s+/g, '_');
        await window.db.collection('turmas').doc(id).set({
            nome: nome,
            criadoEm: new Date().toISOString()
        });
        return { sucesso: true, id: id };
    }
    
    async function removerTurma(id) {
        // Remover também os alunos da turma
        const alunos = await getAlunosPorTurma(id);
        for (const aluno of alunos) {
            await window.db.collection('alunos').doc(aluno.id).delete();
        }
        await window.db.collection('turmas').doc(id).delete();
        return { sucesso: true };
    }
    
    // ===== PROFESSORES =====
    async function getProfessores() {
        try {
            const snapshot = await window.db.collection('professores').orderBy('nome').get();
            return snapshot.docs.map(doc => doc.data().nome);
        } catch (error) {
            console.error('Erro ao buscar professores:', error);
            return [];
        }
    }
    
    async function adicionarProfessor(nome) {
        const id = nome.toLowerCase().replace(/\s+/g, '_');
        await window.db.collection('professores').doc(id).set({
            nome: nome,
            criadoEm: new Date().toISOString()
        });
        return { sucesso: true };
    }
    
    async function removerProfessor(id) {
        await window.db.collection('professores').doc(id).delete();
        return { sucesso: true };
    }
    
    // ===== ALUNOS =====
    async function getAlunosPorTurma(turmaId) {
        try {
            const snapshot = await window.db
                .collection('alunos')
                .where('turmaId', '==', turmaId)
                .orderBy('nome')
                .get();
            return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        } catch (error) {
            console.error('Erro ao buscar alunos:', error);
            return [];
        }
    }
    
    async function adicionarAluno(turmaId, nome) {
        const id = `${turmaId}_${nome.toLowerCase().replace(/\s+/g, '_')}`;
        await window.db.collection('alunos').doc(id).set({
            nome: nome,
            turmaId: turmaId,
            criadoEm: new Date().toISOString()
        });
        return { sucesso: true };
    }
    
    async function removerAluno(alunoId) {
        await window.db.collection('alunos').doc(alunoId).delete();
        return { sucesso: true };
    }
    
    // ===== MONITORES =====
    async function getMonitoresPorTurma(turmaId) {
        try {
            const snapshot = await window.db
                .collection('monitores')
                .where('turmaId', '==', turmaId)
                .get();
            return snapshot.docs.map(doc => doc.data().nome);
        } catch (error) {
            return [];
        }
    }
    
    async function adicionarMonitor(turmaId, nome) {
        const id = `${turmaId}_${nome.toLowerCase().replace(/\s+/g, '_')}`;
        await window.db.collection('monitores').doc(id).set({
            nome: nome,
            turmaId: turmaId,
            criadoEm: new Date().toISOString()
        });
        return { sucesso: true };
    }
    
    async function removerMonitor(turmaId, monitorId) {
        await window.db.collection('monitores').doc(monitorId).delete();
        return { sucesso: true };
    }
    
    // ===== MIGRAÇÃO DO localStorage =====
    async function migrarDoLocalStorage() {
        console.log('🔄 Iniciando migração do localStorage para o Firestore...');
        
        const dbLocal = JSON.parse(localStorage.getItem('portalEscolarDB') || '{}');
        let migrados = 0;
        
        // Migrar turmas
        for (const turma of (dbLocal.turmas || [])) {
            const id = turma.toLowerCase().replace(/\s+/g, '_');
            await window.db.collection('turmas').doc(id).set({
                nome: turma,
                migrado: true,
                migradoEm: new Date().toISOString()
            });
            console.log(`✅ Turma "${turma}" migrada`);
            migrados++;
        }
        
        // Migrar professores
        for (const professor of (dbLocal.professores || [])) {
            const id = professor.toLowerCase().replace(/\s+/g, '_');
            await window.db.collection('professores').doc(id).set({
                nome: professor,
                migrado: true,
                migradoEm: new Date().toISOString()
            });
            console.log(`✅ Professor "${professor}" migrado`);
            migrados++;
        }
        
        // Migrar monitores
        const monitoresObj = dbLocal.monitores || {};
        for (const [turma, monitores] of Object.entries(monitoresObj)) {
            for (const monitor of monitores) {
                const turmaId = turma.toLowerCase().replace(/\s+/g, '_');
                const id = `${turmaId}_${monitor.toLowerCase().replace(/\s+/g, '_')}`;
                await window.db.collection('monitores').doc(id).set({
                    nome: monitor,
                    turmaId: turmaId,
                    migrado: true,
                    migradoEm: new Date().toISOString()
                });
                console.log(`✅ Monitor "${monitor}" da turma ${turma} migrado`);
                migrados++;
            }
        }
        
        console.log(`🎉 Migração concluída! ${migrados} itens migrados.`);
        return { sucesso: true, migrados };
    }
    
    // API Pública
    return {
        // Turmas
        getTurmas,
        adicionarTurma,
        removerTurma,
        // Professores
        getProfessores,
        adicionarProfessor,
        removerProfessor,
        // Alunos
        getAlunosPorTurma,
        adicionarAluno,
        removerAluno,
        // Monitores
        getMonitoresPorTurma,
        adicionarMonitor,
        removerMonitor,
        // Utilitários
        migrarDoLocalStorage
    };
})();