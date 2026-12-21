# CLAUDE.md

Instruções para agentes de IA (Claude Code, Cursor etc.) trabalhando neste repo. O time trabalha em paralelo, cada um no seu computador.

## Contexto obrigatório

Antes de decidir produto, escopo ou feature, leia:

- `docs/HACKATHON.md`: regras do Hevy Labs, API, Developer Terms
- `docs/IDEAS.md`: ideias e decisões
- `docs/RESEARCH-USER-PAIN.md`: dores reais de usuários da Hevy (Reddit e reviews). Use como evidência ao priorizar features

## Regras que não podem ser quebradas

- **Nunca** commitar secrets (client secret, tokens Hevy, chaves de LLM, token de bot). Só em `.env`.
- Dados Hevy: só do usuário que autorizou. **Proibido** agregar entre usuários, treinar IA, postar em feed por padrão, ou servir como proxy genérico da API.
- Toda mudança na conta Hevy do usuário (rotina, workout, nota) precisa de **aprovação explícita** dele.
- Não sugerir que a Hevy endossa o app; não usar o logo da Hevy.
- Webhook Hevy: validar `Hevy-Signature` (HMAC-SHA256 com o client secret) e responder 200 em < 5 s; deduplicar por `workoutId`.
- Refresh token Hevy é de uso único: salve o novo antes de usar o access token.

## Como trabalhar

- Branch por feature (`nome/feature`), PR para `main`. Não commitar direto em `main`.
- Prefira a menor mudança que funciona: o prazo é curto e o projeto é julgado como enviado.
- API: spec em https://developers.hevy.com/openapi.json.
