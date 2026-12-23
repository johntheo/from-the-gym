# Notificações sem app nativo (Web Push e alternativas)

Ticket: #12 (mapa #4). Pesquisado em 2026-12-23.

## Resposta curta

- **Para o MVP: recado dentro do app + botão "mande um recado agora" via Web Push.** O juiz vê em 2 min sem esperar dias.
- Web Push funciona em Android, desktop e iOS 16.4+. No iOS, só depois de adicionar à Tela de Início, e isso é atrito alto para um juiz.
- Agendamento: um job diário (Vercel Cron) ou Vercel Schedules (a cada 15 min no Hobby) varre os usuários e decide quem recebe recado. Email, SMS e Telegram ficam fora do MVP.

Pode pular para a seção "Recomendação".

## 1. Web Push por plataforma

| Plataforma | Funciona? | Requisito | Fonte |
| --- | --- | --- | --- |
| iOS / iPadOS | Sim, desde 16.4 | **App adicionado à Tela de Início**; manifest com `display: standalone` ou `fullscreen`; pedido de permissão disparado por toque do usuário | [WebKit: Web Push for Web Apps on iOS](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) |
| iOS 26 | Sim | Qualquer site adicionado à Tela de Início abre como web app por padrão (antes precisava de manifest ou meta tag) | [WebKit: Safari 26.0](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/) |
| iOS 18.4+ | Sim | "Declarative Web Push": notificação exibida sem JS no service worker. Opcional | [WebKit: Meet Declarative Web Push](https://webkit.org/?p=16535) |
| macOS Safari | Sim, Safari 16+ (Ventura) | Sem conta Apple Developer | [WebKit: Meet Web Push](https://webkit.org/blog/12945/meet-web-push/) |
| Chrome (Android e desktop), Firefox, Edge | Sim | Service worker ativo + `PushManager.subscribe()`. Sem instalação | [MDN: Push API](https://developer.mozilla.org/en-US/docs/Web/API/Push_API) ("Baseline widely available" desde mar/2023) |

Regras que valem para todos:

- **Todo push precisa mostrar notificação visível.** Push silencioso no Safari faz a assinatura ser revogada ([WebKit](https://webkit.org/blog/12945/meet-web-push/)).
- Pedido de permissão só a partir de um gesto do usuário, como clicar em "Sim" ([web.dev](https://web.dev/articles/push-notifications-overview)).
- O endpoint da assinatura é segredo e a inscrição precisa de proteção contra CSRF ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/Push_API)).
- Firefox limita pushes que não geram notificação; Chrome não tem cota ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/Push_API)).

Confiabilidade: a entrega depende do serviço de push de cada navegador (Apple, Google, Mozilla). Não achei SLA oficial; trate como "melhor esforço".

## 2. Atrito para usuário e juiz

| Plataforma | Passos para ativar | Atrito |
| --- | --- | --- |
| Desktop Chrome/Firefox/Safari | Clicar "Ativar recados" → aceitar prompt | Baixo (2 cliques) |
| Android Chrome | Igual ao desktop | Baixo |
| iPhone | Compartilhar → Adicionar à Tela de Início → abrir pelo ícone → "Ativar recados" → aceitar | **Alto: 5 passos, o juiz provavelmente pula** |

Não verificado: se o web app da Tela de Início no iPhone compartilha a sessão (cookies) com o Safari. Se não compartilhar, o usuário precisa conectar a Hevy de novo. Testar antes de prometer.

Taxa de opt-in realista: **não achei fonte primária confiável.** Os números de blogs de fornecedores de push variam muito e não são auditáveis. Para o hackathon, assuma que a maioria dos juízes não ativa push e que o app tem de ser engraçado sem ele.

## 3. Alternativas

| Canal | Custo | Esforço | Dado pessoal extra | Entrega | Fonte |
| --- | --- | --- | --- | --- | --- |
| Email (Resend) | Grátis: 3.000/mês, **100/dia**, 3 domínios | Médio: verificar domínio (DNS) e template | **Email** (a API Hevy não fornece, ver `docs/HACKATHON.md`) | Boa com domínio verificado; risco de spam | [Resend pricing](https://resend.com/pricing) |
| SMS (Twilio, EUA) | US$ 0,0083/segmento + taxa de operadora (US$ 0,0035 a 0,005) | Alto: registro A2P 10DLC com taxa de onboarding | **Telefone** | Boa, mas o registro demora | [Twilio SMS pricing US](https://www.twilio.com/en-us/sms/pricing/us) |
| Telegram bot | Grátis por padrão | Médio: usuário abre `t.me/<bot>?start=<token>` para ligar a conta | Chat ID do Telegram | Boa; cerca de 30 msg/s em broadcast, 1 msg/s por chat | [Bot FAQ](https://core.telegram.org/bots/faq), [deep linking](https://core.telegram.org/bots/features) |
| Recado dentro do app | Zero | Baixo | Nenhum | Só quando o usuário abre o app | n/a |

Privacidade:

- Email, telefone e chat ID são dados novos. Pedem consentimento, entram na política de privacidade (obrigatória se guardamos dados, ver `docs/HACKATHON.md`) e precisam de opção de apagar.
- **Web Push guarda só o endpoint da assinatura, sem identificar a pessoa.** É o canal mais leve em privacidade.
- O texto do recado aparece na tela bloqueada. Evitar dado sensível (ex.: peso corporal). Ponto de design, sem fonte.

## 4. Agendamento no Vercel

| Opção | Hobby (grátis) | Serve para | Fonte |
| --- | --- | --- | --- |
| Vercel Cron Jobs (legado) | 100 jobs; **no máximo 1x por dia**; dispara em qualquer minuto da hora marcada (UTC) | Varredura diária de "quem sumiu há N dias" | [Cron usage & pricing](https://vercel.com/docs/cron-jobs/usage-and-pricing) |
| Vercel Schedules (beta) | Até a cada 15 min (jitter fixo de 15 min); 1.000 schedules por time; 500 schedules dinâmicos e 5.000 execuções por ciclo | Varredura por fuso; lembrete one-time por usuário via fila | [Schedules](https://vercel.com/docs/schedules), [Limits](https://vercel.com/docs/schedules/limits) |

Abordagem mais simples:

1. O webhook `workout.created` atualiza `last_workout_at` do usuário (já previsto em `docs/HACKATHON.md`).
2. **Um único job agendado** lê os usuários, calcula "dias sem treino", "hoje é dia habitual" e "exercício abandonado", e envia o recado.
3. Nada de schedule por usuário no MVP: o limite de 500 dinâmicos por ciclo no Hobby acaba rápido e não faz falta.

"Dia habitual" com cron diário em UTC pode chegar em hora estranha no fuso do usuário. Schedules aceita fuso IANA por schedule ([Schedules](https://vercel.com/docs/schedules)). No MVP, aceite a imprecisão.

## 5. Recomendação para o MVP

| Prioridade | O quê | Por quê |
| --- | --- | --- |
| 1 | **Recados no app**: ao abrir, gerar os recados pendentes a partir do histórico | Zero infra, zero dado extra. O juiz vê na hora, com os treinos dele |
| 2 | Web Push opcional com botão "Mande um recado agora" | Prova o canal em 2 cliques no desktop e no Android, sem esperar N dias |
| 3 | Cron diário no Vercel para o ghosting de verdade | Barato; continua funcionando depois do julgamento |
| Fora | Email, SMS, Telegram | Pedem dado pessoal extra, domínio verificado ou registro, e não ajudam no teste de 2 min |

No iPhone, mostrar uma linha "adicione à Tela de Início para receber recados" e seguir sem push.
