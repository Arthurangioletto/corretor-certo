# Corretor Certo — design

Guia visual do app. Quem monta telas segue isto à risca. Veja tudo funcionando em `design/preview.html`
(gerado por `node design/gerar-preview.mjs`) e as capturas em `design/shots/`.

## Identidade

**Ideia:** um app de trabalho para quem vende imóvel na planta em São Paulo. Sóbrio e confiável como uma
construtora séria, com um toque quente de tijolo. Nada de "app de WhatsApp": o verde do WhatsApp só
aparece no botão que abre o WhatsApp.

| Nome | Claro | Escuro | Uso |
|---|---|---|---|
| **Petróleo** (principal) | `#0F5F6E` | `#5BBCCB` | botões principais, item ativo, links, foco |
| Petróleo forte | `#0A4853` | `#7FD0DC` | hover/pressionado |
| Petróleo suave | `#E2EFF0` | `#173840` | fundos de destaque, resumo do robô |
| **Terracota** (destaque) | `#D9622B` | `#F0875A` | pontos de alerta, "hoje", indicadores (nunca texto pequeno) |
| Terracota texto | `#A9461A` | `#F4A27D` | texto/contagem em terracota |
| **Areia** (fundo) | `#F4F1EB` | `#0E1518` | fundo da tela |
| Superfície | `#FFFFFF` | `#162024` | cartões, barra, campos |
| **Grafite** (texto) | `#17212B` | `#E9EFF0` | texto principal |
| Texto 2 / Texto 3 | `#47525D` / `#5A636E` | `#B7C4C8` / `#94A3A8` | secundário / apagado |
| Borda / Borda forte | `#E3DED4` / `#CBC3B5` | `#26353B` / `#36494F` | |
| Hero | `#0D4F5C → #0A3C46` | `#123E47 → #0F2F36` | bloco de resumo do Hoje |
| Verde WhatsApp | `#107F41` | `#107F41` | **só** `.btn-wa` |
| Sucesso / Alerta / Perigo / Info | `#1D7A4C` / `#8F5200` / `#B8322A` / `#245FB0` | `#5CCB8E` / `#F2B550` / `#F2837A` / `#84B1F2` | + fundos `-soft` |

**Etapas do funil** (cor sólida · fundo · texto, tema claro):

| Etapa | Sólida | Fundo | Texto |
|---|---|---|---|
| novo | `#2F6FD0` | `#E6EEFB` | `#1F4F9A` |
| qualificado | `#7A4FD0` | `#EFE8FB` | `#5B35A6` |
| visita | `#DB8A12` | `#FCF0DA` | `#8A4F00` |
| proposta | `#D9622B` | `#FBEAE0` | `#9C3F15` |
| vendido | `#1F8A55` | `#E1F2E8` | `#17693F` |
| perdido | `#C2413A` | `#FAE4E1` | `#9B2C25` |
| frio | `#5E86A0` | `#E6EEF3` | `#3D6178` |
| nao_contatar | `#6B6F76` | `#ECEBE8` | `#4A4E55` (chip riscado) |

Todas as combinações de texto passam **AA (≥ 4,5:1)** nos dois temas — confira com
`node design/contraste.mjs src/styles/tokens.css`. Se mudar uma cor, rode de novo.

**Fontes**
- **Sora** 600/700 — títulos, números grandes (hora da visita, contadores). Geométrica, "arquitetônica",
  números bonitos e largos: dá personalidade sem pesar.
- **Manrope** 400/600/700 — texto e interface. Muito legível em tela pequena, números claros (telefone, R$).
- Pilha de reserva já definida (`Segoe UI`, Roboto, system-ui…): sem internet o app continua bonito.

Tag exata para o `<head>` do `index.html` (antes dos CSS):

```html
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;600;700&family=Sora:wght@600;700&display=swap" rel="stylesheet">
```

Também no `<head>`:

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#F4F1EB" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0E1518" media="(prefers-color-scheme: dark)">
<link rel="icon" href="/icons/favicon-32.png" sizes="32x32">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
```

Ícones do manifest: `icons/icon-192.png` (192, any), `icons/icon-512.png` (512, any),
`icons/maskable-512.png` (512, `"purpose": "maskable"`), fonte vetorial `icons/icon.svg`.
`background_color` `#F4F1EB`, `theme_color` `#0F5F6E`. Regerar PNGs: `node design/gerar-icones.mjs`.

