/* Secteurs et programmes du CFP Pavillon-de-l'Avenir.
   Source : cfppa.csskamloup.gouv.qc.ca/secteurs/ (relevé le 11 décembre 2026).
   À mettre à jour si l'offre de formation change. */
window.CFP = {
  infos: {
    nom: "Centre de formation professionnelle Pavillon-de-l'Avenir",
    adresse: "65, rue Sainte-Anne, Rivière-du-Loup (Québec) G5R 1P3",
    tel: "418 862-8204",
    web: "https://cfppa.csskamloup.gouv.qc.ca/",
    intro: "Le plus important centre de formation professionnelle du Bas-Saint-Laurent : une vingtaine de programmes menant au diplôme d'études professionnelles (DEP), des ateliers équipés comme en entreprise et quelque 1 000 élèves, jeunes et adultes, chaque année.",
  },
  secteurs: [
    { s: "Administration, commerce et informatique", u: "https://cfppa.csskamloup.gouv.qc.ca/formations-secteur/administration-commerce/", p: [
      ["Conseil et vente de pièces d’équipement motorisé", "https://cfppa.csskamloup.gouv.qc.ca/formations/conseil-et-vente-de-pieces-dequipement-motorise/"],
      ["Vente-conseil", "https://cfppa.csskamloup.gouv.qc.ca/formations/vente-conseil/"],
      ["Comptabilité", "https://cfppa.csskamloup.gouv.qc.ca/formations/comptabilite/"],
      ["Secrétariat", "https://cfppa.csskamloup.gouv.qc.ca/formations/secretariat/"]] },
    { s: "Alimentation et tourisme", u: "https://cfppa.csskamloup.gouv.qc.ca/formations-secteur/alimentation-et-tourisme/", p: [
      ["Cuisine", "https://cfppa.csskamloup.gouv.qc.ca/formations/cuisine/"],
      ["Cuisine du marché", "https://cfppa.csskamloup.gouv.qc.ca/formations/cuisine-du-marche/"]] },
    { s: "Bâtiment et travaux publics", u: "https://cfppa.csskamloup.gouv.qc.ca/formations-secteur/batiment-et-travaux-publics/", p: [
      ["Charpenterie-menuiserie", "https://cfppa.csskamloup.gouv.qc.ca/formations/charpenterie-menuiserie/"],
      ["Électricité", "https://cfppa.csskamloup.gouv.qc.ca/formations/electricite/"],
      ["Entretien général d’immeubles", "https://cfppa.csskamloup.gouv.qc.ca/formations/entretien-general-dimmeubles/"],
      ["Plomberie et chauffage", "https://cfppa.csskamloup.gouv.qc.ca/formations/plomberie-et-chauffage/"]] },
    { s: "Électrotechnique", u: "https://cfppa.csskamloup.gouv.qc.ca/formations-secteur/electrotechnique/", p: [
      ["Électricité", "https://cfppa.csskamloup.gouv.qc.ca/formations/electricite/"],
      ["Électromécanique de systèmes automatisés", "https://cfppa.csskamloup.gouv.qc.ca/formations/electromecanique-de-systemes-automatises/"]] },
    { s: "Entretien d’équipement motorisé", u: "https://cfppa.csskamloup.gouv.qc.ca/formations-secteur/entretien-dequipement-motorise/", p: [
      ["Mécanique de véhicules lourds routiers", "https://cfppa.csskamloup.gouv.qc.ca/formations/mecanique-de-vehicules-lourds-routiers/"],
      ["Mécanique d’engins de chantier", "https://cfppa.csskamloup.gouv.qc.ca/formations/mecanique-dengins-de-chantier/"],
      ["Mécanique spécialisée d’équipement lourd", "https://cfppa.csskamloup.gouv.qc.ca/formations/mecanique-specialisee-dequipements-lourds/"],
      ["Conseil et vente de pièces d’équipement motorisé", "https://cfppa.csskamloup.gouv.qc.ca/formations/conseil-et-vente-de-pieces-dequipement-motorise/"]] },
    { s: "Foresterie et papier", u: "https://cfppa.csskamloup.gouv.qc.ca/formations-secteur/foresterie-et-papier/", p: [
      ["Pâtes et papiers – Opérations", "https://cfppa.csskamloup.gouv.qc.ca/formations/pates-et-papiers-operations/"]] },
    { s: "Métallurgie", u: "https://cfppa.csskamloup.gouv.qc.ca/formations-secteur/metallurgie/", p: [
      ["Soudage-assemblage", "https://cfppa.csskamloup.gouv.qc.ca/formations/soudage-montage-assemblage/"]] },
    { s: "Santé", u: "https://cfppa.csskamloup.gouv.qc.ca/formations-secteur/sante/", p: [
      ["Santé, assistance et soins infirmiers", "https://cfppa.csskamloup.gouv.qc.ca/formations/sante-assistance-et-soins-infirmiers/"],
      ["Soutien aux services d’assistance en établissement de santé et de services sociaux", "https://cfppa.csskamloup.gouv.qc.ca/formations/soutien-aux-services-dassistance-en-etablissement-de-sante-et-de-services-sociaux/"]] },
    { s: "Transport", u: "https://cfppa.csskamloup.gouv.qc.ca/formations-secteur/transport/", p: [
      ["Transport par camion", "https://cfppa.csskamloup.gouv.qc.ca/formations/transport-par-camion/"]] },
    { s: "Le centre", u: "https://cfppa.csskamloup.gouv.qc.ca/centre/decouvrir-notre-centre/", p: [
      ["Accueil", ""], ["L’Avenir gourmand – salle à manger", ""], ["Cafétéria", ""], ["Vie étudiante", ""]] },
  ],
};
/* Trouve le secteur et le lien d'un groupe d'après son nom (sans tenir compte des accents ni de la casse). */
CFP.norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, "'").toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
CFP.guess = name => {
  const n = CFP.norm(name);
  if (!n) return null;
  let best = null, rank = 9;
  for (const sec of CFP.secteurs) for (const [p, u] of sec.p) {
    const k = CFP.norm(p);
    // 0 : nom identique ; 1 : le nom commence par le programme (« Cuisine atelier 2 ») ; 2 : début du nom d'un programme
    const r = n === k ? 0 : n.startsWith(k + ' ') ? 1 : k.startsWith(n) && n.length > 5 ? 2 : 9;
    if (r < rank || (r === rank && r < 9 && k.length > best.len)) { rank = r; if (r < 9) best = { secteur: sec.s, url: u, programme: p, len: k.length }; }
  }
  if (!best) { // mots-clés simples
    const kw = [['mecanique', "Entretien d’équipement motorisé"], ['cuisine', 'Alimentation et tourisme'], ['soudage', 'Métallurgie'], ['charpent', 'Bâtiment et travaux publics'],
      ['menuis', 'Bâtiment et travaux publics'], ['plomberie', 'Bâtiment et travaux publics'], ['electromecan', 'Électrotechnique'], ['electric', 'Bâtiment et travaux publics'],
      ['secretariat', 'Administration, commerce et informatique'], ['comptab', 'Administration, commerce et informatique'], ['vente', 'Administration, commerce et informatique'],
      ['sante', 'Santé'], ['camion', 'Transport'], ['papier', 'Foresterie et papier'], ['cafet', 'Le centre'], ['accueil', 'Le centre'], ['entree', 'Le centre'], ['corridor', 'Le centre']];
    const hit = kw.find(([k]) => n.includes(k));
    if (hit) best = { secteur: hit[1], url: '' };
  }
  return best;
};
CFP.order = s => { const i = CFP.secteurs.findIndex(x => x.s === s); return i < 0 ? 99 : i; };
