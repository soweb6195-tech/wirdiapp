// Calcul du programme jour par jour : Apprentissage (nouveau), Jadid (révision
// du récent) et Qadim (révision de l'ancien). Rien n'est stocké pour les jours
// à venir : tout se déduit des réglages, sauf les jours ajustés à la main.
import { HIZBS, VERSETS, nomSourate, sourateDePage } from "./quran.js";

// ─── Dates (locales, "AAAA-MM-JJ") ───────────────────────────────────────────
export const iso = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const fromIso = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = fromIso(s); d.setDate(d.getDate() + n); return iso(d); };
export const jourSemaine = (s) => (fromIso(s).getDay() + 6) % 7; // 0 = lundi
export const aujourdhui = () => iso(new Date());
export const lundiDe = (s) => addDays(s, -jourSemaine(s));
const ecart = (a, b) => Math.round((fromIso(b) - fromIso(a)) / 86400000); // b - a, en jours

export const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
export const JOURS_COURTS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
export const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export const dateLongue = (s) => { const d = fromIso(s); return `${JOURS[jourSemaine(s)]} ${d.getDate()} ${MOIS[d.getMonth()]}`; };
export const dateCourte = (s) => { const d = fromIso(s); return `${d.getDate()} ${MOIS[d.getMonth()]}`; };

// ─── Réglages ────────────────────────────────────────────────────────────────
// appr et qadim sont des listes de périodes : un changement de réglage ouvre une
// nouvelle période à sa date, et les jours passés gardent leur programme.
export const REGLAGES_VIDES = { appr: [], qadim: [], jadid: { jours: 7 } };

const periodeAu = (liste, date) => {
  let p = null;
  for (const x of liste || []) if (x.date <= date) p = x;
  return p;
};

// ─── Apprentissage ───────────────────────────────────────────────────────────
/** Une portion à partir d'une position ; renvoie la portion et la position suivante. */
function prendre(p, pos) {
  const n = Math.max(1, p.n);
  const sens = p.ordre === "decroissant" ? -1 : 1;
  if (p.unite === "pages") {
    if (pos.page < 1 || pos.page > 604) return null;
    const de = pos.page, a = Math.min(604, de + n - 1);
    return { item: { type: "pages", de, a }, suite: { page: sens > 0 ? a + 1 : de - n } };
  }
  if (p.unite === "sourate") {
    const liste = [];
    let s = pos.sourate;
    for (let i = 0; i < n && s >= 1 && s <= 114; i++) { liste.push(s); s += sens; }
    if (!liste.length) return null;
    return { item: { type: "sourate", liste }, suite: { sourate: s } };
  }
  const s = pos.sourate;
  if (s < 1 || s > 114) return null;
  const total = VERSETS[s - 1];
  const de = Math.min(pos.verset, total), a = Math.min(de + n - 1, total);
  const suite = a >= total ? { sourate: s + sens, verset: 1 } : { sourate: s, verset: a + 1 };
  return { item: { type: "versets", sourate: s, de, a }, suite };
}

const cacheAppr = new Map();
/** Pour la période p : { date → { item, pos } } jusqu'à la date demandée. */
function serieAppr(p, jusqua) {
  const cle = JSON.stringify(p);
  let c = cacheAppr.get(cle);
  if (!c) {
    c = { fin: addDays(p.date, -1), pos: { sourate: p.sourate, verset: p.verset, page: p.page }, jours: {} };
    cacheAppr.set(cle, c);
  }
  let garde = 0;
  while (c.fin < jusqua && garde++ < 4000) {
    const d = addDays(c.fin, 1);
    if (p.jours[jourSemaine(d)]) {
      const r = c.pos ? prendre(p, c.pos) : null;
      c.jours[d] = { item: r ? r.item : null, pos: c.pos };
      c.pos = r ? r.suite : null;
    } else {
      c.jours[d] = { item: null, pos: c.pos };
    }
    c.fin = d;
  }
  return c;
}

/** L'apprentissage prévu par le programme (sans les ajustements). */
export function apprProgramme(reglages, date) {
  const p = periodeAu(reglages.appr, date);
  if (!p) return null;
  return serieAppr(p, date).jours[date]?.item || null;
}

/** Où en est l'apprentissage au début d'une date : pour pré-remplir le formulaire. */
export function positionAu(reglages, date) {
  const p = periodeAu(reglages.appr, date);
  if (!p) return null;
  const c = serieAppr(p, date);
  return c.jours[date]?.pos || c.pos;
}

/** L'apprentissage du jour, ajustements compris : item, ou { type: "repos" }, ou null. */
export function apprDuJour(data, date) {
  const aj = data.ajustements?.[date];
  if (aj) return aj;
  return apprProgramme(data.reglages, date);
}

