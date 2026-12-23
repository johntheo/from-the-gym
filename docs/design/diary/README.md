# Diary by day: spec para implementação

Resumo: **o feed vira um diário por dia**, recados entram no mesmo fluxo (com Share e card próprio), um sino na AppBar lista o que é novo, e no primeiro login The Locker escreve à mão enquanto os dias aparecem um a um. Protótipo: [index.html](index.html) (board) e [proto/index.html](proto/index.html) (clicável). Nenhum código do app mudou.

Pule para **Critérios de aceite** se só precisa do checklist.

## Modelo de dados

| Mudança | Onde | Por quê |
| --- | --- | --- |
| `read_at timestamptz null` | `entries` | Lido/não lido por nota. Null = "new". Migração: `read_at = now()` em tudo que existe (ninguém acorda com 12 "new") |
| `day date not null` | `entries` | Chave do dia **no fuso do lifter, gravada na escrita**: nota de treino = `start_time` do treino; recado = `created_at`. A nota não muda de dia se a pessoa viajar. Índice `(lifter_id, day desc)` |
| `kind` | `entries` (já existe: `entry` \| `note`) | Já é workout \| note. Na UI chame de `workout`; renomear o valor no banco é opcional (não precisa) |
| `diary_ready_at timestamptz null` | `lifters` | Null = a primeira escrita está rodando; a home mostra o estado de primeiro login e faz polling |
| Sai | `NOTES_READ_COOKIE`, `notesReadAt`, contagem por `lastSeenAt` | `read_at` substitui. `lastSeenAt` continua só para a retenção |

**Máximo 3 por dia**, aplicado na escrita e na leitura: ordem `kind = entry` primeiro (por `created_at`), depois recados; o 4º não é escrito. Hoje: 1 recado automático por dia (`src/recados/rules.ts`) + "Get a note now" (demo) cabem; dois treinos no mesmo dia empurram o recado para fora.

## Rotas

| Rota | O quê |
| --- | --- |
| `/` | Feed por dia (sem a trinca "Your first page") |
| `/notes` | **Redirect 308 para `/`** (links antigos e notificações já enviadas) |
| `POST /entries/read` `{ ids: string[] }` | Marca como lidas (só do lifter da sessão). Em lote, debounce 1 s; `navigator.sendBeacon` no `pagehide` |
| `POST /entries/read-all` | "Mark all as read" |
| `GET /entries/:id/card/:format` | Passa a aceitar `kind = note` (card de recado) |
| `public/sw.js`, `src/recados/recados.ts` | URL da notificação: `/notes` → `/#<id>` (abre, rola até a nota, marca lida) |

## Componentes

| Componente | Faz | Notas |
| --- | --- | --- |
| `DiaryFeed` | Lista de `DaySection` (mais novo primeiro). Dia sem nota não aparece | Server component. Últimos 30 dias; botão "Earlier days" carrega mais (sai o limite de 12 páginas) |
| `DayHeader` | `<h2>` em Reenie Beanie 36px (40px no desktop), `--paper`, traço `--chalk` embaixo | "Today", "Yesterday", depois "Mon, Dec 21" (`Intl` no fuso do lifter, `en-US`, `weekday: short, month: short, day: numeric`) |
| `NoteCard` | O bilhete atual + fita "new" + Share | Treino: desenho 64px, texto 32px, meta "Chest Day · 7:40 PM". Recado: 52px, 30px, meta "Left in your locker · 9:12 PM". `id` = id da nota, `tabIndex=-1` (alvo do sino) |
| `NewTape` | Fita `--tape` "new" no topo esquerdo, `-4deg` | `aria-hidden`; o nome ganha `<span class="sr-only">, unread</span>` |
| `useReadTracker` | `IntersectionObserver` threshold 0.5; 2 s seguidos ≥ 50% → lida | Sai de vista antes de 2 s: zera. Aba oculta (`visibilitychange`): pausa |
| `ShareButton` / `ShareSheet` | Como hoje; nota tem título "Send this note" e **sem** a linha Hevy | Add to Hevy só com `workoutId` (igual hoje) |
| `BellButton` | Sino desenhado (traço 1,9, `currentColor`) 44×44 ao lado do menu; contagem em fita | `aria-label="Notifications, 2 unread"` / "Notifications"; `aria-haspopup="dialog"`; "9+" acima de 9 |
| `BellSheet` | `<dialog>` como a SettingsSheet. Título "New on your board". Linhas: desenho 44px, NOME · dia, 1ª frase (Reenie 28px, 1 linha, reticências), "About your workout" / "Left in your locker". "Mark all as read" contornado | Vazio: The Locker (exhausted) "Nothing new. The gym is quiet." |
| `LoadingLocker` | The Locker (desenho 48px num papelzinho) + frase escrita à mão em `--paper` 44px (64px desktop) + traço | Frases em loop: "Reading your logbook…", "Counting every set…", "Asking the bench about you…" |
| `PendingDay` | Contorno tracejado `--chalk` no lugar da nota, nome do personagem e "Still writing about Monday…" (o ativo, animado) ou "Waiting for the pen." | Falha: "Dropped the pen on Thursday. Give it a second go?" + Try again (só aquele dia) |
| `AppBar` | Sai o ponto do menu (vai para o sino) | |
| `SettingsSheet` | Sai a linha "Notes left for you". **"Get a note now" entra aqui**, abaixo do switch | Proposta minha: a /notes era a única casa dele. A nota cai em Today e no sino |

