import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Loader2,
  Send,
  Sparkles,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { ONBOARDING_GUIDE_ID } from '../../agents/catalog';
import { requestOnboardingGuide } from '../../lib/agentService';
import type { OnboardingStepNumber } from '../../lib/onboarding';
import {
  FIELD_PROVENANCE_LABELS,
  analyzeOnboardingStepGaps,
  buildDeterministicOnboardingReply,
  extractStructuredSuggestionsFromText,
  getStepGuidanceMeta,
  type OnboardingFieldSuggestion,
} from '../../lib/onboardingGuideEngine';
import { AgentAvatar } from '../intelligence/AgentAvatar';
import { Button, Card } from '../ui/DesignSystem';

export interface GuideMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  step: OnboardingStepNumber;
  timestampIso: string;
}

interface OnboardingGuidePanelProps {
  step: OnboardingStepNumber;
  orgId?: string;
  fields: Record<string, unknown>;
  messages: GuideMessage[];
  onMessagesChange: (messages: GuideMessage[]) => void;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  canApplySuggestions: boolean;
  onApplySuggestions: (
    suggestions: OnboardingFieldSuggestion[],
    selectedFields: Set<string>,
    allowOverwrite: boolean,
  ) => void;
}

export function OnboardingGuidePanel({
  step,
  orgId,
  fields,
  messages,
  onMessagesChange,
  defaultOpen = true,
  onOpenChange,
  canApplySuggestions,
  onApplySuggestions,
}: OnboardingGuidePanelProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [pendingSuggestions, setPendingSuggestions] = useState<OnboardingFieldSuggestion[]>([]);
  const [selectedFields, setSelectedFields] = useState<Set<string>>(new Set());
  const [allowOverwrite, setAllowOverwrite] = useState(false);

  // Clear stale pending suggestions when user navigates to another step
  useEffect(() => {
    setPendingSuggestions([]);
    setSelectedFields(new Set());
    setAllowOverwrite(false);
    setFallbackNotice(null);
  }, [step]);

  const guidance = useMemo(() => getStepGuidanceMeta(step, fields), [step, fields]);
  const liveGaps = useMemo(() => analyzeOnboardingStepGaps(step, fields).gaps, [step, fields]);
  const stepMessages = useMemo(() => messages.filter((m) => m.step === step), [messages, step]);

  const toggleOpen = () => {
    const next = !open;
    setOpen(next);
    onOpenChange?.(next);
  };

  const handleAsk = async (rawQuestion?: string) => {
    const text = (rawQuestion ?? input).trim();
    if (!text || sending) return;
    if (!rawQuestion) setInput('');
    setSending(true);
    setFallbackNotice(null);

    const userMsg: GuideMessage = {
      id: `g_${Date.now()}_u`,
      role: 'user',
      text,
      step,
      timestampIso: new Date().toISOString(),
    };
    const nextWithUser = [...messages, userMsg].slice(-30);
    onMessagesChange(nextWithUser);

    try {
      const res = await requestOnboardingGuide({
        step,
        orgId: orgId || undefined,
        message: text,
        fields,
      });

      const assistantMsg: GuideMessage = {
        id: `g_${Date.now()}_a`,
        role: 'assistant',
        text: res.reply,
        step,
        timestampIso: new Date().toISOString(),
      };
      onMessagesChange([...nextWithUser, assistantMsg].slice(-30));

      if (res.suggestions && res.suggestions.length > 0) {
        setPendingSuggestions(res.suggestions);
        // Only pre-select non-overwriting fields to protect already-filled user data
        setSelectedFields(
          new Set(res.suggestions.filter((s) => !s.willOverwrite).map((s) => s.field)),
        );
        setAllowOverwrite(false);
      }

      if (res.providerWarning) {
        setFallbackNotice(
          'Orientação rápida ativa (modo local). Você pode continuar preenchendo o formulário normalmente.',
        );
      }
    } catch {
      // Never block manual onboarding when AI endpoint is unavailable
      const localSuggestions = extractStructuredSuggestionsFromText(step, text, fields);
      const localReply = buildDeterministicOnboardingReply({
        step,
        message: text,
        fields,
        suggestions: localSuggestions,
      });
      const assistantMsg: GuideMessage = {
        id: `g_${Date.now()}_a`,
        role: 'assistant',
        text: localReply,
        step,
        timestampIso: new Date().toISOString(),
      };
      onMessagesChange([...nextWithUser, assistantMsg].slice(-30));
      if (localSuggestions.length > 0) {
        setPendingSuggestions(localSuggestions);
        setSelectedFields(
          new Set(localSuggestions.filter((s) => !s.willOverwrite).map((s) => s.field)),
        );
        setAllowOverwrite(false);
      }
      setFallbackNotice(
        'Não foi possível conectar ao serviço avançado agora. Segui com a orientação local para não interromper seu cadastro.',
      );
    } finally {
      setSending(false);
    }
  };

  const toggleFieldSelection = (field: string) => {
    setSelectedFields((prev) => {
      const next = new Set(prev);
      if (next.has(field)) next.delete(field);
      else next.add(field);
      return next;
    });
  };

  const handleConfirmApply = () => {
    if (selectedFields.size === 0) return;
    onApplySuggestions(pendingSuggestions, selectedFields, allowOverwrite);
    setPendingSuggestions([]);
    setSelectedFields(new Set());
    setAllowOverwrite(false);
  };

  const inconsistencies = liveGaps.filter((g) => g.severity === 'inconsistencia');
  const requiredMissing = liveGaps.filter((g) => g.severity === 'obrigatorio');

  return (
    <Card subtle className="overflow-hidden border border-[var(--border-subtle)]">
      {/* Compact Header Bar */}
      <button
        type="button"
        onClick={toggleOpen}
        aria-expanded={open}
        className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--bg-surface-hover)] transition-colors cursor-pointer text-left"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <AgentAvatar agentId={ONBOARDING_GUIDE_ID} size="sm" />
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
              Clara Mendes · Assistente de Cadastro e Implantação
            </p>
            <p className="text-[12px] text-[var(--text-muted)] truncate">
              {inconsistencies.length > 0
                ? `${inconsistencies.length} ponto(s) para revisar nesta etapa`
                : requiredMissing.length > 0
                  ? `${requiredMissing.length} campo(s) obrigatório(s) restante(s)`
                  : 'Pronta para ajudar a revisar ou preencher esta etapa'}
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--accent-primary-fg)] shrink-0">
          {open ? (
            <>
              <span className="hidden sm:inline">Ocultar ajuda</span>
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            </>
          ) : (
            <>
              <span className="hidden sm:inline">Ajuda nesta etapa</span>
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            </>
          )}
        </span>
      </button>

      {open && (
        <div className="px-4 pb-4 pt-2 border-t border-[var(--border-subtle)] space-y-3">
          {/* Step Contextual Tip */}
          <div className="flex items-start gap-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-3 text-[13px] text-[var(--text-secondary)] leading-relaxed">
            <HelpCircle className="h-4 w-4 text-[var(--accent-primary-fg)] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p>{guidance.conceptTip}</p>
              {!orgId && step === 1 && (
                <p className="text-[11px] text-[var(--text-muted)]">
                  Modo pré-organização: nenhuma informação externa ou de outra empresa é acessada.
                </p>
              )}
            </div>
          </div>

          {/* Live Gap / Inconsistency Diagnostics */}
          {(inconsistencies.length > 0 || requiredMissing.length > 0) && (
            <div className="space-y-1.5">
              {inconsistencies.map((gap) => (
                <div
                  key={`inc_${gap.field}`}
                  className="flex items-start gap-2 rounded-lg bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] px-3 py-2 text-[12px] text-[var(--status-warning-fg)]"
                >
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    <strong>{gap.label}:</strong> {gap.message}
                  </span>
                </div>
              ))}
              {requiredMissing.map((gap) => (
                <div
                  key={`req_${gap.field}`}
                  className="flex items-start gap-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-1.5 text-[12px] text-[var(--text-secondary)]"
                >
                  <span className="text-[var(--accent-primary-fg)] font-semibold shrink-0">•</span>
                  <span>
                    <strong>{gap.label}</strong> (obrigatório): {gap.message}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Quick Prompts */}
          <div className="flex flex-wrap gap-1.5">
            {guidance.quickPrompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={sending}
                onClick={() => void handleAsk(prompt)}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] transition-colors disabled:opacity-50 cursor-pointer"
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Step-scoped mini conversation thread */}
          {stepMessages.length > 0 && (
            <div className="max-h-44 overflow-y-auto space-y-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-3">
              {stepMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`text-[13px] leading-relaxed ${
                    msg.role === 'user'
                      ? 'text-[var(--text-primary)] font-medium text-right'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  <span
                    className={`inline-block rounded-lg px-3 py-1.5 max-w-[92%] text-left ${
                      msg.role === 'user'
                        ? 'bg-[var(--accent-primary-subtle)] text-[var(--text-primary)]'
                        : 'bg-[var(--bg-surface-subtle)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {msg.text}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Structured Suggestions Requiring Explicit User Confirmation */}
          {pendingSuggestions.length > 0 && canApplySuggestions && (
            <div className="rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--bg-surface)] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--text-primary)]">
                  <Sparkles className="h-3.5 w-3.5 text-[var(--accent-primary-fg)]" aria-hidden="true" />
                  <span>Sugestões para você confirmar</span>
                </div>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-[var(--status-info-bg)] text-[var(--status-info-fg)]">
                  {FIELD_PROVENANCE_LABELS.sugerida_ia}
                </span>
              </div>

              <div className="space-y-1.5">
                {pendingSuggestions.map((s) => {
                  const checked = selectedFields.has(s.field);
                  return (
                    <label
                      key={s.field}
                      className="flex items-start gap-2.5 rounded-lg border border-[var(--border-subtle)] px-2.5 py-2 text-[12px] cursor-pointer hover:bg-[var(--bg-surface-hover)]"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleFieldSelection(s.field)}
                        className="mt-0.5 rounded"
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-[var(--text-primary)]">{s.label}:</span>
                          <span className="font-mono text-[var(--text-primary)]">{s.value}</span>
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          {s.willOverwrite
                            ? `Já preenchido como "${s.currentValue}". Só será alterado se você permitir substituição.`
                            : s.reason}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>

              {pendingSuggestions.some((s) => s.willOverwrite && selectedFields.has(s.field)) && (
                <label className="flex items-center gap-2 text-[12px] text-[var(--status-warning-fg)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowOverwrite}
                    onChange={(e) => setAllowOverwrite(e.target.checked)}
                  />
                  <span>Permitir substituir os campos já preenchidos selecionados acima</span>
                </label>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setPendingSuggestions([]);
                    setSelectedFields(new Set());
                    setAllowOverwrite(false);
                  }}
                >
                  Ignorar
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={selectedFields.size === 0}
                  onClick={handleConfirmApply}
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  Aplicar selecionados ({selectedFields.size})
                </Button>
              </div>
            </div>
          )}

          {fallbackNotice && (
            <p className="text-[11px] text-[var(--text-muted)]">{fallbackNotice}</p>
          )}

          {/* Compact Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleAsk();
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={sending}
              placeholder={
                step === 3
                  ? 'Ex.: O cliente é uma empresa chamada ABC Engenharia, e-mail contato@abc.com.br'
                  : step === 4
                    ? 'Ex.: Apartamento em Porto Alegre/RS com área construída de 92 m²'
                    : 'Faça uma dúvida ou descreva os dados para eu sugerir o preenchimento...'
              }
              className="flex-1 min-w-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/40"
            />
            <Button
              type="submit"
              variant="secondary"
              size="sm"
              disabled={sending || !input.trim()}
              aria-label="Enviar para assistente de cadastro"
            >
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-4 w-4" aria-hidden="true" />
              )}
            </Button>
          </form>
        </div>
      )}
    </Card>
  );
}
