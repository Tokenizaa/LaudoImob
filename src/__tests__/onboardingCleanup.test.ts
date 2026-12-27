import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const serverSource = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
const onboardingSource = fs.readFileSync(
  path.resolve(process.cwd(), 'src/components/FirstAccessOnboarding.tsx'),
  'utf8',
);

describe('limpeza segura dos dados de teste do onboarding', () => {
  it('restringe a limpeza à organização demo incompleta e pertencente ao usuário autenticado', () => {
    const routeStart = serverSource.indexOf("app.post('/api/onboarding/clear-demo-data'");
    const routeEnd = serverSource.indexOf("app.post('/api/config'", routeStart);
    const route = serverSource.slice(routeStart, routeEnd > routeStart ? routeEnd : routeStart + 7000);

    expect(serverSource).toContain("'/api/onboarding/clear-demo-data': ['POST']");
    expect(route).toContain('organization.owner_uid !== auth.uid');
    expect(route).toContain('organization.is_demo !== true');
    expect(route).toContain('organization.onboarding_completed === true');
    expect(route).toContain("'jobs'");
    expect(route).toContain("'properties'");
    expect(route).toContain("'documents'");
    expect(route).toContain("'reports'");
    expect(route).toContain(".eq('owner_uid', auth.uid)");
    expect(route).toContain(".eq('is_demo', true)");
    expect(route).toContain(".eq('onboarding_completed', false)");
  });

  it('mostra o botão somente para organização demo ainda não concluída e preserva a conta', () => {
    expect(onboardingSource).toContain('org?.isDemo && !org.onboardingCompleted');
    expect(onboardingSource).toContain('Limpar dados de teste');
    expect(onboardingSource).toContain("'/api/onboarding/clear-demo-data'");
    expect(onboardingSource).toContain('clearOnboardingDraft(user.uid)');
    expect(onboardingSource).toContain('Sua conta de acesso será mantida.');
  });
});
