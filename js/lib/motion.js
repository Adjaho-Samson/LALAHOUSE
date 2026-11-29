/* ==========================================================================
   LALAHOUSE — Mouvement
   GSAP + ScrollTrigger sont servis en local (assets/vendor) : aucune requête
   tierce, cache long, aucune dépendance de build.
   Repli intégral si GSAP est absent ou si l'utilisateur demande moins de
   mouvement : les fonctions deviennent des no-op et le contenu reste visible.
   ========================================================================== */

const reducedQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
export const prefersReducedMotion = () => Boolean(reducedQuery && reducedQuery.matches);

const gsap = window.gsap || null;
const ScrollTrigger = window.ScrollTrigger || null;

if (gsap && ScrollTrigger) gsap.registerPlugin(ScrollTrigger);

export const hasGSAP = Boolean(gsap);

export function scrollTriggerRefresh() {
  if (ScrollTrigger) ScrollTrigger.refresh();
}

/** Révélation au défilement, en une seule passe, désactivée si mouvement réduit. */
export function revealOnScroll(scope = document, selector = '.reveal') {
  const nodes = [...scope.querySelectorAll(selector)];
  if (!nodes.length) return;
  if (!gsap || !ScrollTrigger || prefersReducedMotion()) {
    nodes.forEach((node) => node.classList.add('is-visible'));
    return;
  }
  nodes.forEach((node) => {
    if (node.classList.contains('is-visible')) return;
    gsap.fromTo(node, { opacity: 0, y: 28 }, {
      opacity: 1, y: 0,
      duration: 1,
      ease: 'power3.out',
      delay: Number(node.dataset.revealDelay || 0),
      scrollTrigger: { trigger: node, start: 'top 88%', once: true },
      onStart: () => node.classList.add('is-visible')
    });
  });
}

/** Titre découpé en lignes/mots : révélation par masque, sans casser l'accessibilité. */
export function splitReveal(element) {
  if (!element || !gsap || prefersReducedMotion()) return;
  const targets = element.querySelectorAll('[data-split] > *');
  if (!targets.length) return;
  gsap.from(targets, {
    yPercent: 110,
    duration: 1.1,
    ease: 'power4.out',
    stagger: 0.09,
    delay: 0.15
  });
}

export function staggerIn(nodes, options = {}) {
  if (!nodes || !nodes.length) return;
  if (!gsap || prefersReducedMotion()) return;
  gsap.from(nodes, { opacity: 0, y: 18, duration: 0.8, ease: 'power3.out', stagger: 0.08, ...options });
}

export const gsapLib = gsap;
export const ScrollTriggerLib = ScrollTrigger;
