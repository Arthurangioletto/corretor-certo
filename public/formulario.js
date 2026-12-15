// Formulário do robô corretor — envia ao CRM (Edge Function form-corretor) e mantém o envio por WhatsApp como reserva.
(() => {
  const ENDPOINT = 'https://tzwrfzgtndarwqbssgtv.supabase.co/functions/v1/form-corretor';
  const q = new URLSearchParams(location.search);
  const token = (q.get('t') || '').trim().toLowerCase();
  const temToken = /^[a-f0-9]{64}$/.test(token);
  const f = document.getElementById('f'), emps = document.getElementById('emps');
  const KEY = 'form-robo-corretor-v2-' + (temToken ? token.slice(0, 12) : 'sem-link');
  const fields = [['emp','Nome do empreendimento e construtora','text'],['bairro','Endereço ou bairro, e o que tem perto','text'],['tipo','Plantas: metragem, quartos, vagas','text'],['valor','Preço a partir de e condição de entrada (parcelas, FGTS, MCMV)','area'],['entrega','Previsão de entrega','text'],['dif','Diferenciais (lazer, varanda, vista)','area'],['decorado','Endereço e horários do decorado ou stand','text']];
  let n = 0;

  function card(data) {
    const i = ++n, d = document.createElement('div');
    d.className = 'card'; d.dataset.i = i;
    const h = document.createElement('h3');
    const s = document.createElement('span'); s.textContent = 'Lançamento';
    const del = document.createElement('button'); del.type = 'button'; del.className = 'del'; del.textContent = 'Remover';
    h.append(s, del); d.append(h);
    for (const [k, l, t] of fields) {
      const id = k + '-' + i;
      const lab = document.createElement('label'); lab.htmlFor = id; lab.textContent = l;
      const el = document.createElement(t === 'area' ? 'textarea' : 'input'); el.id = id; el.dataset.k = k;
      if (data) el.value = data[k] || '';
      d.append(lab, el);
    }
    del.onclick = () => { if (emps.children.length > 1) { d.remove(); update(); } };
    emps.appendChild(d);
  }

  function collect() {
    const o = {};
    for (const el of f.elements) { if (!el.name) continue; o[el.name] = el.type === 'checkbox' ? el.checked : el.value.trim(); }
    o.emps = [...emps.children].map((c) => { const e = {}; for (const el of c.querySelectorAll('[data-k]')) e[el.dataset.k] = el.value.trim(); return e; });
    return o;
  }

  function text(o) {
    const L = [], v = (l, x) => { if (x) L.push(l + ': ' + x); };
    L.push('*FORMULÁRIO DO ROBÔ CORRETOR*', '', '*Corretor*');
    v('Nome', o.nome); v('CRECI', o.creci); v('Regiões', o.regiao); v('WhatsApp para avisos', o.aviso); v('Horário que responde', o.horario); v('Tom', o.tom);
    o.emps.forEach((e, i) => { if (!Object.values(e).some(Boolean)) return; L.push('', '*Lançamento ' + (i + 1) + '*'); fields.forEach(([k, l]) => v(l, e[k])); });
    L.push('', '*Regras*'); v('Preço', o.preco); v('Nunca falar', o.nunca); v('Quando assumir', o.assumir); v('Perguntas frequentes', o.duvidas);
    L.push('', '*Arquivos*'); L.push(o.pasta ? 'Pasta: ' + o.pasta : 'Vou mandar fotos, vídeos e PDFs aqui na conversa.');
    const c = [['c1','WhatsApp Business atualizado'],['c2','Acesso ao Facebook/Meta Business'],['c3','IA da Meta desligada'],['c4','Cartão para mensagens da Meta'],['c5','Etiquetas automáticas desligadas'],['c6','Dados da empresa completos no Meta Business']];
    L.push('', '*Pronto para a conexão*'); c.forEach(([k, l]) => L.push((o[k] ? '✅ ' : '⬜ ') + l));
    return L.join('\n');
  }

  function update() {
    const o = collect(), t = text(o);
    document.getElementById('preview').textContent = t;
    document.getElementById('wa').href = 'https://wa.me/?text=' + encodeURIComponent(t);
    try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* sem armazenamento */ }
  }

  let saved = null; try { saved = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* ignora */ }
  if (saved) {
    for (const el of f.elements) { if (el.name && el.name in saved) { if (el.type === 'checkbox') el.checked = !!saved[el.name]; else el.value = saved[el.name]; } }
    (saved.emps && saved.emps.length ? saved.emps : [null]).forEach(card);
  } else card();

  document.getElementById('add').onclick = () => { card(); update(); emps.lastChild.querySelector('input').focus(); };
  f.addEventListener('input', update); f.addEventListener('change', update);

  const msg = document.getElementById('msg'), enviar = document.getElementById('enviar');
  if (!temToken) {
    enviar.disabled = true;
    msg.textContent = 'Este link não tem o código do corretor. Peça o link completo a quem te enviou, ou use "Enviar pelo WhatsApp".';
  }
  enviar.onclick = async () => {
    const o = collect();
    if (!o.nome) { msg.textContent = 'Preencha o seu nome antes de enviar.'; document.getElementById('nome').focus(); return; }
    if (!o.emps.some((e) => e.emp)) { msg.textContent = 'Preencha pelo menos o nome de um lançamento.'; return; }
    enviar.disabled = true; msg.textContent = 'Enviando…';
    try {
      const r = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...o, token }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok) {
        msg.textContent = 'Enviado! Seus dados já estão no seu CRM e o robô passa a usar essas informações.';
        document.getElementById('ok').hidden = false;
      } else if (r.status === 401) msg.textContent = 'Link inválido. Peça um link novo a quem te enviou.';
      else if (r.status === 429) msg.textContent = 'Aguarde alguns segundos e tente de novo.';
      else msg.textContent = (j && j.erro) ? 'Não foi possível enviar: ' + j.erro : 'Não foi possível enviar agora. Tente de novo ou use "Enviar pelo WhatsApp".';
    } catch (e) {
      msg.textContent = 'Sem conexão. Tente de novo ou use "Enviar pelo WhatsApp".';
    }
    enviar.disabled = !temToken;
  };

  document.getElementById('copy').onclick = async () => {
    try { await navigator.clipboard.writeText(text(collect())); msg.textContent = 'Respostas copiadas. Cole na conversa do WhatsApp.'; }
    catch (e) { msg.textContent = 'Não deu para copiar aqui. Use o botão Enviar pelo WhatsApp.'; }
  };
  update();
})();
