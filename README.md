# LalaHouse — boutique mode

Vitrine e-commerce statique en HTML, CSS et JavaScript vanilla. Aucun backend, aucun paiement en ligne : les réservations, commandes et questions sont redirigées vers WhatsApp.

## Direction artistique

Le site adopte un langage de **galerie éditoriale contemporaine** : typographie généreuse, filets fins, angles droits, photographies plein cadre et beaucoup de respiration.

- **Palette** : ivoire `#f7f3eb`, papier `#fcfaf6`, sable `#ede4d5`, encre `#1a1813`, olive profond `#2b3024` et terre cuite `#934d2c`.
- **Typographies** : Cormorant Garamond pour les titres et les citations, Jost pour le texte et l’interface. Les deux familles variables sont **auto-hébergées** en WOFF2 (`assets/fonts/`, licence SIL OFL) : aucune requête vers Google Fonts, rendu identique hors ligne.
- **Composants** : en-tête collant et discret, hero asymétrique avec cadre décalé, bandeau défilant, cartes d’univers en 3:4, catalogue en 4:5, bande « détail » sombre, récit sur fond sable, **campagne pleine largeur** avec carte éditoriale superposée, étapes et livraison en colonnes séparées par des filets.
- **Système** : `css/style.css` déclare d’abord la palette source, puis une couche sémantique (surfaces, texte, filets, focus, échelles typographique et d’espacement, mouvement, composants). Les composants consomment cette couche pour les couleurs, les filets et la typographie ; les échelles d’espacement et de mouvement servent de référence pour les évolutions, ce qui permet de faire évoluer le thème sans toucher aux valeurs hexadécimales.
- **Principes UX** : découverte immédiate des pièces, filtres et tri conservés, prix lisibles, états de disponibilité explicites, commande WhatsApp et livraison locale clairement expliquées.

## Qualité et accessibilité

- Contrastes vérifiés : le texte courant atteint au moins 4,5:1 sur chaque fond (WCAG AA), y compris sur le sable et les fonds sombres.
- Navigation entièrement utilisable au clavier, lien d’évitement, focus visible adapté aux fonds clairs comme sombres.
- Menu mobile plein écran avec `aria-expanded`, fermeture par `Échap` et blocage du défilement ; fiche produit en `<dialog>` natif avec piège de focus du navigateur.
- Animations d’apparition conditionnées à `IntersectionObserver` et désactivées avec `prefers-reduced-motion: reduce`. Sans JavaScript, tout le contenu reste visible et la navigation se replie horizontalement.
- Images dimensionnées (`width`/`height`, `aspect-ratio`) pour éviter les sauts de mise en page, chargement différé hors écran et préchargement du visuel du hero.

## Lancer en local

Ouvrir `index.html` dans un navigateur, ou lancer un serveur statique depuis la racine du projet :

```sh
python3 -m http.server 8000
```

## Structure

- `index.html` — page unique : annonce, en-tête, hero, bandeau, univers, boutique, bande détail, maison, campagne, étapes, livraison, appel à l’action, pied de page, fiche produit.
- `css/style.css` — système de design (jetons), base, composants et sections.
- `css/fonts.css` — déclarations `@font-face` des polices auto-hébergées (latin et latin-extended, romain et italique).
- `css/responsive.css` — adaptations aux points de rupture 1200, 1024, 900, 720, 600 et 420 px.
- `js/products.js` — catalogue (`window.LALAHOUSE_PRODUCTS`).
- `js/main.js` — rendu du catalogue, filtres, tri, fiche produit, menu mobile, animations et liens WhatsApp.
- `assets/images/` — visuels d’ambiance (hero, produits, détail textile, flat-lay, campagne) avec variantes 560 px et 1024 px pour le responsive.
- `assets/fonts/` — fichiers WOFF2 variables et licences SIL OFL de Cormorant Garamond et Jost.
- `assets/icons/favicon.svg` — monogramme.

## Modifier le catalogue

Les articles de départ sont regroupés dans `js/products.js`. Modifier ce fichier pour mettre à jour les prix, descriptions, images, tailles, couleurs et disponibilités. Les champs `id` et `sku` servent aux liens de commande et à la numérotation éditoriale (« Nº 01 »). Les trois prix initiaux reprennent les références communiquées par la propriétaire.

Les compteurs de catégories du catalogue sont recalculés automatiquement à partir de ce fichier.

## Avant mise en production

- Le numéro WhatsApp confirmé `+229 01 44 60 39 10` est utilisé par les liens de commande et de contact.
- Les prix affichés reprennent les références communiquées pour la boutique. Stocks, tailles, couleurs et modalités de livraison/retrait restent à confirmer avec LalaHouse.
- Les tarifs et délais de livraison affichés sont indicatifs et à confirmer.
- Les photographies générées sont des visuels d’ambiance, et non des photos certifiées des articles réellement vendus.
- Les polices sont auto-hébergées ; vérifier que le serveur sert bien les `.woff2` avec le type `font/woff2` et que la mise en cache longue durée est activée.
- Remplacer les chemins relatifs des images `og:image` / `twitter:image` par des URL absolues une fois le domaine connu.

## Commandes WhatsApp

- Commander et réserver préremplissent le texte avec le produit, sa référence, les préférences et **l’URL absolue de la photo**. Le client doit encore envoyer le message dans WhatsApp ; une miniature dépend de WhatsApp et n’est pas garantie.
- Le bouton « Partager avec la photo » apparaît uniquement si le navigateur accepte le partage de fichiers et si la photo a été chargée. Il ouvre le partage système : le client choisit WhatsApp et le contact LalaHouse. Le site ne peut pas imposer le destinataire.
- Un lien de téléchargement permet aussi de joindre la photo manuellement.
- Le partage natif nécessite généralement HTTPS et un appareil compatible. En cas d’annulation, la fiche reste ouverte ; en cas d’échec, la commande classique reste disponible.
- En production, les images doivent être publiquement accessibles sur le même hébergement.
