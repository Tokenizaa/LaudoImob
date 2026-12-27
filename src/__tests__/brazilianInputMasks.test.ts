import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  formatBrazilianCep,
  formatBrazilianPhone,
  formatCpfCnpj,
  onlyDigits,
  parseLocaleNumber,
} from '../lib/brazilianInputMasks';

describe('máscaras e leitura de campos brasileiros', () => {
  it('formata CNPJ completo e permite digitação progressiva', () => {
    expect(formatCpfCnpj('12345678000195', 'CNPJ')).toBe('12.345.678/0001-95');
    expect(formatCpfCnpj('12.3', 'CNPJ')).toBe('12.3');
    expect(formatCpfCnpj('12.345.678/0001-95', 'CNPJ')).toBe('12.345.678/0001-95');
  });

  it('formata CPF sem ultrapassar onze dígitos', () => {
    expect(formatCpfCnpj('12345678901', 'CPF')).toBe('123.456.789-01');
    expect(formatCpfCnpj('123.456.789-0122', 'CPF')).toBe('123.456.789-01');
  });

  it('formata CEP e telefone e limita apenas os dígitos', () => {
    expect(formatBrazilianCep('90000000')).toBe('90000-000');
    expect(formatBrazilianCep('90000-000')).toBe('90000-000');
    expect(formatBrazilianPhone('51999990000')).toBe('(51) 99999-0000');
    expect(onlyDigits('(51) 99999-0000')).toBe('51999990000');
  });

  it('interpreta decimal com vírgula ou ponto sem multiplicar a área por dez', () => {
    expect(parseLocaleNumber('55,5')).toBe(55.5);
    expect(parseLocaleNumber('55.5')).toBe(55.5);
    expect(parseLocaleNumber('1.234,56')).toBe(1234.56);
    expect(parseLocaleNumber('1.234')).toBe(1234);
    expect(parseLocaleNumber('')).toBeUndefined();
    expect(parseLocaleNumber('-1')).toBeUndefined();
  });
});

describe('integração das máscaras no onboarding', () => {
  it('aplica as máscaras nos campos de documento, telefone e CEP e converte áreas sem perder decimais', () => {
    const onboarding = readFileSync(resolve(process.cwd(), 'src/components/FirstAccessOnboarding.tsx'), 'utf8');
    const clientFields = readFileSync(resolve(process.cwd(), 'src/components/forms/ClientFormFields.tsx'), 'utf8');

    expect(onboarding).toContain('formatCpfCnpj(e.target.value');
    expect(onboarding).toContain('formatBrazilianPhone(e.target.value)');
    expect(onboarding).toContain('formatBrazilianCep(e.target.value)');
    expect(onboarding).toContain('parseLocaleNumber(propertyForm.landArea)');
    expect(onboarding).toContain('parseLocaleNumber(propertyForm.builtArea)');
    expect(onboarding).toContain('parseLocaleNumber(propertyForm.usefulArea)');
    expect(onboarding).not.toContain('replace(/\\\\D/g');
    expect(clientFields).toContain('formatCpfCnpj(event.target.value');
    expect(clientFields).toContain('formatBrazilianPhone(event.target.value)');
  });
});
