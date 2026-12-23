# Anexar o card ao treino na Hevy

Pesquisa do issue #17. Lido em 2026-12-23. Não chamei a API autenticada.

**Resposta curta:** `POST /v1/workouts/{workoutId}/images` com o PNG/JPEG/WebP cru no corpo, escopo `modify-workout`. Não tem como remover depois pela API, e a imagem aparece no feed se o treino for público.

Pode pular para [Fluxo recomendado](#fluxo-recomendado) se só quer o que implementar.

## Como funciona o upload

| Item | Valor | Fonte |
| --- | --- | --- |
| Endpoint | `POST /v1/workouts/{workoutId}/images` | [1] |
| Formato do corpo | **arquivo cru no corpo** (não é multipart nem URL pré-assinada) | [1] |
| `Content-Type` aceito | `image/jpeg`, `image/png`, `image/webp` | [1] |
| Tamanho máx. | 10 MB e 50 megapixels | [1] |
| Processamento | convertido para JPEG e redimensionado para caber em 800x800 | [1] |
| Posição | entra depois das mídias que já existem | [1] |
| Limite por treino | 3 mídias no total (fotos + vídeos) | [1], [4] |
| Resposta de sucesso | `201` com o workout atualizado (`media[]` com `type`, `url`) | [1] |
| Erros | `400` imagem inválida ou já tem 3 mídias · `404` treino não existe · `413` > 10 MB · `415` tipo errado | [1] |
| Escopo OAuth | `modify-workout` (o mesmo de `POST`/`PUT /v1/workouts`) | [2] |
| Auth | header `api-key` ou bearer OAuth | [1] |

**Card 9:16 vira 450x800.** O redimensionamento para caber em 800x800 [1] encolhe um 1080x1920 para 450x800. Texto pequeno no card pode ficar ilegível no app.

No app da Hevy o limite é "3 fotos, ou 2 fotos e 1 vídeo" [4].

## Dá para remover depois?

| Caminho | Funciona? | Fonte |
| --- | --- | --- |
| `DELETE` de mídia ou de workout | **Não existe** na spec | [1] |
| `PUT /v1/workouts/{id}` sem a imagem | Não: o corpo do PUT não tem campo `media` | [1] |
| Usuário apaga no app da Hevy | É o único caminho conhecido | [4] (o app edita mídia; a API não) |

**Risco do PUT:** o corpo do PUT aceita `is_private`, que vale `false` quando omitido [1], e o `Workout` retornado não traz `is_private` [1]. Um PUT do nosso app pode tornar público um treino privado. Não usar PUT para isso.

## Aparece no feed dos seguidores?

| Situação | O que acontece | Fonte |
| --- | --- | --- |
| Conta Hevy padrão | pública: outros veem perfil e treinos | [3] |
| Feed Home | treinos de quem você segue | [4] |
| Feed Discover | treinos de quem você não segue | [4] |
| Perfil | junta histórico, fotos e vídeos | [4] |
| Treino marcado Private | só o dono vê | [3], [4] |
| Perfil privado | só seguidores aprovados veem | [3] |

**Conclusão: num treino público, o card aparece para seguidores e pode aparecer no Discover.** A API não lê a visibilidade do treino (`is_private` não vem no `Workout`) [1], então o app não consegue avisar "este treino é público". A API também não cobre feed nem seguidores [5].

Inferência minha: o card entra no post do treino que já existe. Não é um post novo; mas o treino reaparece com foto para quem vê o perfil ou o feed.

## O que os Developer Terms pedem

| Regra | Texto (resumo) | Fonte |
| --- | --- | --- |
| Sem repost social por padrão | não pode "republish imported workouts to a social feed by default" | [2] §6(b) |
| Escopo mínimo | pedir só as permissões essenciais às features revisadas | [2] §7 |
| Só para o próprio usuário | acesso e exibição limitados a quem autorizou | [2] §5 |
| Sem endosso | não apresentar o app como da Hevy | [2] §6(f) |

Os Terms não falam de aprovação por escrita na conta. **A aprovação explícita vem do nosso `CLAUDE.md`** ("toda mudança na conta Hevy precisa de aprovação explícita") e do critério de AI & Agents ("usuário controla toda mudança na conta") em `docs/HACKATHON.md`. Anexar automático depois do webhook seria o caso "por padrão" do §6(b).

## Fluxo recomendado

Botão **"Adicionar ao meu treino na Hevy"**, nunca automático.

1. Mostrar o botão só se o app tem `modify-workout`. Se só tem `read-workout`, o botão pede reconectar com o escopo novo [2].
2. Antes de enviar, `GET /v1/workouts/{id}` e checar `media.length` [1]. Se já tem 3, desabilitar com "Seu treino já tem 3 fotos. Apague uma no app da Hevy."
3. Confirmação com o preview do card e o aviso:
   - "Vai aparecer no seu treino na Hevy. Se o treino for público, seus seguidores veem."
   - "Para remover, só pelo app da Hevy."
   - Botões "Adicionar" e "Cancelar".
4. Ao confirmar: `POST /v1/workouts/{id}/images`, `Content-Type: image/png` (ou `image/jpeg`), corpo = bytes do card (< 10 MB) [1].
5. Tratar `400` (cheio), `413`, `415` com mensagem curta. Em `201`, mostrar "Adicionado" e não deixar clicar de novo (evita duplicar a mídia, que vai para o fim da lista [1]).
6. Nunca chamar `PUT /v1/workouts/{id}` nesse fluxo (risco do `is_private`).

Sugestão de design: gerar uma versão do card pensada para 450x800 ou enviar um recorte que leia bem nesse tamanho [1].

## Não verificado

- Se o upload dispara `workout.updated` em `/v1/workouts/events` ou um novo webhook. A spec não diz.
- Se o app mostra a imagem cortada ou inteira no feed.
- Teste real com conta: não chamei a API autenticada.

## Fontes

1. OpenAPI da Hevy, `paths./v1/workouts/{workoutId}/images.post`, `paths./v1/workouts/{workoutId}.put`, `components.schemas.Workout`, `WorkoutMedia`, `PostWorkoutsRequestBody`, `securitySchemes`: https://developers.hevy.com/openapi.json
2. developers.hevy.com (bundle JS `assets/index-j_zYdVAw.js`): tabela de escopos (`modify-workout` → `POST /v1/workouts/{workoutId}/images`) e Developer Terms §5, §6, §7. https://developers.hevy.com
3. Help center, "How to keep my information private? Account/Single Private Workout/Remove Social Media Features" (atualizado 2026-12-10): https://help.hevyapp.com/hc/en-us/articles/34461853165079
4. Help center, "Hevy App Social Guide: Connect, Follow, and Share Your Workouts" (atualizado 2026-12-10): https://help.hevyapp.com/hc/en-us/articles/35688036014231
5. Help center, "How to Access and Use the Hevy API" (atualizado 2026-12-01): https://help.hevyapp.com/hc/en-us/articles/44834585028375