## Tema

- Claro é a base. Escuro automático pelo sistema.
- Toggle manual: `document.documentElement.dataset.theme = 'dark' | 'light'` (salve em `localStorage`;
  remova o atributo para "seguir o sistema"). Ao trocar, atualize `<meta name="theme-color">`.
- Use sempre as variáveis (`var(--c-...)`), nunca hex direto nas telas.

## Regras

1. **Alvo de toque ≥ 44 px** em tudo que se toca (botões já garantem; chips não são clicáveis — para filtro use `.tabs-item`).
2. **Máximo 5 itens** na barra inferior: **Hoje · Funil · Agenda · Clientes · Mais**. "Mais" (`.tab-mobile`) abre Reativação, Lançamentos e Conta. No desktop a barra vira lateral e mostra os itens extras (`.tab-desktop`) e Conta em `.tabbar-foot`.
3. **Textos curtos, PT-BR, verbo no botão**: "Enviar no WhatsApp", "Agendar", "Assumir conversa". Nada de "Clique aqui". Títulos de tela com 1–2 palavras.
4. **Um botão principal por área.** O verde (`.btn-wa`) só para abrir o WhatsApp.
5. **Terracota é tempero**: ponto de novidade, "hoje", cadência atual. Nunca em blocos grandes.
6. Números com `.num` (ou `<time>`): alinhamento tabular.
7. Ícones: `icon('nome')` de `src/lib/icons.js`; ícone decorativo já sai com `aria-hidden`. Botão só com ícone precisa de `aria-label`.
8. Sem imagens raster nas telas; estados vazios usam `.empty-art` + ícone.
9. Movimento curto (≤ 220 ms) e desligado com `prefers-reduced-motion`.

## Ícones (`src/lib/icons.js`)

```js
import { icon, marca } from './lib/icons.js';
`${icon('phone')}`                     // 20 px
`${icon('calendar', { size: 16 })}`
`${icon('bot', { label: 'Robô' })}`    // com nome acessível (role="img")
`${marca(32)}`                         // logo (casa + check)
```

Nomes: `home house hoje sun moon kanban funil calendar agenda calendar-check calendar-plus users clientes
user user-plus building lancamentos refresh rotate reativacao message-circle whatsapp send phone search
plus check check-circle x close chevron-right chevron-left chevron-down arrow-left back clock map-pin bot
robo hand assumir pause play filter sliders upload download trash settings conta log-out bell sparkles
star alert-triangle alerta info shield-check link external-link copy file-text edit more flame snowflake
handshake ban trophy target`. Para incluir outro: importe do `lucide` e adicione no mapa `ICONS`.
(`whatsapp` é o balão genérico de conversa, não o logotipo da marca.)

---

## Componentes (classes estáveis)

Arquivos: `tokens.css` → `base.css` → `components.css`, nessa ordem.

### App shell

