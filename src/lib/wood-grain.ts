/**
 * Every wooden plaque shows its own piece of the 512 px texture, so the same grain never
 * repeats from one plaque to the next. The crop is a CSS offset (--wx / --wy); the texture is
 * drawn at its native size, so a plaque (at most ~320 × 70 px) always sits inside it.
 */
const MAX_X = 190;
const MAX_Y = 440;

let counter = 0;

export function grainOffset(i: number): { x: number; y: number } {
  // coprime steps: no two plaques share a crop until the pattern wraps after ~85 000 plaques
  return { x: -((i * 67 + 13) % (MAX_X + 1)), y: -((i * 131 + 29) % (MAX_Y + 1)) };
}

/** Gives every plaque below `root` that has no crop yet its own one. */
export function applyWoodGrain(root: ParentNode): void {
  root.querySelectorAll<HTMLElement>('.plaque').forEach((el) => {
    if (el.style.getPropertyValue('--wx')) return;
    const { x, y } = grainOffset(counter);
    counter += 1;
    el.style.setProperty('--wx', `${x}px`);
    el.style.setProperty('--wy', `${y}px`);
  });
}

/** Keeps plaques added later (subtitle «Дальше ›», re-renders) grained too. */
export function watchWoodGrain(root: HTMLElement): void {
  let queued = false;
  const run = () => {
    queued = false;
    applyWoodGrain(root);
  };
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    queueMicrotask(run);
  }).observe(root, { childList: true, subtree: true });
  applyWoodGrain(root);
}
