# Ideias — Hevy Labs (rodada 3)

Contexto e regras: [HACKATHON.md](HACKATHON.md). Atualizado em 2026-12-21.

## Como um juiz da Hevy vai olhar

O que a Hevy diz de si mesma (community update out/2026, página Labs):

- Valores: **"simple, honest, accessible"**. Pilares: **logging, analytics, social**.
- Sobre IA: *"Some apps are building their own AI coach inside a closed system. We think it's better to let you connect Hevy to the AI you already use."* → **"seus dados, suas ferramentas"**.
- O Trainer "não usa IA, então não inventa coisas" → valorizam **honestidade sobre o dado**.
- O juiz é levantador (o CEO conta do supino de 100 kg). Vai testar **com a própria conta, como um estranho**.

Rubrica que vou usar (derivada dos critérios oficiais):

| # | Pergunta do juiz | Peso |
| --- | --- | --- |
| 1 | Conectei minha conta e vi valor em **< 2 min**? | alto |
| 2 | Faz algo que **Hevy + Trainer + MCP no ChatGPT/Claude ainda não fazem**? | alto |
| 3 | É **honesto** sobre o que o dado diz? Eu **controlo** toda mudança na minha conta? | alto |
| 4 | Encaixa num pilar e parece "o que a gente faria a seguir"? (Staff Favorite) | médio |
| 5 | Eu mostraria para um amigo? (Community Choice + Funniest) | médio |
| 6 | Está acabado e polido, sem pontas soltas? | médio |

## Bots: OpenBot, OpenClaw, Dots, Grok Bot

| Plataforma | O que é | Para nós |
| --- | --- | --- |
| **OpenBot** (openbot.run) | App desktop/servidor que roda Claude, Codex, Gemini, Grok etc. como "time de agentes". Skills em `SKILL.md` + Marketplace, **routines agendadas**, proatividade, responde em **WhatsApp, Telegram, Slack e Discord**, cliente MCP via os CLIs. Importa agentes do Grok Bot | ✅ **Viável como canal**: publicar um agente/skill "Hevy Coach" no Marketplace |
| OpenClaw | Agente self-hosted, skills em Markdown, WhatsApp/Telegram | ✅ mesmo papel do OpenBot |
| Grok Bot | Sem API, mas **exporta agentes para o OpenBot** | ↪ chega via OpenBot |
| OpenAI Dots | Sem API pública; ChatGPT Pro, só nos EUA | ❌ |

**Limites do OpenBot/OpenClaw como entrega única:**

1. **Fricção para o juiz**: instalar o app + ter um plano de IA → falha na pergunta 1.
2. **Community Choice conta conexões no *nosso* OAuth app.** Se a skill usar o MCP oficial da Hevy, nada conta para nós e o app não é "nosso".
3. Roda local → **não recebe o webhook da Hevy** (precisa de URL pública).
4. O WhatsApp do OpenBot usa um cliente não oficial (risco de bloqueio do número).

**Arquitetura que resolve:** um **cérebro hospedado** (nosso OAuth + webhook + lógica) com vários canais na frente:

```
Hevy ──webhook──▶  Backend (OAuth, regras, LLM)  ──▶  Telegram (zero install: caminho do juiz)
                              │                    ──▶  Skill/agent no OpenBot e OpenClaw (usa o seu agente)
                              └── MCP próprio ─────▶  Claude / ChatGPT / qualquer cliente MCP
```

O argumento para o juiz: **"bring your own agent"**, o mesmo discurso de IA da Hevy. ⚠️ Termos: o MCP próprio deve expor **ferramentas de coach**, não ser um proxy genérico da API (proibido).

## As 5 ideias consolidadas

### 1. Spotter: coach proativo que usa o seu agente · AI & Agents

> "Salve o treino no Hevy. Em 1 minuto o Spotter te manda o que mudar no próximo, explica o porquê e só muda a sua rotina se você aprovar."

