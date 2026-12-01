export function scrollToStage(el: HTMLElement | null, force = false): void {
  if (!el || typeof window === 'undefined') return;
  const rect = el.getBoundingClientRect();
  const headerOffset = 80; // 64px sticky header + 16px breathing room
  const needsScroll =
    force || rect.top < headerOffset - 8 || rect.top > window.innerHeight * 0.42;

  if (!needsScroll) return;

  const prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const targetTop = Math.max(0, window.scrollY + rect.top - headerOffset);
  window.scrollTo({
    top: targetTop,
    behavior: prefersReduced ? 'auto' : 'smooth'
  });
}
