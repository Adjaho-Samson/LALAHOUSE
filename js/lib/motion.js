/* ==========================================================================
   LALAHOUSE — Mouvement (GSAP + ScrollTrigger locaux)
   Respecte systématiquement `prefers-reduced-motion` et retombe proprement
   en CSS statique si GSAP est absent.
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

export function revealOnScroll(scope = document, selector = '.reveal') {
  const nodes = [...scope.querySelectorAll(selector)];
  if (!nodes.length) return;
  if (!gsap || !ScrollTrigger || prefersReducedMotion()) {
    nodes.forEach((node) => node.classList.add('is-visible'));
    return;
  }
  nodes.forEach((node) => {
    if (node.classList.contains('is-visible')) return;
    gsap.fromTo(node, { opacity: 0, y: 24 }, {
      opacity: 1,
      y: 0,
      duration: 0.85,
      ease: 'power3.out',
      delay: Number(node.dataset.revealDelay || 0),
      scrollTrigger: { trigger: node, start: 'top 89%', once: true },
      onStart: () => node.classList.add('is-visible')
    });
  });
}

export function animateRackEntrance(rackEl) {
  if (!rackEl || !gsap || prefersReducedMotion()) return;
  const items = [...rackEl.querySelectorAll('.rack-garment')];
  if (!items.length) return;
  gsap.from(items, {
    opacity: 0,
    y: 18,
    duration: 0.65,
    ease: 'power3.out',
    stagger: 0.05,
    clearProps: 'opacity,transform'
  });
}

export const gsapLib = gsap;
export const ScrollTriggerLib = ScrollTrigger;
