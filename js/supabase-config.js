// Connexion au projet Supabase de La Concorde.
// Supabase > Project Settings > API (ou « Connect ») :
//   - url : « Project URL », par ex. 'https://abcdefgh.supabase.co'
//   - cle : la clé publique « publishable » (ou « anon public » sur les anciens projets)
// Ces deux valeurs ne sont pas secrètes : la sécurité repose sur les règles du fichier supabase/schema.sql.
// Ne JAMAIS mettre ici la clé « secret » ou « service_role ».

export const SUPABASE = {
  url: 'A_REMPLIR',
  cle: 'A_REMPLIR',
};
