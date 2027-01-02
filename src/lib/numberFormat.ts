/** Locale-aware formatting helpers for reports and dossier presentation. */
export function formatBRL(value: number | undefined | null): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
}

export function formatNumber(value: number | undefined | null, decimals = 2): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 12) {
    throw new RangeError('A quantidade de casas decimais deve ser um inteiro entre 0 e 12.');
  }
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}
