// Données du Coran (Mushaf de Médine, 604 pages).
export const HIZBS = Array.from({ length: 60 }, (_, i) => ({
  id: `h${i + 1}`, label: `Hizb ${i + 1}`, juz: Math.ceil((i + 1) / 2),
}));

export const SOURATES = [
  { id:"s1",label:"Al-Fatiha (1)",pages:"1"},{ id:"s2",label:"Al-Baqara (2)",pages:"2–49"},
  { id:"s3",label:"Al-Imran (3)",pages:"50–76"},{ id:"s4",label:"An-Nisa (4)",pages:"77–106"},
  { id:"s5",label:"Al-Ma'ida (5)",pages:"106–127"},{ id:"s6",label:"Al-An'am (6)",pages:"128–150"},
  { id:"s7",label:"Al-A'raf (7)",pages:"151–176"},{ id:"s8",label:"Al-Anfal (8)",pages:"177–186"},
  { id:"s9",label:"At-Tawbah (9)",pages:"187–207"},{ id:"s10",label:"Yunus (10)",pages:"208–221"},
  { id:"s11",label:"Hud (11)",pages:"221–235"},{ id:"s12",label:"Yusuf (12)",pages:"235–248"},
  { id:"s13",label:"Ar-Ra'd (13)",pages:"249–255"},{ id:"s14",label:"Ibrahim (14)",pages:"255–261"},
  { id:"s15",label:"Al-Hijr (15)",pages:"262–267"},{ id:"s16",label:"An-Nahl (16)",pages:"267–281"},
  { id:"s17",label:"Al-Isra (17)",pages:"282–293"},{ id:"s18",label:"Al-Kahf (18)",pages:"293–304"},
  { id:"s19",label:"Maryam (19)",pages:"305–312"},{ id:"s20",label:"Ta-Ha (20)",pages:"312–321"},
  { id:"s21",label:"Al-Anbiya (21)",pages:"322–331"},{ id:"s22",label:"Al-Hajj (22)",pages:"332–341"},
  { id:"s23",label:"Al-Mu'minun (23)",pages:"342–349"},{ id:"s24",label:"An-Nur (24)",pages:"350–359"},
  { id:"s25",label:"Al-Furqan (25)",pages:"359–366"},{ id:"s26",label:"Ash-Shu'ara (26)",pages:"367–376"},
  { id:"s27",label:"An-Naml (27)",pages:"377–385"},{ id:"s28",label:"Al-Qasas (28)",pages:"385–396"},
  { id:"s29",label:"Al-Ankabut (29)",pages:"396–404"},{ id:"s30",label:"Ar-Rum (30)",pages:"404–411"},
  { id:"s31",label:"Luqman (31)",pages:"411–414"},{ id:"s32",label:"As-Sajdah (32)",pages:"415–417"},
  { id:"s33",label:"Al-Ahzab (33)",pages:"418–427"},{ id:"s34",label:"Saba (34)",pages:"428–434"},
  { id:"s35",label:"Fatir (35)",pages:"434–440"},{ id:"s36",label:"Ya-Sin (36)",pages:"440–445"},
  { id:"s37",label:"As-Saffat (37)",pages:"446–452"},{ id:"s38",label:"Sad (38)",pages:"453–458"},
  { id:"s39",label:"Az-Zumar (39)",pages:"458–467"},{ id:"s40",label:"Ghafir (40)",pages:"467–476"},
  { id:"s41",label:"Fussilat (41)",pages:"477–482"},{ id:"s42",label:"Ash-Shura (42)",pages:"483–489"},
  { id:"s43",label:"Az-Zukhruf (43)",pages:"489–495"},{ id:"s44",label:"Ad-Dukhan (44)",pages:"496–498"},
  { id:"s45",label:"Al-Jathiyah (45)",pages:"499–502"},{ id:"s46",label:"Al-Ahqaf (46)",pages:"502–506"},
  { id:"s47",label:"Muhammad (47)",pages:"507–510"},{ id:"s48",label:"Al-Fath (48)",pages:"511–515"},
  { id:"s49",label:"Al-Hujurat (49)",pages:"515–517"},{ id:"s50",label:"Qaf (50)",pages:"518–520"},
  { id:"s51",label:"Adh-Dhariyat (51)",pages:"520–523"},{ id:"s52",label:"At-Tur (52)",pages:"523–525"},
  { id:"s53",label:"An-Najm (53)",pages:"526–528"},{ id:"s54",label:"Al-Qamar (54)",pages:"528–531"},
  { id:"s55",label:"Ar-Rahman (55)",pages:"531–534"},{ id:"s56",label:"Al-Waqi'ah (56)",pages:"534–537"},
  { id:"s57",label:"Al-Hadid (57)",pages:"537–541"},{ id:"s58",label:"Al-Mujadila (58)",pages:"542–545"},
  { id:"s59",label:"Al-Hashr (59)",pages:"545–548"},{ id:"s60",label:"Al-Mumtahanah (60)",pages:"549–551"},
  { id:"s61",label:"As-Saf (61)",pages:"551–552"},{ id:"s62",label:"Al-Jumu'ah (62)",pages:"553–554"},
  { id:"s63",label:"Al-Munafiqun (63)",pages:"554–555"},{ id:"s64",label:"At-Taghabun (64)",pages:"556–557"},
  { id:"s65",label:"At-Talaq (65)",pages:"558–559"},{ id:"s66",label:"At-Tahrim (66)",pages:"560–561"},
  { id:"s67",label:"Al-Mulk (67)",pages:"562–564"},{ id:"s68",label:"Al-Qalam (68)",pages:"564–566"},
  { id:"s69",label:"Al-Haqqah (69)",pages:"566–568"},{ id:"s70",label:"Al-Ma'arij (70)",pages:"568–570"},
  { id:"s71",label:"Nuh (71)",pages:"570–571"},{ id:"s72",label:"Al-Jinn (72)",pages:"572–573"},
  { id:"s73",label:"Al-Muzzammil (73)",pages:"574–575"},{ id:"s74",label:"Al-Muddaththir (74)",pages:"575–577"},
  { id:"s75",label:"Al-Qiyamah (75)",pages:"577–578"},{ id:"s76",label:"Al-Insan (76)",pages:"578–580"},
  { id:"s77",label:"Al-Mursalat (77)",pages:"580–581"},{ id:"s78",label:"An-Naba (78)",pages:"582–583"},
  { id:"s79",label:"An-Nazi'at (79)",pages:"583–584"},{ id:"s80",label:"Abasa (80)",pages:"585"},
  { id:"s81",label:"At-Takwir (81)",pages:"586"},{ id:"s82",label:"Al-Infitar (82)",pages:"587"},
  { id:"s83",label:"Al-Mutaffifin (83)",pages:"587–589"},{ id:"s84",label:"Al-Inshiqaq (84)",pages:"589"},
  { id:"s85",label:"Al-Buruj (85)",pages:"590"},{ id:"s86",label:"At-Tariq (86)",pages:"591"},
  { id:"s87",label:"Al-A'la (87)",pages:"591–592"},{ id:"s88",label:"Al-Ghashiyah (88)",pages:"592"},
  { id:"s89",label:"Al-Fajr (89)",pages:"593–594"},{ id:"s90",label:"Al-Balad (90)",pages:"594"},
  { id:"s91",label:"Ash-Shams (91)",pages:"595"},{ id:"s92",label:"Al-Layl (92)",pages:"595–596"},
  { id:"s93",label:"Ad-Duha (93)",pages:"596"},{ id:"s94",label:"Ash-Sharh (94)",pages:"596"},
  { id:"s95",label:"At-Tin (95)",pages:"597"},{ id:"s96",label:"Al-Alaq (96)",pages:"597–598"},
  { id:"s97",label:"Al-Qadr (97)",pages:"598"},{ id:"s98",label:"Al-Bayyinah (98)",pages:"598–599"},
  { id:"s99",label:"Az-Zalzalah (99)",pages:"599"},{ id:"s100",label:"Al-Adiyat (100)",pages:"599–600"},
  { id:"s101",label:"Al-Qari'ah (101)",pages:"600"},{ id:"s102",label:"At-Takathur (102)",pages:"600"},
  { id:"s103",label:"Al-Asr (103)",pages:"601"},{ id:"s104",label:"Al-Humazah (104)",pages:"601"},
  { id:"s105",label:"Al-Fil (105)",pages:"601"},{ id:"s106",label:"Quraysh (106)",pages:"602"},
  { id:"s107",label:"Al-Ma'un (107)",pages:"602"},{ id:"s108",label:"Al-Kawthar (108)",pages:"602"},
  { id:"s109",label:"Al-Kafirun (109)",pages:"603"},{ id:"s110",label:"An-Nasr (110)",pages:"603"},
  { id:"s111",label:"Al-Masad (111)",pages:"603"},{ id:"s112",label:"Al-Ikhlas (112)",pages:"604"},
  { id:"s113",label:"Al-Falaq (113)",pages:"604"},{ id:"s114",label:"An-Nas (114)",pages:"604"},
];