export function libelleAppr(it) {
  if (!it || it.type === "repos") return "";
  if (it.type === "pages") return it.de === it.a ? `Page ${it.de}` : `Pages ${it.de} à ${it.a}`;
  if (it.type === "sourate") return it.liste.map(nomSourate).join(", ");
  const total = VERSETS[it.sourate - 1];
  if (it.de === 1 && it.a >= total) return `${nomSourate(it.sourate)} en entier`;
  return `${nomSourate(it.sourate)} · versets ${it.de} à ${it.a}`;
}

export function sousAppr(it) {
  if (it.type === "pages") return `${nomSourate(sourateDePage(it.de))} · à mémoriser`;
  if (it.type === "sourate") return it.liste.length > 1 ? `${it.liste.length} sourates · à mémoriser` : `Sourate n° ${it.liste[0]} · à mémoriser`;
  return `Sourate n° ${it.sourate} · ${VERSETS[it.sourate - 1]} versets · à mémoriser`;
}

/** La sourate que cette portion termine, s'il y en a une. */
export function sourateTerminee(it) {
  if (!it) return null;
  if (it.type === "versets" && it.a >= VERSETS[it.sourate - 1]) return nomSourate(it.sourate);
  if (it.type === "sourate") return it.liste.map(nomSourate).join(", ");
  return null;
}

// ─── Jadid : ce qui a été appris sur les N derniers jours ────────────────────
export function jadidDuJour(data, date) {
  const n = data.reglages.jadid?.jours || 0;
  if (!n) return null;
  const parSourate = new Map(), pages = [], sourates = [];
  for (let k = n; k >= 1; k--) {
    const it = apprDuJour(data, addDays(date, -k));
    if (!it || it.type === "repos") continue;
    if (it.type === "pages") pages.push(it.de, it.a);
    else if (it.type === "sourate") it.liste.forEach((s) => { if (!sourates.includes(s)) sourates.push(s); });
    else {
      const r = parSourate.get(it.sourate) || { de: it.de, a: it.a };
      parSourate.set(it.sourate, { de: Math.min(r.de, it.de), a: Math.max(r.a, it.a) });
    }
  }
  const morceaux = [];
  for (const [s, r] of parSourate) {
    morceaux.push(r.de === 1 && r.a >= VERSETS[s - 1] ? `${nomSourate(s)} en entier` : `${nomSourate(s)} · versets ${r.de} à ${r.a}`);
  }
  if (pages.length) {
    const de = Math.min(...pages), a = Math.max(...pages);
    morceaux.push(de === a ? `Page ${de}` : `Pages ${de} à ${a}`);
  }
  if (sourates.length) morceaux.push(sourates.map(nomSourate).join(", "));
  if (!morceaux.length) return null;
  return { libelle: morceaux.join(" + "), sous: `Appris sur les ${n} derniers jours · à réciter` };
}

// ─── Qadim : la révision tourne sur ce qui est déjà connu ────────────────────
export function hizbsDe(p) {
  if (!p || !p.deJuz || !p.aJuz) return [];
  const a = Math.min(p.deJuz, p.aJuz), b = Math.max(p.deJuz, p.aJuz);
  const l = [];
  for (let h = 2 * a - 1; h <= 2 * b; h++) l.push(h);
  return l;
}

function joursDeRevision(p, de, a) { // nombre de jours de révision dans [de, a[
  const n = ecart(de, a);
  if (n <= 0) return 0;
  const parSemaine = p.jours.reduce((x, y) => x + (y ? 1 : 0), 0);
  let total = Math.floor(n / 7) * parSemaine;
  const reste = n % 7, j0 = jourSemaine(de);
  for (let i = 0; i < reste; i++) if (p.jours[(j0 + i) % 7]) total++;
  return total;
}

/** Une révision ajoutée à la main : sourate, hizb ou pages. */
export function portionPlus(x, prefixe) {
  if (x.type === "hizb") return { libelle: `Hizb ${x.h}`, sous: `${prefixe} · Juz ${HIZBS[x.h - 1].juz}` };
  if (x.type === "pages") return { libelle: x.de === x.a ? `Page ${x.de}` : `Pages ${x.de} à ${x.a}`, sous: `${prefixe} · ${nomSourate(sourateDePage(x.de))}` };
  return { libelle: `${nomSourate(x.s)} en entier`, sous: `${prefixe} · sourate n° ${x.s}` };
}

/** Tout ce qui tourne dans le Qadim : les hizbs des Juz connus, puis les ajouts. */
export function portionsQadim(p) {
  const l = hizbsDe(p).map((h) => ({ libelle: `Hizb ${h}`, sous: sousHizb(h) }));
  for (const x of p?.plus || []) l.push(portionPlus(x, "En plus"));
  return l;
}

