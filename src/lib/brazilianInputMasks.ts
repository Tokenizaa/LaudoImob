export type BrazilianDocumentType = 'CPF' | 'CNPJ';

export function onlyDigits(value: string): string {
  return value.replace(/\D/g, '');
}

export function formatCpfCnpj(value: string, type: BrazilianDocumentType): string {
  const digits = onlyDigits(value).slice(0, type === 'CNPJ' ? 14 : 11);
  if (type === 'CPF') {
    const first = digits.slice(0, 3);
    const second = digits.slice(3, 6);
    const third = digits.slice(6, 9);
    const check = digits.slice(9, 11);
    return [first, second, third].filter((part) => part.length > 0).join('.')
      + (check ? `-${check}` : '');
  }
  const first = digits.slice(0, 2);
  const second = digits.slice(2, 5);
  const third = digits.slice(5, 8);
  const fourth = digits.slice(8, 12);
  const check = digits.slice(12, 14);
  return first
    + (second ? `.${second}` : '')
    + (third ? `.${third}` : '')
    + (fourth ? `/${fourth}` : '')
    + (check ? `-${check}` : '');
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
    : /^\\d{1,3}(\\.\\d{3})+$/.test(value)
      ? value.replace(/\./g, '')
      : value;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}