```html
<a class="skip-link" href="#conteudo">Pular para o conteúdo</a>
<div class="app">
  <nav class="tabbar" aria-label="Principal">
    <a class="tabbar-brand marca" href="#/hoje">${marca(32)}<span>Corretor Certo</span></a> <!-- só desktop -->
    <a class="tab" href="#/hoje" aria-current="page">${icon('hoje',{size:22})}<span>Hoje</span></a>
    <a class="tab" href="#/funil">${icon('funil',{size:22})}<span>Funil</span></a>
    <a class="tab" href="#/agenda">${icon('agenda',{size:22})}<span>Agenda</span><i class="tab-dot"></i></a>
    <a class="tab" href="#/clientes">${icon('clientes',{size:22})}<span>Clientes</span></a>
    <a class="tab tab-mobile" href="#/mais">${icon('more',{size:22})}<span>Mais</span></a>
    <a class="tab tab-desktop" href="#/reativacao">${icon('reativacao',{size:22})}<span>Reativação</span></a>
    <a class="tab tab-desktop" href="#/lancamentos">${icon('lancamentos',{size:22})}<span>Lançamentos</span></a>
    <div class="tabbar-foot"><a class="tab" href="#/conta">${icon('conta',{size:22})}<span>Conta</span></a></div>
  </nav>
  <header class="appbar">
    <!-- opcional: <button class="btn-icon" aria-label="Voltar">${icon('back')}</button> -->
    <div class="appbar-titles">
      <h1 class="appbar-title">Hoje</h1>
      <p class="appbar-sub">Terça, 15 de dezembro</p>
    </div>
    <div class="appbar-actions">
      <button class="btn-icon" aria-label="Buscar">${icon('search')}</button>
    </div>
  </header>
  <main class="main" id="conteudo"> … </main>
</div>
```
- Item ativo: `aria-current="page"`. Ponto de novidade: `<i class="tab-dot"></i>`.
- `.appbar.is-scrolled` (adicione via JS quando `scrollY > 4`) mostra fundo e borda.
- `.main` já tem espaço para a barra inferior e a safe-area. No desktop (≥ 900 px) a barra vira lateral e o conteúdo fica centralizado (máx. 1100 px).

### Layout e utilitários
`.stack` (coluna, gap 12) · `.stack-sm` (8) · `.stack-lg` (24) · `.row` · `.row-between` · `.wrap` · `.grow` · `.muted` · `.text-sm` · `.text-xs` · `.ellipsis` · `.num` · `.divider` · `.sr-only`

```html
<section class="section">
  <div class="section-head">
    <h2 class="section-title">Falar hoje <span class="badge badge-accent">5</span></h2>
    <a class="section-link" href="#/clientes">Ver todos</a>
  </div>
  <div class="card-grid"> …cartões… </div>  <!-- 1 coluna no celular, grade no desktop -->
</section>
```

### Botões
`.btn` (neutro) + `.btn-primary` | `.btn-wa` | `.btn-soft` | `.btn-ghost` | `.btn-danger`; tamanhos `.btn-sm` `.btn-lg`; `.btn-block`; `.btn-group` (divide a largura). Todos com altura mínima 44 px.

```html
<button class="btn btn-primary">${icon('plus',{size:18})}Novo cliente</button>
<a class="btn btn-wa btn-lg btn-block" href="https://wa.me/55119…?text=…" target="_blank" rel="noopener">${icon('whatsapp')}Enviar no WhatsApp</a>
<button class="btn btn-ghost btn-sm">Ver mais</button>
<div class="btn-group"><button class="btn">Cancelar</button><button class="btn btn-primary">Salvar</button></div>
```
Botão de ícone (44×44, redondo): `.btn-icon` + opcional `.btn-outline` | `.btn-soft` | `.btn-primary` | `.btn-wa` | `.is-on`.
```html
<button class="btn-icon" aria-label="Editar">${icon('edit')}</button>
<a class="btn-icon btn-wa" href="…" aria-label="Enviar no WhatsApp">${icon('whatsapp')}</a>
```

### Chips e badges
```html
<span class="chip" data-etapa="visita">Visita</span>          <!-- novo|qualificado|visita|proposta|vendido|perdido|frio|nao_contatar -->
<span class="chip chip-sucesso">${icon('check',{size:14})}Autorizou</span>  <!-- chip-sucesso|chip-alerta|chip-perigo|chip-info|chip-outline -->
<div class="chips">…vários chips…</div>
<span class="badge">12</span> <span class="badge badge-accent">3</span>
```
Qualquer elemento com `data-etapa` ganha as variáveis `--e` (sólida), `--e-bg`, `--e-fg` — use no seu CSS se precisar.

### Cartões
```html
<div class="card">
  <div class="card-head"><h3 class="card-title">Título</h3><span class="chip">…</span></div>
  <p class="card-sub">Texto de apoio</p>
  <div class="card-foot"><button class="btn btn-sm">Ação</button></div>
</div>
```
`a.card` / `.card-link` = cartão clicável (sombra no hover).

