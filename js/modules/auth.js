// ============================================
// AUTH.JS - Autenticação (Firebase Auth) e perfis (Firestore users/{uid})
//
// Segurança: o perfil "coordenador" NÃO pode mais ser escolhido no cadastro.
// Quem promove um usuário a coordenador é a coordenação, direto no Firebase
// Console (users/{uid} -> perfil = "coordenador"). As regras do Firestore
// (firestore.rules) é que realmente bloqueiam escritas indevidas.
// ============================================

const Auth = (function() {

    let usuarioAtual = null;     // { uid, nome, email, perfil }
    let cadastrando = false;     // evita corrida entre criar conta e gravar o perfil

    // ===== INICIALIZAÇÃO =====
    function init() {
        setupEventListeners();

        if (!window.auth) {
            console.error('Firebase Auth não disponível');
            return;
        }

        window.auth.onAuthStateChanged(async (user) => {
            if (cadastrando) return; // handleSignup assume o controle

            if (!user) {
                usuarioAtual = null;
                Database.encerrar();
                mostrarTelaLogin();
                return;
            }

            try {
                const ref = window.db.collection('users').doc(user.uid);
                const snap = await ref.get();
                let perfil = snap.exists ? snap.data() : null;

                if (!perfil) {
                    // Conta sem perfil (ex.: login com Google pela primeira vez): cria como professor
                    perfil = {
                        uid: user.uid,
                        nome: user.displayName || (user.email || 'usuario').split('@')[0],
                        email: user.email || '',
                        perfil: 'professor',
                        criadoEm: new Date().toISOString()
                    };
                    await ref.set(perfil);
                }
                entrarSistema(perfil);
            } catch (error) {
                console.error('Erro ao buscar perfil:', error);
                mostrarMensagem('Não foi possível carregar seu perfil. Verifique a conexão e tente de novo.', 'erro');
                mostrarTelaLogin();
            }
        });
    }

    function setupEventListeners() {
        [['login-pass', handleLogin], ['reg-pass', handleSignup]].forEach(([id, fn]) => {
            const el = document.getElementById(id);
            if (el) el.addEventListener('keydown', e => { if (e.key === 'Enter') fn(); });
        });
        restaurarLembrarMe();
    }

    // ===== LEMBRAR-ME (e-mail + checkbox) =====
    const LEMBRAR_KEY = 'portal_lembrar_email';

    function restaurarLembrarMe() {
        try {
            const salvo = localStorage.getItem(LEMBRAR_KEY);
            if (!salvo) return;
            const emailEl = document.getElementById('login-email');
            const checkEl = document.getElementById('remember-me');
            if (emailEl) emailEl.value = salvo;
            if (checkEl) checkEl.checked = true;
        } catch (_) { /* localStorage indisponível */ }
    }

    function salvarLembrarMe(email, lembrar) {
        try {
            if (lembrar && email) localStorage.setItem(LEMBRAR_KEY, email);
            else localStorage.removeItem(LEMBRAR_KEY);
        } catch (_) { /* localStorage indisponível */ }
    }

    // ===== LOGIN =====
    function mensagemDeErro(error, padrao) {
        const mapa = {
            'auth/invalid-credential': 'E-mail ou senha incorretos!',
            'auth/invalid-login-credentials': 'E-mail ou senha incorretos!',
            'auth/user-not-found': 'E-mail ou senha incorretos!',
            'auth/wrong-password': 'E-mail ou senha incorretos!',
            'auth/invalid-email': 'E-mail inválido!',
            'auth/user-disabled': 'Esta conta foi desativada.',
            'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos e tente de novo.',
            'auth/network-request-failed': 'Sem conexão com a internet.',
            'auth/email-already-in-use': 'Este e-mail já está cadastrado!',
            'auth/weak-password': 'A senha deve ter pelo menos 6 caracteres!',
            'auth/operation-not-allowed': 'Este método de login não está habilitado no Firebase.',
            'auth/unauthorized-domain': 'Este domínio não está autorizado no Firebase.'
        };
        return mapa[error && error.code] || padrao;
    }

    async function handleLogin() {
        const email = document.getElementById('login-email')?.value.trim();
        const senha = document.getElementById('login-pass')?.value; // senha não deve ser "trimada"
        const lembrar = !!document.getElementById('remember-me')?.checked;

        if (!email || !senha) {
            mostrarMensagem('Preencha todos os campos!', 'erro');
            return;
        }

        try {
            // Persistência Firebase: LOCAL = permanece após fechar o navegador; SESSION = some ao fechar
            const P = firebase.auth.Auth.Persistence;
            await window.auth.setPersistence(lembrar ? P.LOCAL : P.SESSION);
            // Guarda o e-mail para pré-preencher na próxima visita (quando marcado)
            salvarLembrarMe(email, lembrar);
            await window.auth.signInWithEmailAndPassword(email, senha);
            // O restante acontece em onAuthStateChanged
        } catch (error) {
            console.error('Erro no login:', error);
            mostrarMensagem(mensagemDeErro(error, 'Erro ao fazer login!'), 'erro');
        }
    }

    async function handleGoogleLogin() {
        try {
            await window.auth.signInWithPopup(new firebase.auth.GoogleAuthProvider());
        } catch (error) {
            if (error.code === 'auth/popup-closed-by-user' || error.code === 'auth/cancelled-popup-request') return;
            console.error('Erro no login com Google:', error);
            mostrarMensagem(mensagemDeErro(error, 'Não foi possível entrar com o Google.'), 'erro');
        }
    }

    async function handleForgotPassword() {
        const emailEl = document.getElementById('login-email');
        const email = emailEl?.value.trim();
        if (!email) {
            if (emailEl) {
                emailEl.focus();
                emailEl.style.borderColor = 'var(--primary)';
                setTimeout(() => { emailEl.style.borderColor = ''; }, 1500);
            }
            mostrarMensagem('Digite seu e-mail no campo acima e clique de novo em "Esqueceu a senha?".', 'info');
            return;
        }
        if (!window.auth) {
            mostrarMensagem('Serviço de autenticação indisponível. Recarregue a página.', 'erro');
            return;
        }
        try {
            await window.auth.sendPasswordResetEmail(email);
            mostrarMensagem('Link de redefinição enviado! Confira a caixa de entrada (e o spam).', 'sucesso');
        } catch (error) {
            console.error('Erro ao redefinir senha:', error);
            mostrarMensagem(mensagemDeErro(error, 'Não foi possível enviar o e-mail de redefinição.'), 'erro');
        }
    }

    // ===== CADASTRO (sempre como professor) =====
    async function handleSignup() {
        const nome = (document.getElementById('reg-nome')?.value || '').replace(/\s+/g, ' ').trim();
        const email = document.getElementById('reg-email')?.value.trim();
        const senha = document.getElementById('reg-pass')?.value;

        if (!validarCamposCadastro(nome, email, senha)) return;

        cadastrando = true;
        try {
            const cred = await window.auth.createUserWithEmailAndPassword(email, senha);
            const perfil = {
                uid: cred.user.uid,
                nome,
                email,
                perfil: 'professor',
                criadoEm: new Date().toISOString()
            };
            await window.db.collection('users').doc(cred.user.uid).set(perfil);
            cadastrando = false;
            limparCamposCadastro();
            mostrarMensagem('Conta criada com sucesso!', 'sucesso');
            entrarSistema(perfil); // já está logado, entra direto
        } catch (error) {
            cadastrando = false;
            console.error('Erro no cadastro:', error);
            mostrarMensagem(mensagemDeErro(error, 'Erro ao criar conta!'), 'erro');
        }
    }

    // ===== LOGOUT =====
    async function logout() {
        try {
            Database.encerrar();
            await window.auth.signOut();
            window.location.reload();
        } catch (error) {
            console.error('Erro no logout:', error);
        }
    }

    // ===== INTERFACE =====
    function mostrarTelaLogin() {
        document.getElementById('auth-screen')?.classList.add('active');
        const app = document.getElementById('app-content');
        const header = document.getElementById('sys-header');
        if (app) app.style.display = 'none';
        if (header) header.style.display = 'none';
    }

    function entrarSistema(usuario) {
        usuarioAtual = usuario;

        document.getElementById('auth-screen')?.classList.remove('active');
        const app = document.getElementById('app-content');
        const header = document.getElementById('sys-header');
        if (app) app.style.display = 'flex';
        if (header) header.style.display = 'flex';

        const ehCoord = usuario.perfil === 'coordenador';
        const perfilTexto = ehCoord ? 'Coordenador' : 'Professor';

        const userInfo = document.getElementById('user-info');
        if (userInfo) userInfo.textContent = `${perfilTexto}: ${usuario.nome}`;

        const nomeBoasVindas = document.getElementById('welcome-user-name');
        if (nomeBoasVindas) nomeBoasVindas.textContent = usuario.nome;

        const badge = document.getElementById('painel-badge');
        if (badge) badge.textContent = ehCoord ? 'PAINEL ADMINISTRATIVO' : 'PAINEL DO PROFESSOR';
        const sessao = document.getElementById('session-role');
        if (sessao) sessao.textContent = `Sessão ativa: ${perfilTexto}`;

        document.body.setAttribute('data-perfil', usuario.perfil);
        aplicarPermissoes(usuario.perfil);

        // Começa a ler os dados do Firestore (só depois de logado)
        Database.iniciar(usuario);
        Database.registrarProfessorLogado(usuario);

        // Recria os calendários agora que o perfil é conhecido (menu de clique direito do coordenador)
        if (typeof Calendar !== 'undefined') Calendar.generateAll();

        if (typeof Navigation !== 'undefined') Navigation.showSection('menu');

        if (ehCoord) oferecerMigracao();
    }

    // Se este navegador ainda tem dados das versões antigas, oferece enviá-los ao sistema online
    function oferecerMigracao() {
        const resumo = Database.temDadosLocais();
        if (!resumo) return;

        const linhas = [
            resumo.professores && `${resumo.professores} professor(es)`,
            resumo.turmas && `${resumo.turmas} turma(s)`,
            resumo.reservas && `${resumo.reservas} reserva(s) de laboratório`,
            resumo.marcacoes && `${resumo.marcacoes} feriado(s)/evento(s)`,
            resumo.periodos && `${resumo.periodos} período(s) letivo(s)`,
            resumo.monitoria && `${resumo.monitoria} escala(s) de monitoria`
        ].filter(Boolean).map(t => `<li>${t}</li>`).join('');

        const aviso = resumo.descartados
            ? `<p style="margin-top:8px;font-size:.85em;">Obs.: ${resumo.descartados} escala(s) antiga(s) de monitoria não tinham data e não podem ser migradas.</p>`
            : '';

        UI.showConfirmModal(
            'Dados salvos só neste computador',
            `<p>Encontramos dados gravados apenas neste navegador (versão antiga do sistema):</p>` +
            `<ul style="margin:8px 0 8px 18px;">${linhas}</ul>${aviso}` +
            `<p>Deseja enviá-los para o sistema online, para que todos vejam? ` +
            `Itens no mesmo horário/dia serão sobrescritos. Depois do envio os dados locais são apagados.</p>`,
            async () => {
                const r = await Database.migrarDadosLocais();
                if (r.sucesso) UI.showNotification('Dados enviados para o sistema online!', 'sucesso');
            },
            'Enviar agora'
        );
    }

    function aplicarPermissoes(perfil) {
        const ehCoord = perfil === 'coordenador';
        document.querySelectorAll('.coordenador-only').forEach(el => {
            el.style.display = ehCoord ? '' : 'none';
        });
    }

    function validarCamposCadastro(nome, email, senha) {
        if (!nome || !email || !senha) {
            mostrarMensagem('Preencha todos os campos!', 'erro');
            return false;
        }
        if (senha.length < 6) {
            mostrarMensagem('A senha deve ter no mínimo 6 caracteres!', 'erro');
            return false;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            mostrarMensagem('Digite um e-mail válido!', 'erro');
            return false;
        }
        return true;
    }

    function limparCamposCadastro() {
        ['reg-nome', 'reg-email', 'reg-pass'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = '';
        });
    }

    function mostrarMensagem(texto, tipo) {
        if (typeof UI !== 'undefined') UI.showNotification(texto, tipo);
        else alert(texto);
    }

    // ===== CONSULTAS =====
    function getUsuario() { return usuarioAtual; }
    function getUsuarioAtual() { return window.auth?.currentUser; }
    function ehCoordenador() { return !!usuarioAtual && usuarioAtual.perfil === 'coordenador'; }

    return {
        init,
        handleLogin,
        handleGoogleLogin,
        handleForgotPassword,
        handleSignup,
        logout,
        getUsuario,
        getUsuarioAtual,
        ehCoordenador,
        isCoordenador: async () => ehCoordenador(),
        isProfessor: async () => !!usuarioAtual && usuarioAtual.perfil === 'professor',
        aplicarPermissoes
    };
})();

window.Auth = Auth;
