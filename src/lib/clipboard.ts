/** Copy text using the Clipboard API with a legacy fallback for restricted contexts. */
export async function copyTextToClipboard(value: string): Promise<void> {
  if (!value) throw new Error('Não há link para copiar.');

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return;
    } catch {
      // Continue with the fallback when clipboard permissions/API access are denied.
    }
  }

  if (typeof document === 'undefined' || !document.body) {
    throw new Error('Área de transferência indisponível neste ambiente.');
  }

  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.setAttribute('readonly', '');
  textarea.setAttribute('aria-hidden', 'true');
  textarea.style.position = 'fixed';
  textarea.style.top = '0';
  textarea.style.left = '-9999px';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  textarea.setSelectionRange(0, textarea.value.length);

  let copied = false;
  try {
    copied = document.execCommand('copy');
  } finally {
    document.body.removeChild(textarea);
  }

  if (!copied) throw new Error('O navegador não permitiu copiar o link.');
}
