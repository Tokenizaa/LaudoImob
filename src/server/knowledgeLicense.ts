/**
 * Política conservadora de elegibilidade de licença para a Biblioteca de Conhecimento.
 * Só permite envio de conteúdo ao provedor externo de embeddings quando a fonte
 * declara explicitamente domínio público ou uma licença permissiva reconhecida.
 */
export function isKnowledgeLicenseExplicitlyApproved(license?: string | null): boolean {
  const normalized = (license ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

  if (!normalized) return false;

  const restrictedTerms =
    /\bcc[- ]by(?:[- ]sa)?[- ](?:nc|nd)\b/.test(normalized) ||
    /\b(?:non[- ]commercial|noncommercial|no[- ]derivatives|non[- ]derivative|sem fins comerciais|sem uso comercial|sem obras derivadas)\b/.test(normalized);
  const unresolvedTerms = /\b(?:verificar|a confirmar|pendente|nao comprovad[oa]|licenca desconhecida)\b/.test(normalized);
  if (restrictedTerms || unresolvedTerms) return false;

  if (/\b(?:dominio publico|public domain|cc0|creative commons zero)\b/.test(normalized)) {
    return true;
  }

  const attributionLicense =
    /\bcc[- ]by(?:[- ]sa)?\b/.test(normalized) ||
    /\bcreative commons attribution(?:-sharealike)?\b/.test(normalized);
  return attributionLicense;
}