**Cartão de cliente**
```html
<a class="card card-cliente" href="#/clientes/123">
  <span class="avatar" data-cor="3">RN</span>
  <div class="grow">
    <div class="cliente-nome">Rafael Nogueira</div>
    <div class="cliente-meta"><span class="chip" data-etapa="visita">Visita</span><span>Toque 3 de 7</span><span>Vila Mariana</span></div>
  </div>
  <span class="btn-icon btn-wa" aria-label="Enviar no WhatsApp">${icon('whatsapp')}</span> <!-- ou ${icon('chevron-right',{size:18})} -->
</a>
```
`.cliente-meta` fica numa linha só (o último item corta com "…"); separadores "·" são automáticos.
Avatar: `data-cor` 1–6 (ex.: soma dos códigos das letras % 6 + 1) para variar as cores.
Se o botão do WhatsApp for um link próprio, não aninhe `<a>` dentro de `<a>`: use `<div class="card card-cliente">` e torne o nome o link.

**Cartão de visita (hora grande)**
```html
<article class="card card-visita">
  <div class="visita-quando"><time class="visita-hora">10:30</time><span class="visita-dia">Hoje</span></div>
  <div class="visita-info">
    <div class="row-between"><strong class="ellipsis">Mariana Souza</strong><span class="chip chip-sucesso">Confirmada</span></div>
    <div class="card-sub">Vista Ibirapuera · 2 dorms</div>
    <div class="visita-local">${icon('map-pin',{size:14})}<span class="ellipsis">Av. República do Líbano, 1200</span></div>
  </div>
  <div class="card-foot">
    <a class="btn btn-wa btn-sm" href="…">${icon('whatsapp',{size:18})}Lembrete</a>
    <a class="btn btn-sm" href="…">${icon('map-pin',{size:18})}Rota</a>
  </div>
</article>
```
Status: marcada `chip-info` · confirmada `chip-sucesso` · realizada `chip` · cancelada `chip-outline` · faltou `chip-perigo`.

### Listas
```html
<div class="list">
  <a class="list-item" href="#/lancamentos/9">
    <span class="list-lead">${icon('lancamentos')}</span>   <!-- ou um .avatar -->
    <div class="list-body"><p class="list-title">Vista Ibirapuera</p><p class="list-sub">Moema · a partir de R$ 690 mil</p></div>
    <span class="list-trail">Dez/27 ${icon('chevron-right',{size:18})}</span>
  </a>
  <label class="list-item check"><span class="grow">Robô responde por mim</span><input class="switch" type="checkbox" checked></label>
</div>
```

### Ficha do cliente
```html
<div class="ficha-head">
  <span class="avatar avatar-lg" data-cor="3">RN</span>
  <div class="grow"><h2 class="ficha-nome">Rafael Nogueira</h2>
    <div class="cliente-meta"><span class="chip" data-etapa="visita">Visita</span><span class="num">(11) 98765-4321</span></div></div>
</div>
<div class="ficha-acoes">
  <a class="btn btn-wa btn-lg" href="…">${icon('whatsapp')}Enviar no WhatsApp</a>  <!-- ocupa a linha toda no celular -->
  <a class="btn" href="tel:+55…">${icon('phone',{size:18})}Ligar</a>
  <button class="btn">${icon('calendar-plus',{size:18})}Agendar</button>
</div>
<div class="card"><dl class="kv">
  <div><dt>Objetivo</dt><dd>Morar</dd></div>
  <div><dt>Região</dt><dd>Vila Mariana</dd></div>
  <div class="kv-full"><dt>Observações</dt><dd>…</dd></div>
</dl></div>
```
Cadência de 7 toques:
```html
<div class="cadencia" aria-label="Toque 3 de 7"><span data-feito></span><span data-feito></span><span data-hoje></span><span></span><span></span><span></span><span></span></div>
```

