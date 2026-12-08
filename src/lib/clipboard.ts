export type ClipboardMethod = 'clipboard-api' | 'exec-command' | 'failed';

export interface ClipboardResult {
  readonly ok: boolean;
  readonly method: ClipboardMethod;
  readonly message: string;
}

function defaultExecCommandCopy(text: string): boolean {
  if (typeof document === 'undefined' || !document.body) return false;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.setAttribute('aria-hidden', 'true');
  textarea.style.position = 'fixed';
  textarea.style.top = '0';
  textarea.style.left = '-9999px';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  try {
    textarea.focus({ preventScroll: true });
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    return typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
  } catch {
    return false;
  } finally {
    document.body.removeChild(textarea);
  }
}

/** Copy with fallback for embedded browsers. From poket_game clipboard.ts. */
export async function copyTextToClipboard(text: string): Promise<ClipboardResult> {
  const normalized = text.trim();
  if (!normalized) {
    return { ok: false, method: 'failed', message: 'Пустой текст.' };
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(normalized);
      return { ok: true, method: 'clipboard-api', message: 'Текст скопирован' };
    } catch {
      // fall through
    }
  }

  try {
    if (defaultExecCommandCopy(normalized)) {
      return { ok: true, method: 'exec-command', message: 'Текст скопирован' };
    }
  } catch {
    // ignore
  }

  return {
    ok: false,
    method: 'failed',
    message: 'Буфер обмена заблокирован. Скопируйте текст вручную.',
  };
}
