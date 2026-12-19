import webpush from "web-push";
import { lireJson, ecrireJson, cmd } from "./stock.js";

// Les clés de notification sont créées une fois et gardées dans le stockage :
// rien de secret dans le dépôt, rien à copier à la main.
export async function clesVapid() {
  let c = await lireJson("wirdi:vapid");
  if (!c) {
    const k = webpush.generateVAPIDKeys();
    const ok = await cmd("SET", "wirdi:vapid", JSON.stringify(k), "NX");
    c = ok ? k : await lireJson("wirdi:vapid");
  }
  webpush.setVapidDetails("https://wirdiapp.vercel.app", c.publicKey, c.privateKey);
  return { webpush, publicKey: c.publicKey };
}
