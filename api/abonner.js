import { createHash } from "node:crypto";
import { stockPret, cmd, lireJson, ecrireJson } from "./_lib/stock.js";

const idDe = (endpoint) => createHash("sha256").update(endpoint).digest("hex").slice(0, 32);
const heureOk = (h) => typeof h === "string" && /^\d{2}:\d{2}$/.test(h);

export default async function handler(req, res) {
  if (!stockPret()) return res.status(503).json({ erreur: "stockage" });
  const b = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  const endpoint = b.abonnement?.endpoint;
  if (typeof endpoint !== "string" || !endpoint.startsWith("https://")) return res.status(400).json({ erreur: "abonnement" });
  const id = idDe(endpoint);

  if (req.method === "DELETE") {
    await cmd("DEL", `wirdi:abo:${id}`);
    await cmd("SREM", "wirdi:abos", id);
    return res.status(200).json({ ok: true });
  }
  if (req.method !== "POST") return res.status(405).end();

  const ancien = (await lireJson(`wirdi:abo:${id}`)) || {};
  const rappels = (Array.isArray(b.rappels) ? b.rappels : []).filter((r) => heureOk(r.heure)).slice(0, 3)
    .map((r) => ({ heure: r.heure, type: r.type === "soir" ? "soir" : "matin" }));
  const jours = {};
  for (const [d, t] of Object.entries(b.jours || {}).slice(0, 21)) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(d) && typeof t === "string") jours[d] = t.slice(0, 240);
  }
  await ecrireJson(`wirdi:abo:${id}`, {
    abonnement: { endpoint, keys: b.abonnement.keys },
    rappels,
    fuseau: typeof b.fuseau === "string" ? b.fuseau.slice(0, 64) : "Europe/Paris",
    jours,
    envoyes: ancien.envoyes || {},
  });
  await cmd("SADD", "wirdi:abos", id);
  res.status(200).json({ ok: true });
}
