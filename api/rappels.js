// Appelé toutes les 10 minutes (GitHub Actions) : envoie les rappels dont
// l'heure est passée et qui ne sont pas encore partis aujourd'hui. Sans risque
// si quelqu'un d'autre l'appelle : un rappel ne part qu'une fois par jour.
import { stockPret, cmd, lireJson, ecrireJson } from "./_lib/stock.js";
import { clesVapid } from "./_lib/vapid.js";
import { phraseDuJour } from "../src/phrases.js";

function maintenantDans(fuseau) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: fuseau, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

export default async function handler(req, res) {
  if (!stockPret()) return res.status(503).json({ erreur: "stockage" });
  const { webpush } = await clesVapid();
  const ids = (await cmd("SMEMBERS", "wirdi:abos")) || [];
  let envoyes = 0;
  for (const id of ids) {
    const a = await lireJson(`wirdi:abo:${id}`);
    if (!a) { await cmd("SREM", "wirdi:abos", id); continue; }
    let fuseau = a.fuseau;
    try { maintenantDans(fuseau); } catch { fuseau = "Europe/Paris"; }
    const { date, minutes } = maintenantDans(fuseau);
    let change = false;
    for (const [i, r] of a.rappels.entries()) {
      const [h, m] = r.heure.split(":").map(Number);
      const retard = minutes - (h * 60 + m);
      const cle = `${i}-${r.heure}`;
      if (retard < 0 || retard > 180 || a.envoyes[cle] === date) continue;
      const phrase = phraseDuJour(date, i);
      const prog = a.jours[date];
      const corps = r.type === "soir"
        ? `As-tu terminé ton wird aujourd'hui ? Coche ce que tu as fait.\n« ${phrase.texte} » (${phrase.source})`
        : `${prog ? `Aujourd'hui : ${prog}` : "C'est l'heure de ton wird."}\n« ${phrase.texte} » (${phrase.source})`;
      try {
        await webpush.sendNotification(a.abonnement, JSON.stringify({
          titre: r.type === "soir" ? "WirdiApp · Bilan du jour" : "WirdiApp · Ton wird du jour",
          corps, tag: `wirdi-${r.type}`,
        }), { TTL: 3 * 3600 });
        envoyes++;
      } catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) { // le téléphone s'est désabonné
          await cmd("DEL", `wirdi:abo:${id}`); await cmd("SREM", "wirdi:abos", id); change = false; break;
        }
      }
      a.envoyes[cle] = date; change = true;
    }
    if (change) await ecrireJson(`wirdi:abo:${id}`, a);
  }
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({ abonnes: ids.length, envoyes });
}
