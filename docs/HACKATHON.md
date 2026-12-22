# Hevy Labs — regras resumidas (1ª edição, 2026)

Fontes: https://www.hevyapp.com/labs/ · /labs/rules/ · /labs/promotion-guide/ · https://developers.hevy.com (auth, rate-limits, terms). Lido em 2026-12-21.

## Datas

| Marco | Quando |
| --- | --- |
| Abertura | 16 dez 2026 |
| **Fim das inscrições** | **16 jan 2027, 23:59 PST** (= 17 jan 07:59 UTC / 08:59 CET) |
| Contagem Community Choice | 19 jan 2027, 23:59 PST |
| Vencedores | 20 jan 2027 |

Julgado **como submetido**: nada adicionado depois conta.

## Prêmios (€11.000, 8 prêmios)

| Prêmio | Valor | Critério dos juízes |
| --- | --- | --- |
| Data Visualization | €1.000 (+ 2º €500) | apresentação clara, dados corretos, design; mostra algo antes difícil de ver |
| Utility | €1.000 (+ 2º €500) | confiável, setup rápido, tempo economizado; fariam falta se sumisse |
| Niche Solution | €1.000 | fala a língua de uma modalidade (escalada, CrossFit, HIIT, meet de powerlifting) |
| Funniest Idea | €1.000 | original e divertido, **com dados reais e funcionando**; dá vontade de compartilhar |
| Insight | €1.000 | raciocínio honesto sobre o que o dado diz; leva a uma decisão (próx. treino, dieta, bloco) |
| AI & Agents | €1.000 | vai além de "chat com Hevy conectado"; mostra raciocínio; usuário controla toda mudança na conta |
| Community Choice | €1.500 | **mais usuários Hevy conectados** (não votos, não requests). Todos concorrem |
| Staff Favorite | €2.500 | craft, ambição, fit com Hevy; "queríamos ter feito". Todos concorrem |

- Máx. 3 prêmios por projeto (1 categoria + Community + Staff), teto €5.000.
- **Uma categoria principal por projeto. Um app por conta de dev** (portal só permite 1). Projetos diferentes = submissões diferentes.

## Elegibilidade e submissão

- 18+, conta Hevy, mundial. Time permitido; prêmio vai ao representante, que reparte.
- Hevy Pro **não** é exigido durante a competição para criar integração.
- Projetos existentes valem. Uso de IA para codar é permitido.
- Formulário: developers.hevy.com/labs → intake form. Precisa de: **link ao vivo (ou install) que os juízes usem com a própria conta Hevy**, repo, 3 screenshots, instruções de teste, categoria, info de privacidade/técnica.
- Nunca incluir chaves, secrets, tokens.

## Formato de entrega e como os juízes testam

Regras, seção 05: "a working link or installation instructions". **Não precisa ser nativo.** A única exigência fixa é que os juízes testem com a **própria conta Hevy**.

| Formato | Pode? | Esforço do juiz | Risco |
| --- | --- | --- | --- |
| **Web app hospedado** (Vercel) | Sim | Abre o link, clica em "Conectar Hevy" e usa | Baixo |
| Bot (Telegram) + página web para o login | Sim | Abre o bot, faz login com a Hevy pelo link, conversa | Baixo a médio |
| App nativo (TestFlight ou APK) | Sim, via instruções de instalação | Instala o build, talvez precise de convite | Alto: review da Apple, juiz pode usar outro sistema |
| Skill do OpenBot, MCP ou extensão de navegador | Sim | Precisa ter a ferramenta instalada | Alto: atrito que derruba o teste de 2 min |

Como julgam: leem o formulário (pitch, categoria, link, instruções, screenshots), abrem o link, conectam a conta Hevy deles e usam com os treinos deles. O vídeo de até 2 min ajuda se algo falhar na hora. Vale só o que foi submetido.

O que isso exige da gente:

- **Review do OAuth app antes de submeter.** Sem ela, só 10 contas conectam.
- O app funciona com conta vazia ou com pouco histórico (estado vazio útil ou rotina inicial).
- Instruções de teste no formato "faça X e veja Y em menos de 2 min".
- Política de privacidade publicada, se guardarmos qualquer dado.

As regras não citam TestFlight nem lojas de apps. Para nativo, perguntar no Discord.

## Formulário de inscrição (Typeform, ~7 min)

Link: https://form.typeform.com/to/CEbSAyiA (via developers.hevy.com/labs). Campos:

- Nome, email, username Hevy, país, 18+, time? (nome do time + membros), Discord.
- Nome do projeto, **pitch de 1 linha**, o que faz e para quem, **como usa a API Hevy**.
- **Nome do app e Client ID público no Developer Portal.**
- Projeto novo ou existente; feito com (Claude/ChatGPT/Cursor/Copilot/sem IA).
- **Categoria** (uma). Confirmar: "dados Hevy não são usados para treinar IA".
- Link ao vivo / página de install, **3 screenshots**, vídeo demo (**máx. 2 min**, opcional).
- Guarda/processa dados? → **URL da política de privacidade** (obrigatória nesse caso).
- Aceite das regras + Developer Terms; direitos sobre o código; "projeto finalizado, julgado como enviado".
- Hevy pode divulgar? Handles sociais para tag.

