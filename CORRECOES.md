# Relatório de correções - Portal Escolar (v3.2 -> v4.0)

## 1. Dados no localStorage (problema principal)
O Firebase só cuidava do login. Reservas, escala, professores, turmas, períodos e feriados ficavam no
`localStorage` do navegador: cada computador via dados diferentes, nada era compartilhado e limpar o navegador
apagava tudo. Agora tudo está no Firestore, com atualização em tempo real. Existe migração automática dos dados
antigos (oferecida ao coordenador no primeiro login).

## 2. Erros de funcionamento
| # | Problema | Efeito |
|---|---|---|
| 1 | Select de **Turma na Monitoria** recebia uma Promise (`async` sem `await`) | coluna Turma vazia |
| 2 | Escala de monitoria **sem data** (`mon-área-posto`) | o mesmo monitor aparecia em todos os dias; relatório e limpeza de feriado não funcionavam |
| 3 | `new Date("AAAA-MM-DD")` interpretado como UTC | no fuso de Fortaleza, **segunda-feira virava domingo** (bloqueada) e os dias da semana dos períodos ficavam deslocados |
| 4 | "Hoje" calculado com `toISOString()` (UTC) | depois das 21h o sistema pulava para o dia seguinte |
| 5 | Calendário começava na segunda, cabeçalho em DOM-SEG-TER... | todos os dias uma coluna deslocados |
| 6 | Select de ano do "Controle de Visualização" vazio | botão **Aplicar** sempre dava erro |
| 7 | Nome em "Bem-vindo, ..." sobrescrito por "servidor" (lia sessão antiga) | nome nunca aparecia |
| 8 | Botão **Google** chamava `Auth.handleGoogleLogin()`, que não existia | erro ao clicar |
| 9 | "Esqueceu a senha?" e "Lembrar-me" não faziam nada | agora funcionam |
| 10 | Cadastro: Firebase loga o usuário antes do perfil ser gravado | entrava com o nome errado (prefixo do e-mail) |
| 11 | Mensagens de login só previam códigos antigos do Firebase | "Erro ao fazer login!" genérico para senha errada |
| 12 | Relatórios quebravam a chave do localStorage em `-` | data saía "2026", coluna Posto mostrava a área |
| 13 | Relatório abria janela depois de um `await` | bloqueado como pop-up |
| 14 | Escolher o professor já disparava "Selecione uma turma" | aviso a cada seleção |
| 15 | Só um período podia ficar ativo | dias do outro semestre ficavam bloqueados |
| 16 | `initControls` rodava a cada abertura de tela | voltava para o mês atual e acumulava ouvintes |
| 17 | Menu de clique direito só aparecia após clicar em um dia | coordenador achava que não funcionava; sem alternativa no celular (agora toque longo) |
| 18 | Duas rotinas de cadastro de turma duplicadas (`Database` e `Turmas`) e módulo `config.js` nunca usado | removidos |

## 3. Segurança
- **Qualquer pessoa podia se cadastrar como Coordenador** (opção no formulário aberto). Removido; promoção só pelo Console.
- Não havia `firestore.rules` no repositório: as regras do projeto são desconhecidas (podem estar abertas). Criado
  `firestore.rules` (professor: reservas/monitoria; coordenador: o resto). **Precisa ser publicado.**
- Nomes digitados eram inseridos como HTML (`innerHTML`) e dentro de `onclick="...('${nome}')"`: injeção de código
  e quebra com apóstrofo (`D'Ávila`). Agora tudo é escapado e os botões usam `data-` atributos.
- `eval()` no modal de confirmação removido.
- `portal_usuarios` (versão antiga) guardava e-mail/senha em texto puro no navegador; é apagado.
- `firebase.json` publicava `skills/`, `README.md` e `skills-lock.json` na internet; agora são ignorados.
- Aviso de conflito quando outra pessoa altera o mesmo horário.

## 4. Revisar manualmente
- No Console do Firebase (coleção `users`), confira quem está como `coordenador`: como o cadastro era aberto, pode haver contas indevidas.
- Escalas de monitoria antigas não tinham data e **não podem ser migradas**.
- As pastas `skills/` e `.agents/` são material de assistente de IA e não fazem parte do sistema; podem ser removidas do repositório.