Junta: coach pós-treino + check-in matinal + nota de voz → treino + revisão de técnica por vídeo + canais (Telegram, OpenBot, OpenClaw, MCP).

| Recurso | Como | Por que o juiz liga |
| --- | --- | --- |
| Revisão pós-treino | Webhook `workout.created` → análise → proposta de diff na rotina → ✅/❌ → PUT routine | Proativo; o MCP e o Trainer não fazem isso. Controle explícito |
| Check-in matinal | Routine: "dormiu? dor? quanto tempo tem?" → ajusta o treino do dia | Contexto que o Trainer não tem (a API não tem HR nem sono) |
| Nota de voz → treino | Áudio → transcrição → match de exercício → confirmação → POST workout | Exemplo citado pela própria Hevy |
| Dica de técnica por vídeo | Vídeo anexado no Hevy (`media[]`) → pose + visão → **pinned note** no exercício | Fecha o ciclo **dentro do app Hevy**: a dica aparece no próximo treino |
| Raciocínio visível | Cada sugestão cita os dados (sets, RPE, tendência) e o nível de confiança | Critério oficial "show its reasoning" + honestidade |

- **Rubrica**: 1 ✅ (Telegram) · 2 ✅✅ · 3 ✅✅ · 4 ✅ (logging + analytics) · 5 ⚠️ · 6 depende do escopo.
- **Viabilidade: 4/5.** Núcleo (webhook + análise + aprovação + Telegram) em ~2 semanas. Voz: +2 dias. Vídeo: +4–5 dias, **pode ser cortado**. Skill do OpenBot: +1–2 dias.
- **Riscos**: escopo grande; o fluxo de aprovação tem que ser impecável; a URL do vídeo precisa ser acessível (testar no dia 1); política de privacidade + aviso de provider de IA.
- **Divisão para 4**: (a) OAuth, webhook, DB, deploy · (b) bot Telegram + UX de aprovação · (c) motor de análise + prompts · (d) voz, vídeo e skill do OpenBot.
- **Prêmios possíveis**: AI & Agents €1k + **Staff Favorite €2,5k** + Community.

### 2. Meet Day: kit de powerlifting · Niche

> "Do bloco de peaking à plataforma: escolhe suas 3 pedidas, checa a profundidade do agachamento pelo vídeo e monta o peaking no Hevy."

Junta: escolha de tentativas + checagem de profundidade e lockout por vídeo + rotina de peaking + linguagem do esporte (RPE, e1RM, DOTS/Wilks, kg/lb, regras de anilhas IPF/USAPL).

- **Rubrica**: 1 ✅ (web + OAuth) · 2 ✅✅ (nada parecido) · 3 ✅ · 4 ⚠️ (nicho) · 5 ✅ na comunidade de powerlifting.
- **Viabilidade: 4/5** (sem vídeo: 5/5). Profundidade de agachamento com pose de perfil é o caso de visão mais confiável.
- **Riscos**: público menor → Community Choice fraco; o juiz pode não competir (mas entende).
- **Prêmios**: Niche €1k (categoria com menos concorrência provável).

### 3. Gym Roast: humor com dados reais · Funniest

> "Toda segunda, um roast do seu treino: pernas puladas, exercícios que você deu ghost e o seu horóscopo de supino."

Junta: roast semanal + "seu ano como histórico de namoro" + horóscopo. Cards de imagem para compartilhar (o usuário escolhe; nada de postar automático).

- **Rubrica**: 1 ✅✅ (conectou, riu) · 2 ✅ · 3 ✅ (cada piada cita o dado real) · 5 ✅✅.
- **Viabilidade: 5/5.** 1–2 pessoas em ~1 semana.
- **Riscos**: o "namoro" é exemplo da própria Hevy, então muita gente fará algo parecido; o diferencial é qualidade do texto e do card. Humor em PT/EN.
- **Prêmios**: Funniest €1k + **melhor aposta de Community Choice €1,5k** (viraliza).

