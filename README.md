# LalaHouse — showroom de mode

Boutique vitrine en HTML, CSS et JavaScript natifs (modules ES, aucun build). Aucun
paiement en ligne : réservations, commandes et questions sont confirmées sur WhatsApp.

La refonte transforme le catalogue en **showroom numérique** dont les deux signatures
sont le **portant interactif** et le **visualiseur de vêtement** (rotation simulée à
partir de photographies, ou rotation 3D réelle si un modèle est fourni).

## Lancer en local

Le site utilise des modules ES et `fetch` : il doit être servi en HTTP (ouvrir
`index.html` directement fonctionne, mais seul le catalogue de repli est alors chargé).

```sh
python3 -m http.server 8000
# boutique : http://localhost:8000/
# back-office : http://localhost:8000/admin/
```

## Architecture

```
index.html                 page unique : hero, portant, collections, campagne, maison,
                           livraison, CTA + visualiseur, panier, guide des tailles
admin/index.html           back-office (hors index, noindex)
data/products.json         source de vérité du catalogue (publiée avec le site)
css/style.css              système de design (jetons) + page éditoriale
css/showroom.css           portant, visualiseur, configurateur, panier, guide
css/responsive.css         points de rupture 1200 · 1024 · 900 · 720 · 600 · 420
css/fonts.css              @font-face auto-hébergées (Cormorant Garamond, Jost)
js/catalog.js              chargement + normalisation du catalogue (Supabase → JSON → repli)
js/config/supabase.js      configuration Supabase (facultative, clé anon uniquement)
js/rack.js                 le portant : inertie, pointeur, clavier, filtres, vue index
js/viewer.js               visualiseur : rotation simulée / séquence 360 / modèle 3D
js/three-viewer.js         rendu 3D chargé à la demande (WebGL + GLB)
js/cart.js                 sélection (localStorage) + message WhatsApp structuré
js/ui.js                   WhatsApp, notifications, transition cinématographique
js/lib/motion.js           GSAP + ScrollTrigger (locaux), respect de prefers-reduced-motion
js/products.js             repli hors ligne (si data/products.json est inaccessible)
js/main.js                 entrée : montage, navigation, menu mobile, révélations, SEO
admin/admin.js             édition du catalogue, brouillon, export/import, publication
supabase/schema.sql        table `store_products`, historique et politiques RLS
assets/vendor/gsap/        GSAP 3.12.5 et ScrollTrigger (MIT, servis en local)
assets/images/             visuels d'ambiance + pièces suspendues (face/dos, coloris)
```

## Le portant interactif

- Les pièces sont suspendues à des cintres photographiés ; la barre est un objet
  graphique (dégradé bois, montants, ombres).
- La hauteur de chaque vêtement est **calculée à partir du ratio réel de la photo**
  (896 × 1200), et le crochet de chaque type de pièce est mesuré dans l'image :
  t-shirt 8,9 %, pantalon 5,8 %, ensemble 7,9 %. Le crochet tombe donc toujours
  exactement sur la barre.
- Glissement à la souris, au trackpad (delta horizontal), au doigt (pointeur unifié),
  inertie amortie, résistance aux extrémités, flèches clavier, boutons précédent/suivant.
- Survol : la pièce se soulève légèrement et son étiquette de prix descend au bout de
  son fil. Sélection : la pièce active est mise en valeur.
- Vue « index » pour celles et ceux qui préfèrent une liste.
- Filtres par famille recalculés depuis le catalogue ; compteurs automatiques.
- Sans JavaScript, la scène est masquée et le contenu éditorial reste lisible.

## Le visualiseur

Trois modes, toujours annoncés explicitement dans un badge :

| Situation | Ce qui est affiché | Ce qui n'est pas prétendu |
| --- | --- | --- |
| `frames360` renseigné | « Rotation 360° · N vues photographiées » | — |
| Vue dos disponible | « Rotation simulée · 2 vues » | aucune 3D réelle |
| Face seule | « Vue face · rotation limitée » (rotation bornée à ±52°) | aucune vue inventée |
| `model3d` renseigné + WebGL | « Modèle 3D · rotation réelle » | — |

- Rotation au glissement souris/tactile, inertie, clavier (flèches), molette et
  trackpad pour le zoom (100–240 %), boutons de zoom.
