import type { ClientFormValues } from '../../forms/client';
import { formatBrazilianPhone, formatCpfCnpj } from '../../lib/brazilianInputMasks';

interface ClientFormFieldsProps {
  value: ClientFormValues;
  onChange: (next: ClientFormValues) => void;
  readOnly?: boolean;
}

const inputClass = 'w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-[15px] text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none';

export function ClientFormFields({ value, onChange, readOnly = false }: ClientFormFieldsProps) {
  const update = <K extends keyof ClientFormValues>(key: K, next: ClientFormValues[K]) => {
    onChange({ ...value, [key]: next });
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <label className="block">
          <span className="mb-1 block text-[14px] font-medium text-[var(--text-secondary)]">Tipo</span>
          <select value={value.type} onChange={(event) => update('type', event.target.value as 'PF' | 'PJ')} disabled={readOnly} className={inputClass}>
            <option value="PJ">Pessoa Jurídica</option>
            <option value="PF">Pessoa Física</option>
          </select>
        </label>
        <label className="col-span-2 block">
          <span className="mb-1 block text-[14px] font-medium text-[var(--text-secondary)]">{value.type === 'PJ' ? 'Razão social *' : 'Nome completo *'}</span>
          <input required minLength={2} value={value.name} onChange={(event) => update('name', event.target.value)} readOnly={readOnly} className={inputClass} autoComplete="name" />
        </label>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1 block text-[14px] font-medium text-[var(--text-secondary)]">{value.type === 'PJ' ? 'CNPJ' : 'CPF'}</span>
          <input inputMode="numeric" maxLength={value.type === 'PJ' ? 18 : 14} value={value.document ?? ''} onChange={(event) => update('document', formatCpfCnpj(event.target.value, value.type === 'PJ' ? 'CNPJ' : 'CPF'))} readOnly={readOnly} className={inputClass + ' font-mono'} autoComplete="off" />
        </label>
        <label className="block">
          <span className="mb-1 block text-[14px] font-medium text-[var(--text-secondary)]">Telefone</span>
          <input type="tel" inputMode="tel" value={value.phone ?? ''} onChange={(event) => update('phone', formatBrazilianPhone(event.target.value))} readOnly={readOnly} className={inputClass} autoComplete="tel" />
        </label>
      </div>

      <label className="block">
        <span className="mb-1 block text-[14px] font-medium text-[var(--text-secondary)]">E-mail</span>
        <input type="email" value={value.email ?? ''} onChange={(event) => update('email', event.target.value)} readOnly={readOnly} className={inputClass} autoComplete="email" />
      </label>

      <label className="block">
        <span className="mb-1 block text-[14px] font-medium text-[var(--text-secondary)]">Endereço</span>
        <input value={value.address ?? ''} onChange={(event) => update('address', event.target.value)} readOnly={readOnly} className={inputClass} autoComplete="street-address" />
      </label>

      <div className="grid grid-cols-3 gap-3">
        <label className="col-span-2 block">
          <span className="mb-1 block text-[14px] font-medium text-[var(--text-secondary)]">Cidade</span>
          <input value={value.city ?? ''} onChange={(event) => update('city', event.target.value)} readOnly={readOnly} className={inputClass} autoComplete="address-level2" />
        </label>
        <label className="block">
          <span className="mb-1 block text-[14px] font-medium text-[var(--text-secondary)]">UF</span>
          <input maxLength={2} value={value.state ?? ''} onChange={(event) => update('state', event.target.value.replace(/[^a-z]/gi, '').slice(0, 2).toUpperCase())} readOnly={readOnly} className={inputClass + ' font-mono'} autoComplete="address-level1" />
        </label>
      </div>

      <label className="block">
        <span className="mb-1 block text-[14px] font-medium text-[var(--text-secondary)]">Observações</span>
        <textarea rows={3} value={value.notes ?? ''} onChange={(event) => update('notes', event.target.value)} readOnly={readOnly} className={inputClass + ' resize-y'} />
      </label>
    </div>
  );
}
