/** `2026-12-08` in Europe/Moscow. From poket_game reportFileDay. */
export function moscowFileDay(now: number = Date.now()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Moscow',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(now));
}

export function moscowDateTimeLabel(now: number = Date.now()): string {
  const date = new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Europe/Moscow',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
    .format(new Date(now))
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/\s*г\.$/, '');
  const time = new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Europe/Moscow',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(now));
  return `${date}, ${time} MSK`;
}

export function receiptFilename(now: number = Date.now()): string {
  return `botobar-check-${moscowFileDay(now)}.png`;
}
