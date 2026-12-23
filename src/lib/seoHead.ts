/**
 * Atualização dinâmica de metadados SEO, Open Graph, Twitter Card e JSON-LD
 * para todas as rotas públicas e telas de acesso do Laudo Fácil (BaseTécnica).
 */

import { getPublicGuideBySlug } from '../data/publicGuides.ts';
import { getTutorialById } from '../data/tutorialsCatalog.ts';
import type { PublicRoute } from './publicRoutes.ts';

export interface SeoMetadata {
  title: string;
  description: string;
  ogType: 'website' | 'article';
  ogImagePath: string;
  robots: 'index, follow' | 'noindex, nofollow';
  jsonLd?: Record<string, unknown>;
}

const SITE_NAME = 'Laudo Fácil · BaseTécnica';
const DEFAULT_OG_IMAGE = '/src/assets/images/hero_engineering_studio_1797737137403.jpg';

export function resolveSeoMetadata(route: PublicRoute, origin = ''): SeoMetadata {
  const canonicalUrl = `${origin}${route.path}`;

  switch (route.kind) {
    case 'landing':
      return {
        title: 'Laudo Fácil — Avaliações, Vistorias e Perícias',
        description:
          'Organize clientes, imóveis, vistorias em campo offline, pesquisas de mercado e laudos técnicos versionados com apoio de agentes especializados.',
        ogType: 'website',
        ogImagePath: DEFAULT_OG_IMAGE,
        robots: 'index, follow',
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'WebApplication',
          name: 'Laudo Fácil — BaseTécnica',
          applicationCategory: 'BusinessApplication',
          operatingSystem: 'Web, PWA',
          url: canonicalUrl,
          description:
            'Plataforma profissional multiempresa para avaliações imobiliárias (ABNT NBR 14653), vistorias e perícias de engenharia (ABNT NBR 13752).',
        },
      };
    case 'docs_home':
      return {
        title: 'Central de Documentação — Laudo Fácil',
        description:
          'Consulte o curso completo com 16 aulas, guias técnicos ilustrados, roteiros e PDFs gratuitos para aprender a operar o Laudo Fácil sem precisar de login.',
        ogType: 'website',
        ogImagePath: DEFAULT_OG_IMAGE,
        robots: 'index, follow',
      };
    case 'tutorials_index':
      return {
        title: 'Biblioteca de Tutoriais — Laudo Fácil',
        description:
          '16 tutoriais sequenciais e independentes com guia passo a passo, PDF para download e roteiros organizados por categoria.',
        ogType: 'website',
        ogImagePath: DEFAULT_OG_IMAGE,
        robots: 'index, follow',
      };
    case 'tutorial_detail': {
      const tutorial = getTutorialById(route.slug);
      if (!tutorial) {
        return {
          title: 'Tutorial não encontrado — Laudo Fácil',
          description: 'O tutorial solicitado não foi encontrado na biblioteca pública do Laudo Fácil.',
          ogType: 'website',
          ogImagePath: DEFAULT_OG_IMAGE,
          robots: 'noindex, nofollow',
        };
      }
      return {
        title: `${tutorial.title} — Tutoriais Laudo Fácil`,
        description: tutorial.shortDescription.slice(0, 158),
        ogType: 'article',
        ogImagePath: DEFAULT_OG_IMAGE,
        robots: 'index, follow',
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'HowTo',
          name: tutorial.title,
          description: tutorial.objective,
          totalTime: `PT${tutorial.estimatedMinutes}M`,
          step: tutorial.visualGuideSteps.map((s) => ({
            '@type': 'HowToStep',
            position: s.stepNumber,
            name: s.title,
            text: s.action,
          })),
        },
      };
    }
    case 'guide_detail': {
      const guide = getPublicGuideBySlug(route.slug);
      if (!guide) {
        return {
          title: 'Guia não encontrado — Laudo Fácil',
          description: 'O guia técnico solicitado não foi localizado na central pública.',
          ogType: 'website',
          ogImagePath: DEFAULT_OG_IMAGE,
          robots: 'noindex, nofollow',
        };
      }
      return {
        title: `${guide.title} — Documentação Laudo Fácil`,
        description: guide.shortDescription.slice(0, 158),
        ogType: 'article',
        ogImagePath: guide.heroImagePath || DEFAULT_OG_IMAGE,
        robots: 'index, follow',
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'TechArticle',
          headline: guide.title,
          description: guide.shortDescription,
          dateModified: guide.lastUpdatedIso,
          url: canonicalUrl,
        },
      };
    }
    case 'auth_login':
      return {
        title: 'Entrar na plataforma — Laudo Fácil',
        description: 'Acesse sua organização, clientes, imóveis e laudos técnicos no Laudo Fácil.',
        ogType: 'website',
        ogImagePath: DEFAULT_OG_IMAGE,
        robots: 'noindex, nofollow',
      };
    case 'auth_register':
      return {
        title: 'Criar conta — Laudo Fácil',
        description: 'Crie sua conta no Laudo Fácil com Google ou e-mail e senha para iniciar sua configuração.',
        ogType: 'website',
        ogImagePath: DEFAULT_OG_IMAGE,
        robots: 'noindex, nofollow',
      };
    case 'app':
      return {
        title: 'Área operacional — Laudo Fácil',
        description: 'Ambiente autenticado de gestão de avaliações, vistorias, perícias e laudos.',
        ogType: 'website',
        ogImagePath: DEFAULT_OG_IMAGE,
        robots: 'noindex, nofollow',
      };
    case 'not_found':
    default:
      return {
        title: 'Página não encontrada — Laudo Fácil',
        description: 'A página solicitada não existe. Volte para a página inicial ou consulte a documentação.',
        ogType: 'website',
        ogImagePath: DEFAULT_OG_IMAGE,
        robots: 'noindex, nofollow',
      };
  }
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

export function applySeoMetadata(route: PublicRoute): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const origin = window.location.origin;
  const meta = resolveSeoMetadata(route, origin);
  const fullUrl = `${origin}${route.path}`;
  const ogImageUrl = meta.ogImagePath.startsWith('http')
    ? meta.ogImagePath
    : `${origin}${meta.ogImagePath}`;

  document.title = meta.title;
  upsertMeta('name', 'description', meta.description);
  upsertMeta('name', 'robots', meta.robots);

  upsertMeta('property', 'og:site_name', SITE_NAME);
  upsertMeta('property', 'og:type', meta.ogType);
  upsertMeta('property', 'og:title', meta.title);
  upsertMeta('property', 'og:description', meta.description);
  upsertMeta('property', 'og:url', fullUrl);
  upsertMeta('property', 'og:image', ogImageUrl);

  upsertMeta('name', 'twitter:card', 'summary_large_image');
  upsertMeta('name', 'twitter:title', meta.title);
  upsertMeta('name', 'twitter:description', meta.description);
  upsertMeta('name', 'twitter:image', ogImageUrl);

  let canonical = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!canonical) {
    canonical = document.createElement('link');
    canonical.setAttribute('rel', 'canonical');
    document.head.appendChild(canonical);
  }
  canonical.setAttribute('href', fullUrl);

  const jsonLdId = 'laudo-facil-route-jsonld';
  const existingLd = document.getElementById(jsonLdId);
  if (meta.jsonLd) {
    const script = existingLd ?? document.createElement('script');
    script.id = jsonLdId;
    script.setAttribute('type', 'application/ld+json');
    script.textContent = JSON.stringify(meta.jsonLd);
    if (!existingLd) document.head.appendChild(script);
  } else if (existingLd) {
    existingLd.remove();
  }
}
