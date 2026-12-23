/**
 * Roteador leve baseado em History API para separar explicitamente
 * rotas públicas (acessíveis sem autenticação) da área operacional (`/app`).
 */

export type PublicRoute =
  | { kind: 'landing'; path: '/' }
  | { kind: 'docs_home'; path: '/documentacao' }
  | { kind: 'tutorials_index'; path: '/documentacao/tutoriais' }
  | { kind: 'tutorial_detail'; path: string; slug: string }
  | { kind: 'guide_detail'; path: string; slug: string }
  | { kind: 'auth_login'; path: '/entrar' }
  | { kind: 'auth_register'; path: '/cadastro' }
  | { kind: 'app'; path: '/app' }
  | { kind: 'not_found'; path: string };

export const PUBLIC_STATIC_PATHS = {
  home: '/',
  docs: '/documentacao',
  tutorials: '/documentacao/tutoriais',
  login: '/entrar',
  register: '/cadastro',
  app: '/app',
} as const;

export function normalizePathname(rawPath: string): string {
  const withoutQuery = rawPath.split('?')[0].split('#')[0] || '/';
  const collapsed = withoutQuery.replace(/\/+/g, '/');
  if (collapsed.length > 1 && collapsed.endsWith('/')) {
    return collapsed.slice(0, -1);
  }
  return collapsed || '/';
}

export function parseAppRoute(rawPath: string): PublicRoute {
  const path = normalizePathname(rawPath);

  if (path === '/') return { kind: 'landing', path: '/' };
  if (path === '/documentacao') return { kind: 'docs_home', path: '/documentacao' };
  if (path === '/documentacao/tutoriais') {
    return { kind: 'tutorials_index', path: '/documentacao/tutoriais' };
  }
  if (path.startsWith('/documentacao/tutoriais/')) {
    const slug = decodeURIComponent(path.slice('/documentacao/tutoriais/'.length));
    if (slug && !slug.includes('/')) {
      return { kind: 'tutorial_detail', path, slug };
    }
    return { kind: 'not_found', path };
  }
  if (path.startsWith('/documentacao/guias/')) {
    const slug = decodeURIComponent(path.slice('/documentacao/guias/'.length));
    if (slug && !slug.includes('/')) {
      return { kind: 'guide_detail', path, slug };
    }
    return { kind: 'not_found', path };
  }
  if (path === '/entrar' || path === '/login') {
    return { kind: 'auth_login', path: '/entrar' };
  }
  if (path === '/cadastro' || path === '/criar-conta') {
    return { kind: 'auth_register', path: '/cadastro' };
  }
  if (path === '/app' || path.startsWith('/app/')) {
    return { kind: 'app', path: '/app' };
  }
  return { kind: 'not_found', path };
}

export function isPublicContentRoute(route: PublicRoute): boolean {
  return (
    route.kind === 'landing' ||
    route.kind === 'docs_home' ||
    route.kind === 'tutorials_index' ||
    route.kind === 'tutorial_detail' ||
    route.kind === 'guide_detail' ||
    route.kind === 'not_found'
  );
}

export function getTutorialPublicPath(slug: string): string {
  return `/documentacao/tutoriais/${encodeURIComponent(slug)}`;
}

export function getGuidePublicPath(slug: string): string {
  return `/documentacao/guias/${encodeURIComponent(slug)}`;
}

export function navigateToPath(path: string, replace = false): void {
  if (typeof window === 'undefined') return;
  const target = normalizePathname(path);
  if (window.location.pathname === target && !replace) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  if (replace) {
    window.history.replaceState({}, '', target);
  } else {
    window.history.pushState({}, '', target);
  }
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo({ top: 0, behavior: 'auto' });
}
