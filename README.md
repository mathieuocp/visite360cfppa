# Visite 360 — CFP Pavillon-de-l'Avenir

Visite virtuelle 360° des ateliers, et l'outil pour l'assembler.

| Page | Pour qui | Rôle |
|---|---|---|
| `index.html` | le public | la visite : accueil par secteur, navigation libre (flèches, Précédent / Suivant, menu des secteurs) et **présentation automatique** (panoramique, zoom, fondus, titres, narration ; lien direct : `#presentation`) |
| `editeur.html` | l'équipe | assembler la visite, avec un guide pas à pas |

## Assembler une visite (editeur.html)

1. **Photos** : importer les photos 360, les renommer, les classer par groupe (secteur), les réordonner (glisser ou ◀ ▶).
2. **Plan** : placer chaque photo sur le plan, puis relier les voisines.
3. **Orienter** : un clic par photo, vers la photo voisine. Toutes les flèches se calculent.
4. **Aperçu** : essayer la visite.
5. **Publier** : envoie la visite dans le dossier `visite/` de ce dépôt (jeton GitHub requis), ou télécharge un paquet `.zip`.

Le bouton « ? Guide de cette étape » relance la visite guidée à tout moment.
Le travail en cours est gardé dans le navigateur (IndexedDB) ; « Reprendre la visite publiée » le recharge depuis le site.

## Hébergement

Site statique : GitHub Pages (Settings › Pages › Deploy from a branch › `main` / root) ou n'importe quel serveur web.

## Image de marque

- Logos : `assets/logo-blanc.*` (bandeau foncé) et `assets/logo-fonce.*`, repris du dépôt chariotelevateur.
- Secteurs et programmes : `assets/catalogue.js` (relevés sur le site du centre).
- Couleurs : en haut de `assets/theme.css` (marine #1E395D, bleu #2B688D, rouge du logo #D71920) ; polices Encode Sans, comme le site du centre.

## Fichiers

- `assets/v360.js` : visionneuse 360 (WebGL), géométrie, plan — partagés.
- `assets/editeur.js` : l'éditeur et sa visite guidée.
- `visite/tour.json` + `visite/photos/` : la visite publiée.
