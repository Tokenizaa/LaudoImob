import { ArrowRight, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { formatBRL } from '../engine/valuationEngine';
import { hasPermission } from '../lib/rbac';
import {
  MODALITY_LABELS,
  STATUS_LABELS,
  type Client,
  type JobModality,
  type JobStatus,
  type MemberRole,
  type Property,
  type Professional,
  type TechnicalJob,
} from '../types/domain';

interface JobsListViewProps {
  orgId: string;
  role: MemberRole;
  jobs: TechnicalJob[];
  clients: Client[];
  properties: Property[];
  professionals: Professional[];
  onOpenJob: (job: TechnicalJob) => void;
  onOpenPropertyDossier?: (property: Property) => void;
  onRefresh: () => Promise<void>;
  /** Abre o onboarding unico de criacao de trabalho (fluxo unico da aplicacao). */
  onCreateJob?: (modality?: JobModality | null) => void;
}

export function JobsListView({
  orgId,
  role,
  jobs,
  clients,
  properties,
  professionals,
  onOpenJob,
  onOpenPropertyDossier,
  onRefresh,
  onCreateJob,
}: JobsListViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | JobStatus>('all');

  const canCreate = hasPermission(role, 'jobs.create');

  const filtered = jobs.filter((j) => {
    const matchSt = statusFilter === 'all' || j.status === statusFilter;
    const q = search.trim().toLowerCase();
    const matchQ =
      !q ||
      j.title.toLowerCase().includes(q) ||
      (j.code ?? '').toLowerCase().includes(q) ||
      MODALITY_LABELS[j.modality].toLowerCase().includes(q);
    return matchSt && matchQ;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
        <div>
          <h1 className="font-display text-[30px] font-semibold text-[var(--text-primary)]">
            Trabalhos t\u00e9cnicos
          </h1>
          <p className="mt-1 text-[15px] text-[var(--text-muted)]">
            Avaliacoes imobiliarias (NBR 14653), vistorias e pericias (NBR 13752) vinculadas ao
            modelo nativo aplicavel.
          </p>
        </div>
        {canCreate && onCreateJob && (
          <button
            type="button"
            onClick={() => onCreateJob()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Novo trabalho
          </button>
        )}
      </div>

      <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="h-4 w-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por codigo, titulo ou modalidade..."
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-9 pr-3 py-2 text-[15px] focus:border-[var(--focus-ring)] focus:outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | JobStatus)}
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[14px] text-[var(--text-secondary)]"
        >
          <option value="all">Todas as etapas</option>
          {(Object.keys(STATUS_LABELS) as JobStatus[]).map((st) => (
            <option key={st} value={st}>{STATUS_LABELS[st]}</option>
          ))}
        </select>
      </div>

      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-x-auto">
        <table className="w-full text-[15px] text-left">
          <thead className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-subtle)] text-[14px] text-[var(--text-muted)]">
            <tr>
              <th className="px-4 py-3 font-medium">Trabalho</th>
              <th className="px-4 py-3 font-medium">Modalidade</th>
              <th className="px-4 py-3 font-medium">Cliente / Imovel</th>
              <th className="px-4 py-3 font-medium">Etapa</th>
              <th className="px-4 py-3 font-medium text-right">Valor estimado</th>
              <th className="px-4 py-3 font-medium text-right">Prazo</th>
              <th className="px-4 py-3 font-medium text-right">Abrir</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-[15px] text-[var(--text-muted)]">
                  Nenhum trabalho encontrado.
                </td>
              </tr>
            ) : (
              filtered.map((j) => {
                const cli = clients.find((c) => c.id === j.clientId);
                const prop = properties.find((p) => p.id === j.propertyId);
                return (
                  <tr
                    key={j.id}
                    onClick={() => onOpenJob(j)}
                    className="hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                  >
                    <td className="px-4 py-3">
                      <p className="font-medium text-[var(--text-primary)]">{j.title}</p>
                      <p className="text-[14px] font-mono text-[var(--text-muted)] mt-0.5">
                        {j.code || j.id.slice(0, 8)}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-[14px] text-[var(--text-secondary)]">
                      {MODALITY_LABELS[j.modality]}
                    </td>
                    <td className="px-4 py-3 text-[14px] text-[var(--text-muted)]">
                      <p>{cli?.name || '—'}</p>
                      {prop && onOpenPropertyDossier ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenPropertyDossier(prop);
                          }}
                          className="text-[var(--accent-primary-fg)] hover:underline cursor-pointer"
                        >
                          {prop.title}
                        </button>
                      ) : (
                        <p className="text-[var(--text-muted)]">{prop?.title || '—'}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[14px] font-medium text-[var(--text-secondary)]">
                      {STATUS_LABELS[j.status]}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[14px] text-[var(--text-secondary)] tabular-nums">
                      {j.estimatedValue ? formatBRL(j.estimatedValue) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[14px] text-[var(--text-muted)] tabular-nums">
                      {j.dueDate || '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span className="inline-flex items-center gap-1 text-[14px] font-medium text-[var(--accent-primary-fg)]">
                        Acessar <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