/** Nombre de versets de chaque sourate (index 0 = Al-Fatiha). */
export const VERSETS = [7,286,200,176,120,165,206,75,129,109,123,111,43,52,99,128,111,110,98,135,112,78,118,64,77,227,93,88,69,60,34,30,73,54,45,83,182,88,75,85,54,53,89,59,37,35,38,29,18,45,60,49,62,55,78,96,29,22,24,13,14,11,11,18,12,12,30,52,52,44,28,28,20,56,40,31,50,40,46,42,29,19,36,25,22,17,19,26,30,20,15,21,11,8,8,19,5,8,8,11,11,8,3,9,5,4,7,3,6,3,5,4,5,6];

/** Nom d'une sourate sans son numéro : "Al-Mulk". */
export const nomSourate = (n) => (SOURATES[n - 1]?.label || "").replace(/ \(\d+\)$/, "");

/** Première page de chaque sourate. */
export const PAGE_DEBUT = SOURATES.map((s) => Number(String(s.pages).split(/[–-]/)[0]));

/** La sourate qui commence le plus près avant une page. */
export function sourateDePage(p) {
  let n = 1;
  for (let i = 0; i < PAGE_DEBUT.length; i++) if (PAGE_DEBUT[i] <= p) n = i + 1;
  return n;
}
