// Gera design/preview.html (estático, SVGs embutidos). Rodar: node design/gerar-preview.mjs
import { writeFileSync } from 'node:fs';
import { icon, marca } from '../src/lib/icons.js';

const i = (n, o) => icon(n, o);
const etapas = [
  ['novo', 'Novo'], ['qualificado', 'Qualificado'], ['visita', 'Visita'], ['proposta', 'Proposta'],
  ['vendido', 'Vendido'], ['perdido', 'Perdido'], ['frio', 'Frio'], ['nao_contatar', 'Não contatar'],
];

const cliente = (nome, ini, cor, etapa, rotulo, extra, wa = true) => `
<a class="card card-cliente card-link" href="#">
  <span class="avatar" data-cor="${cor}">${ini}</span>
  <div class="grow">
    <div class="cliente-nome">${nome}</div>
    <div class="cliente-meta"><span class="chip" data-etapa="${etapa}">${rotulo}</span>${extra}</div>
  </div>
  ${wa ? `<span class="btn-icon btn-wa" aria-label="Enviar no WhatsApp">${i('whatsapp')}</span>` : i('chevron-right', { size: 18 })}
</a>`;

const visita = (hora, dia, nome, empreend, local, status) => `
<article class="card card-visita">
  <div class="visita-quando"><time class="visita-hora">${hora}</time><span class="visita-dia">${dia}</span></div>
  <div class="visita-info">
    <div class="row-between"><strong class="ellipsis">${nome}</strong>${status}</div>
    <div class="card-sub">${empreend}</div>
    <div class="visita-local">${i('map-pin', { size: 14 })}<span class="ellipsis">${local}</span></div>
  </div>
  <div class="card-foot">
    <button class="btn btn-wa btn-sm">${i('whatsapp', { size: 18 })}Lembrete</button>
    <button class="btn btn-sm">${i('map-pin', { size: 18 })}Rota</button>
  </div>
</article>`;

const kcard = (nome, meta, extra = '') => `
<a class="kanban-card" href="#"><div class="cliente-nome">${nome}</div><div class="cliente-meta"><span>${meta}</span>${extra}</div></a>`;

const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Corretor Certo — guia visual</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;600;700&family=Sora:wght@600;700&display=swap" rel="stylesheet">
<link rel="icon" href="../public/icons/favicon-32.png">
<link rel="stylesheet" href="../src/styles/tokens.css">
<link rel="stylesheet" href="../src/styles/base.css">
<link rel="stylesheet" href="../src/styles/components.css">
<script>
  const t = new URLSearchParams(location.search).get('tema');
  if (t) document.documentElement.dataset.theme = t;
</script>
<style>
  .pv-h { font-size: var(--fs-xs); text-transform: uppercase; letter-spacing: .08em; color: var(--c-text-3); font-family: var(--font-body); font-weight: 700; padding-top: var(--sp-6); border-top: 1px dashed var(--c-border-strong); }
  .pv-swatches { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 8px; }
  .pv-sw { border-radius: var(--r-sm); overflow: hidden; border: 1px solid var(--c-border); font-size: 11px; background: var(--c-surface); }
  .pv-sw i { display: block; height: 40px; }
  .pv-sw span { display: block; padding: 4px 8px; }
  .pv-2col { display: grid; gap: var(--sp-5); }
  @media (min-width: 900px) { .pv-2col { grid-template-columns: 1fr 1fr; align-items: start; } }
