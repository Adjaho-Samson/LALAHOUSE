/* ==========================================================================
   LALAHOUSE — Configuration Supabase (facultative)
   Tant que `SUPABASE_URL` et `SUPABASE_ANON_KEY` sont vides, le site lit
   uniquement `data/products.json` et le back-office enregistre en local.
   Renseigner ces deux valeurs active :
     - la lecture du catalogue publié (table `store_products`, id = 'catalog') ;
     - la connexion administrateur (Supabase Auth) du back-office.
   La clé `anon` est publique par nature : ne jamais exposer la clé service_role.
   ========================================================================== */

export const SUPABASE_URL = 'https://hohxfwemcvpvtqnwwvds.supabase.co';
export const SUPABASE_ANON_KEY = '';

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY && window.supabase?.createClient);

export const supabase = isSupabaseConfigured
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true }
    })
  : null;

export const hasSupabaseProject = Boolean(SUPABASE_URL);
