# Fatos extraíveis da API Hevy para o Gym Roast

Issue #6 (mapa #4). Pesquisado em 2026-12-23. Sem chamar a API autenticada: tudo vem da spec e da documentação.

## Resposta curta

- **Dá para tirar ~15 fatos bons só de `GET /v1/workouts` + `GET /v1/exercise_templates`.** O resto (rotinas, medidas, notas) é tempero.
- Limite de 3 meses no plano free: a Hevy documenta isso para **estatísticas no app**, não para a API. Se a API também corta, **não está documentado**. Testar com uma conta free antes de confiar em histórico longo.
- A API **não** dá: frequência cardíaca, amigos/seguidores/curtidas, PR pronto, descanso real entre séries, fuso horário do usuário.

Pode pular para a [tabela do ranking](#ranking-dos-15-melhores-fatos).

## Fontes

| id | fonte |
| --- | --- |
| [S1] | Spec OpenAPI, https://developers.hevy.com/openapi.json (baixada em 2026-12-23, versão `0.0.1`) |
| [S2] | Portal https://developers.hevy.com (texto do bundle JS: escopos, termos, webhooks) |
| [S3] | Help center: [How to Access and Use the Hevy API](https://help.hevyapp.com/hc/en-us/articles/44834585028375-How-to-Access-and-Use-the-Hevy-API) |
| [S4] | Help center: [Hevy Pro: What Does It Include?](https://help.hevyapp.com/hc/en-us/articles/35119778922263-Hevy-Pro-Subscription-How-to-get-Pro-and-What-Does-It-Include) |
| [S5] | Help center: [What happens if I switch from Pro to free](https://help.hevyapp.com/hc/en-us/articles/38279350428695-What-will-happen-to-my-account-if-I-switch-from-Pro-to-the-free-version) |
| [S6] | `docs/RESEARCH-USER-PAIN.md` (post no r/Hevy "History erased") |

## O que a API entrega (campos úteis para piada)

| endpoint | campos que importam | página máx. |
| --- | --- | --- |
| `GET /v1/workouts` | `title`, `description`, `start_time`, `end_time`, `created_at`, `updated_at`, `routine_id`, `media[]`, `exercises[].title/exercise_template_id/superset_id/pinned_notes[]`, `sets[].type/weight_kg/reps/rpe/distance_meters/duration_seconds` [S1] | 10 |
| `GET /v1/workouts/count` | `workout_count` [S1] | – |
| `GET /v1/workouts/events?since=` | workouts atualizados ou **apagados** [S1] | 10 |
| `GET /v1/exercise_history/{id}` | séries de um exercício ao longo do tempo, filtro por data [S1] | – |
| `GET /v1/exercise_templates` | `primary_muscle_group`, `secondary_muscle_groups`, `equipment`, `is_custom`, `title` [S1] | 100 |
| `GET /v1/routines` | exercícios e séries planejados, `rest_seconds`, `folder_id` [S1] | 10 |
| `GET /v1/body_measurements` | peso, cintura, % gordura etc. por data [S1] | 10 |
| `GET /v1/pinned_notes` | notas fixadas em exercícios, com `created_at` [S1] | 100 |
| `GET /v1/user/info` | `name`, `weight_unit`, `is_pro` (escopo `read-profile`) [S1][S2] | – |

Tipos de série: `normal`, `warmup`, `dropset`, `failure` [S1]. Grupos musculares: 20 valores, de `quadriceps` a `neck` [S1].

Custo: 300 treinos = 30 chamadas (máx. 10 por página) [S1]. O limite é 1.000 req / 5 min por IP, compartilhado ([HACKATHON.md](../HACKATHON.md)). **Buscar os treinos uma vez e calcular tudo localmente.**

## Ranking dos 15 melhores fatos

Nota = graça (1–5) × confiabilidade (1–5). "Mín." é o histórico mínimo para o fato fazer sentido. "Vazio" diz se funciona numa conta quase vazia (1–3 treinos).

| # | fato | endpoint(s) | como calcular | mín. | vazio | nota |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | **Pulou perna** | workouts + templates | séries por `primary_muscle_group`; % de `quadriceps/hamstrings/glutes/calves` vs `chest/biceps` | 3 treinos | ok com 1 | 5×5 |
| 2 | Títulos e descrições dos treinos | workouts | citar `title`/`description` literal ("Morning Workout 💪" às 21h) | 1 | **sim** | 5×5 |
| 3 | Exercício-muleta: sempre o mesmo | workouts | `exercise_template_id` mais frequente; % dos treinos em que aparece | 3 | parcial | 4×5 |
| 4 | Exercício abandonado (ghost) | workouts | template visto ≥3× e ausente nas últimas N semanas | 6 semanas | não | 5×4 |
| 5 | Rotina vs realidade | routines + workouts (`routine_id`) | séries/exercícios planejados vs feitos no workout com aquele `routine_id` | 1 treino com rotina | sim, se usou rotina | 5×4 |
| 6 | Hora preferida (o "vampiro das 23h") | workouts | moda da hora de `start_time` | 3 | parcial | 4×4 * |
| 7 | Sequência quebrada / maior sumiço | workouts | maior intervalo entre `start_time` consecutivos; semanas seguidas com treino | 4 semanas | não | 5×4 |
| 8 | Duração vs séries ("1h20 para 9 séries") | workouts | `end_time − start_time` ÷ nº de séries | 1 | **sim** | 5×4 |
| 9 | RPE otimista | workouts | RPE médio; RPE ≥9 em série com mesma carga/reps da semana anterior; ou nunca preencheu RPE | 3 com RPE | parcial | 4×3 |
| 10 | Aquecimento: tudo ou nada | workouts | % de séries `warmup`; treinos com 0 warmup; `failure` em excesso | 1 | **sim** | 4×4 |
| 11 | PR e platô | exercise_history ou workouts | máximo de `weight_kg` (ou e1RM) por exercício; semanas sem superar | 4 semanas | não | 4×4 |
| 12 | Logado depois (treino "de memória") | workouts | `created_at` muito depois de `end_time`; `updated_at` editado dias depois | 1 | **sim** | 4×3 |
| 13 | Treinos apagados | workouts/events | contar eventos `deleted` desde `1970-01-01` | – | sim | 4×3 |
| 14 | Pesos redondos / carga congelada | workouts | mesmo `weight_kg`×`reps` repetido em N sessões seguidas | 3 | parcial | 3×5 |
| 15 | Notas fixadas | pinned_notes + `exercises[].pinned_notes` | citar a nota ("joelho dói") e ver se a carga subiu mesmo assim | 1 nota | se tiver | 4×3 |

\* A hora vem com `Z` (UTC) no exemplo da spec, e `UserInfo` não tem fuso [S1]. Usar o fuso do navegador e dizer isso.

Reservas (menos graça ou menos dado): mídia por treino (`media[]`, máx. 3) [S1]; supersets (`superset_id`); exercícios custom com nome esquisito (`is_custom`, `title`); peso corporal subindo vs volume caindo (`body_measurements`); cardio que é só "Treadmill 10 min" (`duration_seconds`, `distance_meters`); nº total de treinos (`/workouts/count`).

## Conta quase vazia (juízes)

| treinos | o que sobra |
| --- | --- |
| 0 | nada de dado. Roast do próprio vazio ("0 treinos, 100% de consistência") é o único fato verdadeiro. `workout_count = 0` [S1] |
| 1–3 | #2 títulos, #8 duração, #10 aquecimento, #12 logado depois, #1 desequilíbrio muscular do treino, #5 se usou rotina |
| 4+ semanas | entram #4, #7, #11, #14 |

O critério "funciona com conta vazia" está nas regras ([HACKATHON.md](../HACKATHON.md), linha 56).

## Free vs Pro: o limite de 3 meses

| afirmação | fonte | status |
| --- | --- | --- |
| Plano free: "Data history: 3 months", Pro: "All time" | [S4] | documentado, mas é tabela de recursos do app |
| Free vê estatísticas de 30 dias ou 3 meses; o histórico **continua guardado nos servidores** | [S5] | documentado |
| Usuário free relatou histórico "apagado"; resposta diz que o free é limitado a 3 meses | [S6] | relato de usuário |
| API key pessoal só com Pro; usuários de integração OAuth não precisam de Pro | [S2][S3] | documentado |
| A API corta histórico de usuário free em 3 meses | – | **não documentado em nenhuma fonte lida** |

O que fazer: conectar uma conta free com histórico > 3 meses via OAuth e comparar `workout_count` com o que `GET /v1/workouts` devolve. Até lá, **desenhar os fatos para funcionar com 90 dias**. Os 15 acima funcionam.

## O que a API não dá

| não dá | fonte |
| --- | --- |
| Frequência cardíaca, biometria de wearable, Apple Health / Health Connect | [S2][S3] |
| Amigos, seguidores, comentários, curtidas, feed | [S3] |
| Dados de outros usuários | [S3] |
| E-mail, pagamento, senha | [S2] |
| PR pronto (tem que calcular) | [S1]: nenhum campo de PR |
| Descanso real entre séries e horário de cada série (só `rest_seconds` planejado na rotina) | [S1] |
| Fuso horário do usuário | [S1]: `UserInfo` só tem unidades e `is_pro` |
| Medidas além de peso e cintura em conta free (só se gravadas quando era Pro) | [S5] |

## Não verificado

- Se a API corta histórico em contas free (ver acima).
- Se `start_time` vem sempre em UTC ou às vezes com offset. A spec só mostra exemplo com `Z` [S1].
- Quantos usuários preenchem RPE. O fato #9 pode não ter dado na maioria das contas.
