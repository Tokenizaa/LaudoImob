import type { ReactNode } from 'react';
import { navigateToPath, PUBLIC_STATIC_PATHS } from '../../lib/publicRoutes';
import { ThemeSwitcher } from '../ui/DesignSystem';

interface PublicShellProps {
  children: ReactNode;
  isAuthenticated: boolean;
  activeSection?: 'home' | 'docs' | 'tutorials';
  onNavigate?: (path: string) => void;
}

export function PublicShell({
  children,
  isAuthenticated,
  activeSection = 'home',
  onNavigate = navigateToPath,
}: PublicShellProps) {
  const handleAnchor = (sectionId: string) => {
    if (typeof window !== 'undefined' && window.location.pathname === '/') {
      const target = document.getElementById(sectionId);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth' });
        return;
      }
    }
    onNavigate('/');
    setTimeout(() => {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
    }, 80);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Strict 3-zone top bar contract: Wordmark — 4 concise links — 1 primary CTA */}
      <header className="sticky top-0 z-40 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href={PUBLIC_STATIC_PATHS.home}
            onClick={(e) => {
              e.preventDefault();
              onNavigate(PUBLIC_STATIC_PATHS.home);
            }}
            className="font-display text-[20px] font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0"
          >
            Laudo Fácil
          </a>

          <nav
            className="hidden md:flex items-center gap-6 text-[14px] font-medium text-[var(--text-secondary)]"
            aria-label="Navegação principal"
          >
            <button
              type="button"
              onClick={() => handleAnchor('plataforma')}
              className="hover:text-[var(--text-primary)] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Plataforma
            </button>
            <button
              type="button"
              onClick={() => handleAnchor('como-funciona')}
              className="hover:text-[var(--text-primary)] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Como funciona
            </button>
            <button
              type="button"
              onClick={() => handleAnchor('inteligencia')}
              className="hover:text-[var(--text-primary)] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Inteligência
            </button>
            <a
              href={PUBLIC_STATIC_PATHS.docs}
              onClick={(e) => {
                e.preventDefault();
                onNavigate(PUBLIC_STATIC_PATHS.docs);
              }}
              className={`hover:text-[var(--text-primary)] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 ${
                activeSection === 'docs' || activeSection === 'tutorials'
                  ? 'text-[var(--accent-primary-fg)] font-semibold'
                  : ''
              }`}
            >
              Documentação
            </a>
          </nav>

          <div className="shrink-0">
            <a
              href={isAuthenticated ? PUBLIC_STATIC_PATHS.app : PUBLIC_STATIC_PATHS.register}
              onClick={(e) => {
                e.preventDefault();
                onNavigate(isAuthenticated ? PUBLIC_STATIC_PATHS.app : PUBLIC_STATIC_PATHS.register);
              }}
              className="inline-flex items-center justify-center rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] transition-colors whitespace-nowrap shrink-0 min-h-10"
            >
              {isAuthenticated ? 'Acessar painel' : 'Criar minha conta'}
            </a>
          </div>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            <div className="space-y-3">
              <p className="font-display text-[18px] font-bold tracking-tight text-[var(--text-primary)]">
                Laudo Fácil
              </p>
              <p className="text-[14px] text-[var(--text-secondary)] leading-relaxed">
                Plataforma BaseTécnica para organização de avaliações imobiliárias, vistorias técnicas e perícias de engenharia.
              </p>
              <div className="pt-1">
                <ThemeSwitcher variant="compact" />
              </div>
            </div>

            <div className="space-y-2.5 text-[14px]">
              <p className="font-semibold text-[var(--text-primary)]">Produto</p>
              <ul className="space-y-2 text-[var(--text-secondary)]">
                <li>
                  <button
                    type="button"
                    onClick={() => handleAnchor('plataforma')}
                    className="hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Conheça a plataforma
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => handleAnchor('como-funciona')}
                    className="hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Fluxo de trabalho
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => handleAnchor('inteligencia')}
                    className="hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Agentes especializados
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => handleAnchor('funcionalidades')}
                    className="hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Recursos e módulos
                  </button>
                </li>
              </ul>
            </div>

            <div className="space-y-2.5 text-[14px]">
              <p className="font-semibold text-[var(--text-primary)]">Documentação pública</p>
              <ul className="space-y-2 text-[var(--text-secondary)]">
                <li>
                  <a
                    href={PUBLIC_STATIC_PATHS.docs}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate(PUBLIC_STATIC_PATHS.docs);
                    }}
                    className="hover:text-[var(--text-primary)]"
                  >
                    Central de documentação
                  </a>
                </li>
                <li>
                  <a
                    href={PUBLIC_STATIC_PATHS.tutorials}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate(PUBLIC_STATIC_PATHS.tutorials);
                    }}
                    className="hover:text-[var(--text-primary)]"
                  >
                    Biblioteca de tutoriais (16 aulas)
                  </a>
                </li>
                <li>
                  <a
                    href="/documentacao/guias/implantacao-e-primeiro-acesso"
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate('/documentacao/guias/implantacao-e-primeiro-acesso');
                    }}
                    className="hover:text-[var(--text-primary)]"
                  >
                    Guia de primeiro acesso
                  </a>
                </li>
                <li>
                  <a
                    href="/documentacao/guias/vistoria-em-campo-e-modo-offline"
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate('/documentacao/guias/vistoria-em-campo-e-modo-offline');
                    }}
                    className="hover:text-[var(--text-primary)]"
                  >
                    Vistoria em campo offline
                  </a>
                </li>
              </ul>
            </div>

            <div className="space-y-2.5 text-[14px]">
              <p className="font-semibold text-[var(--text-primary)]">Acesso</p>
              <ul className="space-y-2 text-[var(--text-secondary)]">
                <li>
                  <a
                    href={PUBLIC_STATIC_PATHS.login}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate(PUBLIC_STATIC_PATHS.login);
                    }}
                    className="hover:text-[var(--text-primary)]"
                  >
                    Entrar na plataforma
                  </a>
                </li>
                <li>
                  <a
                    href={PUBLIC_STATIC_PATHS.register}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate(PUBLIC_STATIC_PATHS.register);
                    }}
                    className="hover:text-[var(--text-primary)]"
                  >
                    Criar minha conta
                  </a>
                </li>
                {isAuthenticated && (
                  <li>
                    <a
                      href={PUBLIC_STATIC_PATHS.app}
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate(PUBLIC_STATIC_PATHS.app);
                      }}
                      className="text-[var(--accent-primary-fg)] font-medium hover:underline"
                    >
                      Voltar à área operacional
                    </a>
                  </li>
                )}
              </ul>
            </div>
          </div>

          <div className="mt-10 pt-6 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[13px] text-[var(--text-muted)]">
            <p>© {new Date().getFullYear()} Laudo Fácil · BaseTécnica. Todos os direitos reservados.</p>
            <p>
              Referência estrutural ABNT NBR 14653 e NBR 13752. Responsabilidade técnica exclusiva do profissional habilitado (CREA/CAU).
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
