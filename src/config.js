// Configuração pública do front. A chave abaixo é a "publishable" (anon) do Supabase:
// pode ficar no navegador — quem protege os dados é o RLS. NUNCA coloque aqui service_role/sb_secret.
export const SUPABASE_URL = 'https://tzwrfzgtndarwqbssgtv.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_wFgcsfBy9YGjFaiTojkTIw_lyqxe_D9';
export const FUNCOES_URL = `${SUPABASE_URL}/functions/v1`;

export const FUSO = 'America/Sao_Paulo';
export const LIMITE_REATIVACAO_PADRAO = 20; // mensagens de reativação por dia (padrão)
export const LIMITE_REATIVACAO_MAX = 40;    // teto de proteção: acima disso o WhatsApp pode restringir o número

export const EMAIL_SUPORTE = 'arthurangioletto@gmail.com';
