/* ==========================================================================
   LALAHOUSE — Repli hors ligne
   Utilisé uniquement si `data/products.json` n'est pas accessible (ouverture
   locale sans serveur HTTP). Aucune donnée commerciale n'est inventée pour
   les pièces réelles : les détails manquants restent « à confirmer ».
   ========================================================================== */
window.LALAHOUSE_PRODUCTS = [
  {
    id: "tshirt-premium",
    sku: "01",
    catalogType: "boutique",
    showOnRack: true,
    name: "T-Shirt Premium",
    category: "hauts",
    categoryLabel: "Hauts & T-shirts",
    collection: "essentiels",
    price: 5000,
    currency: "XOF",
    description: "Un essentiel facile à porter, pensé pour accompagner vos tenues du quotidien.",
    story: "Coupe nette, tombé souple : la pièce sur laquelle la garde-robe se construit.",
    availability: "À confirmer",
    badge: "En boutique",
    alt: "T-shirt premium suspendu à un cintre en bois sur fond ivoire",
    images: { front: "assets/images/rack-tee.jpg", back: "assets/images/rack-tee-dos.jpg" },
    colorways: [
      { id: "blanc", name: "Blanc", hex: "#f2efe6", images: { front: "assets/images/rack-tee.jpg", back: "assets/images/rack-tee-dos.jpg" } },
      { id: "noir", name: "Noir", hex: "#1a1813", images: { front: "assets/images/rack-tee-noir.jpg", back: null } }
    ],
    sizes: ["S", "M", "L", "XL"],
    model3d: "assets/models/tshirt.glb",
    rack: 0
  },
  {
    id: "pantalon-chic",
    sku: "02",
    catalogType: "boutique",
    showOnRack: true,
    name: "Pantalon Chic",
    category: "bas",
    categoryLabel: "Pantalons",
    collection: "essentiels",
    price: 14000,
    currency: "XOF",
    description: "Une ligne élégante et un tombé fluide pour une allure soignée, du matin au soir.",
    story: "Une jambe large qui accompagne le mouvement sans jamais le retenir.",
    availability: "À confirmer",
    badge: "En boutique",
    alt: "Pantalon chic au tombé fluide suspendu à un cintre en bois sur fond ivoire",
    images: { front: "assets/images/rack-trousers.jpg", back: "assets/images/rack-trousers-dos.jpg" },
    colorways: [
      { id: "marron", name: "Marron", hex: "#4a3227", images: { front: "assets/images/rack-trousers.jpg", back: "assets/images/rack-trousers-dos.jpg" } },
      { id: "noir", name: "Noir", hex: "#1a1813", images: { front: "assets/images/rack-trousers-noir.jpg", back: null } }
    ],
    sizes: ["S", "M", "L", "XL"],
    model3d: "assets/models/trousers.glb",
    rack: 1
  },
  {
    id: "ensemble-complet",
    sku: "03",
    catalogType: "boutique",
    showOnRack: true,
    name: "Ensemble Complet",
    category: "ensembles",
    categoryLabel: "Ensembles",
    collection: "essentiels",
    price: 18000,
    currency: "XOF",
    description: "Une tenue coordonnée pour un look harmonieux et sans effort.",
    story: "Deux pièces, une seule allure : la chemise et le pantalon se répondent.",
    availability: "À confirmer",
    badge: "En boutique",
    alt: "Ensemble coordonné olive suspendu à des cintres en bois sur fond ivoire",
    images: { front: "assets/images/rack-set.jpg", back: "assets/images/rack-set-dos.jpg", detail: "assets/images/detail-textile.jpg" },
    colorways: [
      { id: "olive", name: "Olive", hex: "#4a5140", images: { front: "assets/images/rack-set.jpg", back: "assets/images/rack-set-dos.jpg", detail: "assets/images/detail-textile.jpg" } },
      { id: "neutre", name: "Neutre", hex: "#d8c9b0", images: { front: "assets/images/rack-set-neutre.jpg", back: null } }
    ],
    sizes: ["S", "M", "L", "XL"],
    model3d: "assets/models/ensemble.glb",
    rack: 2
  }
];