### 4. Plateau Radar: insight honesto · Insight

> "Diz quando você estagnou de verdade (e quando é só ruído), prevê o próximo PR e propõe a mudança."

Junta: detecção de plateau (tendência de e1RM com detecção de mudança) + fadiga (RPE subindo com carga igual) + previsão de PR com intervalo de confiança + volume por músculo vs. alvo.

- **Rubrica**: 2 ⚠️ (o MCP responde "onde estagnei" se perguntado; diferencial = estatística honesta e proatividade) · 3 ✅✅.
- **Viabilidade: 4/5.**
- **Nota**: é o **motor de análise do Spotter**. Só faz sentido separado se for um 2º projeto.

### 5. Box Board: CrossFit · Niche

> "Tire foto do quadro do box e o WOD vira rotina no Hevy. Seus benchmarks (Fran, Murph, Grace) com histórico."

- **Rubrica**: 1 ✅ · 2 ✅ (o MCP importa PDF, não fala CrossFit) · 4 ⚠️.
- **Viabilidade: 4/5.** Risco: CrossFit loga mal no modelo de sets da Hevy (AMRAP/EMOM).

## Descartadas (e por quê)

| Ideia | Motivo |
| --- | --- |
| Wrapped do ano | O Year in Review da Hevy já existe |
| Bot do grupo de treino / ranking | Compartilhar com terceiros exige aprovação da Hevy; agregação entre usuários é proibida; Gym leaderboards vêm aí |
| Contador de reps pela câmera | O juiz teria de se filmar; compete com o logging nativo |
| VBT (velocidade da barra) por vídeo | Sem precisão comprovada |
| Fotos de progresso corporal | Dado de saúde (GDPR art. 9) |
| Dots / Grok Bot como plataforma | Sem API |
| Dashboards genéricos | Vários na comunidade (Hevy-Ledger, Hevy-Insights) |

## Placar (visão de juiz)

| Ideia | Categoria | Valor para juiz | Diferencial vs Hevy | Viabilidade | Teto de prêmio |
| --- | --- | --- | --- | --- | --- |
| **1. Spotter** | AI & Agents | ⭐⭐⭐⭐⭐ | ⭐⭐⭐⭐⭐ | ⭐⭐⭐⭐ | €5k |
| 3. Gym Roast | Funniest | ⭐⭐⭐⭐ | ⭐⭐⭐⭐ | ⭐⭐⭐⭐⭐ | €2,5k (+ Staff improvável) |
| 2. Meet Day | Niche | ⭐⭐⭐⭐ | ⭐⭐⭐⭐⭐ | ⭐⭐⭐⭐ | €1k + Staff possível |
| 4. Plateau Radar | Insight | ⭐⭐⭐ | ⭐⭐⭐ | ⭐⭐⭐⭐ | €1k |
| 5. Box Board | Niche | ⭐⭐⭐ | ⭐⭐⭐⭐ | ⭐⭐⭐⭐ | €1k |

## Recomendação

- **Principal: Spotter (1).** Encaixa no discurso de IA da Hevy, nos 3 critérios da categoria e no perfil do Staff Favorite.
- **Se o time quiser 2 apps** (cada app precisa de uma conta de dev diferente): **Gym Roast (3)** como projeto separado, por 1–2 pessoas, puxando Community Choice. Os dois podem reaproveitar o mesmo backend de OAuth e análise.
- **Pedir a review do OAuth app cedo** (no máximo até ~5/jan): sem ela, só 10 contas conectam.

## Decisões em aberto

1. Spotter sozinho, ou Spotter + Roast?
2. Canal principal: Telegram (recomendado) ou WhatsApp oficial?
3. O vídeo entra no MVP ou fica como extra?
4. Quem tem Hevy Pro para criar o(s) app(s)?
