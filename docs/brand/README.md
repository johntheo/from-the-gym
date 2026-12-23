# Marca do From the Gym

**Direção escolhida: C, "O armário".** O símbolo é The Locker, personagem do elenco (#34), com papel e caneta do caderno do armário. As três direções avaliadas ficam como registro em [directions.html](directions.html) ([png](directions.png)); A e B não fazem parte do kit.

## Auditoria dos ícones do #46

| Teste | Resultado | Por quê |
| --- | --- | --- |
| Legível a 16 px | **Não passa** | O bilhete vira um retângulo claro sobre verde. O halter (traço de 14/512) fica com 0,4 px e some; a margem vermelha (6/512) também. Parece um ícone genérico de documento. Não havia versão simplificada. |
| `favicon.ico` | Parcial | Só 32 px dentro. Faltavam 16 e 48. |
| Recorte circular (Instagram) | Passa | O canto mais distante fica a 33% do lado, a partir do centro (limite 50%). |
| Zona segura maskable (círculo de 80%) | Passa | 33% < 40%. Fundo verde sangrado, como deve ser. |
| Contraste claro/escuro | Passa no ícone | Papel `#F6F0E1` sobre verde `#2E4A3B` = 8,56:1. Numa aba escura, o verde some (1,65:1 contra `#202124`), mas o papel segura. |
| Coerência com o resto | **Não passa** | Tinta `#23201C` ≠ tinta do elenco `#1D2A4A`; wordmark em Caveat, mas o SPEC pede Reenie Beanie e Special Elite. O halter é clichê de academia. Não havia wordmark nem lockup em arquivo, só dentro da OG. |

## O que mudou

- Símbolo novo: **The Locker** com rosto (olhos de rabisco, boca reta "nada impressionada") e um bilhete saindo da porta.
- Versão pequena desenhada à parte para 16 a 48 px, alinhada ao grid de 16 px.
- Wordmark em Reenie Beanie, **convertido em contorno** (não depende da fonte).
- Paleta alinhada com a arte do elenco (`src/cast/art.ts`).

## Arquivos

Os 3 masters são escritos à mão. O resto sai de `pnpm brand` (`scripts/brand.mjs`, sharp + `next/og`, sem dependência nova).

| Arquivo | O que é |
| --- | --- |
| `brand/logo-mark.svg` | **Master.** Símbolo, 24 px ou maior |
| `brand/logo-mark-small.svg` | **Master.** Símbolo simplificado, 16 a 48 px (vira `public/favicon.svg`) |
| `brand/logo-wordmark.svg` | **Master.** "From the Gym" em contorno |
| `brand/logo-lockup-horizontal.svg`, `brand/logo-lockup-stacked.svg` | Símbolo + nome |
| `*-black.svg`, `*-white.svg` | Uma cor só (carimbo, gravação, fundos de foto) |
| `*-on-dark.svg` | Lockups sobre o verde: nome em papel |
| `brand/app-icon.svg` | Ícone do app, fundo verde sangrado |
| `brand/png/` | PNGs: app icon 1024, Instagram, lockups, OG |

### Onde cada arquivo vai

| Destino | Arquivo |
| --- | --- |
| Aba do navegador | `public/favicon.ico` (16/32/48) e `public/favicon.svg` |
| PWA (manifest, `any` e `maskable`) | `public/icon-192.png`, `public/icon-512.png` |
| iOS, tela inicial | `public/apple-touch-icon.png` (180) |
| Notificação no Android (badge dos recados, `public/sw.js`) | `public/badge-72.png` (silhueta branca, fundo transparente) |
| Link compartilhado (OG/Twitter) | `public/og.png` (1200×630) |
| **Ícone do app no portal da Hevy** | `public/icon-512.png` |
| App stores, decks | `brand/png/app-icon-1024.png` |
| Instagram, foto de perfil | `brand/png/instagram-profile-1080.png` |
| Instagram, post | `brand/png/instagram-post-1080x1350.png` (modelo) |
| Instagram, story | `brand/png/instagram-story-1080x1920.png` (modelo; 250 px livres em cima e embaixo para a UI do Instagram) |
| Site, cabeçalho | `brand/logo-lockup-horizontal.svg` |
| Cards do #37, rodapé | `brand/logo-lockup-horizontal-on-dark.svg` |

## Regras

### Área de respiro

Em volta do símbolo e dos lockups, deixe livre **25% da altura do símbolo** em todos os lados. Nada de texto, borda ou foto dentro disso.

### Tamanho mínimo

| Peça | Mínimo | Abaixo disso |
| --- | --- | --- |
| `logo-mark.svg` | 24 px de altura | use `logo-mark-small.svg` |
| `logo-mark-small.svg` | 16 px | não use |
| Lockup horizontal | 120 px de largura | use só o símbolo |
| Wordmark sozinho | 96 px de largura | use só o símbolo |

### Cores

| Nome | Hex | Uso |
| --- | --- | --- |
| Tinta | `#1D2A4A` | Texto e traço. A mesma caneta do elenco |
| Papel | `#F6F0E1` | Fundo dos bilhetes e da página |
| Armário | `#2E4A3B` | Fundo do ícone, do Logbook e dos cards |
| Caneta vermelha | `#C8321E` | Número circulado, margem do caderno. Só destaque |
| Pauta | `#D8CDB4` | Linhas do caderno. Decoração, nunca texto |

| Combinação | Contraste | WCAG |
| --- | --- | --- |
| Tinta sobre papel | 12,46:1 | AAA |
| Papel sobre armário | 8,56:1 | AAA |
| Vermelho sobre papel | 4,70:1 | AA (texto normal) |
| Tinta sobre armário | 1,46:1 | **Proibido** para texto |
| Vermelho sobre armário | 1,82:1 | **Proibido** para texto |
| Pauta sobre papel | 1,39:1 | Só decoração |

Sem azul vivo: a Hevy é azul. A tinta é quase preta de tão escura.

### Tipografia

| Fonte | Papel | Onde |
| --- | --- | --- |
| Reenie Beanie | Letra de mão dos personagens | Wordmark (em contorno), entradas, títulos grandes. **28 px ou mais** |
| Special Elite | Máquina de escrever, a "legenda" | Nome do personagem, rótulos, botões, rodapé dos cards |

As duas são OFL, do Google Fonts. O script baixa na hora; não estão no repo.

### Pode e não pode

| Pode | Não pode |
| --- | --- |
| Símbolo sobre papel, branco ou verde | Esticar, girar, mudar a cor do armário |
| Versão uma-cor sobre foto | Sombra, brilho, gradiente, 3D |
| Trocar o rosto pelo papel do personagem (ver `ui-identity.md`) em ilustrações | Trocar o rosto no ícone do app ou no favicon |
| Lockup on-dark sobre o verde | Wordmark em tinta sobre o verde (1,46:1) |
| Escrever o nome em Special Elite em texto corrido | Redesenhar o wordmark em outra fonte de mão |
| "Works with Hevy" em texto, só dentro do app | Logo, cores ou nome da Hevy junto da marca |

## As três direções

| | Direção | Tipo | Forte | Fraco |
| --- | --- | --- | --- | --- |
| A | O bilhete | Só símbolo | É o próprio produto: um bilhete com o número circulado | Herdeira do #46; a 16 px vira "papel com bola vermelha" |
| B | Circulado | Monograma | Só tipografia e um gesto; muito dono | "FtG" não é como alguém chama o app; o círculo encosta na borda da zona segura maskable |
| **C** | **O armário** | **Símbolo + wordmark** | **É um personagem do elenco; tem rosto, então tem voz. Lê a 16 px** | Retângulo vertical: ocupa menos área no ícone quadrado |
