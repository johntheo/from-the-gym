# From the Gym: spec do MVP

> **Your gym keeps a diary about you.** Os equipamentos e músculos que você usa escrevem bilhetes sobre os seus treinos, sempre citando números reais da Hevy.

Categoria: **Funniest** (mais Community Choice e Staff Favorite). Glossário em [`CONTEXT.md`](../CONTEXT.md). Cada decisão aponta para o ticket que a registrou; o índice é o [mapa](https://github.com/johntheo/hevy-hackathon/issues/4).

## Proposta de valor ([#16](https://github.com/johntheo/hevy-hackathon/issues/16))

- **Trabalho:** fazer a pessoa voltar a treinar com humor. O app percebe o que ela evita, troca ou abandona. A piada é a isca; a constância é o que segura.
- **Público:** qualquer lifter da Hevy, mas o texto fala com quem é inconsistente.
- **Compartilhar:** o botão explícito **"Add to my Hevy workout"** é o caminho principal; os stories e o WhatsApp ficam em segundo plano. Nada é publicado sem uma ação do lifter.

## Experiência

| Momento | O que acontece | Ticket |
| --- | --- | --- |
| Conectar (OAuth Hevy) | **Logbook**: 3 bilhetes de 3 personagens, sem repetir o tipo de fato | [#7](https://github.com/johntheo/hevy-hackathon/issues/7) |
| Depois do primeiro Logbook | Botão "Let your gym text you" pede permissão de push | [#11](https://github.com/johntheo/hevy-hackathon/issues/11) |
| Depois de cada treino (webhook) | **Página do diário**: 1 entrada, número circulado, card 1:1 e 9:16 | [#7](https://github.com/johntheo/hevy-hackathon/issues/7), [#8](https://github.com/johntheo/hevy-hackathon/issues/8) |
| Sumiço ou dia habitual de treino | **Recado** por push e na caixa de recados (no máximo 1 por dia e 3 por semana, nunca das 22h às 8h) | [#11](https://github.com/johntheo/hevy-hackathon/issues/11) |
| Conta com 0 treinos | Piada sobre o vazio, "Log one workout. We'll be watching." e diário de exemplo | [#22](https://github.com/johntheo/hevy-hackathon/issues/22) |
| Conta com 1 a 3 treinos | Logbook com 1 ou 2 bilhetes, todos verdadeiros; "The more you train, the more they'll talk." | [#22](https://github.com/johntheo/hevy-hackathon/issues/22) |
| Demo | Botão "Send me a recado now"; diário de exemplo (January Ghost, "Example, not real data") | [#11](https://github.com/johntheo/hevy-hackathon/issues/11), [#22](https://github.com/johntheo/hevy-hackathon/issues/22) |

## Fatos ([#6](https://github.com/johntheo/hevy-hackathon/issues/6))

O código extrai fatos verificáveis de `/v1/workouts` e `/v1/exercise_templates`:
- exercício-muleta;
- exercício abandonado;
- exercício trocado por outro;
- maior sumiço;
- treinos por dia da semana;
- grupo muscular mais e menos treinado;
- duração por série;
- aquecimento;
- carga congelada;
- título do treino.

**Fora:** RPE (quase ninguém preenche), notas e descrições (são pessoais), aparência e corpo.

## Elenco e voz ([#10](https://github.com/johntheo/hevy-hackathon/issues/10), [#18](https://github.com/johntheo/hevy-hackathon/issues/18), [#21](https://github.com/johntheo/hevy-hackathon/issues/21))

- **Personagem** (cerca de 40):
  - 15 equipamentos, mais "The Machine In The Corner";
  - 17 grupos musculares do enum `MuscleGroup`;
  - The Locker;
  - os 7 dias da semana.

  A atribuição usa a palavra-chave no título do exercício, depois `EquipmentCategory`, depois o personagem genérico.
- **Papel**, definido pelo tipo de fato:
  - grudento (muleta);
  - ex magoado (trocado);
  - esquecido (abandonado);
  - noir (sumiço);
  - passivo-agressivo (dia da semana);
  - exausto (músculo nº 1);
  - carente (músculo esquecido).
- **Regras** ([VOICE.md](https://github.com/johntheo/hevy-hackathon/blob/prototype/diario-equipamento/prototypes/diary-card/VOICE.md)):
  - 1 fato com o número exato, validado no código;
  - no máximo 45 palavras, com virada no final;
  - segunda pessoa ("you");
  - inglês;
  - nunca falar de aparência ou do corpo.

  O recado tem no máximo cerca de 110 caracteres.

## Visual ([#8](https://github.com/johntheo/hevy-hackathon/issues/8), [#18](https://github.com/johntheo/hevy-hackathon/issues/18))

- **Caderno do armário:**
  - papel pautado com margem vermelha;
  - Reenie Beanie (letra de mão) e Special Elite (legenda);
  - número circulado em vermelho;
  - fita crepe;
  - no Logbook, bilhetes sobre fundo verde-escuro.
- **Traço:** rabisco com rosto, gerado com rough.js dentro do próprio SVG (compatível com Satori), com um rostinho e um acessório por papel.
- **Cards:** **1:1** para a Hevy (ela reduz tudo para caber em 800×800) e **9:16** para stories. Rodapé: "From the Gym · What does your gym think?". "Works with Hevy" aparece só no app, sem logo.
- Protótipos na branch `prototype/diario-equipamento`: `diary-card`, `visual-direction`, `cast-style`.

## Anexar à Hevy ([#17](https://github.com/johntheo/hevy-hackathon/issues/17))

`POST /v1/workouts/{id}/images` (bytes no corpo, escopo `modify-workout`), no máximo 3 mídias por treino. **Nunca usar PUT** no treino, porque ele pode torná-lo público. Antes de anexar, mostrar o preview com dois avisos ("se o treino for público, os seguidores veem" e "para remover, só pelo app da Hevy"). Nunca anexar automaticamente.

## Stack ([#9](https://github.com/johntheo/hevy-hackathon/issues/9))

| Peça | Escolha |
| --- | --- |
| App | Next.js (App Router) + Vercel, TypeScript, pnpm |
| Banco | Neon Postgres + Drizzle |
| LLM | OpenRouter, começando com Claude Sonnet 5.5 (modelo configurável), sem logging |
| Card | `@vercel/og` (Satori) |
| Webhook | `workout.created`: valida o HMAC, responde 200 em menos de 5 s, processa com `after()`, deduplica por `workoutId` |
| Recados | Web Push (VAPID) + caixa de recados; job diário (Vercel Cron/Schedules) |

## Privacidade ([#21](https://github.com/johntheo/hevy-hackathon/issues/21))

- **Cache dos treinos no Postgres**, usado só para calcular fatos. **Não existe tela de histórico.** O cache se sincroniza via `/v1/workouts/events`.
- Também guardamos os tokens (criptografados), os fatos já usados, as entradas, os recados, as inscrições de push e os IDs de webhook (por 30 dias).
- Botões: **"Erase my data"** (apaga e mantém a conexão) e **"Disconnect & delete everything"**. Se o token falhar, apagamos em 7 dias; após 90 dias de inatividade, também.
- **A LLM recebe só fatos.** A política cita a OpenRouter e a Anthropic.
- Página `/privacy` em inglês; Vercel Web Analytics, sem cookies.

## Nome e marca ([#13](https://github.com/johntheo/hevy-hackathon/issues/13))

**From the Gym**, com o subtítulo "Your gym keeps a diary about you." Domínio `fromthegym.app` (o John registra). Sem logo nem cores da Hevy.

## Roteiro do juiz (2 min) ([#22](https://github.com/johntheo/hevy-hackathon/issues/22))

1. Connect Hevy: o Logbook aparece em menos de 10 s.
2. "Send me a recado now".
3. (Opcional) Registrar na Hevy um treino de 2 séries: chega uma página nova pelo webhook.
4. (Opcional) "Add to my Hevy workout".
5. Com a conta vazia: fazer o passo 3 ou abrir o diário de exemplo.

## Testes ([#5](https://github.com/johntheo/hevy-hackathon/issues/5))

- **Personas como fixtures locais**, no formato da API: Bench Bro, January Ghost, conta nova e outras.
- **OAuth só com contas reais do time.** Não criar contas falsas, que contam como conexão. Cada conta gasta 1 das 10 vagas antes da review da Hevy.

## Fora de escopo

- Rede social própria.
- Grupo de chat entre equipamentos.
- Telegram e bots.
- Roast semanal.
- PT-BR.
- Spotter.
- Vídeo e trailer: ficam para a fase de submissão.
