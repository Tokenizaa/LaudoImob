import { useState } from 'react';
import { updateOrganization } from '../lib/dataService';
import { hasPermission } from '../lib/rbac';
import { toUserFriendlyError } from '../lib/userMessages';
import type { MemberRole, Organization, ReportTemplate } from '../types/domain';
import { TemplatesLibraryView } from './TemplatesLibraryView';
import { KnowledgeLibraryAdminView } from './KnowledgeLibraryAdminView';

interface SettingsViewProps {
  org: Organization;
  role: MemberRole;
  templates: ReportTemplate[];
  onRefresh: () => Promise<void>;
}

export function SettingsView({ org, role, templates, onRefresh }: SettingsViewProps) {
  const canManageOrganization = hasPermission(role, 'org.manage');
  const [subTab, setSubTab] = useState<'organizacao' | 'modelos' | 'armazenamento' | 'biblioteca'>('modelos');
  const [name, setName] = useState(org.name);
  const [cnpj, setCnpj] = useState(org.cnpj || '');
  const [city, setCity] = useState(org.city || '');
  const [stateUf, setStateUf] = useState(org.state || '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleSaveOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageOrganization) return;
    setSaving(true);
    setMessage(null);
    try {
      await updateOrganization(org.id, {
        name: name.trim(),
        cnpj: cnpj.trim() || undefined,
        city: city.trim() || undefined,
        state: stateUf.trim().toUpperCase() || undefined,
      });
      await onRefresh();
      setMessage({ type: 'ok', text: 'Dados da empresa atualizados com sucesso.' });
    } catch (err) {
      console.error('Erro ao salvar organização:', err);
      setMessage({
        type: 'err',
        text: toUserFriendlyError(err, 'Não foi possível salvar os dados agora.'),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-line pb-4 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-semibold text-ink">Configurações</h1>
            <p className="text-sm text-ink-muted mt-1">
              Dados da empresa, modelos de laudo e como seus arquivos são guardados.
            </p>
          </div>
        </div>

        <div className="flex gap-2 -mb-4 overflow-x-auto">
          {(
            [
              ['modelos', 'Modelos e normas'],
              ...(canManageOrganization ? [['biblioteca', 'Biblioteca técnica'] as const] : []),
              ['organizacao', 'Dados da empresa'],
              ['armazenamento', 'Arquivos e segurança'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSubTab(key)}
              className={`px-3 py-2.5 text-sm font-medium border-b-2 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                subTab === key
                  ? 'border-brand text-brand-ink'
                  : 'border-transparent text-ink-muted hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {subTab === 'modelos' ? (
        <TemplatesLibraryView
          orgId={org.id}
          role={role}
          templates={templates}
          onRefresh={onRefresh}
        />
      ) : subTab === 'biblioteca' && canManageOrganization ? (
        <KnowledgeLibraryAdminView />
      ) : subTab === 'organizacao' ? (
        <form
          onSubmit={handleSaveOrg}
          className="rounded-xl border border-line bg-surface p-6 space-y-4 max-w-2xl"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-ink-secondary mb-1.5">
                Razão social ou nome da empresa
              </label>
              <input
                disabled={!canManageOrganization}
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="bt-input"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1.5">CNPJ</label>
              <input
                disabled={!canManageOrganization}
                value={cnpj}
                onChange={(e) => setCnpj(e.target.value)}
                className="bt-input font-mono tabular-nums"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="block text-xs font-medium text-ink-secondary mb-1.5">
                  Município
                </label>
                <input
                  disabled={!canManageOrganization}
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="bt-input"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1.5">UF</label>
                <input
                  disabled={!canManageOrganization}
                  maxLength={2}
                  value={stateUf}
                  onChange={(e) => setStateUf(e.target.value)}
                  className="bt-input uppercase"
                />
              </div>
            </div>
          </div>

          {message && (
            <p
              className={`text-xs font-medium ${
                message.type === 'ok'
                  ? 'text-[var(--status-success-fg)]'
                  : 'text-[var(--status-error-fg)]'
              }`}
            >
              {message.text}
            </p>
          )}

          {canManageOrganization ? (
            <button
              type="submit"
              disabled={saving}
              className="bt-btn bt-btn-primary text-sm"
            >
              {saving ? 'Salvando...' : 'Salvar alterações'}
            </button>
          ) : (
            <p className="text-xs text-ink-muted">
              Apenas o proprietário ou um administrador da empresa pode alterar estes dados.
            </p>
          )}
        </form>
      ) : (
        <div className="rounded-xl border border-line bg-surface p-6 space-y-4 max-w-3xl text-sm text-ink-secondary">
          <h2 className="font-display text-base font-semibold text-ink">
            Como seus documentos e fotos são preservados
          </h2>
          <p className="leading-relaxed">
            Todos os arquivos originais (PDFs, documentos de texto, planilhas, plantas, fotos e vídeos) são guardados de forma separada dos registros do imóvel, mantendo o histórico íntegro e pronto para conferência.
          </p>
          <div className="border border-line rounded-lg divide-y divide-line text-xs">
            <div className="p-4">
              <p className="font-semibold text-ink">Armazenamento na nuvem</p>
              <p className="text-ink-muted mt-1 leading-relaxed">
                Quando conectado e autorizado, os arquivos ficam disponíveis para toda a sua equipe em qualquer computador ou celular.
              </p>
            </div>
            <div className="p-4">
              <p className="font-semibold text-ink">Cópia de segurança no aparelho</p>
              <p className="text-ink-muted mt-1 leading-relaxed">
                Sem internet ou em vistorias de campo, os arquivos ficam guardados neste aparelho e são enviados automaticamente quando a conexão voltar.
              </p>
            </div>
            <div className="p-4">
              <p className="font-semibold text-ink">Exportação completa do dossiê</p>
              <p className="text-ink-muted mt-1 leading-relaxed">
                Ao exportar em pacote ZIP ou PDF, cada documento original é incluído com seu índice de conferência e integridade.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