- Navigation Face / Dos / Profil / Détail : chaque bouton s'active dès que la photo
  correspondante existe, sinon il est désactivé et un message explique pourquoi.
- Fondu doux lors du changement de coloris ; repli par fondu (sans 3D CSS) sur les
  navigateurs qui ne gèrent pas `preserve-3d`.
- Three.js n'est téléchargé que si la pièce déclare un `model3d` et que l'appareil
  supporte WebGL.
- Retour au portant par bouton, `Échap` ou clic sur le fond ; focus rendu à l'élément
  d'origine.

## Configurateur

- Couleurs : échantillons visuels, nom du coloris, images propres à chaque coloris.
- Tailles XS → XXL : les tailles non proposées (ou de stock 0) sont barrées et
  désactivées ; impossible d'ajouter sans taille valide.
- Guide des tailles interactif (`<dialog>` natif, fermeture par `Échap`).
- Prix, description, composition, coupe, entretien, origine, disponibilité et
  référence. **Un champ non renseigné affiche « À confirmer »** — aucune donnée
  commerciale n'est inventée.
- Ajout à la sélection : animation de la pièce vers le panier + confirmation visuelle.

## Panier et commande

La sélection est conservée localement (`localStorage`), puis transformée en message
WhatsApp qui reprend produit, référence, coloris, taille, quantité, prix unitaire et
l'URL absolue de la photo. Le total affiché est **indicatif** ; la disponibilité, la
livraison et le règlement sont confirmés par la boutique. Aucun paiement n'est traité.

## Administration

`/admin/` (ajouté au `noindex`) permet de gérer, sans toucher au code :

- nom, référence, famille, collection, prix, disponibilité, étiquette éditoriale ;
- description, texte du visualiseur, composition, coupe, origine, entretien ;
- photographies **face, dos, profil, détail** (chemin ou URL) ;
- coloris multiples avec teinte, identifiant et images dédiées ;
- tailles proposées et stock par taille ;
- séquence 360° (une URL par ligne) et champ `model3d` ;
- ordre des pièces sur le portant (glisser-déposer).

Publication :

1. **Brouillon local** — enregistré automatiquement dans le navigateur ; le bouton
   « Aperçu local » fait afficher ce brouillon par la boutique de ce navigateur
   (`localStorage`), sans affecter les visiteurs.
2. **Export JSON** — remplace `data/products.json` dans le dépôt : mise en ligne
   immédiate pour tous.
3. **Supabase (facultatif)** — exécutez `supabase/schema.sql`, renseignez
   `SUPABASE_URL` et `SUPABASE_ANON_KEY` dans `js/config/supabase.js`, créez un
   utilisateur dans Authentication, puis publiez depuis le back-office. La lecture est
   publique, l'écriture réservée aux comptes authentifiés (RLS), chaque publication
   archivant la version précédente.

> Ne jamais placer la clé `service_role` dans le dépôt : seule la clé `anon` est
> publique.

## Performance, SEO, accessibilité

- Images dimensionnées (`width`, `height`, `aspect-ratio`), `srcset` 560 px / taille
  native, `loading="lazy"` hors écran, `fetchpriority="high"` sur le hero, WebP généré
  pour les visuels de pièces.
- GSAP et ScrollTrigger servis en local (aucune requête tierce), animations interrompues
  et transformations composées ; le portant s'arrête quand l'onglet est masqué.
- `prefers-reduced-motion` : aucune transition de pièce, révélations désactivées,
  contenu immédiatement visible.
- Accessibilité : lien d'évitement, focus visible adapté aux fonds clairs et sombres,
  libellés explicites, `aria-pressed` / `aria-checked`, piège de focus manuel du
  visualiseur, `Échap` pour fermer, inertie du menu mobile, cibles tactiles ≥ 38 px.
- SEO : métadonnées Open Graph et Twitter, `ClothingStore` + `ItemList`/`Product`
  générés depuis le catalogue publié. **Avant mise en production**, remplacez les URL
  relatives `og:image` / `twitter:image` par des URL absolues et ajoutez la balise
  `canonical` du domaine réel.

## Ce qui reste à fournir

Voir la section « Limites et ressources nécessaires » du rapport de refonte :
photographies multi-angles par coloris, séquences 360°, modèles 3D, et validation des
informations produit (composition, coupe, entretien, stocks).