## API (o que dá pra fazer)

Spec completa: https://developers.hevy.com/openapi.json (UI em /docs). Base: `https://api.hevyapp.com`.

Modelo de dados útil:
- **Workout**: title, description, start/end_time, routine_id, **media[] (fotos e vídeos com URL)**, exercises[] → sets[].
- **Set**: type (normal/warmup/dropset/failure), weight_kg, reps, distance_meters, duration_seconds, **rpe** (6–10), custom_metric.
- **ExerciseTemplate**: primary/secondary muscle group (20 grupos), equipment, type, thumbnail.
- **BodyMeasurement**: peso, massa magra, % gordura, medidas, foto de progresso.
- **UserInfo**: unidades (kg/lbs), `is_pro`.
- Escrita: criar/editar workout, subir imagem no workout (máx. 3 mídias), criar/editar rotina e pasta, exercício custom, **pinned notes** (aparecem toda vez que o usuário faz o exercício).
- `GET /v1/workouts/events?since=` para sync incremental (updates/deletes).


- OAuth app: funciona para **10 contas sem review**; acima disso precisa de aprovação (importa para Community Choice e juízes).
- Escopos: `read/modify-workout`, `read/modify-routine` (+ pastas), `read/modify-exercise` (templates, custom, pinned notes), `read/modify-body-measurement`, `read-profile`.
- Endpoints chave: `/v1/workouts`, `/v1/workouts/events`, `/v1/exercise_history/{id}`, `/v1/routines`, `/v1/exercise_templates`, `/v1/body_measurements`, `/v1/user/info`.
- **Webhook `workout.created`** por usuário conectado (sem Pro). Responder 200 em 5s; assinatura HMAC-SHA256 com client secret; retries podem duplicar.
- Access token 1h; refresh token de uso único (salvar o novo antes de usar).
- Sem: frequência cardíaca, email, pagamentos.
- Rate limit: 1.000 req / 5 min por IP (compartilhado entre todos os usuários do servidor). POST routines 40/5min por conta.

## O que a Hevy JÁ faz (não competir de frente)

| Já existe | Fonte |
| --- | --- |
| **Hevy Trainer**: programa algorítmico (sem IA), autoprogressão de carga, gestão de lesão, troca de exercício | community update out/2026 |
| **Hevy MCP** (`mcp.hevy.com/mcp`, OAuth, qualquer cliente MCP): ChatGPT e Claude leem histórico, analisam plateau, sugerem próximo treino, criam rotinas/planos, importam de PDF | hevyapp.com/hevy-mcp, mcp.hevy.com/docs |
| "Send to AI" / copiar texto do treino para o chat | hevy-mcp |
| Analytics: Monthly Report, **Year in Review**, distribuição muscular, sets/músculo/semana, streak, PR ao vivo, medidas, fotos de progresso | hevyapp.com/features |
| Logging: rest timer, calculadora de aquecimento e de anilhas, RPE, supersets, Live Activity, Apple Watch / Wear OS, HR por Bluetooth | features |
| Social: feed, leaderboards, Strava, compartilhar rotinas, upload de fotos e vídeos | features |
| Hevy Coach (plataforma para personal humano) | features |
| **Em breve**: Gym profiles com leaderboard e feed, Annual PRs, Strength Level ampliado, upgrade de wearables | community update out/2026 |

Projetos da comunidade já existentes: vários **dashboards** (Hevy-Ledger, Hevy-Insights, sync com Google Sheets).

## Proibido (Developer Terms + regras)

- Agregar dados **entre usuários** para estatística/benchmark próprio (mesmo anonimizado). Leaderboard/coach só com aprovação da Hevy + consentimento.
- Importar/espelhar workouts como tracker substituto.
- Republicar workouts em feed social por padrão.
- Treinar/fine-tunar IA com dados Hevy. IA: usar só para a resposta pedida, dizer quais providers recebem os dados e retenção.
- Vender dados, ads, inflar conexões (contas fake), sugerir endosso da Hevy ou usar logo dela no logo do app ("for Hevy" como companion é ok).
- Precisa de aviso de privacidade publicado e deletar dados quando o usuário desconecta.

## Promoção (opcional, mas move Community Choice)

- Trailer vertical 10–15s: problema (0–3s), app + Hevy (3–7s), benefício + link (7–10s).
- Postar com @hevyapp; Reddit: r/Hevy, r/SideProject, r/QuantifiedSelf, r/vibecoding.
- Página do projeto: o que faz, screenshots, link, como conectar a Hevy, como dar feedback.
- Discord da Hevy Labs para testers e feedback.
