// Small helpers for the table: the phone breakpoint, motion settings and the menus' animations.
// The media queries are made on first use, not on import, so the package can be imported where there's no window
// (server rendering).

let phoneQuery: MediaQueryList | undefined;
let reduceQuery: MediaQueryList | undefined;

/** Phone layout: the width where a menu's search box stops taking focus (it would pop up the keyboard). */
export const isPhone = () => (phoneQuery ??= window.matchMedia('(max-width: 767px)')).matches;

/** The visitor asked for less motion (Reduce Motion): change things in place, don't animate them. */
export const reducedMotion = () => (reduceQuery ??= window.matchMedia('(prefers-reduced-motion: reduce)')).matches;

const fallback = {
  snappy: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
  exit: 'cubic-bezier(0.4, 0, 0.6, 1)',
} as const;

/** The easing curves from the stylesheet (--dt-ease-snappy, --dt-ease-exit), read off the element so scripted and
 *  CSS animations match. snappy: things appearing; exit: things leaving. */
function ease(el: HTMLElement, name: keyof typeof fallback): string {
  return getComputedStyle(el).getPropertyValue(`--dt-ease-${name}`).trim() || fallback[name];
}

/** Menus grow and fade in from the corner they hang from (set with transform-origin), and shrink slightly as they fade out. */
export function menuIn(el: HTMLElement): Animation {
  return el.animate([{ opacity: 0, transform: 'scale(0.94)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: ease(el, 'snappy') });
}
export function menuOut(el: HTMLElement, done: () => void): Animation {
  const a = el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(0.97)' }], { duration: 140, easing: ease(el, 'exit'), fill: 'forwards' });
  a.onfinish = () => { done(); a.cancel(); };
  return a;
}
