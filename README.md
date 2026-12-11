# Visite 360 — CFP

Outil web pour assembler une visite virtuelle à partir de photos 360 (format équirectangulaire 2:1).

## Les étapes

1. **Photos** : importer les photos. Le secteur est deviné à partir du nom du fichier (« Électricité 03.jpg » → Électricité).
2. **Plan** : (optionnel) importer une image du plan de l'école, puis cliquer sur le plan pour placer chaque photo. En mode « Relier », cliquer deux points pour les lier (ou « Relier chaque secteur en chaîne »).
3. **Orienter** : dans chaque photo, cliquer une fois à l'endroit où se trouve la photo voisine. Toutes les autres flèches se calculent toutes seules.
4. **Visite** : naviguer avec les flèches et la mini-carte.

## Notes

- Tout est sauvegardé dans le navigateur (IndexedDB). Rien n'est envoyé sur un serveur pour l'instant.
- Aucun outil de build : un seul fichier `index.html`, à ouvrir directement ou à héberger tel quel.
