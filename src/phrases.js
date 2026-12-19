// Phrases inspirantes pour les rappels et l'accueil : versets (sens rendu en
// français) et hadiths authentiques, avec leur source.
export const PHRASES = [
  { texte: "Nous avons rendu le Coran facile pour la méditation. Y a-t-il quelqu'un pour s'en souvenir ?", source: "Al-Qamar, 54:17" },
  { texte: "C'est par l'évocation d'Allah que les cœurs s'apaisent.", source: "Ar-Ra'd, 13:28" },
  { texte: "Et récite le Coran lentement et clairement.", source: "Al-Muzzammil, 73:4" },
  { texte: "Et dis : « Mon Seigneur, accroît ma science. »", source: "Ta-Ha, 20:114" },
  { texte: "Lis, au nom de ton Seigneur qui a créé.", source: "Al-Alaq, 96:1" },
  { texte: "Allah n'impose à aucune âme une charge au-delà de sa capacité.", source: "Al-Baqara, 2:286" },
  { texte: "À côté de la difficulté est, certes, une facilité.", source: "Ash-Sharh, 94:6" },
  { texte: "Souvenez-vous de Moi, Je Me souviendrai de vous.", source: "Al-Baqara, 2:152" },
  { texte: "Un Livre béni que Nous avons fait descendre vers toi, afin qu'ils méditent ses versets.", source: "Sad, 38:29" },
  { texte: "C'est Nous qui avons fait descendre le Rappel, et c'est Nous qui en sommes les gardiens.", source: "Al-Hijr, 15:9" },
  { texte: "Le meilleur d'entre vous est celui qui apprend le Coran et l'enseigne.", source: "Hadith rapporté par Al-Bukhari" },
  { texte: "Lisez le Coran, car il viendra le Jour de la Résurrection intercéder pour ses compagnons.", source: "Hadith rapporté par Muslim" },
  { texte: "Celui qui récite le Coran avec difficulté, en butant, aura une double récompense.", source: "Hadith rapporté par Al-Bukhari et Muslim" },
  { texte: "Les œuvres les plus aimées d'Allah sont les plus régulières, même si elles sont peu nombreuses.", source: "Hadith rapporté par Al-Bukhari et Muslim" },
  { texte: "Révisez sans cesse le Coran : il s'échappe plus vite que le chameau de son entrave.", source: "Hadith rapporté par Al-Bukhari et Muslim" },
  { texte: "Pour chaque lettre lue du Livre d'Allah, une bonne action, et la bonne action vaut dix fois autant.", source: "Hadith rapporté par At-Tirmidhi" },
  { texte: "On dira au compagnon du Coran : lis, élève-toi et récite comme tu récitais ici-bas.", source: "Hadith rapporté par Abu Dawud et At-Tirmidhi" },
];

/** La phrase d'un jour donné ("AAAA-MM-JJ"), la même toute la journée. */
export function phraseDuJour(date, decalage = 0) {
  const n = Number(date.replace(/-/g, "")) + decalage;
  return PHRASES[n % PHRASES.length];
}