### Campos
```html
<div class="field">
  <label class="field-label" for="nome">Nome</label>
  <input id="nome" class="input" autocomplete="name">
  <p class="field-hint">Como aparece nas mensagens.</p>
</div>
<div class="field" data-invalido>   <!-- erro -->
  <label class="field-label" for="tel">WhatsApp</label>
  <input id="tel" class="input" inputmode="tel" aria-invalid="true" aria-describedby="tel-erro">
  <p class="field-error" id="tel-erro">Número incompleto</p>
</div>
<select class="select">…</select>
<textarea class="textarea"></textarea>
<div class="search">${icon('search',{size:18})}<input class="input" type="search" placeholder="Buscar cliente ou telefone" aria-label="Buscar"></div>
<label class="check"><input type="checkbox"> Cliente autorizou contato (LGPD)</label>
<label class="check"><input class="switch" type="checkbox" role="switch"> Robô ativo</label>
```
Campos usam fonte 16 px (evita zoom no iPhone).

### Controle segmentado (2–4 opções)
```html
<div class="segmented" role="group" aria-label="Período">
  <button aria-pressed="true">Dia</button><button aria-pressed="false">Semana</button><button aria-pressed="false">Mês</button>
</div>
```

### Abas / filtros roláveis
```html
<div class="tabs" role="tablist">
  <button class="tabs-item" role="tab" aria-selected="true">Todos <span class="badge">24</span></button>
  <button class="tabs-item" role="tab" aria-selected="false" data-etapa="novo">Novos</button>
</div>
```
Rola de lado e encosta nas bordas da tela no celular. `data-etapa` mostra a bolinha da cor.

### Funil (kanban)
```html
<div class="kanban">
  <section class="kanban-col" data-etapa="novo">
    <header class="kanban-head"><h3 class="kanban-title">Novo</h3><span class="kanban-count">3</span></header>
    <div class="kanban-list">
      <a class="kanban-card" href="#/clientes/1">
        <div class="cliente-nome">Juliana Prado</div>
        <div class="cliente-meta"><span>Robô · agora</span></div>
      </a>
    </div>
  </section>
  <section class="kanban-col" data-etapa="vendido">
    <header class="kanban-head"><h3 class="kanban-title">Vendido</h3><span class="kanban-count">0</span></header>
    <div class="kanban-list"><p class="kanban-empty">Nenhuma venda ainda</p></div>
  </section>
</div>
```
Celular: uma coluna por vez (84% da largura) com scroll-snap. Desktop: colunas de 272 px.

### Linha do tempo (histórico)
```html
<ol class="timeline">
  <li class="timeline-item" data-tipo="robo">   <!-- robo | whatsapp | visita | etapa | (nada = nota) -->
    <span class="timeline-dot">${icon('bot')}</span>
    <div class="timeline-body">
      <p class="timeline-title">Robô qualificou o lead</p>
      <p class="timeline-text">Faixa, quartos e FGTS registrados.</p>
      <p class="timeline-time"><time datetime="2026-12-15T13:40">hoje, 13:40</time></p>
    </div>
  </li>
</ol>
```

### Resumo do robô
```html
<div class="robo-resumo">
  <div class="robo-head">
    <span class="robo-icon">${icon('bot',{size:18})}</span>
    <p class="robo-titulo">Resumo do robô<small>Atualizado há 12 min</small></p>
    <span class="robo-status" data-ativo="true">Ativo</span>   <!-- data-ativo="false" → "Pausado" -->
  </div>
  <p class="robo-texto">Quer 2 dormitórios perto do metrô, até R$ 600 mil…</p>
  <div class="robo-fatos"><span class="chip">Até R$ 600 mil</span><span class="chip">FGTS</span></div>
  <div class="robo-acoes"><button class="btn btn-primary">${icon('hand',{size:18})}Assumir conversa</button></div>
</div>
```

### Avisos (LGPD, consentimento)
```html
<div class="notice notice-alerta">   <!-- notice-info | notice-alerta | notice-perigo | notice-sucesso -->
  ${icon('shield-check')}
  <div class="notice-body">
    <p class="notice-title">4 clientes sem autorização</p>
    <p class="notice-text">Peça permissão antes de mandar ofertas.</p>
    <div class="notice-actions"><button class="btn btn-sm">Pedir autorização</button></div>
  </div>
</div>
```
Use `role="alert"` só para erro que acabou de acontecer.