**Sai:** `/notes` (page, `NotesPage`, testes), a trinca "Your first page" (`ensureLogbook` deixa de rodar para lifter novo; entradas antigas da trinca ficam e recebem `day` de `created_at`), `NOTES_READ_COOKIE`.

## Primeiro login

1. OAuth callback → sync dos treinos (como hoje) → redirect para `/`.
2. Servidor escolhe os dias: **hoje + os últimos 5 dias com treino** (fuso do lifter). Hoje sem treino → recado de boas-vindas da The Locker. Elenco decidido antes de escrever (`logbookCastings`), para o placeholder já dizer quem escreve.
3. `after()` escreve dia a dia (hoje primeiro, depois do mais novo para o mais velho). Cada nota é salva assim que fica pronta (`read_at` null). O `fallback` do writer cobre falha do LLM. No fim, `diary_ready_at = now()`.
4. A home, com `diary_ready_at` null, renderiza os dias pendentes como `PendingDay` e faz `router.refresh()` a cada 2 s até ficar pronta (ou até 3 min → estado de erro por dia).

| Estado | Tela |
| --- | --- |
| Nada escrito ainda | `LoadingLocker` sozinho (protótipo 11) |
| Hoje pronto | Today + `PendingDay` para cada dia restante; o 1º pendente anima "Still writing about …" (12, 13) |
| Um dia falhou | `PendingDay` com "Try again" só nele; os outros seguem (15) |
| Hevy não respondeu | ErrorNote atual (The Locker, ex) + Try again (17) |
| Conta sem treino | Locker forgotten: "0 workouts…" + "Log one workout in Hevy. Your first page lands here the same day." (16) |
| Offline | Diário em cache + faixa "No signal. You're reading what's already in your locker."; na ShareSheet, ações tracejadas e aviso (18, 19). Sem cache: ErrorNote com "No signal in here. Lockers are mostly metal." |

Cada `PendingDay` reserva espaço (`min-height: 170px`) e é trocado **no lugar**: a ordem fica estável mesmo se os dias terminarem fora de ordem. O scroll anchoring do navegador segura o que está na tela.

## Animação

| Peça | Valor |
| --- | --- |
| Letra (clip reveal da esquerda para a direita, `clip-path: inset(-35% 115% -35% -15%)` → `inset(-35% -25% -35% -15%)`) | 180 ms, `cubic-bezier(.3,.7,.4,1)` |
| Intervalo entre letras | 62 ms; +28 ms depois de espaço; 140 ms depois de `. , …` |
| Traço embaixo (`stroke-dashoffset` 1 → 0, `pathLength=1`) | começa 80 ms depois da última letra; 480 ms, `cubic-bezier(.65,0,.35,1)` |
| Segura a frase | 1600 ms |
| Some | 320 ms, `ease-in`, opacidade |
| "Reading your logbook…" inteiro | ≈ 2,3 s até o traço completo; ciclo ≈ 4,5 s |
| Dia chegando (`drop`) | 200 ms, `translateY(-8px)` + opacidade, `cubic-bezier(.3,.7,.4,1)` |
| Fita "new" saindo | 200 ms, `ease-in`, opacidade + `translateY(-4px)` |
| Folhas (sino, share) | sobem em 200 ms (como hoje) |
| Contagem do sino mudando | `scale(1.18)` no meio, 220 ms |
| Nota encontrada pelo sino | contorno `--tape` que some em 600 ms depois de 2,4 s; se a nota é a primeira do dia, rola até o cabeçalho do dia |
| **`prefers-reduced-motion: reduce`** | Frase inteira de uma vez com fade 400 ms `ease-out`; traço já desenhado; troca de frase a cada 3,6 s por fade; sem `drop`, sem bump; `scrollIntoView` sem `smooth` |

