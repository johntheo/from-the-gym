# From the Gym

> **Your gym keeps a diary about you.** It's not kind.

The equipment and muscles you train with write notes about you, using your real [Hevy](https://www.hevyapp.com) workout data. The machine you swapped for the cable writes like a heartbroken ex. Your crunch machine is a little too attached. The locker noticed you vanished for six weeks.

Built for **Hevy Labs** (1st edition), category **Funniest Idea**. Works with Hevy; not affiliated with or endorsed by Hevy.

## How it works

| Moment | What you get |
| --- | --- |
| Connect your Hevy account | A **Logbook**: three notes from three characters, each citing a real number |
| After every workout | A new **diary page**, as a square card (for your Hevy workout) or a 9:16 card for stories |
| You go quiet, or it's your usual training day | A **recado**: a short message from one of your characters |

- Every joke cites a fact computed from your own data. Nothing is made up, and nothing is about your body or appearance.
- Nothing is posted anywhere unless you tap **Add to my Hevy workout** or share it yourself.
- **Erase my data** or **Disconnect & delete everything** at any time. See `/privacy` in the app.

## Status

Spec is done ([docs/SPEC.md](docs/SPEC.md)); the build is next. Submission deadline: **16 Jan 2027, 23:59 PST**.

## Stack

Next.js on Vercel · Neon Postgres + Drizzle · LLM via OpenRouter (Claude Sonnet 5.5) · cards with `@vercel/og` · Hevy OAuth + `workout.created` webhook · Web Push.

---

## Para o time

| Doc | Para quê |
| --- | --- |
| [docs/SPEC.md](docs/SPEC.md) | **O que construir.** Cada decisão aponta para o ticket dela |
| [CONTEXT.md](CONTEXT.md) | Glossário: lifter, fato, personagem, papel, entrada, recado… |
| [Mapa de decisões (#4)](https://github.com/johntheo/from-the-gym/issues/4) | Índice de todas as decisões e pesquisas |
| [docs/HACKATHON.md](docs/HACKATHON.md) | Regras, prêmios, formulário, API, o que é proibido |
| [docs/RESEARCH-USER-PAIN.md](docs/RESEARCH-USER-PAIN.md) | Dores reais dos usuários Hevy (pesquisa do Mozart) |
| [docs/brand/](docs/brand/README.md) | Marca: logo, cores, fontes, arquivos, e o guia de UI (`ui-identity.md`) |
| [docs/IDEAS.md](docs/IDEAS.md) | Histórico: as ideias avaliadas antes da escolha |

### Rodar localmente

Precisa de Node 24, pnpm e Postgres (no Mac: `brew install postgresql@14`).

```sh
brew services start postgresql@14     # ou: pg_ctl -D /opt/homebrew/var/postgresql@14 start
createdb fromthegym
cp .env.example .env                  # DATABASE_URL já aponta para o banco local
pnpm install
pnpm db:migrate
pnpm dev                              # http://localhost:3000/health → {"ok":true,"db":"ok"}
```

**Testes usam outro banco.** Eles gravam e apagam linhas (a retenção apaga contas com token recusado), então só rodam no
`TEST_DATABASE_URL`, que tem que ser local e terminar em `_test`. Sem ele, ou com o banco de dev, o `pnpm test` recusa rodar.

```sh
createdb fromthegym_test
echo 'TEST_DATABASE_URL=postgres://localhost:5432/fromthegym_test' >> .env
DATABASE_URL=postgres://localhost:5432/fromthegym_test pnpm db:migrate
pnpm test
```

| Script | O que faz |
| --- | --- |
| `pnpm dev` | Sobe o app em `localhost:3000` |
| `pnpm test` | Testes (Vitest), só no `TEST_DATABASE_URL` (local, `*_test`) |
| `pnpm lint` / `pnpm typecheck` | ESLint e TypeScript |
| `pnpm db:generate` | Gera migration a partir de `src/db/schema.ts` (commite a pasta `drizzle/`) |
| `pnpm db:migrate` | Aplica as migrations no `DATABASE_URL` |
| `pnpm brand` | Regera o kit de marca (`brand/`, ícones e OG em `public/`) a partir dos SVGs em `brand/` |

O mesmo código roda na Neon: basta trocar o `DATABASE_URL` pela URL "pooled" dela.

### Como trabalhamos

- `main` sempre funcionando. Cada um trabalha numa branch (`nome/feature`) e abre PR.
- PR pequeno, mergeado rápido. Conflito? Quem abriu o PR resolve.
- Secrets só em `.env` (veja `.env.example`). Nunca commitar tokens nem dados reais de treino.

### Datas-limite internas

| Quando | O quê |
| --- | --- |
| ~5 jan | Pedir a review do OAuth app (senão só 10 contas conectam) |
| ~12 jan | Feature freeze: só bug fix e polimento |
| 15 jan | Submeter (screenshots, vídeo ≤ 2 min, link da política de privacidade) |
