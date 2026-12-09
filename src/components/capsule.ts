import type { OrderId } from '../data/scenario';

/** Inside of a shot glass (the liquid is clipped to it and rises when the order is solved). */
const GLASS_INSIDE = 'M4.2 4.5h15.6l-1.7 19.6a1.6 1.6 0 0 1-1.6 1.5H7.5a1.6 1.6 0 0 1-1.6-1.5z';

function glassSvg(i: number): string {
  const clip = `shot-clip-${i}`;
  return `<svg viewBox="0 0 24 30" aria-hidden="true" focusable="false">
    <defs><clipPath id="${clip}"><path d="${GLASS_INSIDE}"/></clipPath></defs>
    <g clip-path="url(#${clip})"><rect class="shot__liq" x="0" y="9" width="24" height="20"/></g>
    <path class="shot__glass" d="M3 3h18l-1.9 21.6A3 3 0 0 1 16.1 27.3H7.9a3 3 0 0 1-3-2.7z"/>
    <path class="shot__shine" d="M7 7l1 14"/>
  </svg>`;
}

/**
 * Progress: four shot glasses on a shelf + «Заказ N из 4». A solved order is a poured glass
 * (`fresh` = just solved: the glass fills in 600 ms).
 */
export function capsuleHtml(opts: {
  current: number;
  solved: readonly boolean[];
  fresh: OrderId | null;
}): string {
  const glasses: string[] = [];
  for (let i = 0; i < 4; i += 1) {
    const id = (i + 1) as OrderId;
    const done = opts.solved[i] === true;
    const cls = [
      'shot',
      done ? 'is-done' : '',
      !done && id === opts.current ? 'is-current' : '',
      done && opts.fresh === id ? 'is-fresh' : '',
    ]
      .filter(Boolean)
      .join(' ');
    glasses.push(`<span class="${cls}" data-dot="${id}">${glassSvg(id)}</span>`);
  }
  const caption = `Заказ ${opts.current} из 4`;
  return `<div class="capsule" data-capsule role="img" aria-label="${caption}">
    <span class="capsule__shelf" aria-hidden="true">${glasses.join('')}</span>
    <span class="capsule__cap" data-capsule-cap>${caption.replace(/ /g, '\u00A0')}</span>
  </div>`;
}
