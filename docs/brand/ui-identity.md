# Identidade para as telas

Resumo: **o quadro do vestiário.** O app inteiro é o verde do armário; só os bilhetes e as folhas (sheets) são papel. Letra de mão para os personagens, máquina de escrever para o resto, vermelho só para circular o número. Marca e cores: [README.md](README.md). Protótipo de referência: [layout A, The Stack](../design/redesign/a-stack/index.html) ([board](../design/redesign/index.html), PR #73).

## Tokens

```css
:root {
  color-scheme: light;   /* sem modo escuro: o verde já é o "escuro" do app */
  /* cor */
  --ink: #1D2A4A;        /* texto sobre papel, traço do elenco */
  --paper: #F6F0E1;      /* bilhete, folha (sheet), texto sobre o verde */
  --locker: #2E4A3B;     /* fundo do app inteiro e dos cards */
  --locker-deep: #243C30;/* AppBar. Papel sobre ele 10,47:1 */
  --chalk: #DCE5DE;      /* texto pequeno sobre o verde (datas, avisos). 7,55:1 */
  --red: #C8321E;        /* número circulado. Nunca sobre o verde */
  --rule: #D8CDB4;       /* pauta e divisórias nas folhas. Só decoração */
  --tape: #E9D9A6;       /* fita crepe: ação principal, selos, ponto de recado novo */
  --paper-dim: #EDE5D0;  /* papel pressionado (hover/aberto). Tinta 11,28:1 */
  --scrim: rgb(29 42 74 / .55); /* atrás das folhas. Chapado, sem blur */
  --danger: var(--red);  /* destrutiva: texto e borda, nunca fundo, sempre sobre papel */
  --ink-muted: #4A5468;  /* texto secundário sobre papel, 6,69:1 */

  /* tipo */
  --font-hand: "Reenie Beanie", cursive;          /* personagens. Nunca abaixo de 28px */
  --font-type: "Special Elite", ui-monospace, monospace; /* UI, rótulos, botões */
  --text-xs: 14px;  --text-sm: 16px;  --text-md: 20px;
  --hand-md: 32px;  --hand-lg: 44px;  --hand-xl: 64px;
  --leading-ruled: 1.375;

  /* espaço: base 4 */
  --space-1: 4px; --space-2: 8px; --space-3: 12px; --space-4: 16px;
  --space-6: 24px; --space-8: 32px; --space-12: 48px;

  /* forma */
  --radius: 2px;          /* papel, botões. Exceções: o topo das folhas, 12px; o switch, arredondado (quadrado não se lê como switch); o painel do desktop, cantos retos (ocupa a altura toda) */
  --radius-icon: 22.5%;   /* só o ícone do app */
  --tilt: -1.5deg;        /* bilhete torto; alterne ±, máximo 3deg */
  --shadow-note: 0 1px 0 rgb(0 0 0 / .15), 0 6px 14px -6px rgb(0 0 0 / .45); /* papel sobre o verde. A única sombra */
  --tap: 44px;
  --bar: 56px;            /* altura da AppBar (64px a partir de 1024px) */
}
```

Foco visível: `outline: 3px solid var(--tape)` sobre o verde; `var(--red)` dentro do papel.

## A tela

| Peça | Regra |
| --- | --- |
| Fundo | `--locker` no `body`. Sem papel pautado nem margem vermelha na página: a pauta vive dentro de cada bilhete |
| Topo logado | **Só** a AppBar e o primeiro bilhete. Sem título, subtítulo, contadores ou frase de introdução |
| Topo deslogado | Um bilhete de exemplo com o selo "Example, not real data", uma linha de copy em giz/papel e "Connect Hevy" em fita. Tudo na primeira tela de 390×844 |
| Bilhetes | Empilhados, mais novo primeiro, larguras e inclinações alternadas (100/95/96%, ±1,5deg). No desktop (≥ 1024px), três colunas tipo mural |
| Rodapé "Works with Hevy" e links de dados | Saem da página; vão para a SettingsSheet |

## Componentes

### AppBar
Fixa no topo, `--bar`, fundo `--locker-deep`. Esquerda: símbolo (The Talking Plate) 34px + wordmark em papel, link para `/`. Direita: botão de menu 44×44 (três traços de caneta em papel, `aria-haspopup="dialog"`), com um ponto `--tape` quando há recado novo (e `aria-label="Menu, 2 new notes"`).

### SettingsSheet (abre pelo menu)
Folha de papel que sobe de baixo (no desktop, painel de 420px à direita), `<dialog>` modal, scrim `--scrim`, fecha com Esc, scrim e "×"; o foco vai para o título e volta ao botão de menu. Título "YOUR LOCKER". Linhas de 56px separadas por `--rule`:
1. Notes left for you (contagem em fita) → página de recados.
2. "Let your gym text you", `role="switch"` (ligado: trilho `--locker`, bolinha papel). Texto do estado embaixo.
3. YOUR DATA: "Connected to Hevy as …", Privacy, e os dois destrutivos ("Erase my data", "Disconnect & delete everything"), cada um com confirmação.
4. "Works with Hevy" em texto.

Deslogado, o menu tem Connect Hevy, exemplo e Privacy.

### NoteCard (bilhete)
Papel, `--shadow-note`, desenho do personagem 64px à esquerda, NOME em Special Elite caixa alta, data em `--ink-muted`, texto em Reenie Beanie na pauta, número circulado em `--red`. Rodapé: **um** botão Share à direita. O bilhete não é mais link para `/entries/:id`.

### ShareButton
Ícone de **avião de papel** desenhado no traço do elenco (24px, traço 1,9, pontas arredondadas, `currentColor`) **sempre com o rótulo "Share"** sublinhado. 44px de altura, `aria-haspopup="dialog"`, `aria-expanded` quando a folha está aberta, fundo `--paper-dim` no hover/aberto. Sem rótulo, o ícone de share do sistema reconheceria melhor; por isso o rótulo não é opcional.

### ShareSheet
Folha como a SettingsSheet. Título "SEND THIS PAGE". Prévia do card 9:16 e o nome + data da página. Ações, nesta ordem:
1. **Share to Story** (fita, largura toda): `navigator.share` com o PNG 9:16; sem `canShare`, baixa o arquivo.
2. Download: dois botões contornados, "Story 9:16" e "Square 1:1".
3. "Add to my Hevy workout" (só em página com `workoutId`): adiciona o card quadrado como foto naquele treino. O toque é a aprovação explícita; depois, a folha mostra "Added to Hevy" com o recado do personagem.

`/entries/:id` fica só como alvo do link público compartilhado.

### Estados
Sempre The Locker num bilhete sobre o verde: carregando (noir, "Your gym is reading your logbook…", mais dois contornos tracejados em `--chalk` no lugar dos próximos bilhetes), vazio (forgotten, "0 workouts…" + "Log one workout in Hevy. We'll be watching." em papel), erro (ex, "I couldn't read your Hevy…" + "Try again" em fita).

## Botões

| Tipo | Como é | Contraste |
| --- | --- | --- |
| Principal ("Connect Hevy", "Share to Story", "Try again") | Fita: fundo `--tape`, texto `--ink`, levemente torta | 10,08:1; fita sobre `--locker` 6,92:1 |
| Secundária (downloads) | Contorno 1,5px `--ink` sobre papel | 12,46:1 |
| Silenciosa (Share no bilhete) | Ícone + texto sublinhado em `--ink`, sem borda | 12,46:1 |
| Destrutiva | Texto e borda 2px `--danger` sobre papel, nunca fundo, nunca no verde | 4,70:1 |

## O elenco na UI

| Elemento | Regra |
| --- | --- |
| Desenho do personagem | `characterSvg(id, role)` de `src/cast/art.ts`, sempre em `--ink` sobre `--paper`. Nunca direto no verde |
| Tamanho | 64px no bilhete, 48–52px nos recados, 160px ou mais no card |
| Papel (clingy, ex, noir…) | Só pelo acessório e pela voz. Nunca como etiqueta |
| The Locker | Fala nos estados vazio, carregando e erro. Não é mais o símbolo da marca |

## Anti-slop: checklist de cada PR de tela

- [ ] **Fundo verde, papel só nos bilhetes e nas folhas.** Nada de cartão de papel sobre página de papel.
- [ ] **Topo logado = AppBar + primeiro bilhete.** Nenhuma frase entre os dois.
- [ ] **Sem grade de cards ícone + título + texto.** Bilhetes com larguras e inclinações diferentes.
- [ ] **Sem gradiente, glass, blur, brilho ou neon.** A única sombra é `--shadow-note`; o scrim é chapado.
- [ ] **Sem emoji como ícone.** Ícones são traço de caneta (avião, menu, ×, seta, download) ou nada.
- [ ] **Uma ação por bilhete: Share** (avião + rótulo). Download e Hevy moram na ShareSheet.
- [ ] **Configurações só na SettingsSheet**, nunca no fim da página.
- [ ] **Texto de verdade**, na voz do elenco. Nada de lorem ou "Track smarter".
- [ ] **Principal em fita, destrutiva em `--danger`** (texto + borda, sobre papel).
- [ ] **Sem modo escuro.**
- [ ] **Alvo de toque ≥ 44px**, foco visível, folhas fecham com Esc e devolvem o foco.
- [ ] **Contraste AA**: nada de tinta ou vermelho sobre o verde; texto pequeno no verde em `--paper` ou `--chalk`.
- [ ] **Letra de mão só para personagem.**
- [ ] **Todo número citado é real.**
- [ ] **Sem azul de destaque e sem o logo da Hevy.** "Works with Hevy" só em texto.
- [ ] **Movimento**: bilhete "cai" no lugar e folha sobe, ≤ 200ms, respeitando `prefers-reduced-motion`.