</style>
</head>
<body>
<a class="skip-link" href="#conteudo">Pular para o conteúdo</a>
<div class="app">
  <nav class="tabbar" aria-label="Principal">
    <a class="tabbar-brand marca" href="#">${marca(32)}<span>Corretor Certo</span></a>
    <a class="tab" href="#" aria-current="page">${i('hoje', { size: 22 })}<span>Hoje</span></a>
    <a class="tab" href="#funil">${i('funil', { size: 22 })}<span>Funil</span></a>
    <a class="tab" href="#">${i('agenda', { size: 22 })}<span>Agenda</span><i class="tab-dot"></i></a>
    <a class="tab" href="#ficha">${i('clientes', { size: 22 })}<span>Clientes</span></a>
    <a class="tab tab-mobile" href="#">${i('more', { size: 22 })}<span>Mais</span></a>
    <a class="tab tab-desktop" href="#">${i('reativacao', { size: 22 })}<span>Reativação</span></a>
    <a class="tab tab-desktop" href="#">${i('lancamentos', { size: 22 })}<span>Lançamentos</span></a>
    <div class="tabbar-foot">
      <a class="tab" href="#">${i('conta', { size: 22 })}<span>Conta</span></a>
    </div>
  </nav>

  <header class="appbar">
    <div class="appbar-titles">
      <h1 class="appbar-title">Hoje</h1>
      <p class="appbar-sub">Terça, 15 de dezembro</p>
    </div>
    <div class="appbar-actions">
      <button class="btn-icon" aria-label="Buscar">${i('search')}</button>
      <button class="btn-icon" aria-label="Alternar tema" onclick="const r=document.documentElement;r.dataset.theme=r.dataset.theme==='dark'?'light':'dark'">${i('moon')}</button>
      <button class="btn-icon" aria-label="Avisos">${i('bell')}</button>
    </div>
  </header>

  <main class="main" id="conteudo">
    <section class="hero" aria-label="Resumo do dia">
      <div>
        <p class="hero-greet">Boa tarde, Arthur</p>
        <p class="hero-sub">3 visitas e 5 retornos para hoje. Bora vender!</p>
      </div>
      <div class="hero-stats">
        <a class="stat" href="#"><span class="stat-num">3</span><span class="stat-label">Visitas hoje</span></a>
        <a class="stat" href="#"><span class="stat-num">5</span><span class="stat-label">Retornos</span></a>
        <a class="stat" href="#"><span class="stat-num is-accent">2</span><span class="stat-label">Leads novos</span></a>
      </div>
    </section>

    <div class="notice notice-alerta">
      ${i('shield-check')}
      <div class="notice-body">
        <p class="notice-title">4 clientes sem autorização</p>
        <p class="notice-text">Peça permissão antes de mandar ofertas. Protege você e segue a LGPD.</p>
        <div class="notice-actions"><button class="btn btn-sm">Pedir autorização</button></div>
      </div>
    </div>

    <section class="section">
      <div class="section-head"><h2 class="section-title">Próximas visitas</h2><a class="section-link" href="#">Ver agenda</a></div>
      <div class="card-grid">
        ${visita('10:30', 'Hoje', 'Mariana Souza', 'Vista Ibirapuera · 2 dorms', 'Av. República do Líbano, 1200 · Moema', '<span class="chip chip-sucesso">Confirmada</span>')}
        ${visita('15:00', 'Hoje', 'Carlos Lima', 'Reserva Pinheiros · studio', 'R. dos Pinheiros, 870 · Pinheiros', '<span class="chip chip-alerta">A confirmar</span>')}
      </div>
    </section>

    <section class="section">
      <div class="section-head"><h2 class="section-title">Falar hoje <span class="badge badge-accent">5</span></h2><a class="section-link" href="#">Ver todos</a></div>
      <div class="card-grid">
        ${cliente('Juliana Prado', 'JP', 1, 'novo', 'Novo', '<span>Chegou pelo robô</span><span>agora</span>')}
        ${cliente('Rafael Nogueira', 'RN', 3, 'visita', 'Visita', '<span>Toque 3 de 7</span><span>Vila Mariana</span>')}
        ${cliente('Fernanda Alves', 'FA', 2, 'qualificado', 'Qualificado', '<span>Até R$ 650 mil</span><span>FGTS</span>')}
        ${cliente('Bruno Tavares', 'BT', 4, 'proposta', 'Proposta', '<span>Aguardando banco</span>')}
      </div>
    </section>

    <h2 class="pv-h" id="funil">Funil</h2>
    <div class="tabs" role="tablist">
      <button class="tabs-item" role="tab" aria-selected="true">Todos <span class="badge">24</span></button>
      <button class="tabs-item" role="tab" data-etapa="novo">Novos</button>
      <button class="tabs-item" role="tab" data-etapa="visita">Com visita</button>
      <button class="tabs-item" role="tab" data-etapa="proposta">Proposta</button>
      <button class="tabs-item" role="tab">${i('filter', { size: 16 })}Filtros</button>
    </div>
    <div class="kanban">
      <section class="kanban-col" data-etapa="novo">
        <header class="kanban-head"><h3 class="kanban-title">Novo</h3><span class="kanban-count">3</span></header>
        <div class="kanban-list">${kcard('Juliana Prado', 'Robô · agora', '<span class="chip chip-info">' + i('bot', { size: 14 }) + 'Robô</span>')}${kcard('Paulo Henrique', 'Indicação · 2 dias')}${kcard('Larissa Melo', 'Instagram · 3 dias')}</div>
      </section>
      <section class="kanban-col" data-etapa="qualificado">
        <header class="kanban-head"><h3 class="kanban-title">Qualificado</h3><span class="kanban-count">2</span></header>
        <div class="kanban-list">${kcard('Fernanda Alves', 'R$ 650 mil · 2 dorms')}${kcard('Diego Rocha', 'R$ 480 mil · studio')}</div>
      </section>
      <section class="kanban-col" data-etapa="visita">
        <header class="kanban-head"><h3 class="kanban-title">Visita</h3><span class="kanban-count">2</span></header>
        <div class="kanban-list">${kcard('Rafael Nogueira', 'Qui, 10:00')}${kcard('Mariana Souza', 'Hoje, 10:30')}</div>
      </section>
      <section class="kanban-col" data-etapa="proposta">
        <header class="kanban-head"><h3 class="kanban-title">Proposta</h3><span class="kanban-count">1</span></header>
        <div class="kanban-list">${kcard('Bruno Tavares', 'Vista Ibirapuera · 71 m²')}</div>
      </section>
      <section class="kanban-col" data-etapa="vendido">
        <header class="kanban-head"><h3 class="kanban-title">Vendido</h3><span class="kanban-count">0</span></header>
        <div class="kanban-list"><p class="kanban-empty">Nenhuma venda ainda neste mês</p></div>
      </section>
    </div>

    <h2 class="pv-h" id="ficha">Ficha do cliente</h2>
    <div class="pv-2col">
      <div class="stack-lg">
        <div class="ficha-head">
          <span class="avatar avatar-lg" data-cor="3">RN</span>
          <div class="grow">
            <h2 class="ficha-nome">Rafael Nogueira</h2>
            <div class="cliente-meta"><span class="chip" data-etapa="visita">Visita</span><span class="num">(11) 98765-4321</span></div>
          </div>
        </div>
        <div class="ficha-acoes">
          <a class="btn btn-wa btn-lg" href="#">${i('whatsapp')}Enviar no WhatsApp</a>
          <a class="btn" href="#">${i('phone', { size: 18 })}Ligar</a>
          <button class="btn">${i('calendar-plus', { size: 18 })}Agendar</button>
        </div>
        <div class="card stack-sm">
          <div class="row-between"><span class="text-sm" style="font-weight:700">Cadência de contato</span><span class="text-xs muted">Toque 3 de 7</span></div>
          <div class="cadencia" aria-label="Toque 3 de 7"><span data-feito></span><span data-feito></span><span data-hoje></span><span></span><span></span><span></span><span></span></div>
          <p class="text-xs muted">Próximo toque: hoje · depois em 2 dias</p>
        </div>
        <div class="robo-resumo">
          <div class="robo-head">
            <span class="robo-icon">${i('bot', { size: 18 })}</span>
            <p class="robo-titulo">Resumo do robô<small>Atualizado há 12 min</small></p>
            <span class="robo-status" data-ativo="true">Ativo</span>
          </div>
          <p class="robo-texto">Quer 2 dormitórios perto do metrô, até R$ 600 mil, vai usar FGTS. Prefere entrega em 2027. Pediu para visitar o decorado na quinta de manhã.</p>
          <div class="robo-fatos"><span class="chip">Até R$ 600 mil</span><span class="chip">2 dorms</span><span class="chip">FGTS</span><span class="chip">Vila Mariana</span></div>
          <div class="robo-acoes"><button class="btn btn-primary">${i('hand', { size: 18 })}Assumir conversa</button></div>
        </div>
        <div class="card">
          <dl class="kv">
            <div><dt>Objetivo</dt><dd>Morar</dd></div>
            <div><dt>Região</dt><dd>Vila Mariana</dd></div>
            <div><dt>Faixa</dt><dd class="num">R$ 550–600 mil</dd></div>
            <div><dt>Origem</dt><dd>Robô WhatsApp</dd></div>
          </dl>
        </div>
      </div>
      <section class="section">
        <h3 class="section-title">Histórico</h3>
        <div class="card">
          <ol class="timeline">
            <li class="timeline-item" data-tipo="visita"><span class="timeline-dot">${i('calendar-check')}</span><div class="timeline-body"><p class="timeline-title">Visita marcada</p><p class="timeline-text">Qui, 18/12 às 10:00 · Vista Ibirapuera</p><p class="timeline-time">há 12 min</p></div></li>
            <li class="timeline-item" data-tipo="robo"><span class="timeline-dot">${i('bot')}</span><div class="timeline-body"><p class="timeline-title">Robô qualificou o lead</p><p class="timeline-text">Faixa, quartos e FGTS registrados.</p><p class="timeline-time">hoje, 13:40</p></div></li>
            <li class="timeline-item" data-tipo="etapa"><span class="timeline-dot">${i('funil')}</span><div class="timeline-body"><p class="timeline-title">Etapa: Qualificado → Visita</p><p class="timeline-time">hoje, 13:41</p></div></li>
            <li class="timeline-item" data-tipo="whatsapp"><span class="timeline-dot">${i('whatsapp')}</span><div class="timeline-body"><p class="timeline-title">Você enviou mensagem</p><p class="timeline-text">“Oi Rafael, separei 2 opções perto do metrô…”</p><p class="timeline-time">ontem, 18:05</p></div></li>
            <li class="timeline-item"><span class="timeline-dot">${i('edit')}</span><div class="timeline-body"><p class="timeline-title">Nota</p><p class="timeline-text">Esposa decide junto, levar planta impressa.</p><p class="timeline-time">12/12</p></div></li>
          </ol>
        </div>
      </section>
    </div>

    <h2 class="pv-h">Componentes</h2>
    <div class="pv-2col">
      <section class="stack">
        <h3>Botões</h3>
        <div class="btn-group"><button class="btn btn-primary">${i('plus', { size: 18 })}Novo cliente</button><button class="btn">Cancelar</button></div>
        <button class="btn btn-wa btn-block btn-lg">${i('whatsapp')}Enviar no WhatsApp</button>
        <div class="row wrap"><button class="btn btn-soft btn-sm">${i('upload', { size: 16 })}Importar</button><button class="btn btn-ghost btn-sm">Ver mais</button><button class="btn btn-danger btn-sm">${i('trash', { size: 16 })}Excluir</button><button class="btn btn-sm" disabled>Desativado</button></div>
        <div class="row"><button class="btn-icon" aria-label="Editar">${i('edit')}</button><button class="btn-icon btn-outline" aria-label="Ligar">${i('phone')}</button><button class="btn-icon btn-soft" aria-label="Filtrar">${i('filter')}</button><button class="btn-icon btn-primary" aria-label="Adicionar">${i('plus')}</button><button class="btn-icon btn-wa" aria-label="WhatsApp">${i('whatsapp')}</button></div>
        <h3>Etapas</h3>
        <div class="chips">${etapas.map(([k, r]) => `<span class="chip" data-etapa="${k}">${r}</span>`).join('')}</div>
        <div class="chips"><span class="chip chip-sucesso">${i('check', { size: 14 })}Autorizou</span><span class="chip chip-alerta">Sem consentimento</span><span class="chip chip-perigo">Faltou</span><span class="chip chip-info">${i('bot', { size: 14 })}Robô</span><span class="chip chip-outline">Studio</span><span class="badge">12</span><span class="badge badge-accent">3</span></div>
        <h3>Segmentado</h3>
        <div class="segmented" role="group"><button aria-pressed="true">Dia</button><button aria-pressed="false">Semana</button><button aria-pressed="false">Mês</button></div>
        <h3>Avatares e progresso</h3>
        <div class="row"><span class="avatar avatar-sm">AA</span><span class="avatar" data-cor="1">JP</span><span class="avatar" data-cor="2">FA</span><span class="avatar" data-cor="5">MS</span><span class="avatar" data-cor="6">CL</span><span class="avatar avatar-lg" data-cor="4">BT</span></div>
        <div class="stack-sm"><div class="row-between text-sm"><span>Meta do mês</span><strong class="num">2 de 3 vendas</strong></div><div class="progress"><span style="--valor:66%"></span></div><div class="progress progress-accent"><span style="--valor:35%"></span></div></div>
        <h3>Lista</h3>
        <div class="list">
          <a class="list-item" href="#"><span class="list-lead">${i('lancamentos')}</span><div class="list-body"><p class="list-title">Vista Ibirapuera</p><p class="list-sub">Moema · a partir de R$ 690 mil</p></div><span class="list-trail">Dez/27 ${i('chevron-right', { size: 18 })}</span></a>
          <a class="list-item" href="#"><span class="list-lead">${i('lancamentos')}</span><div class="list-body"><p class="list-title">Reserva Pinheiros</p><p class="list-sub">Pinheiros · a partir de R$ 420 mil</p></div><span class="list-trail">Jun/28 ${i('chevron-right', { size: 18 })}</span></a>
          <label class="list-item check"><span class="grow">Robô responde por mim</span><input class="switch" type="checkbox" checked></label>
        </div>
      </section>
      <section class="stack">
        <h3>Campos</h3>
        <div class="search">${i('search', { size: 18 })}<input class="input" type="search" placeholder="Buscar cliente ou telefone"></div>
        <div class="field"><label class="field-label" for="f1">Nome</label><input id="f1" class="input" value="Rafael Nogueira"></div>
        <div class="field" data-invalido><label class="field-label" for="f2">WhatsApp</label><input id="f2" class="input" inputmode="tel" value="(11) 9876"><p class="field-error">Número incompleto</p></div>
        <div class="field"><label class="field-label" for="f3">Etapa</label><select id="f3" class="select"><option>Qualificado</option></select></div>
        <div class="field"><label class="field-label" for="f4">Observações</label><textarea id="f4" class="textarea" placeholder="O que o cliente procura?"></textarea><p class="field-hint">Só você vê.</p></div>
        <label class="check"><input type="checkbox" checked> Cliente autorizou contato (LGPD)</label>
        <h3>Avisos</h3>
        <div class="notice notice-info">${i('info')}<div class="notice-body"><p class="notice-title">Modo demonstração</p><p class="notice-text">Dados fictícios. Nada é salvo.</p></div></div>
        <div class="notice notice-sucesso">${i('check-circle')}<div class="notice-body"><p class="notice-title">Robô conectado</p><p class="notice-text">Ele responde novos leads 24h.</p></div></div>
        <div class="notice notice-perigo">${i('alert-triangle')}<div class="notice-body"><p class="notice-title">Não contatar</p><p class="notice-text">Este cliente pediu para não receber mensagens.</p></div></div>
        <h3>Carregando</h3>
        <div class="card row" aria-busy="true"><span class="skeleton skeleton-avatar"></span><div class="grow"><div class="skeleton skeleton-text skeleton-title"></div><div class="skeleton skeleton-text" style="width:80%"></div></div></div>
        <h3>Toast</h3>
        <div class="toast toast-sucesso" role="status">Cliente salvo <button class="btn btn-ghost">Desfazer</button></div>
        <div class="toast toast-erro" role="alert">Sem internet. Tentando de novo…</div>
      </section>
    </div>
    <div class="card">
      <div class="empty">
        <span class="empty-art">${i('agenda', { size: 34 })}</span>
        <p class="empty-title">Nenhuma visita marcada</p>
        <p class="empty-text">Quando você ou o robô marcar uma visita, ela aparece aqui com lembrete.</p>
        <button class="btn btn-primary" onclick="document.getElementById('sheet').showModal()">${i('calendar-plus', { size: 18 })}Agendar visita</button>
      </div>
    </div>
  </main>
  <a class="fab" href="#" aria-label="Novo cliente">${i('user-plus', { size: 22 })}</a>