### Bottom sheet / modal
```html
<dialog class="sheet" id="agendar" aria-labelledby="agendar-t">
  <div class="sheet-handle"></div>
  <div class="sheet-head"><h2 class="sheet-title" id="agendar-t">Agendar visita</h2>
    <button class="btn-icon" aria-label="Fechar" data-fechar>${icon('x')}</button></div>
  <div class="sheet-body"> …campos… </div>
  <div class="sheet-foot"><button class="btn" data-fechar>Cancelar</button><button class="btn btn-primary">Salvar</button></div>
</dialog>
```
Abrir com `dialog.showModal()`; fechar com `dialog.close()`. Fecha no Esc nativamente; para fechar tocando fora:
`dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); })`.
Celular: sobe de baixo. Desktop: modal centralizado.

### Toast
```html
<div class="toast-wrap" aria-live="polite">
  <div class="toast toast-sucesso" role="status">Cliente salvo <button class="btn btn-ghost">Desfazer</button></div>
</div>
```
Variantes: `toast-sucesso` | `toast-erro` | `toast-alerta` (ou sem variante). Sumir após ~3,5 s. Um `.toast-wrap` fixo no `<body>`.

### Carregando (skeleton)
```html
<div class="card row" aria-busy="true" aria-label="Carregando">
  <span class="skeleton skeleton-avatar"></span>
  <div class="grow"><div class="skeleton skeleton-text skeleton-title"></div><div class="skeleton skeleton-text" style="width:80%"></div></div>
</div>
```

### Estado vazio
```html
<div class="empty">
  <span class="empty-art">${icon('agenda',{size:34})}</span>
  <p class="empty-title">Nenhuma visita marcada</p>
  <p class="empty-text">Quando você ou o robô marcar uma visita, ela aparece aqui.</p>
  <button class="btn btn-primary">${icon('calendar-plus',{size:18})}Agendar visita</button>
</div>
```

### Resumo do dia (topo do Hoje)
```html
<section class="hero" aria-label="Resumo do dia">
  <div>
    <p class="hero-greet">Boa tarde, Arthur</p>
    <p class="hero-sub">3 visitas e 5 retornos para hoje.</p>
  </div>
  <div class="hero-stats">
    <a class="stat" href="#/agenda"><span class="stat-num">3</span><span class="stat-label">Visitas hoje</span></a>
    <a class="stat" href="#/clientes?f=hoje"><span class="stat-num">5</span><span class="stat-label">Retornos</span></a>
    <a class="stat" href="#/funil"><span class="stat-num is-accent">2</span><span class="stat-label">Leads novos</span></a>
  </div>
</section>
```
O desenho de guindaste/prédios do fundo é CSS (sem imagem extra). `.stat` também funciona fora do hero (fundo neutro).
`.is-accent` põe o ponto terracota ("tem novidade").

### Progresso
```html
<div class="progress" role="progressbar" aria-valuenow="66" aria-valuemin="0" aria-valuemax="100"><span style="--valor:66%"></span></div>
<div class="progress progress-accent"><span style="--valor:35%"></span></div>
```

### Avatar
`.avatar` (40) · `.avatar-sm` (32) · `.avatar-lg` (64) · `data-cor="1..6"`. Conteúdo: até 2 iniciais.

### FAB (opcional)
```html
<a class="fab" href="#/clientes/novo" aria-label="Novo cliente">${icon('user-plus',{size:22})}</a>
<!-- estendido: <a class="fab" href="…">${icon('plus')}Novo cliente</a> -->
```
Fica acima da barra inferior. Use no máximo um por tela, e só onde "criar" é a ação principal (Clientes, Funil).

### Marca
```html
<a class="marca" href="#/hoje">${marca(32)}<span>Corretor Certo</span></a>
```

## Arquivos de apoio
- `design/preview.html` — guia visual estático (gerado por `design/gerar-preview.mjs`; `?tema=dark` força o escuro, `?sheet=1` abre o sheet).
- `design/screenshots.cjs` — capturas em 390×844 e 1440×900, claro e escuro → `design/shots/`.
- `design/contraste.mjs` — checagem AA dos tokens.
- `design/gerar-icones.mjs` — PNGs do PWA a partir de `public/icons/icon.svg` (usa `sharp`, devDependency).
