export type BrazilianDocumentType = 'CPF' | 'CNPJ';

export function onlyDigits(value: string): string {
  return value.replace(/\D/g, '');
}

export function formatCpfCnpj(value: string, type: BrazilianDocumentType): string {
  const max = type === 'CNPJ' ? 14 : 11;
  const digits = onlyDigits(value).slice(0, max);
  if (type === 'CPF') {
    return digits
      .replace(/^(\d{3})(\d)/, '$1.$2')
      .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2');
  }
  return digits
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d{1,2})$/, '$1-$2');
}

export function formatBrazilianPhone(value: string): string {
  const digits = onlyDigits(value).slice(0, 11);
  if (digits.length <= 2) return digits ? `(${digits}` : '';
  const area = digits.slice(0, 2);
  const subscriber = digits.slice(2);
  if (subscriber.length <= 4) return `(${area}) ${subscriber}`;
  if (subscriber.length <= 8) return `(${area}) ${subscriber.slice(0, 4)}-${subscriber.slice(4)}`;
  return `(${area}) ${subscriber.slice(0, 5)}-${subscriber.slice(5)}`;
}

export function formatBrazilianCep(value: string): string {
  const digits = onlyDigits(value).slice(0, 8);
  return digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
}

export function parseLocaleNumber(raw: string): number | undefined {
  const value = raw.trim().replace(/\s/g, '');
  if (!value) return undefined;
  const normalized = value.includes(',')
    ? value.replace(/\./g, '').replace(',', '.')
    : value;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}
