import { Building2, ClipboardCheck, FilePlus2, Users, X } from 'lucide-react';
import { useState } from 'react';
import type { JobModality, Property } from '../types/domain';

interface CreationFlowProps {
  properties: Property[];
  initialModality?: JobModality | null;
  initialPropertyId?: string | null;
  onClose: () => void;
  onCreateClient: () => void;
  onCreateProperty: () => void;
  onCreateWork: (modality: JobModality | null, propertyId?: string | null) => void;
  onAddDocument: (propertyId: string) => void;
}

export function CreationFlow({
  properties,
  initialModality,
  initialPropertyId,
  onClose,
  onCreateClient,
  onCreateProperty,
  onCreateWork,
  onAddDocument,
}: CreationFlowProps) {
  const [propertyId, setPropertyId] = useState(initialPropertyId || properties[0]?.id || '');

  const chooseWork = (modality: JobModality) => onCreateWork(modality, initialPropertyId);
  const valuationModality = initialModality?.startsWith('avaliacao') ? initialModality : 'avaliacao_urbana';
  const inspectionModality = initialModality?.startsWith('vistoria') ? initialModality : 'vistoria_constatacao';
  const actions = [
    {
      title: 'Novo cliente',
      description: 'Cadastrar um contratante sem iniciar um trabalho.',
      icon: Users,
      action: onCreateClient,
    },
    {
      title: 'Novo imóvel',
      description: 'Cadastrar um imóvel e manter seu dossiê independente.',
      icon: Building2,
      action: onCreateProperty,
    },
    {
      title: 'Nova avaliação',
      description: 'Iniciar um trabalho de avaliação com cliente e imóvel.',
      icon: ClipboardCheck,
      action: () => chooseWork(valuationModality),
    },
    {
      title: 'Nova vistoria',
      description: 'Iniciar um trabalho de vistoria com seus vínculos.',
      icon: ClipboardCheck,
      action: () => chooseWork(inspectionModality),
    },
  ];

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[var(--bg-overlay)] p-4" role="presentation">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="creation-flow-title"
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl"
      >
        <header className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] px-5 py-4 sm:px-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-primary-fg)]">Central de criação</p>
            <h2 id="creation-flow-title" className="mt-1 text-xl font-semibold text-[var(--text-primary)]">O que você deseja fazer?</h2>
            <p className="mt-1 text-sm text-[var(--text-muted)]">Todos os caminhos começam aqui e preservam o contexto da operação.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-lg p-2 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)]">
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="grid gap-3 p-5 sm:grid-cols-2 sm:p-6">
          {actions.map(({ title, description, icon: Icon, action }) => (
            <button
              key={title}
              type="button"
              onClick={action}
              className="group flex min-h-28 items-start gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-left transition-colors hover:border-[var(--accent-primary)] hover:bg-[var(--bg-surface-hover)]"
            >
              <span className="rounded-lg bg-[var(--accent-primary-soft)] p-2 text-[var(--accent-primary-fg)]">
                <Icon className="h-5 w-5" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-[var(--text-primary)]">{title}</span>
                <span className="mt-1 block text-xs leading-5 text-[var(--text-muted)]">{description}</span>
              </span>
            </button>
          ))}
        </div>

        <div className="border-t border-[var(--border-subtle)] px-5 py-4 sm:px-6">
          <div className="flex items-start gap-3">
            <FilePlus2 className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-primary-fg)]" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[var(--text-primary)]">Adicionar documento ou evidência</p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">Escolha o imóvel para abrir a documentação no dossiê correto.</p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <select
                  value={propertyId}
                  onChange={(event) => setPropertyId(event.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)]"
                >
                  <option value="">Selecione um imóvel</option>
                  {properties.map((property) => (
                    <option key={property.id} value={property.id}>
                      {property.code ? property.code + ' — ' : ''}{property.title}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!propertyId}
                  onClick={() => onAddDocument(propertyId)}
                  className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Continuar
                </button>
              </div>
            </div>
          </div>
        </div>
        {initialModality && (
          <p className="px-6 pb-4 text-xs text-[var(--text-muted)]">Contexto recebido: {initialModality === 'vistoria_constatacao' ? 'vistoria' : 'avaliação'}. Você pode escolher outra operação.</p>
        )}
      </section>
    </div>
  );
}
