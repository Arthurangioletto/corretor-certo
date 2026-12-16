# Jarvis (assistente pessoal antigo) — cópia de segurança

Código das Edge Functions `jarvis`, `jarvis-acesso` e `jarvis-lembretes`, guardado em 16/12/2026
antes de serem desativadas no projeto Supabase compartilhado com o Corretor Certo
(motivo: eram públicas — verify_jwt desligado, CORS "*" — e não fazem parte do produto).

Em produção elas foram trocadas por uma resposta fixa `410 Gone`. Para restaurar, publique estes
arquivos de volta com `supabase functions deploy <nome> --no-verify-jwt`. As tabelas e os segredos do
cofre (jarvis_dono, jarvis_agente, jarvis_cron, anthropic_key) não foram tocados.