/** Les portions du Qadim d'une date, et si le tour se termine. */
export function qadimDuJour(data, date) {
  const p = periodeAu(data.reglages.qadim, date);
  const tous = portionsQadim(p);
  if (!tous.length || !p.jours[jourSemaine(date)]) return { hizbs: [], finTour: false };
  const par = Math.max(1, Math.min(p.parJour, tous.length));
  const idx = joursDeRevision(p, p.date, date);
  const debut = (idx * par) % tous.length;
  const hizbs = [];
  for (let i = 0; i < par; i++) hizbs.push(tous[(debut + i) % tous.length]);
  return { hizbs, finTour: hizbs.includes(tous[tous.length - 1]) };
}

/** Ce que la personne révise en plus dans le Jadid : sourates, hizbs, pages. */
export function jadidEnPlus(reglages) {
  return (reglages.jadid?.plus || []).map((x, i) => ({ cle: "x" + i, ...portionPlus(x, "En plus") }));
}

export const sousHizb = (h) => `Juz ${HIZBS[h - 1].juz} · ${h % 2 ? "1re" : "2e"} moitié`;

// ─── Le jour complet ─────────────────────────────────────────────────────────
/** Tout ce qu'il y a à faire un jour, avec les clés des cases à cocher. */
export function journee(data, date) {
  const a = apprDuJour(data, date);
  const appr = a && a.type !== "repos" ? a : null;
  const jadid = jadidDuJour(data, date);
  const q = qadimDuJour(data, date);
  // Le Jadid "en plus" ne compte qu'à partir du moment où un programme existe.
  const actif = periodeAu(data.reglages.appr, date) || periodeAu(data.reglages.qadim, date);
  const plus = actif ? jadidEnPlus(data.reglages) : [];
  const cles = [];
  if (appr) cles.push("a");
  if (jadid) cles.push("j");
  plus.forEach((x) => cles.push(x.cle));
  q.hizbs.forEach((_, i) => cles.push("q" + i));
  const fait = data.faits?.[date] || {};
  const n = cles.filter((k) => fait[k]).length;
  return { date, appr, plus, clesJadid: (jadid ? ["j"] : []).concat(plus.map((x) => x.cle)), repos: a?.type === "repos" || (!appr && periodeAu(data.reglages.appr, date) != null), jadid, qadim: q, cles, n, total: cles.length };
}

/** "fait", "partiel", "manque" (jour passé sans rien), "vide" (rien de prévu), "aVenir". */
export function statut(data, date, auj = aujourdhui()) {
  const j = journee(data, date);
  if (!j.total) return "vide";
  if (j.n === j.total) return "fait";
  if (date > auj) return "aVenir";
  if (j.n > 0) return "partiel";
  return date < auj ? "manque" : "aFaire";
}

// ─── Historique ──────────────────────────────────────────────────────────────
export function series(data, auj = aujourdhui()) {
  const dates = Object.keys(data.faits || {}).sort();
  const debut = dates[0] || auj;
  let meilleure = { n: 0, de: null, a: null }, cur = { n: 0, de: null, a: null };
  for (let d = debut; d <= auj; d = addDays(d, 1)) {
    const s = statut(data, d, auj);
    if (s === "vide") continue;
    if (s === "fait") {
      cur = { n: cur.n + 1, de: cur.de || d, a: d };
      if (cur.n > meilleure.n) meilleure = { ...cur };
    } else if (d < auj) {
      cur = { n: 0, de: null, a: null };
    }
  }
  return { enCours: cur, meilleure };
}

export function regularite(data, de, a) {
  const r = { appr: [0, 0], jadid: [0, 0], qadim: [0, 0] };
  for (let d = de; d <= a; d = addDays(d, 1)) {
    const j = journee(data, d), f = data.faits?.[d] || {};
    if (j.appr) { r.appr[1]++; if (f.a) r.appr[0]++; }
    if (j.clesJadid.length) { r.jadid[1]++; if (j.clesJadid.every((k) => f[k])) r.jadid[0]++; }
    if (j.qadim.hizbs.length) { r.qadim[1]++; if (j.qadim.hizbs.every((_, i) => f["q" + i])) r.qadim[0]++; }
  }
  return r;
}

/** Les moments importants, du plus récent au plus ancien. */
export function etapes(data) {
  const l = [];
  for (const [d, f] of Object.entries(data.faits || {})) {
    if (f.fin) l.push({ date: d, type: "appr", texte: `${f.fin} mémorisée` });
    if (f.tour) l.push({ date: d, type: "qadim", texte: "Tour complet du Qadim" });
  }
  return l.sort((x, y) => y.date.localeCompare(x.date));
}
