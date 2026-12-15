# Corretor Certo — arquitetura (contrato entre as partes)

Stack: Vite + JavaScript puro (módulos ES), `@supabase/supabase-js@2`, ícones `lucide` (importar só os ícones usados), testes `vitest`.
Sem framework. Bundle pequeno. Mobile-first 390px.

## Pastas
- `index.html` — casca: `<div id="app">`, fontes Google, manifest, theme-color.
- `src/main.js` — inicia tema, auth, roteador por hash (`#/hoje`, `#/funil`, `#/agenda`, `#/clientes`, `#/clientes/:id`, `#/reativacao`, `#/lancamentos`, `#/conta`).
- `src/styles/` — **dono: DESIGN**. `tokens.css` (cores, tipografia, raios, sombras, claro/escuro), `base.css`, `components.css`. Documentado em `docs/design.md`.
- `src/lib/icons.js` — **DESIGN**: `icon(name, {size})` devolve string SVG (lucide).
- `src/lib/util.js` — funções puras testadas: `phone()`, `waLink()`, `parseValor()`, `fmtMoeda()`, `fmtData()`, `esc()`, `norm()`, `primeiroNome()`.
- `src/lib/mensagens.js` — modelos de mensagem (reativação com/sem consentimento, follow-up, lembrete de visita, imóvel novo) e `fill()`.
- `src/lib/match.js` — imóvel/lançamento × clientes.
- `src/lib/planilha.js` — importar CSV/texto colado/XLSX (xlsx carregado sob demanda).
- `src/data/api.js` — interface única de dados. Implementações: `supabase.js` (real) e `mock.js` (modo demo, `?demo=1` ou botão "Ver demonstração" no login; dados em memória).
- `src/screens/*.js` — cada tela exporta `async render(root, ctx)`.
- `public/` — `manifest.webmanifest`, `sw.js`, `icons/`, `privacidade.html`.
- `supabase/migrations/*.sql`, `supabase/functions/kapso-webhook`, `supabase/functions/kapso-pausar` — **dono: BACK-END**.

## Banco (Supabase tzwrfzgtndarwqbssgtv, schema public)
corretores(id, user_id, nome, creci, whatsapp, robo_ativo, avisos_pref, kapso_*), lancamentos(id, corretor_id, nome, construtora, bairro, preco_a_partir, entrega, tipologias, detalhes, link_arquivos, link_tabela, tabela_validade, link_book, contato_parceria, comissao, ativo),
clientes(id, corretor_id, nome, telefone, origem, objetivo, regiao, faixa_valor, quartos, fgts, etapa[novo|qualificado|visita|proposta|vendido|perdido|frio|nao_contatar], autorizou, consentimento_em/origem/texto, resumo_robo, robo_pausado, kapso_conversa_id, tentativas, ultimo_contato, proximo_followup, lancamento_id, observacoes),
visitas(id, corretor_id, cliente_id, lancamento_id, quando, local, status[marcada|confirmada|realizada|cancelada|faltou], observacao), eventos(id, corretor_id, cliente_id, tipo, detalhe, criado_em), avisos(...).
RLS: tudo por `corretor_id = public.meu_corretor_id()`.

## Regras de produto
- O app nunca dispara mensagem: todo contato abre `https://wa.me/<55DDDNUM>?text=` no WhatsApp do próprio corretor.
- LGPD: sem consentimento (`autorizou=false`) só mensagem pedindo permissão; `nao_contatar` nunca aparece em filas. Importação entra como não autorizado.
- Cadência: 7 toques em ~15 dias (dias 0,1,3,5,7,10,14), depois Frio.
- Robô (Kapso) grava cliente/etapa/resumo/visita via `kapso-webhook`; "Assumir conversa" chama `kapso-pausar`.
