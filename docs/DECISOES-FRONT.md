# Decisões do front-end (Corretor Certo)

Registro das escolhas feitas sem consulta. Tudo pode ser revisto.

## Estrutura
- `src/main.js`: tema, service worker (só produção, com try/catch), sessão e roteador por hash. Cada tela recebe um
  `<main>` novo a cada navegação (evita ouvintes acumulados) e sheets abertos são fechados ao trocar de tela.
- Telas importadas de forma estática (bundle pequeno); `mock.js` e `supabase.js` são carregados sob demanda pelo
  `api.js` — o modo demo não baixa o supabase-js, e o `xlsx` só baixa ao importar planilha.
- A ficha do cliente ficou em `src/screens/ficha.js` (rota `#/clientes/:id`). Formulários compartilhados (cliente,
  visita, etapa, autorização e o "um toque" no WhatsApp) em `src/lib/formularios.js`.
- `api.js` concentra as regras (colunas permitidas, cadência, consentimento, importação); `mock.js`/`supabase.js` só
  fazem CRUD. Funções extras além do contrato: `registrarAutorizacao`, `naoContatar`, `desfazerContato`,
  `emDemo/ativarDemo`.

## Banco
- `clientes`: o app nunca envia `resumo_robo`, `robo_pausado`, `kapso_conversa_id`. Em update, nunca envia
  `consentimento_*` nem `autorizou` pelo formulário de edição — consentimento só muda por "Registrar autorização"
  (o trigger do banco carimba a data) ou "Não contatar" (autorizou=false + etapa nao_contatar + evento).
- `corretor_id` é enviado em todo insert (coluna NOT NULL sem default).
- Exclusão: `rpc('excluir_cliente')`; se a função não existir (PGRST202), apaga visitas, tenta eventos e apaga o cliente.
- `corretores` com select explícito (sem `webhook_segredo`). Primeiro login cria a linha com nome tirado do e-mail.
- `pausarRobo` manda também o header `apikey` (exigido pelo gateway das Edge Functions).

## Produto / LGPD
- Cliente com `autorizou=false` recebe SEMPRE o pedido de autorização, inclusive em lembrete de visita
  (regra estrita, como pedido). O botão muda para "Pedir autorização".
- Pedido de autorização enviado zera `proximo_followup` (não insiste; sai do "Chamar hoje").
- `nao_contatar` não aparece no funil (nota com link), em filas, nem tem botão de WhatsApp.
- Cadência: `tentativas` = toques feitos. Próximo toque pelo intervalo entre dias [0,1,3,5,7,10,14]. Depois do 7º,
  `proximo_followup=null` e novo/qualificado vão para Frio. Reativação/imóvel/visita não andam a cadência, só
  registram `ultimo_contato` e evento.
- "Desfazer" do contato restaura os campos do cliente e grava um evento "Registro de contato desfeito"
  (eventos são só-inclusão no banco).
- Importação entra como etapa `frio`, `autorizou=false`, observação "Importado em DD/MM — confirmar autorização".
- Limite diário da reativação: `LIMITE_REATIVACAO_PADRAO` (20), ajustável na tela (localStorage `cc-reat-limite`);
  contador em `cc-reat-YYYY-MM-DD`. "Pular" vale só até sair da tela.
- `parseValor`: "mil"/"k" = ×1.000; "mi/milhão/milhões" = ×1.000.000 (o bug antigo tratava "mil" como "mi" também);
  em faixas devolve o teto; número solto < 10 = milhões, < 10.000 = mil (ex.: "450" → 450 mil).
- Match: região por bairro, zona ("Zona Sul", "ZS") ou mesma zona de SP; valor aceita até 10% acima do teto;
  quartos pela tipologia ("2 e 3 dorms"). Exclui nao_contatar/perdido/vendido; autorizados primeiro.
  Sem nenhum critério em comum não conta como "combina".
- Visitas: ao agendar para cliente novo/qualificado/frio/perdido, ele vai para a etapa Visita.
  Visita de amanhã ainda "marcada" mostra "Confirmar" (mensagem de véspera).
- Datas sempre no fuso America/Sao_Paulo; `datetime-local` convertido com −03:00 (SP sem horário de verão).

## Interface
- Login: e-mail pendente guardado 15 min em `localStorage` (`cc-login-pendente`) para sobreviver ao PWA recarregando.
- Sino (avisos) no Hoje abre sheet e marca como lidos; ponto terracota na Agenda quando há visita hoje.
- Exportar CSV com `;` e BOM (abre certo no Excel BR) e proteção contra fórmula.
- CSS novo só no bloco `/* telas */` no fim de `components.css`.
- Capturas: `node design/app-shots.cjs` (precisa de `npx vite preview` rodando) → `design/shots/app-*.png`.
