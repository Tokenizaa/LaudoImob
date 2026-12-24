import type { Client } from '../types/domain';

export type ClientFormValues = Pick<
  Client,
  'type' | 'name' | 'document' | 'email' | 'phone' | 'address' | 'city' | 'state' | 'notes'
>;

export const EMPTY_CLIENT_FORM: ClientFormValues = {
  type: 'PJ',
  name: '',
  document: '',
  email: '',
  phone: '',
  address: '',
  city: '',
  state: '',
  notes: '',
};

export function clientToFormValues(client: Client): ClientFormValues {
  return {
    type: client.type,
    name: client.name ?? '',
    document: client.document ?? '',
    email: client.email ?? '',
    phone: client.phone ?? '',
    address: client.address ?? '',
    city: client.city ?? '',
    state: client.state ?? '',
    notes: client.notes ?? '',
  };
}

export function validateClientForm(values: ClientFormValues): string | null {
  if (values.name.trim().length < 2) {
    return 'Informe o nome ou razão social do cliente com pelo menos 2 caracteres.';
  }

  if (values.email?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {
    return 'Informe um endereço de e-mail válido.';
  }

  if (values.state?.trim() && !/^[A-Za-z]{2}$/.test(values.state.trim())) {
    return 'A UF deve conter exatamente duas letras.';
  }

  return null;
}