Implementação de referência: `proto/diary.css` (`.write`, `.ch`, `.uline`) e `writeLoop` em `proto/diary.js`. Só CSS + um `setTimeout` por frase; sem biblioteca.

## Acessibilidade

- **Dias chegando:** uma região `role="status" aria-live="polite"` fora do feed anuncia "Today is ready.", "Mon, Dec 21 is ready.", e no fim "Your diary is ready. 6 days." Nunca as letras: a frase animada é `aria-hidden` e há uma cópia `sr-only` ("Your gym is reading your logbook.").
- `PendingDay`: `aria-label="Mon, Dec 21: still being written"`.
- **Sino:** `aria-label="Notifications, 2 unread"`, atualizado quando a contagem muda (sem anunciar a cada nota lida).
- **BellSheet:** `<dialog>` modal; ao abrir, foco no título; Tab preso dentro; Esc e scrim fecham e o foco volta ao sino. Tocar numa nota: fecha, rola até a nota (`scroll-margin-top` = barra + 24px), **foco na nota** (`tabIndex=-1`) e ela já fica lida. "Mark all as read": a folha fica aberta, foco no estado vazio, anuncia "All notes marked as read."
- Lista do sino: `<ul aria-label="3 unread">`, cada item um link.
- Cada dia: `<section aria-labelledby>` com o `<h2>` do DayHeader; notas em `<ol>`.
- Contraste: papel no verde 8,56:1; giz no verde 7,55:1; tinta na fita 10,08:1; nada de tinta ou vermelho no verde. Alvos ≥ 44px. Foco: fita no verde, vermelho no papel.

## Card do recado

Mesmo formato e rota do card de treino (1:1 para download, 9:16 para Story), outra folha: **tira de papel presa com duas fitas, sem margem vermelha, carimbo vermelho "NOTE / LEFT DEC 23"**, "Left in your locker" sob o nome, e a fita de baixo diz "My gym left me a note." (treino: "What does your gym think?"). Detalhes e comparação: [cards.html](cards.html).

## Critérios de aceite

- [ ] 390×844: AppBar + "Today" + primeira nota sem frase entre eles; dias mais novos primeiro; dia sem nota não aparece.
- [ ] Cabeçalhos "Today", "Yesterday", depois "Mon, Dec 21", calculados no fuso do lifter (teste com `America/Los_Angeles` e `Asia/Tokyo` perto da meia-noite).
- [ ] No máximo 3 notas por dia, treino primeiro.
- [ ] Nota nova tem a fita "new"; fica lida depois de 2 s seguidos com ≥ 50% visível; sair antes zera; recarregar mantém (servidor).
- [ ] Sino mostra a contagem; BellSheet lista as não lidas; tocar numa leva até ela, foca e marca lida; "Mark all as read" zera e mostra "Nothing new. The gym is quiet."
- [ ] Share em recado abre a ShareSheet sem a linha Hevy; card 1:1 e 9:16 com carimbo NOTE.
- [ ] `/notes` → 308 para `/`; notificação abre `/#<id>`.
- [ ] Lifter novo: LoadingLocker até Today; depois um dia por vez, no lugar do placeholder, com anúncio no `aria-live`; nenhuma trinca "Your first page".
- [ ] Um dia falho mostra Try again só nele; Hevy fora mostra o ErrorNote.
- [ ] `prefers-reduced-motion`: frase estática com fade, sem drop, sem scroll suave.
- [ ] Desktop ≥ 1024: um dia por linha, cabeçalho à esquerda, até 3 notas lado a lado; folhas pela direita.
