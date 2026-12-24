import type { Client } from '../types/domain';
import { validateForm } from './validation';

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
  return validateForm('client', values as unknown as Record<string, unknown>);
}
