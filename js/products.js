/* ==========================================================================
   LALAHOUSE — Repli hors ligne
   Utilisé uniquement si `data/products.json` n'est pas accessible (ouverture
   du fichier index.html sans serveur). Les données restent identiques pour
   les champs réellement renseignés ; les détails manquants sont déclarés
   « à confirmer » plutôt que remplis de valeurs fictives.
   ========================================================================== */
window.LALAHOUSE_PRODUCTS = [
  {
    id: "tshirt-premium",
    sku: "01",
    name: "T-Shirt Premium",
    category: "hauts",
    categoryLabel: "Hauts & T-shirts",
    collection: "essentiels",
    price: 5000,
    description: "Un essentiel facile à porter, pensé pour accompagner vos tenues du quotidien.",
    story: "Coupe nette, tombé souple : la pièce sur laquelle la garde-robe se construit.",
    availability: "À confirmer",
    alt: "T-shirt premium suspendu à un cintre en bois sur fond ivoire",
    images: { front: "assets/images/rack-tee.jpg", back: "assets/images/rack-tee-dos.jpg" },
    colorways: [
      { id: "blanc", name: "Blanc", hex: "#f2efe6", images: { front: "assets/images/rack-tee.jpg", back: "assets/images/rack-tee-dos.jpg" } },
      { id: "noir", name: "Noir", hex: "#1a1813", images: { front: "assets/images/rack-tee-noir.jpg" } }
    ],
    sizes: ["S", "M", "L", "XL"]
  },
  {
    id: "pantalon-chic",
    sku: "02",
    name: "Pantalon Chic",
    category: "bas",
    categoryLabel: "Pantalons",
    collection: "essentiels",
    price: 14000,
    description: "Une ligne élégante et un tombé fluide pour une allure soignée, du matin au soir.",
    story: "Une jambe large qui accompagne le mouvement sans jamais le retenir.",
    availability: "À confirmer",
    alt: "Pantalon chic au tombé fluide suspendu à un cintre en bois sur fond ivoire",
    images: { front: "assets/images/rack-trousers.jpg", back: "assets/images/rack-trousers-dos.jpg" },
    colorways: [
      { id: "marron", name: "Marron", hex: "#4a3227", images: { front: "assets/images/rack-trousers.jpg", back: "assets/images/rack-trousers-dos.jpg" } },
      { id: "noir", name: "Noir", hex: "#1a1813", images: { front: "assets/images/rack-trousers-noir.jpg" } }
    ],
    sizes: ["S", "M", "L", "XL"]
  },
  {
    id: "ensemble-complet",
    sku: "03",
    name: "Ensemble Complet",
    category: "ensembles",
    categoryLabel: "Ensembles",
    collection: "essentiels",
    price: 18000,
    description: "Une tenue coordonnée pour un look harmonieux et sans effort.",
    story: "Deux pièces, une seule allure : la chemise et le pantalon se répondent.",
    availability: "À confirmer",
    alt: "Ensemble coordonné olive suspendu à des cintres en bois sur fond ivoire",
    images: { front: "assets/images/rack-set.jpg", back: "assets/images/rack-set-dos.jpg" },
    colorways: [
      { id: "olive", name: "Olive", hex: "#4a5140", images: { front: "assets/images/rack-set.jpg", back: "assets/images/rack-set-dos.jpg" } },
      { id: "neutre", name: "Neutre", hex: "#d8c9b0", images: { front: "assets/images/rack-set-neutre.jpg" } }
    ],
    sizes: ["S", "M", "L", "XL"]
  }
];
