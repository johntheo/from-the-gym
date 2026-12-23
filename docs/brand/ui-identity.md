# Identidade para as telas (#36 Logbook, #37 cards)

Resumo: **caderno do armário.** Bilhetes de papel pautado sobre o verde do armário, letra de mão para os personagens, máquina de escrever para o resto, vermelho só para circular o número. Marca e cores: [README.md](README.md).

## Tokens

O app ainda não tem CSS nem Tailwind. Quando o #36 criar o `src/app/globals.css`, comece por isto:

```css
:root {
  color-scheme: light;   /* sempre papel claro; sem modo escuro */
  /* cor */
  --ink: #1D2A4A;        /* texto, traço do elenco */
  --paper: #F6F0E1;      /* bilhete, fundo de página */
  --locker: #2E4A3B;     /* fundo do Logbook e dos cards */
  --red: #C8321E;        /* número circulado, margem. Nunca texto sobre --locker */
  --rule: #D8CDB4;       /* pauta. Só decoração; não usar como fundo de botão */
  --tape: #E9D9A6;       /* fita crepe: ação principal ("Connect Hevy") e selos. Tinta sobre fita 10,08:1 */
  --danger: var(--red);  /* ação destrutiva: texto e borda, nunca fundo */
  --ink-muted: #4A5468;  /* texto secundário sobre papel, 6,69:1 */

  /* tipo */
  --font-hand: "Reenie Beanie", cursive;          /* personagens. Nunca abaixo de 28px */
  --font-type: "Special Elite", ui-monospace, monospace; /* UI, rótulos, botões */
  --text-xs: 14px;  --text-sm: 16px;  --text-md: 20px;
  --hand-md: 32px;  --hand-lg: 44px;  --hand-xl: 64px;
  --leading-ruled: 1.375; /* 32px de mão = 44px de pauta */

  /* espaço: base 4 */
  --space-1: 4px; --space-2: 8px; --space-3: 12px; --space-4: 16px;
  --space-6: 24px; --space-8: 32px; --space-12: 48px;

  /* forma */
  --radius: 2px;          /* papel tem canto quase reto. Um valor só */
  --radius-icon: 22.5%;   /* só o ícone do app */
  --tilt: -1.5deg;        /* bilhete torto; alterne ±, máximo 3deg */
  --shadow-note: 0 1px 0 rgb(0 0 0 / .15), 0 6px 14px -6px rgb(0 0 0 / .45); /* papel sobre o verde. A única sombra */
  --tap: 44px;
}
```

`--ink-muted` sobre papel: 6,69:1 (AA). Para os outros contrastes, veja a tabela no README.

## Sem modo escuro

O app é **sempre papel claro**, mesmo com o sistema em modo escuro. O caderno do armário é papel; não existe versão noturna.

- `color-scheme: light` no `:root`, para formulários, barras de rolagem e o fundo padrão do navegador ficarem claros.
- Nada de `@media (prefers-color-scheme: dark)`.
- O verde `--locker` já é o "escuro" do app: fundo do Logbook e dos cards. Não crie outro.

## Botões

| Tipo | Como é | Contraste |
| --- | --- | --- |
| Principal ("Connect Hevy", selo "Example, not real data") | Fita crepe: fundo `--tape`, texto `--ink` em Special Elite, levemente torta | Tinta sobre fita 10,08:1; fita sobre `--locker` 6,92:1 |
| Destrutiva ("Erase my data", "Disconnect & delete everything") | Fundo transparente sobre `--paper`, texto `--danger` e borda de 2px `--danger`, `--radius` | Vermelho sobre papel 4,70:1 (AA texto; ≥ 3:1 para a borda) |

- A fita nunca é `--rule`: a pauta é decoração e some sobre o papel.
- Sobre `--paper` a fita quase não tem borda (1,24:1); o texto em tinta é o que identifica o botão. Prefira a fita sobre `--locker`.
- **Destrutiva nunca usa fita nem fica sobre `--locker`** (vermelho sobre verde = 1,82:1). Coloque-a num bilhete de papel.
- Destrutiva pede um passo de confirmação antes de apagar.

## O elenco e os papéis na UI

| Elemento | Regra |
| --- | --- |
| Desenho do personagem | `characterSvg(id, role)` de `src/cast/art.ts`, sempre em `--ink` sobre `--paper`. Nunca sobre o verde (1,46:1) |
| Tamanho | 64 a 96 px no Logbook; 160 px ou mais no card. Abaixo de 48 px o rosto some |
| Nome do personagem | Special Elite, caixa alta, espaçado: "THE CRUNCH MACHINE" |
| Papel (clingy, ex, noir...) | Aparece **só pelo acessório e pela voz** do texto. Nunca como etiqueta ou badge ("Mood: noir") |
| Entrada | Reenie Beanie, `--hand-md` ou maior, na pauta. Um número por entrada, circulado em `--red` |
| The Locker | É a marca. Pode falar no estado vazio e nos erros |
| Personas de teste (Bench Bro, January Ghost, conta nova, conta vazia) | Fixtures, não aparecem na UI. Exceção: o diário de exemplo, com o selo "Example, not real data" |

## Anti-slop: checklist do #36 e do #37

Cada PR de tela responde sim a tudo. Um "não" bloqueia o merge.

- [ ] **Sem grade de cards ícone + título + texto.** Bilhetes têm tamanhos e inclinações diferentes, como papéis presos numa porta.
- [ ] **Sem gradiente decorativo, glassmorphism, blur de fundo, brilho ou neon.** A única sombra é `--shadow-note`.
- [ ] **Sem emoji como ícone.** Ícones são traço de caneta (rough.js) ou nada.
- [ ] **Sem hero centralizado.** Texto alinhado à esquerda, na margem do caderno. Centralizar só o botão "Connect Hevy" numa tela vazia.
- [ ] **Texto de verdade.** Nada de lorem, "Unlock your potential", "Track smarter". Use a voz do produto: "Log one workout. We'll be watching."
- [ ] **Ação principal em fita (`--tape`), ação destrutiva em `--danger`** (texto + borda, nunca fundo). Nenhum botão com fundo `--rule` ou `--red`.
- [ ] **Sem modo escuro**: `color-scheme: light`, nenhum `prefers-color-scheme: dark`.
- [ ] **Um raio só** (`--radius`). Botão, bilhete e caixa de recados usam o mesmo.
- [ ] **Alvo de toque com 44 px ou mais** (`--tap`), inclusive links do rodapé.
- [ ] **Contraste AA**: 4,5:1 texto normal, 3:1 texto de 24 px ou mais. Nada de tinta ou vermelho sobre o verde.
- [ ] **Letra de mão só para personagem.** Botões, rótulos e avisos legais em Special Elite.
- [ ] **Todo número citado é real** e vem de um fato. Nada de "+23%" decorativo.
- [ ] **Sem azul de destaque** (a Hevy é azul) e sem o logo da Hevy. "Works with Hevy" só em texto.
- [ ] **Movimento**: no máximo o bilhete "cair" no lugar (≤ 200 ms) e respeitando `prefers-reduced-motion`.
- [ ] **Estados**: vazio, 1 a 3 treinos, carregando e erro desenhados, cada um com texto de um personagem.
