# Portal Escolar v4.0

Sistema web de gestão escolar da EEEP Comendador Miguel Gurgel: reserva de laboratórios,
escala de monitoria, calendário letivo e relatórios.

**Tecnologias:** HTML5, CSS3, JavaScript (sem framework), Firebase Authentication,
Cloud Firestore e Firebase Hosting.

## Perfis
| Perfil | Pode |
|---|---|
| Professor (cadastro aberto) | Reservar laboratórios e montar a escala de monitoria |
| Coordenador | Tudo acima + professores, turmas, monitores, períodos letivos, feriados/eventos, relatórios e backup |

O perfil de coordenador **não** pode ser escolhido no cadastro. Para promover alguém:
Firebase Console → Firestore → coleção `users` → documento do usuário → campo `perfil` = `coordenador`.

## Onde ficam os dados (Firestore)
| Coleção | Conteúdo |
|---|---|
| `users/{uid}` | perfil de cada usuário |
| `cadastros/geral` | turmas e monitores por turma |
| `professores/{id}` | lista de professores |
| `periodos/{id}` | períodos letivos |
| `marcacoes/{AAAA-MM-DD}` | feriados e eventos |
| `reservas/{lab_data_horário}` | reservas de laboratório |
| `monitoria/{área_data_posto}` | escala de monitoria |

Nada de dados do sistema é guardado no `localStorage`.

## Estrutura
```
index.html
css/                    main.css, components.css, responsive.css
js/app.js               inicialização
js/modules/
  firebase-config.js    configuração do Firebase
  utils.js              datas (horário local) e escape de HTML
  database.js           acesso ao Firestore, cache em tempo real, backup e migração
  auth.js               login, cadastro, Google, redefinição de senha
  periodos.js           períodos letivos
  calendar.js           calendário
  reservations.js       reservas de laboratório e escala de monitoria
  relatorios.js         relatórios
  navigation.js, ui.js  navegação e interface
firestore.rules         regras de segurança do banco
firebase.json           hosting + regras
```

## Publicar
```bash
npm install -g firebase-tools
firebase login
firebase deploy --only firestore:rules,hosting
```
**Antes** de publicar as regras, confirme que existe pelo menos um usuário com `perfil: "coordenador"`
na coleção `users` (senão ninguém conseguirá gerenciar os cadastros).

Para o botão "Acesse com e-mail institucional" funcionar, habilite o provedor **Google** em
Authentication → Sign-in method e confira o domínio em Authentication → Settings → Authorized domains.

## Dados da versão antiga (localStorage)
Ao entrar como coordenador num navegador que ainda tenha dados da versão antiga, o sistema oferece enviá-los
ao Firestore e, depois do envio, apaga as chaves antigas do navegador.
