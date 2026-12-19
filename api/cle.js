import { stockPret } from "./_lib/stock.js";
import { clesVapid } from "./_lib/vapid.js";

export default async function handler(req, res) {
  if (!stockPret()) return res.status(503).json({ erreur: "stockage" });
  const { publicKey } = await clesVapid();
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({ publicKey });
}
