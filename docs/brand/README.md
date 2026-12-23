# Marca do From the Gym

**Símbolo: The Talking Plate.** Uma anilha desenhada como balão de fala: o furo do meio é a boca, de quem está no meio de uma fofoca. O aro vermelho é a mesma caneta que circula o número nos bilhetes. É o produto numa forma só: o equipamento da academia fala de você. Escolhido no PR #73 entre três opções ([quadro](../design/redesign/logos/index.html)); substitui The Locker (#58), que continua no elenco, mas sai do ícone.

## Por que este

| Teste | Resultado |
| --- | --- |
| Legível a 16 px | Passa. A versão small (`logo-mark-small.svg`) tira o aro vermelho, engrossa o contorno e aumenta olhos e boca: continua um rosto num balão |
| Recorte circular (Instagram) | Passa. O desenho cabe num círculo de 71% do lado (limite 100%) |
| Zona segura maskable (círculo de 80%) | Passa com folga: o desenho cabe em 71% do diâmetro (`src/app/manifest.test.ts` confere por pixel) |
| Contraste | Papel `#F6F0E1` sobre verde `#2E4A3B` = 8,56:1; contorno em tinta separa o balão do fundo claro |
| Coerência | Mesma tinta, papel e vermelho do elenco (`src/cast/art.ts`); wordmark em Reenie Beanie em contorno, igual ao do #58 |

## Arquivos

Os 3 masters são escritos à mão (o wordmark é o mesmo do #58). O resto sai de `pnpm brand` (`scripts/brand.mjs`, sharp + `next/og`, sem dependência nova).

| Arquivo | O que é |
| --- | --- |
| `brand/logo-mark.svg` | **Master.** Símbolo (The Talking Plate), 24 px ou maior |
| `brand/logo-mark-small.svg` | **Master.** Símbolo simplificado, 16 a 48 px (vira `public/favicon.svg`) |
| `brand/logo-wordmark.svg` | **Master.** "From the Gym" em contorno |
| `brand/logo-lockup-horizontal.svg`, `brand/logo-lockup-stacked.svg` | Símbolo + nome |
| `*-black.svg`, `*-white.svg` | Uma cor só (carimbo, gravação, fundos de foto) |
| `*-on-dark.svg` | Lockups sobre o verde: nome em papel |
| `brand/app-icon.svg` | Ícone do app, fundo verde sangrado (maskable, iOS, stores) |
| `brand/app-icon-any.svg` | Ícone do app, quadrado verde arredondado, transparente fora dele (PWA `any`) |
| `brand/png/` | PNGs: app icon 1024, Instagram, lockups, OG |

### Onde cada arquivo vai

| Destino | Arquivo |
| --- | --- |
| Aba do navegador | `public/favicon.ico` (16/32/48) e `public/favicon.svg` |
| PWA, `any` (e ícone das notificações) | `public/icon-192.png`, `public/icon-512.png` |
| PWA, `maskable` | `public/icon-maskable-192.png`, `public/icon-maskable-512.png` |
| iOS, tela inicial | `public/apple-touch-icon.png` (180, sangrado e opaco: o iOS arredonda e pinta transparência de preto) |
| Notificação no Android (badge dos recados, `public/sw.js`) | `public/badge-72.png` (silhueta branca, fundo transparente) |
| Link compartilhado (OG/Twitter) | `public/og.png` (1200×630) |
| **Ícone do app no portal da Hevy** | `public/icon-512.png` |
| App stores, decks | `brand/png/app-icon-1024.png` |
| Instagram, foto de perfil | `brand/png/instagram-profile-1080.png` |
| Instagram, post | `brand/png/instagram-post-1080x1350.png` (modelo) |
| Instagram, story | `brand/png/instagram-story-1080x1920.png` (modelo; 250 px livres em cima e embaixo para a UI do Instagram) |
| Site, cabeçalho | `brand/logo-lockup-horizontal.svg` |
| Cards do #37, rodapé | `brand/logo-mark-small.svg` (cópia em `src/cards/brand/`; o card é visto a 300–390 px, abaixo do mínimo do `logo-mark.svg`) + o domínio **FromTheGym.xyz** em Special Elite, cor papel, com respiro de 25% da altura do símbolo entre os dois |
| AppBar do app | `brand/logo-mark.svg` 34 px + wordmark em papel (`logo-lockup-horizontal-on-dark.svg`) |

## Regras

### Domínio

A grafia oficial do domínio é **FromTheGym.xyz** (F, T e G maiúsculos; `.xyz` minúsculo). Em URL clicável vale `fromthegym.xyz`; em texto e imagem, sempre a grafia oficial.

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
| Papel | `#F6F0E1` | Bilhetes, folhas (sheets) e o miolo da anilha |
| Armário | `#2E4A3B` | Fundo do app inteiro, do ícone e dos cards |
| Caneta vermelha | `#C8321E` | Número circulado e o aro do símbolo. Só destaque, só sobre papel |
| Pauta | `#D8CDB4` | Linhas do caderno. Decoração, nunca texto |

| Combinação | Contraste | WCAG |
| --- | --- | --- |
| Tinta sobre papel | 12,46:1 | AAA |
| Papel sobre armário | 8,56:1 | AAA |
| Vermelho sobre papel | 4,70:1 | AA (texto normal) |
| Papel sobre armário escuro (`#243C30`, AppBar e scrim) | 10,47:1 | AAA |
| Giz (`#DCE5DE`) sobre armário | 7,55:1 | AAA |
| Fita sobre armário escuro (ponto de recado novo) | 8,47:1 | AAA |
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
| Símbolo sobre papel, branco ou verde | Esticar, girar, espelhar o balão, pintar o aro de outra cor |
| Versão uma-cor sobre foto | Sombra, brilho, gradiente, 3D |
| Usar a anilha como balão de fala de um personagem em ilustrações | Trocar a expressão da anilha no ícone do app ou no favicon |
| Lockup on-dark sobre o verde | Wordmark em tinta sobre o verde (1,46:1) |
| Escrever o nome em Special Elite em texto corrido | Redesenhar o wordmark em outra fonte de mão |
| "Works with Hevy" em texto, só dentro do app | Logo, cores ou nome da Hevy junto da marca |

## Histórico

- #58: direção C "O armário" (The Locker como símbolo). Registro em [directions.html](directions.html).
- #73: o owner achou o armário pouco claro; três opções novas (halter-espiral, monograma F‸G, anilha que fala). Escolhida a anilha.
