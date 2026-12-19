import { useState, useRef, useEffect, useMemo } from "react";
import { SOURATES, VERSETS, nomSourate } from "./quran.js";
import { phraseDuJour } from "./phrases.js";
import {
  aujourdhui, addDays, jourSemaine, lundiDe, fromIso, iso, dateLongue, dateCourte,
  JOURS, JOURS_COURTS, MOIS, REGLAGES_VIDES, journee, statut, libelleAppr, sousAppr,
  sourateTerminee, apprDuJour, apprProgramme, positionAu, hizbsDe, portionsQadim,
  series, regularite, etapes,
} from "./plan.js";

// ─── Stockage ─────────────────────────────────────────────────────────────────
// v6 : nouveau programme (Apprentissage, Jadid, Qadim). L'ancien suivi (v5)
// n'est jamais effacé : il reste lisible dans l'Historique.
const CLE = "wirdi-v6";
function charger() {
  let d = {};
  try { d = JSON.parse(localStorage.getItem(CLE) || "{}"); } catch { d = {}; }
  let ancien = {};
  try { ancien = JSON.parse(localStorage.getItem("wirdi-v5") || "{}"); } catch { ancien = {}; }
  return {
    reglages: d.reglages || REGLAGES_VIDES,
    ajustements: d.ajustements || {},
    faits: d.faits || {},
    rappels: d.rappels || { actif: false, matin: d.notifTime || ancien.notifTime || "08:00", soir: "" },
  };
}
function enregistrer(d) { try { localStorage.setItem(CLE, JSON.stringify(d)); } catch { /* stockage plein ou bloqué */ } }
function ancienSuivi() {
  try { return JSON.parse(localStorage.getItem("wirdi-v5") || "{}").weeks || {}; } catch { return {}; }
}

// ─── Logo ─────────────────────────────────────────────────────────────────────
function WirdiLogo({ size = 36 }) {
  const cx = size / 2, cy = size / 2, r = size * 0.38, ri = size * 0.18;
  const pts = Array.from({ length: 8 }, (_, i) => {
    const o = (i * 45 - 90) * Math.PI / 180, inn = (i * 45 - 67.5) * Math.PI / 180;
    return [cx + r * Math.cos(o), cy + r * Math.sin(o), cx + ri * Math.cos(inn), cy + ri * Math.sin(inn)];
  });
  const path = pts.map(([ox, oy, ix, iy], i) => `${i === 0 ? "M" : "L"}${ox},${oy} L${ix},${iy}`).join(" ") + " Z";
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} fill="none" aria-hidden="true">
      <circle cx={cx} cy={cy} r={size * 0.46} fill="#3D7A5E" opacity="0.15" />
      <path d={path} fill="#3D7A5E" />
      <circle cx={cx} cy={cy} r={size * 0.07} fill="#C8A96E" />
    </svg>
  );
}

// ─── Rappels (notifications push) ────────────────────────────────────────────
// Le téléphone s'abonne auprès du service /api ; le service envoie le rappel à
// l'heure choisie, même appli fermée, avec le programme du jour et une phrase.
const pushDispo = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const iosHorsEcran = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.navigator.standalone && !window.matchMedia("(display-mode: standalone)").matches;

function b64VersOctets(b64) {
  const p = "=".repeat((4 - (b64.length % 4)) % 4);
  const s = atob((b64 + p).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

async function abonnementPush(creer) {
  const reg = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub && creer) {
    const r = await fetch("/api/cle", { cache: "no-store" });
    if (!r.ok) throw new Error(r.status === 503 ? "service" : "cle");
    const { publicKey } = await r.json();
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64VersOctets(publicKey) });
  }
  return sub;
}

/** Le programme des 14 prochains jours, en une ligne par jour, pour le rappel. */
function resumeJours(data) {
  const jours = {}, auj = aujourdhui();
  for (let k = 0; k < 14; k++) {
    const d = addDays(auj, k), j = journee(data, d), parts = [];
    if (j.appr) parts.push(libelleAppr(j.appr));
    if (j.clesJadid.length) parts.push("Jadid" + (j.jadid ? ` ${court(j.jadid.libelle)}` : "") + (j.plus.length ? ` + ${j.plus.length}` : ""));
    if (j.qadim.hizbs.length) parts.push("Qadim " + j.qadim.hizbs.map((h) => h.libelle.replace(" en entier", "")).join(", "));
    if (parts.length) jours[d] = parts.join(" · ");
  }
  return jours;
}

async function envoyerAbonnement(data, sub) {
  const r = data.rappels;
  const rappels = [{ heure: r.matin, type: "matin" }].concat(r.soir ? [{ heure: r.soir, type: "soir" }] : []);
  const res = await fetch("/api/abonner", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ abonnement: sub.toJSON(), rappels, fuseau: Intl.DateTimeFormat().resolvedOptions().timeZone, jours: resumeJours(data) }),
  });
  if (!res.ok) throw new Error(res.status === 503 ? "service" : "abonner");
}

// ─── Mise à jour automatique ──────────────────────────────────────────────────
// Chaque build écrit /version.json. Quand l'app revient au premier plan, elle
// compare ; si une nouvelle version est en ligne, elle se recharge (les données
// restent dans le téléphone).
const VERSION = typeof __WIRDI_VERSION__ !== "undefined" ? __WIRDI_VERSION__ : "dev";
function useMiseAJour(flash) {
  useEffect(() => {
    if (VERSION === "dev") return;
    let enCours = false;
    const verifier = async () => {
      if (enCours || document.visibilityState !== "visible") return;
      enCours = true;
      try {
        const r = await fetch(`/version.json?t=${Date.now()}`, { cache: "no-store" });
        if (r.ok) {
          const { v } = await r.json();
          if (v && v !== VERSION) {
            flash("Nouvelle version, mise à jour…");
            setTimeout(() => window.location.reload(), 900);
          }
        }
      } catch { /* hors ligne : on réessaiera */ }
      enCours = false;
    };
    verifier();
    const t = setInterval(verifier, 30 * 60 * 1000);
    document.addEventListener("visibilitychange", verifier);
    window.addEventListener("focus", verifier);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", verifier); window.removeEventListener("focus", verifier); };
  }, [flash]);
}

