import type { OrderId } from '../data/scenario';

const CHECK =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="check" d="M6.5 12.5l3.7 3.7L17.5 8.8" pathLength="1"/></svg>';

/**
 * Black progress capsule: 4 circles joined by lines + «Заказ N из 4».
 * A solved order is a brass circle with a check drawn in 300 ms (`fresh` = just solved).
 */
export function capsuleHtml(opts: {
  current: number;
  solved: readonly boolean[];
  fresh: OrderId | null;
}): string {
  const parts: string[] = [];
  for (let i = 0; i < 4; i += 1) {
    const id = (i + 1) as OrderId;
    const done = opts.solved[i] === true;
    const cls = ['dot', done ? 'is-done' : '', !done && id === opts.current ? 'is-current' : '', done && opts.fresh === id ? 'is-fresh' : '']
      .filter(Boolean)
      .join(' ');
    if (i > 0) {
      parts.push(`<span class="capsule__line${opts.solved[i - 1] ? ' is-done' : ''}" aria-hidden="true"></span>`);
    }
    parts.push(`<span class="${cls}" data-dot="${id}">${done ? CHECK : ''}</span>`);
  }
  const caption = `Заказ ${opts.current} из 4`;
  return `<div class="capsule" data-capsule role="img" aria-label="${caption}">
    <span class="capsule__dots" aria-hidden="true">${parts.join('')}</span>
    <span class="capsule__cap" data-capsule-cap>${caption.replace(/ /g, '\u00A0')}</span>
  </div>`;
}
