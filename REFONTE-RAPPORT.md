# Rapport de refonte — LalaHouse, showroom de mode

Branche : `arena/ce5bae6d-lalahouse` · commit `a5d5633`

---

## 1. Analyse préalable (état du dépôt)

| Point | Constat |
| --- | --- |
| Stack | HTML + CSS + JavaScript natifs, **aucun build, aucune dépendance**. Une page `index.html`, `css/style.css` (1 721 lignes), `css/responsive.css`, `css/fonts.css`. |
| Catalogue | Tableau `window.LALAHOUSE_PRODUCTS` codé en dur dans `js/products.js` (3 pièces). |
| Fiche produit | `<dialog>` natif construit à la volée par `js/main.js` : filtres (catégorie, prix, disponibilité, tri), sélection taille/couleur/quantité, commande et partage photo WhatsApp. |
| Administration | **Inexistante.** Aucun fichier `admin`, aucun back-office, aucune base de données, aucune API dans le dépôt (vérifié sur tout l'historique et les branches). Le commentaire du `products.js` renvoyait à une modification manuelle du fichier. |
| Données | Aucune donnée LalaHouse dans Google Drive ni dans le projet Supabase du compte (le projet `tchatz-klassio` est un autre produit : tables `classrooms`, `subjects`, `rencontres`…). |
| Problème structurel | Les images produits sont des **photos portées** (silhouettes en studio) : impossible d'y suspendre un vêtement sur un cintre de façon crédible. |
| Points à conserver | Palette et typographies (Cormorant Garamond + Jost auto-hébergées), numéro WhatsApp `+229 01 44 60 39 10`, prix 5 000 / 14 000 / 18 000 FCFA, commande WhatsApp sans paiement, mentions « visuels d'ambiance », menu mobile accessible, ancres `#boutique`, `#livraison`, etc. |

**Décision :** pas de nouvelle stack. Le projet reste en HTML/CSS/JS natif, avec des
modules ES pour séparer les responsabilités. GSAP et ScrollTrigger sont **vendorisés**
en local (MIT) plutôt qu'appelés depuis un CDN. Aucun ancien fichier de données n'est
supprimé : l'ancien tableau devient le repli hors ligne.

---

## 2. Ce qui a été construit

### 2.1 Le portant interactif — `js/rack.js`, `css/showroom.css`

- **9 nouvelles photographies** générées en studio sur fond ivoire : chaque pièce
  suspendue à un cintre en hêtre (3 faces, 3 dos, 2 coloris alternatifs), plus un
  nouveau hero éditorial large. Les anciennes images d'ambiance sont conservées et
  réutilisées (familles, campagne, maison, CTA).
- **Géométrie honnête** : la hauteur du vêtement découle du **ratio réel des photos**
  (896 × 1200) et le **crochet est mesuré dans chaque image** (t-shirt 8,9 % de la
  hauteur, pantalon 5,8 %, ensemble 7,9 %) puis normalisé. Le crochet tombe donc
  toujours sur la barre, quelle que soit la pièce ou la taille d'écran.
- La barre, les montants et le fond sont des **objets graphiques** (dégradés, ombres,
  filets), pas des emojis. Un léger masque radial fond les bords des photos dans la
  scène pour éviter toute « couture » visible.
- **Interactions** : glissement souris, trackpad (`deltaX`, sans bloquer le scroll
  vertical), tactile (événements pointeur unifiés), inertie amortie, résistance
  élastique aux extrémités, flèches clavier, boutons précédent/suivant, barre de
  progression.
- **Survol** : la pièce se soulève, pivote d'un demi-degré, son **étiquette de prix
  descend au bout de son fil** (nom, référence, prix). **Sélection** : mise en valeur +
  étiquette maintenue.
- **Vue index** pour celles et ceux qui préfèrent une liste, **filtres par famille**
  recalculés depuis le catalogue, compteurs automatiques, position mémorisée dans la
  session.
- La scène et le panneau de commandes **n'apparaissent pas dans l'impression** ; sans
  JavaScript, la scène est masquée et la page reste lisible.

### 2.2 Le visualiseur de vêtement — `js/viewer.js`, `js/three-viewer.js`

- **Transition cinématographique** : au clic, la photo de la pièce quitte sa position
  réelle sur le portant et vole vers la scène du visualiseur (Web Animations API), puis
  le panneau de configuration glisse. Le retour restitue le focus à la pièce d'origine.
- **Rotation** à la souris et au doigt avec inertie, flèches clavier, recentrage
  automatique. **Zoom** 100 → 240 % (molette, boutons, clavier) isolé sur une couche
  dédiée pour ne pas interférer avec la 3D.
- **Trois modes, toujours annoncés par un badge** — aucune fausse promesse :
  | Donnée disponible | Badge affiché | Comportement |
  | --- | --- | --- |
  | `frames360` (≥ 2 vues) | « Rotation 360° · N vues photographiées » | séquence réelle échantillonnée selon l'angle |
  | vue dos | « Rotation simulée · 2 vues » | rotation 3D CSS entre deux photos |
  | face seule | « Vue face · rotation limitée » | rotation bornée à ±52° |
  | `model3d` + WebGL | « Modèle 3D · rotation réelle » | Three.js chargé à la demande |
- **Navigation Face / Dos / Profil / Détail** : chaque bouton s'active si la photo
  existe, sinon il est désactivé *et* un message explique pourquoi.
- **Changement de coloris** : fondu doux + remplacement des vues. Les vues d'un coloris
  ne sont **jamais** empruntées à un autre (correctif : un t-shirt noir n'affiche plus
  le dos blanc).
- **Repli**s : `preserve-3d` non supporté → fondu entre les deux faces ; WebGL absent →
  le mode photo reste actif ; Three.js n'est **jamais** téléchargé pour une pièce
  photographiée.

### 2.3 Configurateur et panier — `js/viewer.js`, `js/cart.js`

- Couleurs : échantillons ronds visibles, nom du coloris, image mise à jour immédiatement.
- Tailles XS → XXL : **tailles non proposées ou en rupture barrées et désactivées** ;
  ajout impossible sans taille ; guide des tailles interactif (`<dialog>` natif).
- Informations : prix, description, composition, coupe, entretien, origine,
  disponibilité, référence. **Tout champ absent affiche « À confirmer auprès de la
  boutique »** : aucune composition, aucun stock, aucune coupe n'a été inventé.
- Ajout à la sélection : bouton qui passe au vert + « Ajouté à la sélection », envol de
  la pièce vers l'icône panier, notification.
- **Panier** latéral : quantités, retrait, total **indicatif**, transformation en
  message WhatsApp structuré (produit, référence, coloris, taille, quantité, prix
  unitaire, URL absolue de la photo, mention « aucun paiement effectué »).

### 2.4 Administration — `admin/`, `data/products.json`, `js/catalog.js`

Le catalogue est sorti du code : **`data/products.json`** est la source de vérité,
normalisée par `js/catalog.js` (Supabase → JSON → repli embarqué). Le back-office
permet, sans modifier une ligne de code, de gérer :

- nom, référence, identifiant, famille, collection, prix, disponibilité, étiquette ;
- description, texte du visualiseur, composition, coupe, origine, entretien ;
- **photographies face / dos / profil / détail** (chemin ou URL) ;
- **coloris multiples** : nom, identifiant, teinte d'échantillon, images dédiées ;
- **tailles proposées et stock par taille** ;
- **séquence 360°** (une URL par ligne) et champ `model3d` ;
- **ordre des pièces sur le portant** (glisser-déposer).

Publication en trois temps : brouillon local automatique → **aperçu local** isolé par
navigateur (n'affecte jamais les visiteurs) → export JSON / import JSON, ou
**publication Supabase** optionnelle (`supabase/schema.sql` fourni : table, historique
des publications, RLS lecture publique / écriture authentifiée, clé `anon` uniquement).

### 2.5 Expérience éditoriale, mouvement, responsive

- Page retravaillée : hero plein cadre 2026, portant, familles, campagne, maison,
  livraison, CTA — filets fins, respiration, une seule famille d'animation.
- GSAP + ScrollTrigger **en local** : entrée du hero, parallaxe légère, révélations au
  scroll. Repli CSS si GSAP est indisponible ; **`prefers-reduced-motion`** désactive
  tout (vérifié : contenu visible immédiatement, aucune transition de pièce).
- Composition vérifiée par simulation aux échelles réelles : desktop 1440 px (3 pièces
  visibles) et mobile 390 px (~1,6 pièce visible, glissement tactile).
- Mobile : menu plein écran, panier plein écran, visualiseur empilé avec commandes
  basses, cibles ≥ 38 px, aucun débordement horizontal.

---

## 3. Vérifications réellement exécutées

Le navigateur headless n'est pas installable dans cet environnement (CDN Playwright
inaccessible) : le site a donc été exécuté dans **jsdom** avec `fetch` sur le disque,
scripts classiques et **modules ES réels**, plus une vérification de composition par
composition d'images ImageMagick aux mesures exactes du code.

| Suite | Résultat |
| --- | --- |
| Boutique (`site-test.mjs`) | **33/33** — portant, filtres, vue index, ouverture du visualiseur, badge honnête, coloris, tailles barrées, refus sans taille, ajout panier, rotation, zoom, fermeture, panier, total, commande WhatsApp, guide des tailles |
| Back-office (`admin-test.mjs`) | **21/21** — chargement JSON, édition, brouillon automatique, tailles/stock, coloris ajout/suppression, vue dos retirée, séquence 360°, création, navigation, suppression, aperçu local |
| Scénarios (`extra-test.mjs`) | **9/9** — aperçu du brouillon, focus clavier, flèche droite = pièce suivante, mouvement réduit, image manquante |
| Serveur | `python3 -m http.server` : `/`, `/admin/`, JSON, CSS, JS, GSAP, images, polices → **200** |
| Console | **aucune erreur** sur l'ensemble des scénarios |

---

## 4. Limites honnêtes

1. **Pas de 3D réelle par défaut.** Aucun modèle `.glb` n'existe : le visualiseur
   annonce donc « rotation simulée · 2 vues » et ne prétend jamais à une 3D. Le mode
   Three.js est codé et se déclenche si un `model3d` est renseigné.
2. **Rotation par paires de vues.** Une rotation fluide à 360° exige des séquences
   photographiques (12 à 36 images par coloris). Aujourd'hui : face/dos par coloris
   principal, face seule pour les coloris alternatifs (boutons Dos/Profil/Détail
   désactivés, message explicite).
3. **Photographies générées.** Les 9 nouveaux visuels de pièces sont des images de
   studio cohérentes (même cintre, même lumière, même fond) mais **ce ne sont pas les
   articles réellement vendus** ; la mention « visuels d'ambiance » est conservée.
4. **Données commerciales non inventées.** Composition, coupe, entretien, origine, stock
   et disponibilité restent `null` : le site affiche « À confirmer auprès de la
   boutique ». Les tailles proposées reprennent S → XL, conformément au catalogue
   existant.
5. **Guide des tailles indicatif.** Les plages de mensurations sont des repères
   standard, signalés comme tels, à valider par la boutique.
6. **Aperçu local par navigateur.** Le brouillon du back-office ne devient public
   qu'après export JSON (ou publication Supabase). C'est volontaire : pas de fuite de
   contenu non validé.
7. **Supabase non activé.** La clé `anon` du projet du compte n'a pas été injectée dans
   le dépôt (projet non lié à LalaHouse) ; `js/config/supabase.js` est prêt, vide.
8. **Tests en jsdom.** La géométrie CSS (largeurs, hauteurs, rendu des polices) n'y est
   pas calculée : elle a été vérifiée par composition d'images aux mêmes formules, mais
   **un contrôle visuel humain sur appareils réels reste nécessaire** (iOS Safari,
   Android d'entrée de gamme).

---

## 5. Ressources nécessaires pour aller plus loin

### Priorité 1 — photographies
- **Par pièce et par coloris** : face, dos, profil, détail (4 vues × N coloris).
- **Séquence 360°** : 12 à 36 prises par coloris, sur pied tournant, fond ivoire
  homogène, même éclairage. Nommage `piece-360/01.jpg … 36.jpg` puis collage des URLs
  dans le back-office (une par ligne).
- Format : 900 × 1200 px minimum, WebP ou JPEG qualité 85, fond `#f7f3eb` pour que le
  fondu du portant reste invisible.

### Priorité 2 — données boutique
- Composition, coupe, entretien, origine de chaque pièce ; stocks réels par taille ;
  tailles réellement commandées (XS/XXL ?) ; grille de mensurations validée.
- Confirmation des tarifs de livraison (1 000 / 1 500 FCFA) et des délais.

### Priorité 3 — technique
- **Modèles 3D** : fichiers `.glb` optimisés (< 3 Mo, Draco), un par coloris ou avec
  matériaux nommés ; le visualiseur les charge déjà à la demande.
- **Hébergement** : servir `.woff2` en `font/woff2`, `.webp` en `image/webp`, cache long
  sur `/assets/`, compression Brotli, HTTPS (requis pour le partage natif de fichiers).
- **Domaine** : URL absolues pour `og:image` / `twitter:image` et balise `canonical`
  (retirée volontairement en attendant le domaine réel).
- **Supabase** (facultatif) : exécuter `supabase/schema.sql`, créer un utilisateur
  administrateur, renseigner URL + clé `anon`. La publication se fait alors depuis
  `/admin/` sans toucher au dépôt.
- **Paiement** : hors périmètre actuel, la commande reste confirmée sur WhatsApp.

---

## 6. Fichiers

```
index.html                 refonte éditoriale + visualiseur, panier, guide des tailles
admin/index.html|.css|.js  back-office complet
data/products.json         catalogue publié (source de vérité)
js/catalog.js              chargement, normalisation, brouillon, aperçu local
js/config/supabase.js      configuration Supabase (vide, prêt à renseigner)
js/rack.js                 portant interactif
js/viewer.js                visualiseur et configurateur
js/three-viewer.js          rendu 3D à la demande
js/cart.js                  sélection + message WhatsApp
js/ui.js                    WhatsApp, notifications, transition de pièce
js/lib/motion.js            GSAP/ScrollTrigger + prefers-reduced-motion
js/main.js                  entrée, navigation, SEO, ordonnancement
js/products.js              repli hors ligne (ancien catalogue, conservé)
css/style.css               système de design + page (refonte)
css/showroom.css            portant, visualiseur, panier, guide, 3D
css/responsive.css          points de rupture (refonte)
assets/images/              9 visuels de pièces (+ variantes 560/WebP) + hero 2026
assets/vendor/gsap/         GSAP 3.12.5 + ScrollTrigger (MIT, local)
supabase/schema.sql         table, historique, RLS
README.md                   documentation technique à jour
```
