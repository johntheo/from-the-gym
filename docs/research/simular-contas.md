# Como simular dados de várias contas Hevy

Ticket: #5 (mapa #4). Lido em 2026-12-23.

## Resposta

**Estratégia: fixtures locais (personas sintéticas) no formato exato da API para desenvolver e para o modo demo; contas reais só de pessoas reais (time e amigos) para testar o OAuth.**

- Não existe sandbox: a API tem um único servidor de produção, `https://api.hevyapp.com` [1].
- Dá para criar treinos no passado via `POST /v1/workouts`, mas a API não tem DELETE de workout [1]. Lixo de teste fica na conta até alguém apagar à mão no app.
- Contas Hevy extras para "personas" são arriscadas: as regras proíbem inflar conexões com contas fake ou duplicadas, e a Hevy revisa os números de conexão [2].

## 1. Contas de teste

| Pergunta | Resposta | Fonte |
| --- | --- | --- |
| Os ToS proíbem ter várias contas? | Não há cláusula sobre isso. Exigem dados corretos e não usar a identidade de outra pessoa | [3] §4 |
| Contas fake no hackathon | **Proibido** inflar conexões com "fake or duplicate accounts" | [2] §9 |
| Quem a Hevy sugere para teste | Amigos e outros devs: "test it with friends and build it for a stranger" | [2] §2, [4] |
| Perfil novo é público? | Sim, por padrão; treinos "Everyone" ficam visíveis a todos | [3] §18 |

Conclusão: uma conta extra de dev não é proibida pelos ToS, mas, conectada ao app, conta como conexão. Não vale o risco por causa da Community Choice.

## 2. Popular treinos via API

| Ponto | Fato | Fonte |
| --- | --- | --- |
| Endpoint | `POST /v1/workouts`; obrigatórios `title`, `start_time`, `end_time`, `exercises` | [1] |
| Data no passado | `start_time` é string ISO livre (o exemplo do spec é de 2024); o spec não impõe data mínima. Não testado na prática | [1] |
| Privacidade | **`is_private` tem default `false`**: sem o campo, o treino fake aparece no feed | [1] |
| Apagar | Só GET e PUT em `/v1/workouts/{workoutId}`; não há DELETE | [1] |
| Escopo | `modify-workout` (inclui a leitura) | [4] |
| Auth | API key pessoal (vem com Hevy Pro) ou OAuth | [1], [4] |
| Limite de escrita | 1.000 `POST /v1/workouts` por 24 h por conta | [5] |
| Limite geral | 1.000 req / 5 min por IP | [5] |
| Webhook | `modify-workout` dispara o webhook `workout.created` para apps conectados | [4] |

Seis meses de histórico (~3 treinos/semana, ~80 POSTs) cabem no limite. O problema é a limpeza e poluir o feed e as estatísticas reais da conta.

## 3. Sandbox

Não há. O spec lista só `https://api.hevyapp.com` [1], e os Developer Terms não oferecem ambiente de teste [6].

## 4. Limite de 10 contas e contas falsas

| Regra | Efeito em dev/teste | Fonte |
| --- | --- | --- |
| App OAuth funciona para 10 contas sem review | Cada conta conectada gasta uma das 10 vagas, inclusive as do time | [4] |
| Teste antes da aprovação é limitado ao que a Hevy permite | Ficar dentro das 10 vagas e não burlar limites | [6] §4 |
| Proibido inflar conexões com contas fake, duplicadas ou automação | **Contas "persona" conectadas ao app podem ser lidas como inflação** | [2] §9 |
| Hevy revisa os números de conexão | Uma conexão suspeita pode custar a Community Choice | [2] §9 |
| Juízes testam com a própria conta | O app precisa funcionar com dado real; persona não substitui isso | [2] §5 |

Nota: os Developer Terms dizem que criar integração exige Pro [6] §4, mas as regras do Labs dispensam o Pro durante a competição [2] §1.

## 5. Alternativa recomendada: fixtures locais

Desenho mínimo:

- `fixtures/personas/<slug>.json` com a resposta exata de `GET /v1/workouts` (`page`, `page_count`, `workouts[]`) e, se o roast usar, `GET /v1/user/info` e `/v1/exercise_templates` [1].
- **Um seam único: o cliente Hevy lê da API ou do fixture, conforme a sessão.** O resto do app não sabe a diferença.
- `exercise_template_id` reais (copiados do catálogo) para os grupos musculares baterem.
- Um script gera as personas com datas relativas a "hoje", para o histórico nunca envelhecer.

| Persona | Padrão no dado | Roast que testa |
| --- | --- | --- |
| Pula perna | Zero sets com grupo muscular de perna | "never skip leg day" ao contrário |
| Só segunda | Todos os `start_time` numa segunda-feira | supino de segunda |
| Ghost de janeiro | 20 treinos em jan, 2 em fev, 0 depois | resolução de ano novo |
| Ego lifter | Carga alta, 1-2 reps, muito set `failure` | ego |
| Treino de 3 h | `end_time - start_time` enorme, poucos sets | descanso de rede social |
| Conta nova | 0 ou 1 treino | estado vazio |

### Demo mode para os juízes?

| Prós | Contras |
| --- | --- |
| Mostra o humor mesmo se a conta do juiz tiver pouco treino | O critério do Funniest é "built on real data" e "must work" [2] §8 |
| Rede de segurança se a API ou o OAuth falhar na hora | Se parecer o caminho principal, conta contra |
| Não gasta vaga de conexão | |

Recomendação: **o caminho principal é "Conectar Hevy"; o demo mode fica como link secundário ("ver um exemplo"), rotulado como dado fictício.** Isso também atende "não deturpar funcionalidades" [2] §10.

## Plano

1. Desenvolver e testar a lógica do roast contra fixtures (rápido, sem rate limit, sem gastar as 10 vagas).
2. Testar OAuth e webhook só com contas reais do time e de amigos, dentro das 10 vagas.
3. Não popular conta real com treinos fake. Se for inevitável, usar `is_private: true` e lembrar que só dá para apagar à mão.
4. Pedir a review do OAuth antes de submeter.

## Fontes

1. Hevy OpenAPI spec: https://developers.hevy.com/openapi.json (servers, `POST /v1/workouts`, `PostWorkoutsRequestBody`, métodos de `/v1/workouts/{workoutId}`)
2. Hevy Labs, Competition rules: https://www.hevyapp.com/labs/rules/ (§1, §2, §5, §8, §9, §10)
3. Hevy Terms and Conditions (vigência 30 nov 2026): https://www.hevyapp.com/legal/terms-and-conditions/ (§4, §18)
4. Hevy Developers, Overview, OAuth apps e Hevy Labs: https://developers.hevy.com/ , /apps , /labs (texto lido do bundle JS da SPA)
5. Hevy Developers, Rate limits: https://developers.hevy.com/rate-limits
6. Hevy Developers, Developer terms: https://developers.hevy.com/terms (§2, §4)
