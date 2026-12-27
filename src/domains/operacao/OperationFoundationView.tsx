export function OperationFoundationView() {
  return (
    <section className="mx-auto flex min-h-[52vh] max-w-3xl flex-col justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]">Reconstrução estrutural</p>
      <h1 className="mt-3 text-2xl font-semibold text-[var(--text-primary)]">Nova área de Operação</h1>
      <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-[var(--text-secondary)]">
        A implementação operacional anterior foi desacoplada da aplicação. A nova experiência será construída sobre a hierarquia Empresa, Cliente, Projeto, Imóveis, Trabalhos técnicos e Documentação.
      </p>
      <p className="mt-5 text-xs text-[var(--text-muted)]">A base está em preparação para a reconstrução funcional da Fase 3.</p>
    </section>
  );
}