// ─── CSS ──────────────────────────────────────────────────────────────────────
const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Amiri:wght@400;700&display=swap');
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0;}
body{background:#F0F8F4;color:#1A3028;font-family:'Inter',sans-serif;-webkit-font-smoothing:antialiased;}
button,select,input{font-family:inherit;color:inherit;}
button{cursor:pointer;}
.app{min-height:100vh;max-width:430px;margin:0 auto;background:#F0F8F4;padding-bottom:40px;}
.hdr{background:linear-gradient(160deg,#1A3028 0%,#2D5243 100%);padding:calc(env(safe-area-inset-top) + 26px) 20px 20px;display:flex;align-items:center;gap:12px;}
.hdr-brand{font-size:20px;font-weight:700;color:#fff;line-height:1;}
.hdr-brand span{color:#C8A96E;}
.hdr-sub{font-family:'Amiri',serif;font-size:15px;color:#B8DECA;margin-top:3px;}
.hdr-notif{margin-left:auto;width:44px;height:44px;border-radius:12px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.15);color:#fff;display:flex;align-items:center;justify-content:center;}
.hdr-notif.on{background:rgba(200,169,110,.25);border-color:rgba(200,169,110,.45);}
.tabs{display:flex;gap:22px;padding:0 20px;border-bottom:1.5px solid #D6EDE3;background:#F0F8F4;position:sticky;top:0;z-index:20;}
.tab{padding:14px 0 12px;font-size:12px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:#4F7A66;background:none;border:none;border-bottom:2px solid transparent;}
.tab.on{color:#1A3028;border-bottom-color:#3D7A5E;}
.page{padding:16px 20px 24px;display:flex;flex-direction:column;gap:14px;}
.seg{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:4px;background:#D6EDE3;border-radius:12px;padding:4px;}
.seg button{min-height:40px;border:none;border-radius:9px;font-size:14px;font-weight:600;background:transparent;color:#2D5243;}
.seg button.on{background:#fff;color:#1A3028;box-shadow:0 1px 4px rgba(26,48,40,.12);}
.seg.or{background:#F5EBD6;} .seg.or button{color:#6B5426;} .seg.or button.on{color:#1A3028;}
.nav-row{display:flex;align-items:center;gap:10px;}
.nav-btn{width:44px;height:44px;border-radius:12px;border:1.5px solid #D6EDE3;background:#fff;color:#3D7A5E;font-size:20px;flex-shrink:0;}
.nav-mid{flex:1;text-align:center;background:none;border:none;}
.nav-titre{font-size:17px;font-weight:700;}
.nav-sous{font-size:12px;color:#4F7A66;margin-top:2px;}
.carte{background:#fff;border:1.5px solid #D6EDE3;border-radius:16px;overflow:hidden;}
.carte-tete{display:flex;align-items:baseline;justify-content:space-between;padding:12px 16px;}
.carte-tete p:first-child{font-size:11px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;}
.carte-tete .ar{font-family:'Amiri',serif;font-size:16px;}
.c-appr{border-color:#EDD9A3;} .c-appr .carte-tete{background:#FDF6EB;color:#8A6A2E;}
.c-jadid{border-color:#C9DDE8;} .c-jadid .carte-tete{background:#EDF5FA;color:#245A75;}
.c-qadim .carte-tete{background:#EBF7F1;color:#2D5243;}
.ligne{width:100%;min-height:60px;display:flex;align-items:center;gap:12px;padding:10px 16px;background:none;border:none;border-top:1px solid #EEF3F0;text-align:left;}
.case{width:26px;height:26px;flex-shrink:0;border-radius:8px;border:2px solid #B8C9C0;background:#fff;display:flex;align-items:center;justify-content:center;}
.l-titre{display:block;font-size:15px;font-weight:600;color:#1A3028;}
.l-sous{display:block;font-size:12px;color:#5F7368;margin-top:2px;}
.ligne.fait .l-titre{color:#6B7F75;text-decoration:line-through;}
.vide-txt{padding:14px 16px;border-top:1px solid #EEF3F0;font-size:13px;color:#5F7368;}
.resume-jour{display:flex;align-items:center;gap:14px;background:#fff;border:1.5px solid #D6EDE3;border-radius:16px;padding:14px 16px;}
.btn-princ{min-height:50px;border:none;border-radius:14px;background:#3D7A5E;color:#fff;font-size:15px;font-weight:700;width:100%;}
.btn-sec{min-height:44px;border-radius:12px;border:1.5px solid #D6EDE3;background:#fff;color:#2D5243;font-size:14px;font-weight:600;padding:0 14px;}
.titre-sec{font-size:15px;font-weight:700;}
.muted{font-size:13px;color:#4F7A66;line-height:1.45;}
.sem-ligne{display:flex;gap:10px;align-items:center;padding:10px 12px;border-radius:14px;background:#fff;border:1.5px solid #D6EDE3;}
.sem-ligne.auj{border-color:#1A3028;}
.sem-jour{width:44px;flex-shrink:0;text-align:center;background:none;border:none;color:#1A3028;}
.sem-jour b{display:block;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:#4F7A66;}
.sem-jour span{display:block;font-size:18px;font-weight:700;}
.puce{min-height:36px;display:flex;align-items:center;gap:8px;padding:5px 10px;border-radius:10px;font-size:13px;font-weight:500;text-align:left;background:#fff;border:1.5px solid #D6EDE3;color:#1A3028;min-width:0;}
.puce .pc{width:16px;height:16px;flex-shrink:0;border-radius:5px;border:2px solid #B8C9C0;}
.puce .tx{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.puce.a{border-color:#EDD9A3;} .puce.a.on{background:#FDF6EB;} .puce.a.on .pc{background:#C8A96E;border-color:#C8A96E;}
.puce.j{border-color:#C9DDE8;} .puce.j.on{background:#EDF5FA;} .puce.j.on .pc{background:#2F6F8F;border-color:#2F6F8F;}
.puce.q{border-color:#B8DECA;} .puce.q.on{background:#EBF7F1;} .puce.q.on .pc{background:#3D7A5E;border-color:#3D7A5E;}
.puce.off{border-color:#E3E8E5;color:#5F7368;cursor:default;}
.mois{background:#fff;border:1.5px solid #D6EDE3;border-radius:16px;padding:12px;}
.mois-grille{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;}
.mois-tete{text-align:center;font-size:11px;font-weight:700;color:#4F7A66;margin-bottom:4px;}
.jcase{aspect-ratio:1;min-height:40px;border-radius:50%;font-size:13px;font-weight:600;border:2px solid transparent;background:transparent;color:#4F7A66;padding:0;}
.jcase.fait{background:#3D7A5E;border-color:#3D7A5E;color:#fff;}
.jcase.partiel{background:#FDF6EB;border-color:#C8A96E;color:#1A3028;}
.jcase.manque{border:2px dashed #B5523B;color:#8E3B29;background:#fff;}
.jcase.prevu{color:#1A3028;}
.jcase.auj{outline:2px solid #1A3028;outline-offset:1px;}
.legende{display:flex;flex-wrap:wrap;gap:8px 16px;font-size:12px;}
.legende span{display:flex;align-items:center;gap:6px;}
.champ{display:flex;flex-direction:column;gap:4px;font-size:12px;color:#4F7A66;flex:1;min-width:0;}
.champ select{min-height:44px;border:1.5px solid #D6EDE3;border-radius:10px;background:#F0F8F4;padding:0 10px;font-size:14px;color:#1A3028;width:100%;}
.or .champ{color:#6B5426;} .or .champ select{border-color:#EDD9A3;background:#FFFCF6;}
.ble .champ select{border-color:#C9DDE8;}
.pas{display:flex;align-items:center;justify-content:space-between;gap:12px;}
.pas-ctl{display:flex;align-items:center;gap:6px;}
.pas-ctl button{width:44px;height:44px;border-radius:12px;border:1.5px solid #B8DECA;background:#fff;color:#3D7A5E;font-size:20px;}
.or .pas-ctl button{border-color:#EDD9A3;color:#8A6A2E;}
.ble .pas-ctl button{border-color:#C9DDE8;color:#245A75;}
.pas-val{min-width:76px;text-align:center;font-size:15px;font-weight:700;}
.puces7{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:5px;}
.puces7 button{min-height:44px;border-radius:10px;font-size:13px;font-weight:700;background:#fff;color:#5F7368;border:1.5px dashed #B8C9C0;}
.puces7.v button.on{background:#3D7A5E;color:#fff;border:1.5px solid #3D7A5E;}
.puces7.o button.on{background:#C8A96E;color:#1A3028;border:1.5px solid #C8A96E;}
.corps{padding:14px 16px 16px;display:flex;flex-direction:column;gap:16px;}
.lbl{font-size:13px;font-weight:600;margin-bottom:8px;}
.aide{font-size:12px;color:#4F7A66;margin-top:6px;line-height:1.4;}
.or .aide{color:#6B5426;} .ble .aide{color:#245A75;}
.encart{padding:10px 12px;border-radius:12px;font-size:13px;line-height:1.45;}
.stat{border-radius:16px;padding:14px;}
.stat b{display:block;font-size:11px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;}
.stat .gros{font-size:30px;font-weight:700;line-height:1;margin-top:6px;}
.stat .gros span{font-size:15px;font-weight:600;}
.barre{height:8px;border-radius:4px;background:#EEF2F0;overflow:hidden;}
.barre>div{height:100%;border-radius:4px;}
.carre{width:22px;height:22px;border-radius:6px;background:#EEF2F0;}
.carre.fait{background:#3D7A5E;} .carre.partiel{border:2px solid #C8A96E;background:#FDF6EB;} .carre.manque{border:2px dashed #B5523B;background:#fff;}
.notif-panel{margin:16px 20px 0;background:#fff;border:1.5px solid #D6EDE3;border-radius:16px;padding:18px;display:flex;flex-direction:column;gap:12px;}
.notif-panel input{min-height:44px;border:1.5px solid #D6EDE3;border-radius:10px;background:#F0F8F4;padding:0 12px;font-size:15px;}
.toast{position:fixed;bottom:calc(env(safe-area-inset-bottom) + 24px);left:50%;transform:translateX(-50%);background:#1A3028;color:#fff;padding:10px 20px;border-radius:20px;font-size:13px;font-weight:600;opacity:0;transition:opacity .25s;pointer-events:none;z-index:999;max-width:90vw;text-align:center;}
.toast.on{opacity:1;}
.confetti-wrap{position:fixed;inset:0;pointer-events:none;z-index:500;overflow:hidden;}
@keyframes confettiFall{0%{transform:translateY(-10px) rotate(0deg);opacity:1;}100%{transform:translateY(110vh) rotate(720deg);opacity:0;}}
.confetti-piece{position:absolute;top:-10px;border-radius:2px;animation:confettiFall linear forwards;}
@media (prefers-reduced-motion: reduce){.confetti-wrap{display:none}.toast{transition:none}}
`;

function Confetti({ show }) {
  const pieces = useMemo(() => Array.from({ length: 40 }, (_, i) => ({
    id: i, left: Math.random() * 100, color: ["#3D7A5E", "#6AAF8B", "#C8A96E", "#B8DECA", "#2F6F8F"][i % 5],
    delay: Math.random() * 0.8, duration: 1.5 + Math.random(), size: 6 + Math.random() * 8,
  })), [show]);
  if (!show) return null;
  return (
    <div className="confetti-wrap" aria-hidden="true">
      {pieces.map((p) => (
        <div key={p.id} className="confetti-piece" style={{ left: `${p.left}%`, background: p.color, width: p.size, height: p.size, animationDelay: `${p.delay}s`, animationDuration: `${p.duration}s` }} />
      ))}
    </div>
  );
}

const Coche = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 7.5l2.6 2.5L11 4.5" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

function Ligne({ fait, couleur, titre, sous, onClick }) {
  return (
    <button type="button" className={`ligne${fait ? " fait" : ""}`} aria-pressed={fait} onClick={onClick}>
      <span className="case" style={fait ? { background: couleur, borderColor: couleur } : null}>{fait ? <Coche /> : null}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span className="l-titre">{titre}</span>
        {sous ? <span className="l-sous">{sous}</span> : null}
      </span>
    </button>
  );
}

function Pas({ valeur, moins, plus, libelle, aide }) {
  return (
    <div className="pas">
      <div>
        <p style={{ fontSize: 13, fontWeight: 600 }}>{libelle}</p>
        {aide ? <p className="aide" style={{ marginTop: 2 }}>{aide}</p> : null}
      </div>
      <div className="pas-ctl">
        <button type="button" aria-label="Moins" onClick={moins}>−</button>
        <p className="pas-val">{valeur}</p>
        <button type="button" aria-label="Plus" onClick={plus}>+</button>
      </div>
    </div>
  );
}

function Puces7({ valeurs, onChange, classe }) {
  const L = ["L", "M", "M", "J", "V", "S", "D"];
  return (
    <div className={`puces7 ${classe}`}>
      {valeurs.map((v, i) => (
        <button key={i} type="button" className={v ? "on" : ""} aria-pressed={!!v} aria-label={JOURS[i]}
          onClick={() => { const a = valeurs.slice(); a[i] = a[i] ? 0 : 1; onChange(a); }}>{L[i]}</button>
      ))}
    </div>
  );
}

const pluriel = (n, mot, mots) => `${n} ${n > 1 ? (mots || mot + "s") : mot}`;
const OPTIONS_SOURATES = SOURATES.map((s, i) => <option key={s.id} value={i + 1}>{s.label}</option>);
const PAGES = Array.from({ length: 604 }, (_, i) => i + 1);

// ═══ App ══════════════════════════════════════════════════════════════════════
export default function App() {
  const [data, setData] = useState(charger);
  const [onglet, setOnglet] = useState(() => (data.reglages.appr.length || data.reglages.qadim.length ? "calendrier" : "programme"));
  const [toast, setToast] = useState({ msg: "", on: false });
  const [confetti, setConfetti] = useState(false);
  const [notifOuvert, setNotifOuvert] = useState(false);
  const minuteur = useRef(null);
  const auj = aujourdhui();

  const flash = useMemo(() => (msg) => {
    if (minuteur.current) clearTimeout(minuteur.current);
    setToast({ msg, on: true });
    minuteur.current = setTimeout(() => setToast((t) => ({ ...t, on: false })), 2400);
  }, []);
  useMiseAJour(flash);

  // Rappels actifs : on renvoie le programme des prochains jours au service
  // à l'ouverture et à chaque changement de réglage.
  useEffect(() => {
    if (!data.rappels.actif || !pushDispo() || Notification.permission !== "granted") return;
    const t = setTimeout(() => {
      abonnementPush(false).then((sub) => (sub ? envoyerAbonnement(data, sub) : null)).catch(() => {});
    }, 1500);
    return () => clearTimeout(t);
  }, [data.reglages, data.ajustements, data.rappels]);

  function maj(fn) {
    setData((prev) => { const next = fn(prev); enregistrer(next); return next; });
  }

  function basculer(date, cles) {
    maj((d) => {
      const f = { ...(d.faits[date] || {}) };
      const tous = cles.every((k) => f[k]);
      cles.forEach((k) => { if (tous) delete f[k]; else f[k] = 1; });
      const j = journee(d, date);
      // Les étapes : une sourate terminée, un tour de Qadim complet.
      const fin = j.appr ? sourateTerminee(j.appr) : null;
      if (f.a && fin) f.fin = fin; else delete f.fin;
      const qOk = j.qadim.hizbs.length > 0 && j.qadim.hizbs.every((_, i) => f["q" + i]);
      if (qOk && j.qadim.finTour) f.tour = 1; else delete f.tour;
      const faits = { ...d.faits };
      if (Object.keys(f).length) faits[date] = f; else delete faits[date];
      const next = { ...d, faits };
      const apres = journee(next, date), avant = journee(d, date);
      if (apres.total && apres.n === apres.total && avant.n < avant.total) {
        setConfetti(true); setTimeout(() => setConfetti(false), 2600);
        flash("Journée complète, barak Allahu fik");
      }
      return next;
    });
  }

  return (
    <>
      <style>{CSS}</style>
      <Confetti show={confetti} />
      <div className="app">
        <header className="hdr">
          <WirdiLogo size={40} />
          <div>
            <p className="hdr-brand">Wirdi<span>App</span></p>
            <p className="hdr-sub" lang="ar">مراجعة القرآن الكريم</p>
          </div>
          <button type="button" className={`hdr-notif${data.rappels.actif ? " on" : ""}`} aria-label="Rappels" aria-expanded={notifOuvert} onClick={() => setNotifOuvert((v) => !v)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
          </button>
        </header>

        {notifOuvert ? <PanneauNotif data={data} maj={maj} flash={flash} fermer={() => setNotifOuvert(false)} /> : null}

        <nav className="tabs" aria-label="Onglets">
          {[["calendrier", "Calendrier"], ["programme", "Programme"], ["historique", "Historique"]].map(([k, l]) => (
            <button key={k} type="button" className={`tab${onglet === k ? " on" : ""}`} aria-current={onglet === k ? "page" : undefined} onClick={() => setOnglet(k)}>{l}</button>
          ))}
        </nav>

        {onglet === "calendrier" ? <Calendrier data={data} auj={auj} basculer={basculer} versProgramme={() => setOnglet("programme")} /> : null}
        {onglet === "programme" ? <Programme data={data} auj={auj} maj={maj} flash={flash} versCalendrier={() => setOnglet("calendrier")} /> : null}
        {onglet === "historique" ? <Historique data={data} auj={auj} /> : null}
      </div>
      <div className={`toast${toast.on ? " on" : ""}`} role="status">{toast.msg}</div>
    </>
  );
}

// ─── Rappels ──────────────────────────────────────────────────────────────────
function PanneauNotif({ data, maj, flash, fermer }) {
  const [r, setR] = useState(data.rappels);
  const [etat, setEtat] = useState("");
  const [enCours, setEnCours] = useState(false);
  const perm = pushDispo() ? Notification.permission : "unsupported";

  async function activer() {
    setEnCours(true); setEtat("");
    try {
      const p = await Notification.requestPermission();
      if (p !== "granted") { setEtat("Les notifications sont refusées. Autorisez-les pour WirdiApp dans les réglages du téléphone."); return; }
      const sub = await abonnementPush(true);
      const next = { ...data, rappels: { ...r, actif: true } };
      await envoyerAbonnement(next, sub);
      maj(() => next);
      flash("Rappels activés"); fermer();
    } catch (e) {
      setEtat(e.message === "service" ? "Le service de rappels n'est pas encore activé sur Vercel." : "Impossible d'activer les rappels pour l'instant. Réessayez plus tard.");
    } finally { setEnCours(false); }
  }
  async function desactiver() {
    setEnCours(true);
    try {
      const sub = await abonnementPush(false);
      if (sub) {
        await fetch("/api/abonner", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ abonnement: sub.toJSON() }) }).catch(() => {});
        await sub.unsubscribe();
      }
    } catch { /* rien à faire */ }
    maj((d) => ({ ...d, rappels: { ...r, actif: false } }));
    setEnCours(false); flash("Rappels désactivés"); fermer();
  }
  async function tester() {
    const reg = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    const ph = phraseDuJour(aujourdhui());
    const prog = resumeJours(data)[aujourdhui()];
    reg.showNotification("WirdiApp · Ton wird du jour", { body: `${prog ? `Aujourd'hui : ${prog}` : "C'est l'heure de ton wird."}\n« ${ph.texte} » (${ph.source})`, icon: "/icon-192.png", tag: "wirdi-test" });
  }

  if (perm === "unsupported" || iosHorsEcran()) {
    return (
      <div className="notif-panel">
        <p className="titre-sec">Rappels</p>
        <p className="muted">{iosHorsEcran() ? "Sur iPhone, les rappels marchent quand WirdiApp est ajoutée à l'écran d'accueil : dans Safari, touchez Partager, puis « Sur l'écran d'accueil », et ouvrez l'app depuis son icône." : "Ce navigateur ne reçoit pas de notifications."}</p>
      </div>
    );
  }
  return (
    <div className="notif-panel">
      <p className="titre-sec">Rappels</p>
      <p className="muted">Une notification à l'heure choisie, même appli fermée, avec ce que vous avez à faire et une phrase pour vous encourager.</p>
      <label className="champ">Rappel du matin<input type="time" value={r.matin} onChange={(e) => setR({ ...r, matin: e.target.value })} /></label>
      <label className="champ">Bilan du soir (facultatif)<input type="time" value={r.soir} onChange={(e) => setR({ ...r, soir: e.target.value })} /></label>
      {r.soir ? <button type="button" className="btn-sec" onClick={() => setR({ ...r, soir: "" })}>Pas de bilan du soir</button> : null}
      {etat ? <p className="encart" style={{ background: "#FFF4E5", color: "#7A4B00" }}>{etat}</p> : null}
      <button type="button" className="btn-princ" disabled={enCours} onClick={activer}>{data.rappels.actif ? "Enregistrer les heures" : "Activer les rappels"}</button>
      {perm === "granted" ? <button type="button" className="btn-sec" onClick={tester}>Voir un exemple de rappel</button> : null}
      {data.rappels.actif ? <button type="button" className="btn-sec" disabled={enCours} onClick={desactiver}>Désactiver les rappels</button> : null}
    </div>
  );
}

// ═══ Calendrier ═══════════════════════════════════════════════════════════════
function Calendrier({ data, auj, basculer, versProgramme }) {
  const [vue, setVue] = useState("jour");
  const [date, setDate] = useState(auj);
  const rien = !data.reglages.appr.length && !data.reglages.qadim.length;

  if (rien) {
    return (
      <div className="page">
        <div className="carte" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
          <p className="titre-sec">Bienvenue dans le nouveau WirdiApp</p>
          <p className="muted">Réglez votre apprentissage, votre Jadid et votre Qadim une seule fois : le calendrier se remplit ensuite tout seul, jour après jour.</p>
          <button type="button" className="btn-princ" onClick={versProgramme}>Régler mon programme</button>
        </div>
      </div>
    );
  }

  const ouvrir = (d) => { setDate(d); setVue("jour"); };
  return (
    <div className="page">
      <div className="seg" role="group" aria-label="Vue du calendrier">
        {[["jour", "Jour"], ["semaine", "Semaine"], ["mois", "Mois"]].map(([v, l]) => (
          <button key={v} type="button" className={vue === v ? "on" : ""} aria-pressed={vue === v} onClick={() => setVue(v)}>{l}</button>
        ))}
      </div>
      {vue === "jour" ? <VueJour data={data} auj={auj} date={date} setDate={setDate} basculer={basculer} /> : null}
      {vue === "semaine" ? <VueSemaine data={data} auj={auj} date={date} setDate={setDate} basculer={basculer} ouvrir={ouvrir} /> : null}
      {vue === "mois" ? <VueMois data={data} auj={auj} date={date} setDate={setDate} ouvrir={ouvrir} /> : null}
    </div>
  );
}

function VueJour({ data, auj, date, setDate, basculer }) {
  const j = journee(data, date);
  const f = data.faits[date] || {};
  const C = 2 * Math.PI * 23;
  const sous = date === auj ? "Aujourd'hui" : date === addDays(auj, 1) ? "Demain" : date === addDays(auj, -1) ? "Hier" : (date < auj ? "Jour passé" : "À venir");
  const message = !j.total ? "Rien de prévu ce jour-là" : j.n === j.total ? "Tout est fait, barak Allahu fik" : j.n === 0 ? "Rien de coché pour l'instant" : "Continuez, vous y êtes presque";
  return (
    <>
      <div className="nav-row">
        <button type="button" className="nav-btn" aria-label="Jour précédent" onClick={() => setDate(addDays(date, -1))}>‹</button>
        <button type="button" className="nav-mid" onClick={() => setDate(auj)} aria-label="Revenir à aujourd'hui">
          <p className="nav-titre">{dateLongue(date)}</p>
          <p className="nav-sous">{sous}</p>
        </button>
        <button type="button" className="nav-btn" aria-label="Jour suivant" onClick={() => setDate(addDays(date, 1))}>›</button>
      </div>

      {(() => { const ph = phraseDuJour(date); return (
        <figure style={{ background: "#1A3028", borderRadius: 16, padding: "14px 16px", color: "#fff" }}>
          <blockquote style={{ fontSize: 15, lineHeight: 1.45 }}>« {ph.texte} »</blockquote>
          <figcaption style={{ marginTop: 6, fontSize: 12, color: "#C8A96E" }}>{ph.source}</figcaption>
        </figure>
      ); })()}

      <div className="resume-jour">
        <svg width="56" height="56" viewBox="0 0 56 56" role="img" aria-label={`${j.n} sur ${j.total} faits`}>
          <circle cx="28" cy="28" r="23" fill="none" stroke="#D6EDE3" strokeWidth="6" />
          <circle cx="28" cy="28" r="23" fill="none" stroke="#3D7A5E" strokeWidth="6" strokeLinecap="round" strokeDasharray={`${j.total ? (C * j.n) / j.total : 0} ${C}`} transform="rotate(-90 28 28)" style={{ transition: "stroke-dasharray .4s" }} />
        </svg>
        <div>
          <p style={{ fontSize: 22, fontWeight: 700 }}>{j.n} / {j.total}</p>
          <p className="muted">{message}</p>
        </div>
      </div>

      <section className="carte c-appr" aria-label="Apprentissage">
        <div className="carte-tete"><p>Apprentissage · nouveau</p><p className="ar" lang="ar">حفظ</p></div>
        {j.appr ? (
          <Ligne fait={!!f.a} couleur="#C8A96E" titre={libelleAppr(j.appr)} sous={sousAppr(j.appr)} onClick={() => basculer(date, ["a"])} />
        ) : (
          <p className="vide-txt">{data.reglages.appr.length ? "Pas de nouveau ce jour-là : Jadid et Qadim seulement." : "Aucun apprentissage réglé."}</p>
        )}
      </section>

      <section className="carte c-jadid" aria-label="Jadid">
        <div className="carte-tete"><p>Jadid · révision du récent</p><p className="ar" lang="ar">جديد</p></div>
        {j.jadid ? (
          <Ligne fait={!!f.j} couleur="#2F6F8F" titre={j.jadid.libelle} sous={j.jadid.sous} onClick={() => basculer(date, ["j"])} />
        ) : null}
        {j.plus.map((x) => (
          <Ligne key={x.cle} fait={!!f[x.cle]} couleur="#2F6F8F" titre={x.libelle} sous={x.sous} onClick={() => basculer(date, [x.cle])} />
        ))}
        {!j.jadid && !j.plus.length ? <p className="vide-txt">Rien d'appris ces derniers jours.</p> : null}
      </section>

      <section className="carte c-qadim" aria-label="Qadim">
        <div className="carte-tete"><p>Qadim · révision</p><p className="ar" lang="ar">قديم</p></div>
        {j.qadim.hizbs.length ? j.qadim.hizbs.map((h, i) => (
          <Ligne key={i} fait={!!f["q" + i]} couleur="#3D7A5E" titre={h.libelle} sous={h.sous} onClick={() => basculer(date, ["q" + i])} />
        )) : (
          <p className="vide-txt">{data.reglages.qadim.length ? "Pas de Qadim ce jour-là." : "Aucun Qadim réglé."}</p>
        )}
      </section>
    </>
  );
}

const court = (t) => t.replace(" · versets ", " ").replace(/ à (\d)/, "–$1").replace(" en entier", "");

function VueSemaine({ data, auj, date, setDate, basculer, ouvrir }) {
  const lundi = lundiDe(date);
  const jours = Array.from({ length: 7 }, (_, i) => addDays(lundi, i));
  const complets = jours.filter((d) => statut(data, d, auj) === "fait").length;
  return (
    <>
      <div className="nav-row">
        <button type="button" className="nav-btn" aria-label="Semaine précédente" onClick={() => setDate(addDays(date, -7))}>‹</button>
        <button type="button" className="nav-mid" onClick={() => setDate(auj)} aria-label="Revenir à cette semaine">
          <p className="nav-titre">{fromIso(lundi).getDate()} – {dateCourte(addDays(lundi, 6))}</p>
          <p className="nav-sous">{pluriel(complets, "jour complet", "jours complets")} sur 7</p>
        </button>
        <button type="button" className="nav-btn" aria-label="Semaine suivante" onClick={() => setDate(addDays(date, 7))}>›</button>
      </div>
      {jours.map((d, i) => {
        const j = journee(data, d), f = data.faits[d] || {};
        const qCles = j.qadim.hizbs.map((_, k) => "q" + k);
        const qOn = qCles.length > 0 && qCles.every((k) => f[k]);
        return (
          <div key={d} className={`sem-ligne${d === auj ? " auj" : ""}`}>
            <button type="button" className="sem-jour" onClick={() => ouvrir(d)} aria-label={`Ouvrir ${dateLongue(d)}`}>
              <b>{JOURS_COURTS[i]}</b><span>{fromIso(d).getDate()}</span>
            </button>
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
              {j.appr ? (
                <button type="button" className={`puce a${f.a ? " on" : ""}`} aria-pressed={!!f.a} onClick={() => basculer(d, ["a"])}><span className="pc" /><span className="tx">Nouveau · {court(libelleAppr(j.appr))}</span></button>
              ) : j.repos ? (
                <span className="puce off"><span className="tx">Nouveau · pas ce jour-là</span></span>
              ) : null}
              {!j.total && !j.repos ? <span className="puce off"><span className="tx">Rien de prévu</span></span> : null}
              {j.clesJadid.length ? (() => {
                const on = j.clesJadid.every((k) => f[k]);
                const tx = j.jadid ? court(j.jadid.libelle) + (j.plus.length ? ` + ${j.plus.length}` : "") : pluriel(j.plus.length, "révision") + " en plus";
                return <button type="button" className={`puce j${on ? " on" : ""}`} aria-pressed={on} onClick={() => basculer(d, j.clesJadid)}><span className="pc" /><span className="tx">Jadid · {tx}</span></button>;
              })() : null}
              {qCles.length ? (
                <button type="button" className={`puce q${qOn ? " on" : ""}`} aria-pressed={qOn} onClick={() => basculer(d, qCles)}><span className="pc" /><span className="tx">Qadim · {j.qadim.hizbs.map((h) => h.libelle.replace(" en entier", "")).join(", ")}</span></button>
              ) : null}
            </div>
          </div>
        );
      })}
    </>
  );
}

function VueMois({ data, auj, date, setDate, ouvrir }) {
  const d0 = fromIso(date);
  const premier = iso(new Date(d0.getFullYear(), d0.getMonth(), 1));
  const nbJours = new Date(d0.getFullYear(), d0.getMonth() + 1, 0).getDate();
  const cases = [];
  for (let i = 0; i < jourSemaine(premier); i++) cases.push(null);
  for (let n = 0; n < nbJours; n++) cases.push(addDays(premier, n));
  let complets = 0, prevus = 0;
  const mots = { fait: "tout fait", partiel: "en partie", manque: "manqué", aFaire: "à faire", aVenir: "à venir", vide: "rien de prévu" };
  return (
    <>
      <div className="nav-row">
        <button type="button" className="nav-btn" aria-label="Mois précédent" onClick={() => setDate(iso(new Date(d0.getFullYear(), d0.getMonth() - 1, 1)))}>‹</button>
        <button type="button" className="nav-mid" onClick={() => setDate(auj)} aria-label="Revenir à ce mois">
          <p className="nav-titre">{MOIS[d0.getMonth()][0].toUpperCase() + MOIS[d0.getMonth()].slice(1)} {d0.getFullYear()}</p>
          <p className="nav-sous" id="mois-compte"> </p>
        </button>
        <button type="button" className="nav-btn" aria-label="Mois suivant" onClick={() => setDate(iso(new Date(d0.getFullYear(), d0.getMonth() + 1, 1)))}>›</button>
      </div>
      <div className="mois">
        <div className="mois-grille">{["L", "M", "M", "J", "V", "S", "D"].map((l, i) => <span key={i} className="mois-tete">{l}</span>)}</div>
        <div className="mois-grille">
          {cases.map((d, i) => {
            if (!d) return <span key={"v" + i} />;
            const s = statut(data, d, auj);
            if (d <= auj && s !== "vide") { prevus++; if (s === "fait") complets++; }
            const cl = s === "fait" ? "fait" : s === "partiel" ? "partiel" : s === "manque" ? "manque" : s === "vide" ? "" : "prevu";
            return (
              <button key={d} type="button" className={`jcase ${cl}${d === auj ? " auj" : ""}`} aria-label={`${dateLongue(d)}, ${mots[s]}`} onClick={() => ouvrir(d)}>{fromIso(d).getDate()}</button>
            );
          })}
        </div>
      </div>
      <p className="muted" style={{ textAlign: "center" }}>{prevus ? `${pluriel(complets, "jour complet", "jours complets")} sur ${prevus}` : "Pas encore de jour passé ce mois-ci"}</p>
      <div className="legende">
        <span><span style={{ width: 14, height: 14, borderRadius: "50%", background: "#3D7A5E" }} />Tout fait</span>
        <span><span style={{ width: 10, height: 10, borderRadius: "50%", border: "2px solid #C8A96E", background: "#FDF6EB" }} />En partie</span>
        <span><span style={{ width: 10, height: 10, borderRadius: "50%", border: "2px dashed #B5523B" }} />Manqué</span>
        <span><span style={{ width: 10, height: 10, borderRadius: "50%", border: "2px solid #1A3028" }} />Aujourd'hui</span>
      </div>
      <p className="muted">Touchez un jour pour l'ouvrir.</p>
    </>
  );
}

// ═══ Programme ════════════════════════════════════════════════════════════════
const DEFAUT_APPR = { unite: "versets", n: 5, jours: [1, 1, 1, 1, 1, 1, 0], ordre: "croissant" };
const DEFAUT_QADIM = { deJuz: 0, aJuz: 0, parJour: 2, jours: [1, 1, 1, 1, 1, 1, 1], plus: [] };
const derniere = (l, date) => { let p = null; for (const x of l) if (x.date <= date) p = x; return p || l[l.length - 1] || null; };

function brouillonDepuis(data, auj) {
  const r = data.reglages;
  const pa = derniere(r.appr, auj);
  const pos = pa ? positionAu(r, auj) : null;
  const pq = derniere(r.qadim, auj);
  return {
    appr: {
      ...DEFAUT_APPR, ...(pa ? { unite: pa.unite, n: pa.n, jours: pa.jours, ordre: pa.ordre } : {}),
      sourate: pos?.sourate ?? pa?.sourate ?? 67, verset: pos?.verset ?? pa?.verset ?? 1, page: pos?.page ?? pa?.page ?? 562,
    },
    jadid: r.jadid?.jours ?? 7,
    jadidPlus: r.jadid?.plus || [],
    qadim: { ...DEFAUT_QADIM, ...(pq ? { deJuz: pq.deJuz, aJuz: pq.aJuz, parJour: pq.parJour, jours: pq.jours, plus: pq.plus || [] } : {}) },
  };
}

function Programme({ data, auj, maj, flash, versCalendrier }) {
  const [b, setB] = useState(() => brouillonDepuis(data, auj));
  const [planning, setPlanning] = useState(false);
  if (planning) return <Planning data={data} auj={auj} maj={maj} flash={flash} retour={() => setPlanning(false)} />;

  const A = b.appr, Q = b.qadim;
  const setA = (o) => setB((x) => ({ ...x, appr: { ...x.appr, ...o } }));
  const setQ = (o) => setB((x) => ({ ...x, qadim: { ...x.qadim, ...o } }));
  const maxN = A.unite === "versets" ? 50 : 10;
  const motU = A.unite === "pages" ? (A.n > 1 ? "pages" : "page") : A.unite === "sourate" ? (A.n > 1 ? "sourates" : "sourate") : (A.n > 1 ? "versets" : "verset");
  const joursA = A.jours.filter(Boolean).length;
  const hizbs = hizbsDe(Q);
  const portions = portionsQadim(Q).length;
  const joursQ = Q.jours.filter(Boolean).length;
  const parQ = Math.min(Q.parJour, portions || 1);
  const motQ = Q.plus.length ? "portion" : "hizb";
  const tour = portions ? Math.ceil(portions / parQ) : 0;
  const totalV = VERSETS[A.sourate - 1];
  const sens = A.ordre === "decroissant";

  function sauver() {
    maj((d) => {
      const r = d.reglages;
      const pA = { date: auj, unite: A.unite, n: A.n, jours: A.jours, ordre: A.ordre, sourate: Number(A.sourate), verset: Number(A.verset), page: Number(A.page) };
      const pQ = { date: auj, deJuz: Number(Q.deJuz), aJuz: Number(Q.aJuz), parJour: Q.parJour, jours: Q.jours, plus: Q.plus };
      const meme = (x, y, cles) => x && cles.every((k) => JSON.stringify(x[k]) === JSON.stringify(y[k]));
      // Une nouvelle période seulement si quelque chose change ; celle du jour est remplacée.
      const ajoute = (liste, p, cles, pos) => {
        const der = liste[liste.length - 1];
        if (meme(der, p, cles) && (!pos || meme(pos, p, Object.keys(pos)))) return liste;
        return [...liste.filter((x) => x.date < auj), p];
      };
      const posAuj = positionAu(r, auj);
      const pos = posAuj ? (A.unite === "pages" ? { page: posAuj.page } : A.unite === "sourate" ? { sourate: posAuj.sourate } : { sourate: posAuj.sourate, verset: posAuj.verset }) : null;
      return {
        ...d,
        reglages: {
          appr: ajoute(r.appr, pA, ["unite", "n", "jours", "ordre"], pos),
          qadim: ajoute(r.qadim, pQ, ["deJuz", "aJuz", "parJour", "jours", "plus"], null),
          jadid: { jours: b.jadid, plus: b.jadidPlus },
        },
      };
    });
    flash("Programme enregistré");
    versCalendrier();
  }

  return (
    <div className="page">
      <div>
        <h1 style={{ fontSize: 22 }}>Mon programme</h1>
        <p className="muted" style={{ marginTop: 4 }}>Réglez une fois votre apprentissage et vos deux révisions : le calendrier se remplit tout seul.</p>
      </div>

      <section className="carte c-appr or" aria-labelledby="t-appr">
        <div className="carte-tete"><p id="t-appr">Apprentissage · nouveau</p><p className="ar" lang="ar">حفظ</p></div>
        <div className="corps">
          <div>
            <p className="lbl">J'apprends par</p>
            <div className="seg or" role="group" aria-label="Unité d'apprentissage">
              {[["pages", "Pages"], ["sourate", "Sourate"], ["versets", "Versets"]].map(([v, l]) => (
                <button key={v} type="button" className={A.unite === v ? "on" : ""} aria-pressed={A.unite === v} onClick={() => setA({ unite: v, n: v === "versets" ? 5 : 1 })}>{l}</button>
              ))}
            </div>
          </div>

          <div style={{ display: "flex", gap: 8 }}>
            {A.unite === "pages" ? (
              <label className="champ">Je commence à la page
                <select value={A.page} onChange={(e) => setA({ page: Number(e.target.value) })}>{PAGES.map((p) => <option key={p} value={p}>Page {p}</option>)}</select>
              </label>
            ) : (
              <label className="champ" style={{ flex: 1.5 }}>{A.unite === "sourate" ? "Je commence par" : "Sourate en cours"}
                <select value={A.sourate} onChange={(e) => setA({ sourate: Number(e.target.value), verset: 1 })}>{OPTIONS_SOURATES}</select>
              </label>
            )}
            {A.unite === "versets" ? (
              <label className="champ">À partir du verset
                <select value={Math.min(A.verset, totalV)} onChange={(e) => setA({ verset: Number(e.target.value) })}>
                  {Array.from({ length: totalV }, (_, i) => <option key={i} value={i + 1}>Verset {i + 1}</option>)}
                </select>
              </label>
            ) : null}
          </div>

          <Pas libelle="Nouveau par jour" valeur={`${A.n} ${motU}`} moins={() => setA({ n: Math.max(1, A.n - 1) })} plus={() => setA({ n: Math.min(maxN, A.n + 1) })}
            aide={joursA ? `${A.n * joursA} ${A.unite === "pages" ? "pages" : A.unite === "sourate" ? "sourates" : "versets"} par semaine` : "Aucun jour choisi"} />

          <div>
            <p className="lbl">Ensuite</p>
            <div className="seg or" role="group" aria-label="Ordre">
              <button type="button" className={!sens ? "on" : ""} aria-pressed={!sens} onClick={() => setA({ ordre: "croissant" })}>{A.unite === "pages" ? "Pages suivantes" : "Sourate suivante"}</button>
              <button type="button" className={sens ? "on" : ""} aria-pressed={sens} onClick={() => setA({ ordre: "decroissant" })}>{A.unite === "pages" ? "Pages d'avant" : "Sourate d'avant"}</button>
            </div>
            <p className="aide">{A.unite === "pages" ? "" : sens ? "Exemple : An-Nas, puis Al-Falaq, puis Al-Ikhlas…" : "Exemple : Al-Mulk, puis Al-Qalam, puis Al-Haqqah…"}</p>
          </div>

          <div>
            <p className="lbl">Jours d'apprentissage</p>
            <Puces7 valeurs={A.jours} classe="o" onChange={(jours) => setA({ jours })} />
            <p className="aide">Les jours sans nouveau, vous ne faites que le Jadid et le Qadim. Aucun jour choisi : pas d'apprentissage.</p>
          </div>

          <button type="button" className="btn-sec" style={{ borderColor: "#EDD9A3", color: "#6B5426", background: "#FFFCF6", display: "flex", justifyContent: "space-between", alignItems: "center" }} onClick={() => setPlanning(true)}>
            <span>Ajuster jour par jour</span><span aria-hidden="true">›</span>
          </button>
        </div>
      </section>

      <section className="carte c-jadid ble" aria-labelledby="t-jadid">
        <div className="carte-tete"><p id="t-jadid">Jadid · révision du récent</p><p className="ar" lang="ar">جديد</p></div>
        <div className="corps">
          <p className="muted" style={{ color: "#3E5560" }}>Ce que vous avez appris ces derniers jours, à réciter chaque jour pour le fixer avant qu'il passe dans le Qadim.</p>
          <Pas libelle="Revoir ce que j'ai appris sur" valeur={pluriel(b.jadid, "jour")} moins={() => setB((x) => ({ ...x, jadid: Math.max(1, x.jadid - 1) }))} plus={() => setB((x) => ({ ...x, jadid: Math.min(30, x.jadid + 1) }))} />
          <p className="encart" style={{ background: "#EDF5FA", color: "#245A75" }}>Au-delà de {pluriel(b.jadid, "jour")}, un passage appris quitte le Jadid. Pensez à l'ajouter à votre Qadim quand il est bien ancré.</p>
          <EnPlus liste={b.jadidPlus} onChange={(jadidPlus) => setB((x) => ({ ...x, jadidPlus }))} titre="En plus de ce que j'apprends" aide="Des sourates, des hizbs ou des pages que vous voulez aussi revoir chaque jour dans le Jadid." bouton="+ Ajouter au Jadid" c={{ fond: "#EDF5FA", bord: "#C9DDE8", encre: "#245A75", seg: "#E3EEF4" }} />
        </div>
      </section>

      <section className="carte c-qadim" aria-labelledby="t-qadim">
        <div className="carte-tete"><p id="t-qadim">Qadim · révision</p><p className="ar" lang="ar">قديم</p></div>
        <div className="corps">
          <div>
            <p className="lbl">Ce que je connais déjà</p>
            <div style={{ display: "flex", gap: 8 }}>
              <label className="champ">Du
                <select value={Q.deJuz} onChange={(e) => { const v = Number(e.target.value); setQ({ deJuz: v, aJuz: v && Q.aJuz ? Q.aJuz : v }); }}>
                  <option value={0}>Aucun</option>{Array.from({ length: 30 }, (_, i) => <option key={i} value={i + 1}>Juz {i + 1}</option>)}
                </select>
              </label>
              <label className="champ">Au
                <select value={Q.aJuz} onChange={(e) => { const v = Number(e.target.value); setQ({ aJuz: v, deJuz: v && Q.deJuz ? Q.deJuz : v }); }}>
                  <option value={0}>Aucun</option>{Array.from({ length: 30 }, (_, i) => <option key={i} value={i + 1}>Juz {i + 1}</option>)}
                </select>
              </label>
            </div>
            <p className="aide">{hizbs.length ? `Soit ${pluriel(hizbs.length, "hizb")} (Hizb ${hizbs[0]} à ${hizbs[hizbs.length - 1]}).` : Q.plus.length ? "Pas de Juz entier : seulement les ajouts ci-dessous." : "Pas de Qadim pour l'instant."}</p>
          </div>
          <EnPlus liste={Q.plus} onChange={(plus) => setQ({ plus })} titre="En plus des Juz" aide="Des sourates, des hizbs ou des pages que vous connaissez en dehors de ces Juz. Ils entrent dans le tour de révision." bouton="+ Ajouter au Qadim" c={{ fond: "#EBF7F1", bord: "#B8DECA", encre: "#2D5243", seg: "#D6EDE3" }} />
          {portions ? (
            <>
              <Pas libelle="Révision par jour" valeur={pluriel(parQ, motQ)} aide={`${Q.plus.length ? "Une portion = un hizb ou un ajout. " : ""}Tour complet en ${pluriel(tour, "jour")} de révision`}
                moins={() => setQ({ parJour: Math.max(1, Q.parJour - 1) })} plus={() => setQ({ parJour: Math.min(portions, 10, Q.parJour + 1) })} />
              <div>
                <p className="lbl">Jours de révision</p>
                <Puces7 valeurs={Q.jours} classe="v" onChange={(jours) => setQ({ jours })} />
              </div>
            </>
          ) : null}
        </div>
      </section>

      <div style={{ background: "#1A3028", borderRadius: 16, padding: 16, color: "#fff" }}>
        <p style={{ fontSize: 12, fontWeight: 700, letterSpacing: ".1em", textTransform: "uppercase", color: "#C8A96E" }}>Chaque jour, en résumé</p>
        <p style={{ marginTop: 8, fontSize: 15, lineHeight: 1.45 }}>
          {joursA ? `Nouveau : ${A.n} ${motU}, ${joursA} jours sur 7. ` : "Pas de nouveau. "}
          Jadid : les {pluriel(b.jadid, "dernier jour", "derniers jours")}{b.jadidPlus.length ? `, plus ${pluriel(b.jadidPlus.length, "révision")} en plus` : ""}.{" "}
          {portions ? `Qadim : ${pluriel(parQ, motQ)}, ${joursQ} jours sur 7, tour complet en ${pluriel(tour, "jour")} de révision.` : "Pas de Qadim."}
        </p>
      </div>

      <button type="button" className="btn-princ" onClick={sauver}>Enregistrer et voir mon calendrier</button>
      <p className="muted" style={{ textAlign: "center" }}>Les jours déjà passés gardent leur programme.</p>
    </div>
  );
}

// ─── Jadid : révisions en plus ────────────────────────────────────────────────
function EnPlus({ liste, onChange, titre, aide, bouton, c }) {
  const [type, setType] = useState("sourate");
  const [s, setS] = useState(67);
  const [h, setH] = useState(59);
  const [de, setDe] = useState(582);
  const [a, setA] = useState(583);
  const libelle = (x) => x.type === "hizb" ? `Hizb ${x.h}` : x.type === "pages" ? (x.de === x.a ? `Page ${x.de}` : `Pages ${x.de} à ${x.a}`) : nomSourate(x.s);
  function ajouter() {
    const x = type === "hizb" ? { type, h: Number(h) } : type === "pages" ? { type, de: Math.min(de, a), a: Math.max(de, a) } : { type, s: Number(s) };
    if (liste.some((y) => JSON.stringify(y) === JSON.stringify(x))) return;
    onChange([...liste, x]);
  }
  return (
    <div>
      <p className="lbl">{titre}</p>
      <p className="aide" style={{ marginTop: -4, marginBottom: 10 }}>{aide}</p>
      {liste.length ? (
        <ul style={{ listStyle: "none", display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
          {liste.map((x, i) => (
            <li key={i} style={{ display: "flex", alignItems: "center", gap: 2, paddingLeft: 12, borderRadius: 20, background: c.fond, border: `1.5px solid ${c.bord}`, fontSize: 13, fontWeight: 600, color: c.encre }}>
              {libelle(x)}
              <button type="button" aria-label={`Retirer ${libelle(x)}`} onClick={() => onChange(liste.filter((_, k) => k !== i))} style={{ width: 36, height: 36, border: "none", background: "none", color: c.encre, fontSize: 18 }}>×</button>
            </li>
          ))}
        </ul>
      ) : null}
      <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 12, borderRadius: 12, border: `1.5px dashed ${c.bord}` }}>
        <div className="seg" style={{ background: c.seg }} role="group" aria-label="Type à ajouter">
          {[["sourate", "Sourate"], ["hizb", "Hizb"], ["pages", "Pages"]].map(([v, l]) => (
            <button key={v} type="button" className={type === v ? "on" : ""} aria-pressed={type === v} style={type === v ? null : { color: c.encre }} onClick={() => setType(v)}>{l}</button>
          ))}
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
          {type === "sourate" ? <label className="champ">Sourate<select value={s} onChange={(e) => setS(Number(e.target.value))}>{OPTIONS_SOURATES}</select></label> : null}
          {type === "hizb" ? <label className="champ">Hizb<select value={h} onChange={(e) => setH(Number(e.target.value))}>{Array.from({ length: 60 }, (_, i) => <option key={i} value={i + 1}>Hizb {i + 1} (Juz {Math.ceil((i + 1) / 2)})</option>)}</select></label> : null}
          {type === "pages" ? (
            <>
              <label className="champ">De la page<select value={de} onChange={(e) => setDe(Number(e.target.value))}>{PAGES.map((p) => <option key={p} value={p}>{p}</option>)}</select></label>
              <label className="champ">À la page<select value={a} onChange={(e) => setA(Number(e.target.value))}>{PAGES.map((p) => <option key={p} value={p}>{p}</option>)}</select></label>
            </>
          ) : null}
        </div>
        <button type="button" className="btn-sec" style={{ borderColor: c.bord, color: c.encre }} onClick={ajouter}>{bouton}</button>
      </div>
    </div>
  );
}

// ─── Apprentissage jour par jour ──────────────────────────────────────────────
function Planning({ data, auj, maj, flash, retour }) {
  const [ouvert, setOuvert] = useState(null);
  const [f, setF] = useState(null);
  const dates = Array.from({ length: 14 }, (_, i) => addDays(auj, i));

  function editer(d) {
    if (ouvert === d) { setOuvert(null); return; }
    const it = apprDuJour(data, d) || apprProgramme(data.reglages, d);
    const base = { type: "versets", sourate: 67, de: 1, a: 5, pageDe: 562, pageA: 562, sourateSeule: 67 };
    if (it?.type === "versets") Object.assign(base, { type: "versets", sourate: it.sourate, de: it.de, a: it.a });
    if (it?.type === "pages") Object.assign(base, { type: "pages", pageDe: it.de, pageA: it.a });
    if (it?.type === "sourate") Object.assign(base, { type: "sourate", sourateSeule: it.liste[0] });
    setF(base); setOuvert(d);
  }
  function ajuster(d, val) {
    maj((x) => { const a = { ...x.ajustements }; if (val === null) delete a[d]; else a[d] = val; return { ...x, ajustements: a }; });
    setOuvert(null); flash(val === null ? "Programme rétabli pour ce jour" : "Jour ajusté");
  }
  function valider(d) {
    if (f.type === "pages") ajuster(d, { type: "pages", de: Math.min(f.pageDe, f.pageA), a: Math.max(f.pageDe, f.pageA) });
    else if (f.type === "sourate") ajuster(d, { type: "sourate", liste: [Number(f.sourateSeule)] });
    else ajuster(d, { type: "versets", sourate: Number(f.sourate), de: Math.min(f.de, f.a), a: Math.max(f.de, f.a) });
  }
  const totalV = f ? VERSETS[f.sourate - 1] : 0;

  return (
    <div className="page">
      <div className="nav-row">
        <button type="button" className="nav-btn" aria-label="Retour au programme" onClick={retour}>‹</button>
        <div style={{ flex: 1 }}>
          <p className="nav-titre">Apprentissage jour par jour</p>
          <p className="nav-sous">Les 14 prochains jours</p>
        </div>
      </div>
      <p className="muted">Le programme a rempli chaque jour. Modifiez un jour pour indiquer exactement les pages, la sourate ou les versets à apprendre. Le Jadid et le Qadim suivent tout seuls.</p>
      {dates.map((d) => {
        const it = apprDuJour(data, d);
        const ajuste = !!data.ajustements[d];
        const ouv = ouvert === d;
        return (
          <div key={d} className="carte or" style={{ borderColor: ouv ? "#C8A96E" : d === auj ? "#1A3028" : "#D6EDE3" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px" }}>
              <div style={{ width: 44, flexShrink: 0, textAlign: "center" }}>
                <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".06em", textTransform: "uppercase", color: "#4F7A66" }}>{JOURS_COURTS[jourSemaine(d)]}</p>
                <p style={{ fontSize: 18, fontWeight: 700 }}>{fromIso(d).getDate()}</p>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                {it && it.type !== "repos" ? (
                  <>
                    <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 10, background: "#FDF6EB", color: "#8A6A2E" }}>{it.type === "pages" ? "Pages" : it.type === "sourate" ? "Sourate" : "Versets"}{ajuste ? " · ajusté" : ""}</span>
                    <p style={{ marginTop: 4, fontSize: 14, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{libelleAppr(it)}</p>
                  </>
                ) : (
                  <>
                    <p style={{ fontSize: 14, fontWeight: 600, color: "#4F7A66" }}>Pas de nouveau{ajuste ? " · ajusté" : ""}</p>
                    <p style={{ fontSize: 12, color: "#5F7368", marginTop: 2 }}>Jadid et Qadim seulement</p>
                  </>
                )}
              </div>
              <button type="button" className="btn-sec" style={{ borderColor: "#EDD9A3", color: "#6B5426" }} aria-expanded={ouv} onClick={() => editer(d)}>{ouv ? "Fermer" : it && it.type !== "repos" ? "Modifier" : "Ajouter"}</button>
            </div>
            {ouv && f ? (
              <div style={{ padding: "12px 14px 14px", borderTop: "1px solid #F5EBD6", background: "#FFFCF6", display: "flex", flexDirection: "column", gap: 10 }}>
                <div className="seg or" role="group" aria-label="Type">
                  {[["versets", "Versets"], ["pages", "Pages"], ["sourate", "Sourate"]].map(([v, l]) => (
                    <button key={v} type="button" className={f.type === v ? "on" : ""} aria-pressed={f.type === v} onClick={() => setF({ ...f, type: v })}>{l}</button>
                  ))}
                </div>
                {f.type === "versets" ? (
                  <>
                    <label className="champ">Sourate<select value={f.sourate} onChange={(e) => setF({ ...f, sourate: Number(e.target.value), de: 1, a: Math.min(5, VERSETS[Number(e.target.value) - 1]) })}>{OPTIONS_SOURATES}</select></label>
                    <div style={{ display: "flex", gap: 8 }}>
                      <label className="champ">Du verset<select value={f.de} onChange={(e) => setF({ ...f, de: Number(e.target.value) })}>{Array.from({ length: totalV }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></label>
                      <label className="champ">Au verset<select value={f.a} onChange={(e) => setF({ ...f, a: Number(e.target.value) })}>{Array.from({ length: totalV }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></label>
                    </div>
                  </>
                ) : null}
                {f.type === "pages" ? (
                  <div style={{ display: "flex", gap: 8 }}>
                    <label className="champ">De la page<select value={f.pageDe} onChange={(e) => setF({ ...f, pageDe: Number(e.target.value) })}>{PAGES.map((p) => <option key={p} value={p}>{p}</option>)}</select></label>
                    <label className="champ">À la page<select value={f.pageA} onChange={(e) => setF({ ...f, pageA: Number(e.target.value) })}>{PAGES.map((p) => <option key={p} value={p}>{p}</option>)}</select></label>
                  </div>
                ) : null}
                {f.type === "sourate" ? (
                  <label className="champ">Sourate entière<select value={f.sourateSeule} onChange={(e) => setF({ ...f, sourateSeule: Number(e.target.value) })}>{OPTIONS_SOURATES}</select></label>
                ) : null}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button type="button" className="btn-princ" style={{ flex: 1, minHeight: 44, fontSize: 14 }} onClick={() => valider(d)}>Valider</button>
                  <button type="button" className="btn-sec" onClick={() => ajuster(d, { type: "repos" })}>Pas de nouveau</button>
                  {ajuste ? <button type="button" className="btn-sec" onClick={() => ajuster(d, null)}>Revenir au programme</button> : null}
                </div>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

// ═══ Historique ═══════════════════════════════════════════════════════════════
function Historique({ data, auj }) {
  const [periode, setPeriode] = useState("mois");
  const [ouverte, setOuverte] = useState(0);
  const s = series(data, auj);
  const d0 = fromIso(auj);
  const debut = periode === "mois" ? iso(new Date(d0.getFullYear(), d0.getMonth(), 1)) : addDays(auj, -89);
  const reg = regularite(data, debut, auj);
  const pq = derniere(data.reglages.qadim, auj);
  const hz = hizbsDe(pq);
  const prochain = (() => { for (let i = 0; i < 30; i++) { const j = journee(data, addDays(auj, i)); if (j.appr) return j.appr; } return null; })();
  const ancien = Object.entries(ancienSuivi()).sort(([a], [b]) => b.localeCompare(a));
  const lundi = lundiDe(auj);
  const semaines = Array.from({ length: 6 }, (_, k) => {
    const l = addDays(lundi, -7 * k);
    const jours = Array.from({ length: 7 }, (_, i) => addDays(l, i));
    let n = 0, t = 0;
    const st = jours.map((d) => {
      if (d <= auj) { const j = journee(data, d); n += j.n; t += j.total; }
      return d > auj ? "" : statut(data, d, auj);
    });
    const r = regularite(data, l, jours[6] > auj ? auj : jours[6]);
    return { l, jours, st, pct: t ? Math.round((n / t) * 100) : null, r };
  }).filter((w, k) => k === 0 || w.pct !== null);
  const ets = etapes(data).slice(0, 8);
  const r3 = (x) => (x[1] ? `${x[0]} / ${x[1]} ${x[1] > 1 ? "jours" : "jour"} · ${Math.round((x[0] / x[1]) * 100)} %` : "rien de prévu");

  return (
    <div className="page">
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
        <div className="stat" style={{ background: "#1A3028", color: "#fff" }}>
          <b style={{ color: "#C8A96E" }}>Série en cours</b>
          <p className="gros">{s.enCours.n} <span>{s.enCours.n > 1 ? "jours" : "jour"}</span></p>
          <p style={{ fontSize: 12, color: "#B8DECA", marginTop: 6 }}>{s.enCours.n ? `Tout fait chaque jour depuis le ${dateCourte(s.enCours.de)}` : "Complétez une journée pour la lancer"}</p>
        </div>
        <div className="stat" style={{ background: "#fff", border: "1.5px solid #D6EDE3" }}>
          <b style={{ color: "#4F7A66" }}>Meilleure série</b>
          <p className="gros">{s.meilleure.n} <span>{s.meilleure.n > 1 ? "jours" : "jour"}</span></p>
          <p className="muted" style={{ fontSize: 12, marginTop: 6 }}>{s.meilleure.n ? `Du ${dateCourte(s.meilleure.de)} au ${dateCourte(s.meilleure.a)}` : "Pas encore de série"}</p>
        </div>
      </div>

      <section className="carte" style={{ padding: 16 }} aria-labelledby="t-memo">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <h2 id="t-memo" className="titre-sec">Ma mémorisation</h2>
          <p lang="ar" style={{ fontFamily: "Amiri, serif", fontSize: 16, color: "#8A6A2E" }}>حفظ</p>
        </div>
        <p style={{ marginTop: 10, fontSize: 26, fontWeight: 700 }}>{pluriel(hz.length, "hizb")} <span style={{ fontSize: 15, fontWeight: 600, color: "#4F7A66" }}>dans le Qadim</span></p>
        <div className="barre" style={{ marginTop: 10, height: 10 }} role="img" aria-label={`${hz.length} hizbs sur 60`}><div style={{ width: `${(hz.length / 60) * 100}%`, background: "#3D7A5E" }} /></div>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6, fontSize: 12, color: "#4F7A66" }}>
          <span>{hz.length ? `Juz ${Math.min(pq.deJuz, pq.aJuz)} à ${Math.max(pq.deJuz, pq.aJuz)}` : "Aucun Juz réglé"}{pq?.plus?.length ? ` + ${pluriel(pq.plus.length, "ajout")}` : ""}</span><span>{Math.round((hz.length / 60) * 100)} % du Coran</span>
        </div>
        {prochain ? <p className="encart" style={{ marginTop: 12, background: "#FDF6EB", color: "#6B5426" }}>En cours : {libelleAppr(prochain)}.</p> : null}
      </section>

      <section className="carte" style={{ padding: 16 }} aria-labelledby="t-reg">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <h2 id="t-reg" className="titre-sec">Régularité</h2>
          <div className="seg" style={{ background: "#EBF7F1", padding: 3 }} role="group" aria-label="Période">
            {[["mois", "Ce mois"], ["trois", "3 mois"]].map(([v, l]) => (
              <button key={v} type="button" className={periode === v ? "on" : ""} style={{ minHeight: 34, padding: "0 10px", fontSize: 12 }} aria-pressed={periode === v} onClick={() => setPeriode(v)}>{l}</button>
            ))}
          </div>
        </div>
        <div style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: 14 }}>
          {[["Nouveau", reg.appr, "#C8A96E"], ["Jadid", reg.jadid, "#2F6F8F"], ["Qadim", reg.qadim, "#3D7A5E"]].map(([nom, x, c]) => (
            <div key={nom}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}><span style={{ fontWeight: 600 }}>{nom}</span><span style={{ color: "#4F7A66" }}>{r3(x)}</span></div>
              <div className="barre" style={{ marginTop: 6 }}><div style={{ width: `${x[1] ? (x[0] / x[1]) * 100 : 0}%`, background: c }} /></div>
            </div>
          ))}
        </div>
      </section>

      <section style={{ display: "flex", flexDirection: "column", gap: 8 }} aria-labelledby="t-sem">
        <h2 id="t-sem" className="titre-sec" style={{ marginTop: 4 }}>Semaines</h2>
        {semaines.map((w, k) => (
          <div key={w.l} className="carte">
            <button type="button" aria-expanded={ouverte === k} onClick={() => setOuverte(ouverte === k ? -1 : k)} style={{ width: "100%", minHeight: 60, display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", background: "none", border: "none", textAlign: "left" }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 14, fontWeight: 600 }}>{fromIso(w.l).getDate()} – {dateCourte(w.jours[6])}{k === 0 ? " · en cours" : ""}</span>
                <span style={{ display: "flex", gap: 4, marginTop: 6 }}>{w.st.map((x, i) => <span key={i} className={`carre ${x === "aFaire" ? "" : x}`} />)}</span>
              </span>
              <span style={{ fontSize: 15, fontWeight: 700 }}>{w.pct === null ? "–" : `${w.pct} %`}</span>
              <span aria-hidden="true" style={{ fontSize: 20, color: "#4F7A66", transform: `rotate(${ouverte === k ? 90 : 0}deg)` }}>›</span>
            </button>
            {ouverte === k ? (
              <div style={{ padding: "4px 14px 14px", display: "flex", flexDirection: "column", gap: 8, borderTop: "1px solid #EBF7F1", fontSize: 13 }}>
                <p style={{ marginTop: 8 }}><span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 3, background: "#C8A96E", marginRight: 8 }} /><strong>Nouveau</strong> · {r3(w.r.appr)}</p>
                <p><span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 3, background: "#2F6F8F", marginRight: 8 }} /><strong>Jadid</strong> · {r3(w.r.jadid)}</p>
                <p><span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 3, background: "#3D7A5E", marginRight: 8 }} /><strong>Qadim</strong> · {r3(w.r.qadim)}</p>
              </div>
            ) : null}
          </div>
        ))}
        <div className="legende" style={{ marginTop: 2 }}>
          <span><span className="carre fait" style={{ width: 12, height: 12 }} />Tout fait</span>
          <span><span className="carre partiel" style={{ width: 12, height: 12 }} />En partie</span>
          <span><span className="carre manque" style={{ width: 12, height: 12 }} />Manqué</span>
        </div>
      </section>

      <section className="carte" style={{ padding: 16 }} aria-labelledby="t-etapes">
        <h2 id="t-etapes" className="titre-sec" style={{ marginBottom: 12 }}>Étapes franchies</h2>
        {ets.length ? (
          <ol style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 14 }}>
            {ets.map((e, i) => (
              <li key={i} style={{ display: "flex", gap: 12 }}>
                <span style={{ width: 10, height: 10, marginTop: 5, borderRadius: "50%", background: e.type === "qadim" ? "#3D7A5E" : "#C8A96E", flexShrink: 0 }} />
                <span><span style={{ display: "block", fontSize: 14, fontWeight: 600 }}>{e.texte}</span><span style={{ fontSize: 12, color: "#4F7A66" }}>{dateLongue(e.date)}</span></span>
              </li>
            ))}
          </ol>
        ) : <p className="muted">Une sourate terminée ou un tour complet du Qadim apparaîtra ici.</p>}
      </section>

      {ancien.length ? (
        <section className="carte" style={{ padding: 16 }} aria-labelledby="t-ancien">
          <h2 id="t-ancien" className="titre-sec">Ancien suivi</h2>
          <p className="muted" style={{ marginTop: 4 }}>Vos semaines d'avant la mise à jour, conservées.</p>
          <ul style={{ listStyle: "none", marginTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
            {ancien.slice(0, 12).map(([k, w]) => {
              const sch = w.schedule || {}, fait = w.itemDone || {};
              const tot = Object.values(sch).flat().length;
              const ok = Object.entries(sch).reduce((n, [d, l]) => n + (l || []).filter((it) => (fait[d] || []).includes(it.id)).length, 0);
              return <li key={k} style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}><span>Semaine {k.split("-W")[1]} · {k.split("-W")[0]}</span><span style={{ color: "#4F7A66" }}>{ok} / {tot} validées</span></li>;
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
