// Petit stockage clé-valeur via l'API REST d'Upstash Redis (base gratuite
// branchée depuis Vercel > Storage). Aucune donnée du Coran n'y est gardée :
// seulement l'adresse de notification du téléphone, les heures de rappel et le
// résumé du programme des prochains jours.
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const JETON = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

export const stockPret = () => Boolean(URL_ && JETON);

export async function cmd(...args) {
  const r = await fetch(URL_, {
    method: "POST",
    headers: { Authorization: `Bearer ${JETON}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}

export async function lireJson(cle) {
  const v = await cmd("GET", cle);
  return v ? JSON.parse(v) : null;
}
export const ecrireJson = (cle, v) => cmd("SET", cle, JSON.stringify(v));
