// Enquadramento MCMV: renda familiar → faixa e teto do imóvel. Nada é guardado nem enviado.
import { icon } from '../lib/icons.js';
import { esc, fmtMoeda } from '../lib/util.js';
import { lerReais } from '../lib/negocio.js';
import { enquadrar, FONTE, JUROS_REF, TETO_FAIXAS_1_2 } from '../lib/mcmv.js';

const FRASE_IMOVEL = {
  dentro: (t) => `Valor dentro do teto${t ? ` de ${fmtMoeda(t)}` : ' das faixas 1 e 2'}.`,
  acima: (t) => `Valor acima do teto${t ? ` de ${fmtMoeda(t)}` : ' (máximo de R$ 275 mil nas faixas 1 e 2)'}. Ver imóvel mais barato ou outra forma de pagar a diferença.`,
  confirmar: () => `Entre ${fmtMoeda(TETO_FAIXAS_1_2.min)} e ${fmtMoeda(TETO_FAIXAS_1_2.max)}: depende do município. Confirme o teto da cidade no simulador da Caixa.`,
};

export async function render(root, ctx) {
  ctx.appbar({ titulo: 'Simulador MCMV', sub: 'Faixa e teto do imóvel' });
  root.classList.add('main-estreita');
  root.innerHTML = `
    <form class="card stack-sm" data-form novalidate>
      <div class="field"><label class="field-label" for="sim-renda">Renda familiar bruta por mês</label>
        <input id="sim-renda" class="input" inputmode="text" autocomplete="off" placeholder="4.500 ou 4,5 mil">
        <p class="field-hint">Some a renda de quem vai comprar junto.</p><p class="field-error" data-erro-renda hidden></p></div>
      <div class="field"><label class="field-label" for="sim-valor">Valor do imóvel (opcional)</label>
        <input id="sim-valor" class="input" inputmode="text" autocomplete="off" placeholder="280 mil">
        <p class="field-error" data-erro-valor hidden></p></div>
      <button type="submit" class="btn btn-primary btn-block">${icon('check', { size: 18 })}Ver faixa e teto</button>
    </form>
    <div data-saida aria-live="polite"></div>
    <p class="text-xs muted">Regras de ${esc(FONTE.conferido)}: ${esc(FONTE.texto)}. Não calcula parcela, juros finais nem subsídio, e não é aprovação de crédito: tudo sujeito à análise de crédito da Caixa. ${new Date().getFullYear() > 2026 ? '<strong>Atenção: estas são as regras de 2026. Há mudanças aprovadas para 2027; confirme no simulador da Caixa.</strong>' : 'Mudanças aprovadas em 17/12/2026 só valem a partir de 2027; estas são as regras de hoje.'}</p>`;

  const saida = root.querySelector('[data-saida]');
  const campo = (id) => root.querySelector(id);
  const erro = (sel, txt) => { const el = campo(sel); el.textContent = txt || ''; el.hidden = !txt; const i = el.closest('.field').querySelector('input'); if (txt) { i.setAttribute('aria-invalid', 'true'); el.id = `${i.id}-erro`; i.setAttribute('aria-describedby', el.id); } else i.removeAttribute('aria-invalid'); };

  root.querySelector('[data-form]').addEventListener('submit', (e) => {
    e.preventDefault();
    erro('[data-erro-renda]'); erro('[data-erro-valor]');
    const renda = lerReais(campo('#sim-renda').value); // renda é sempre em reais: 800 é 800, não 800 mil
    const txtValor = campo('#sim-valor').value.trim();
    const valor = txtValor ? lerReais(txtValor, { baixoEmMil: true }) : null;
    if (!renda || renda < 500) { erro('[data-erro-renda]', 'Digite a renda mensal, por exemplo 4.500.'); campo('#sim-renda').focus(); saida.innerHTML = ''; return; }
    if (txtValor && !valor) { erro('[data-erro-valor]', 'Não entendi o valor. Exemplo: 280 mil.'); campo('#sim-valor').focus(); return; }

    const r = enquadrar({ renda, valorImovel: valor });
    const avisos = r.avisos.map((a) => `<li>${esc(a)}</li>`).join('');
    saida.innerHTML = r.foraDoPrograma
      ? `<section class="card stack-sm"><h3 class="card-title">Fora das faixas do MCMV</h3><ul class="text-sm muted">${avisos}</ul></section>`
      : `<section class="card stack-sm">
          <p class="text-sm muted">Renda de ${esc(fmtMoeda(renda))}</p>
          <h3 class="painel-grande">${esc(r.faixa.nome)}</h3>
          ${r.imovel !== 'sem_valor' ? `<p ${r.imovel === 'acima' ? 'style="color:var(--c-danger)"' : ''}>${esc(FRASE_IMOVEL[r.imovel](r.teto))}</p>` : (r.teto ? `<p>Teto do imóvel: ${esc(fmtMoeda(r.teto))}.</p>` : '')}
          <p class="text-sm muted">Juros de referência: ${esc(JUROS_REF[r.faixa.id])}, conforme FGTS e região, sujeito à análise de crédito da Caixa.</p>
          <ul class="text-sm muted">${avisos}</ul>
        </section>`;
    saida.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
}