</div>

<dialog class="sheet" id="sheet" aria-labelledby="sheet-t">
  <div class="sheet-handle"></div>
  <div class="sheet-head"><h2 class="sheet-title" id="sheet-t">Agendar visita</h2><button class="btn-icon" aria-label="Fechar" onclick="this.closest('dialog').close()">${i('x')}</button></div>
  <div class="sheet-body">
    <div class="field"><label class="field-label" for="s1">Cliente</label><input id="s1" class="input" value="Rafael Nogueira"></div>
    <div class="btn-group"><div class="field grow"><label class="field-label" for="s2">Dia</label><input id="s2" class="input" type="date" value="2026-12-18"></div><div class="field grow"><label class="field-label" for="s3">Hora</label><input id="s3" class="input" type="time" value="10:00"></div></div>
    <div class="field"><label class="field-label" for="s4">Local</label><select id="s4" class="select"><option>Decorado Vista Ibirapuera</option></select></div>
  </div>
  <div class="sheet-foot"><button class="btn" onclick="this.closest('dialog').close()">Cancelar</button><button class="btn btn-primary">Salvar</button></div>
</dialog>
<script>if (location.search.includes('sheet=1')) document.getElementById('sheet').showModal();</script>
</body>
</html>
`;
writeFileSync(new URL('./preview.html', import.meta.url), html);
console.log('design/preview.html gerado');
