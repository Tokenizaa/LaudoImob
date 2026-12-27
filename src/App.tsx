import {
  BookOpen,
  BrainCircuit,
  Briefcase,
  Building2,
  Camera,
  ChevronDown,
  CreditCard,
  Mail,
  FolderKanban,
  FileText,
  GraduationCap,
  Home,
  LayoutDashboard,
  LogOut,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AuthGate } from './components/AuthGate';
import { ClientsView, type ClientWorkspaceContext } from './components/ClientsView';
import { CreationFlow } from './components/CreationFlow';
import { DashboardView } from './components/DashboardView';
import { DocumentCenterView } from './components/DocumentCenterView';
import { EmailVerificationScreen } from './components/EmailVerificationScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FieldMobileMode } from './components/FieldMobileMode';
import { FirstAccessOnboarding } from './components/FirstAccessOnboarding';
import { JobCreationOnboarding } from './components/JobCreationOnboarding';
import {
  IntelligenceCenterView,
  type IntelligenceMetaCounts,
  type IntelligenceSection,
} from './components/IntelligenceCenterView';
import { JobDetailView } from './components/JobDetailView';
import { JobsListView } from './components/JobsListView';
import { LandingPageView } from './components/LandingPageView';
import { OfflineConflictReview } from './components/OfflineConflictReview';
import { OfflineBanner, PWAInstallButton } from './components/PWAInstallButton';
import { PublicShell } from './components/public/PublicShell';
import {
  NotFoundPublicView,
  PublicDocsCenterView,
  PublicGuideDetailView,
} from './components/PublicDocsCenterView';
import { PropertiesView } from './components/PropertiesView';
import { DOSSIER_TABS, PropertyDossierView, type DossierTab } from './components/PropertyDossierView';
import { SettingsView } from './components/SettingsView';
import { SuperAdminWorkspace } from './components/SuperAdminWorkspace';
import { PlatformChatWorkspace } from './components/PlatformChatWorkspace';
import { TeamAndAuditView } from './components/TeamAndAuditView';
import { TutorialsView } from './components/TutorialsView';
import { TUTORIAL_CATEGORIES, type TutorialCategoryId } from './data/tutorialsCatalog';
import { AlertBanner, Button, Card, ThemeSwitcher } from './components/ui/DesignSystem';
import { isEmailVerificationPending } from './lib/authValidation';
import {
  getTutorialPublicPath,
  navigateToPath,
  parseAppRoute,
  PUBLIC_STATIC_PATHS,
  type PublicRoute,
} from './lib/publicRoutes';
import { applySeoMetadata } from './lib/seoHead';
import { PLATFORM_NAV_ITEMS } from './lib/platformNavigation';
import { triggerPropertyAutoResearch } from './lib/autoResearchClient';
import {
  determineInitialOnboardingStep,
  loadOnboardingDraft,
  type OnboardingStepNumber,
} from './lib/onboarding';
import { subscribeDataChangedEvent } from './lib/businessOperations';
import { toUserFriendlyError } from './lib/userMessages';
import { canAccessNavigation, hasPermission } from './lib/rbac';
import { DESKTOP_SIDEBAR_ITEMS, MOBILE_BOTTOM_ITEMS, type DesktopNavKey, type MobileNavKey, type NavKey as WorkspaceNavKey } from './lib/navigation';
import {
  acceptOrganizationInvitation,
  clearDemoData,
  fetchOrganization,
  hasPendingPlatformInvitationForCurrentUser,
  getOrCreateUserProfile,
  listAllOrgDocuments,
  listAllOrgEvidence,
  listAuditLogs,
  startPlatformSupportSession,
  endPlatformSupportSession,
  getActivePlatformSupportSession,
  setPlatformSupportAuditContext,
  listClients,
  listJobs,
  listMembers,
  listOrgTemplates,
  listProfessionals,
  listProperties,
  seedExplicitDemoData,
  emptySeedResult,
  type DemoSeedResult,
} from './lib/dataService';
import {
  type AuthUser,
  logOutUser,
  onAuthChange,
  testSupabaseConnection,
} from './lib/supabase';
import { listOfflineItems, type OfflineQueueItem } from './lib/offlineSync';
import { syncPendingOfflineItems } from './lib/offlineSyncWorker';
import {
  ROLE_LABELS,
  type AuditLog,
  type Client,
  type JobModality,
  type MemberRole,
  type OrgMember,
  type Organization,
  type Professional,
  type Property,
  type PropertyDocument,
  type PropertyEvidence,
  type ReportTemplate,
  type TechnicalJob,
} from './types/domain';

type NavKey =
  | WorkspaceNavKey
  | 'platformOverview'
  | 'platformClients'
  | 'platformChat'
  | 'platformExecutions'
  | 'platformCompanies'
  | 'platformProjects'
  | 'platformJobs'
  | 'platformRecords'
  | 'platformUsers'
  | 'platformAgents'
  | 'platformInvitations'
  | 'platformBilling'
  | 'platformAudit';

const NAV_ICONS: Record<DesktopNavKey, typeof LayoutDashboard> = {
  dashboard: LayoutDashboard,
  clients: Users,
  properties: Building2,
  jobs: Briefcase,
  documents: FileText,
  intelligence: BrainCircuit,
  team: ShieldCheck,
  tutorials: GraduationCap,
  settings: Settings,
};

const SIDEBAR_NAV: Array<{ key: NavKey; label: string; icon: typeof LayoutDashboard }> =
  DESKTOP_SIDEBAR_ITEMS.map((item) => ({ ...item, key: item.key as NavKey, icon: NAV_ICONS[item.key] }));

const MOBILE_NAV: Array<{ key: NavKey; shortLabel: string; icon: typeof LayoutDashboard }> =
  MOBILE_BOTTOM_ITEMS.map((item) => ({ ...item, key: item.key as MobileNavKey, icon: NAV_ICONS[item.key] as typeof LayoutDashboard }));

const SUPERADMIN_NAV: Array<{ key: NavKey; label: string; icon: typeof LayoutDashboard; group: string }> =
  PLATFORM_NAV_ITEMS.map((item) => ({ ...item, key: item.key as NavKey }));

const SUPERADMIN_MOBILE_NAV: Array<{ key: NavKey; shortLabel: string; icon: typeof LayoutDashboard }> =
  PLATFORM_NAV_ITEMS.map((item) => ({ key: item.key as NavKey, shortLabel: item.shortLabel, icon: item.icon }));

export default function App() {
  const [route, setRoute] = useState<PublicRoute>(() =>
    typeof window !== 'undefined' ? parseAppRoute(window.location.pathname) : { kind: 'landing', path: '/' },
  );
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [passwordRecoveryMode, setPasswordRecoveryMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('auth_mode') === 'reset_confirm';
  });
  const [emailVerified, setEmailVerified] = useState(false);
  const [emailVerifiedOverride, setEmailVerifiedOverride] = useState(false);
  const [availableOrgs, setAvailableOrgs] = useState<Organization[]>([]);
  const [activeOrg, setActiveOrg] = useState<Organization | null>(null);
  const [role, setRole] = useState<MemberRole>('admin');
  const [isSuperadmin, setIsSuperadmin] = useState(false);
  const [supportSession, setSupportSession] = useState<{ organization: Organization; previousOrg: Organization | null; startedAt: string; sessionId: string } | null>(null);
  const [supportError, setSupportError] = useState('');
  const [hasPendingPlatformInvitation, setHasPendingPlatformInvitation] = useState(false);
  const [platformInvitationToken, setPlatformInvitationToken] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const fromUrl = new URLSearchParams(window.location.search).get('platform_invite');
    if (fromUrl) {
      try { window.localStorage.setItem('pending_platform_invite', fromUrl); } catch { /* storage unavailable */ }
      return fromUrl;
    }
    try { return window.localStorage.getItem('pending_platform_invite'); } catch { return null; }
  });
  const [organizationInvitationToken, setOrganizationInvitationToken] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const fromUrl = new URLSearchParams(window.location.search).get('organization_invite');
    if (fromUrl) {
      try { window.localStorage.setItem('pending_organization_invite', fromUrl); } catch { /* storage unavailable */ }
      return fromUrl;
    }
    try { return window.localStorage.getItem('pending_organization_invite'); } catch { return null; }
  });
  const [organizationInvitationError, setOrganizationInvitationError] = useState<string | null>(null);
  const [acceptedOrganizationInvitation, setAcceptedOrganizationInvitation] = useState(false);

  const [nav, setNav] = useState<NavKey>('dashboard');
  const [selectedJob, setSelectedJob] = useState<TechnicalJob | null>(null);
  const [selectedProperty, setSelectedProperty] = useState<Property | null>(null);
  const [clientWorkspaceContext, setClientWorkspaceContext] = useState<ClientWorkspaceContext | null>(null);
  const [onboardingInitialPropertyId, setOnboardingInitialPropertyId] = useState<string | null>(null);
  const [onboardingInitialProjectId, setOnboardingInitialProjectId] = useState<string | null>(null);
  const [dossierTab, setDossierTab] = useState<DossierTab>('visao_geral');
  const [intelligenceMenuOpen, setIntelligenceMenuOpen] = useState(false);
  const [tutorialsMenuOpen, setTutorialsMenuOpen] = useState(false);
  const [tutorialCategory, setTutorialCategory] = useState<TutorialCategoryId | null>(null);
  const [intelligenceSection, setIntelligenceSection] = useState<IntelligenceSection>('chat');
  const [intelligenceCounts, setIntelligenceCounts] = useState<IntelligenceMetaCounts>({
    activeAgents: 0,
    tasks: 0,
    pendingApprovals: 0,
  });
  const [intelligenceOpen, setIntelligenceOpen] = useState(false);

  const [clients, setClients] = useState<Client[]>([]);
  const [properties, setProperties] = useState<Property[]>([]);
  const [jobs, setJobs] = useState<TechnicalJob[]>([]);
  const [professionals, setProfessionals] = useState<Professional[]>([]);
  const [members, setMembers] = useState<OrgMember[]>([]);
  const [templates, setTemplates] = useState<ReportTemplate[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [allDocuments, setAllDocuments] = useState<PropertyDocument[]>([]);
  const [allEvidence, setAllEvidence] = useState<PropertyEvidence[]>([]);
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueueItem[]>([]);
  const [loadingOrgData, setLoadingOrgData] = useState(false);
  const [hasLoadedOrgData, setHasLoadedOrgData] = useState(false);
  const [membershipStatus, setMembershipStatus] = useState<'unknown' | 'ativo' | 'ausente' | 'suspenso'>('unknown');
  const [onboardingStepOverride, setOnboardingStepOverride] = useState<OnboardingStepNumber | null>(null);
  const [onboardingPausedForSession, setOnboardingPausedForSession] = useState(false);
  const [showCreationFlow, setShowCreationFlow] = useState(false);
  const [clientCreateRequest, setClientCreateRequest] = useState(0);
  const [propertyCreateRequest, setPropertyCreateRequest] = useState(0);
  const [propertyInitialProjectId, setPropertyInitialProjectId] = useState<string | null>(null);
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [showJobOnboarding, setShowJobOnboarding] = useState(false);
  const [onboardingInitialModality, setOnboardingInitialModality] = useState<JobModality | null>(null);
  const [demoSeedResult, setDemoSeedResult] = useState<DemoSeedResult | null>(null);

  const loadVerifiedUserOrgs = useCallback(async () => {
    try {
      if (organizationInvitationToken) {
        await getOrCreateUserProfile();
        try {
          await acceptOrganizationInvitation(organizationInvitationToken);
          setAcceptedOrganizationInvitation(true);
          setOrganizationInvitationError(null);
        } catch (inviteError) {
          setOrganizationInvitationError(inviteError instanceof Error ? inviteError.message : 'Não foi possível aceitar o convite da empresa.');
        } finally {
          setOrganizationInvitationToken(null);
          try { window.localStorage.removeItem('pending_organization_invite'); } catch { /* storage unavailable */ }
          const currentUrl = new URL(window.location.href);
          currentUrl.searchParams.delete('organization_invite');
          window.history.replaceState({}, '', `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`);
        }
      }
      const profile = await getOrCreateUserProfile();
      const superadmin = Boolean(profile?.isSuperadmin);
      setIsSuperadmin(superadmin);
      if (superadmin) setNav('platformOverview');
      const orgIds = Array.from(new Set([
        ...(profile?.orgIds ?? []),
        ...(profile?.defaultOrgId ? [profile.defaultOrgId] : []),
      ]));
      if (orgIds.length === 0 && !superadmin) {
        try {
          setHasPendingPlatformInvitation(await hasPendingPlatformInvitationForCurrentUser());
        } catch (inviteLookupError) {
          console.warn('Não foi possível verificar convite empresarial pendente:', inviteLookupError);
          setHasPendingPlatformInvitation(false);
        }
      } else {
        setHasPendingPlatformInvitation(false);
      }
      const loadedOrgs: Organization[] = [];
      for (const oid of orgIds) {
        try {
          const o = await fetchOrganization(oid);
          if (o) loadedOrgs.push(o);
        } catch {
          // ignore inaccessible org id
        }
      }
      setAvailableOrgs(loadedOrgs);
      if (loadedOrgs.length > 0) {
        const preferred = loadedOrgs.find((o) => o.id === profile?.defaultOrgId) ?? loadedOrgs[0];
        setActiveOrg(preferred);
      }
      if (superadmin) {
        const persistedSupport = await getActivePlatformSupportSession();
        if (persistedSupport) {
          const supportOrganization = await fetchOrganization(persistedSupport.organization_id);
          if (supportOrganization) {
            setPlatformSupportAuditContext(persistedSupport.id);
            setSupportSession({
              organization: supportOrganization,
              previousOrg: null,
              startedAt: persistedSupport.started_at,
              sessionId: persistedSupport.id,
            });
            setActiveOrg(supportOrganization);
            setRole('admin');
            setMembershipStatus('ativo');
            setNav('dashboard');
          }
        } else {
          setSupportSession(null);
          setPlatformSupportAuditContext(null);
        }
      }
    } catch (err) {
      console.error('Erro ao carregar perfil:', err);
    }
  }, [organizationInvitationToken]);

  useEffect(() => {
    const syncRoute = () => {
      setRoute(parseAppRoute(window.location.pathname));
    };
    window.addEventListener('popstate', syncRoute);
    return () => window.removeEventListener('popstate', syncRoute);
  }, []);

  useEffect(() => {
    applySeoMetadata(route);
  }, [route]);

  useEffect(() => {
    if (
      authReady &&
      user &&
      (!isEmailVerificationPending(user) || emailVerifiedOverride) &&
      (route.kind === 'auth_login' || route.kind === 'auth_register')
    ) {
      navigateToPath(PUBLIC_STATIC_PATHS.app, true);
    }
  }, [authReady, user, emailVerifiedOverride, route.kind]);

  useEffect(() => {
    void testSupabaseConnection();
    const unsub = onAuthChange(async (u, event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setPasswordRecoveryMode(true);
      }
      setUser(u);
      setEmailVerified(!!u?.emailVerified);
      if (u) {
        if (isEmailVerificationPending(u)) {
          setActiveOrg(null);
          setAvailableOrgs([]);
          setMembershipStatus('unknown');
          setIsSuperadmin(false);
          setHasLoadedOrgData(false);
          setAuthReady(true);
          return;
        }
        await loadVerifiedUserOrgs();
      } else {
        setActiveOrg(null);
        setAvailableOrgs([]);
        setAcceptedOrganizationInvitation(false);
        setIsSuperadmin(false);
        setSupportSession(null);
        setPlatformSupportAuditContext(null);
        setEmailVerifiedOverride(false);
        setMembershipStatus('unknown');
        setOnboardingStepOverride(null);
        setOnboardingPausedForSession(false);
        setHasLoadedOrgData(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [loadVerifiedUserOrgs]);

  const refreshQueue = useCallback(async () => {
    if (!activeOrg) return;
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      await syncPendingOfflineItems(activeOrg.id);
    }
    const q = await listOfflineItems(activeOrg.id);
    setOfflineQueue(q);
  }, [activeOrg]);

  useEffect(() => {
    if (!activeOrg) return;
    const refreshAndSync = () => {
      void refreshQueue().catch((error) =>
        console.warn('Registros locais preservados:', error),
      );
    };
    window.addEventListener('online', refreshAndSync);
    window.addEventListener('basetecnica:offline-queue-updated', refreshAndSync);
    refreshAndSync();
    return () => {
      window.removeEventListener('online', refreshAndSync);
      window.removeEventListener('basetecnica:offline-queue-updated', refreshAndSync);
    };
  }, [activeOrg?.id, refreshQueue]);

  const refreshOrgData = useCallback(async () => {
    if (!activeOrg || !user) return;
    setLoadingOrgData(true);
    setHasLoadedOrgData(false);
    try {
      const [cli, prop, jbs, profs, mems, tpls] = await Promise.all([
        listClients(activeOrg.id),
        listProperties(activeOrg.id),
        listJobs(activeOrg.id),
        listProfessionals(activeOrg.id),
        listMembers(activeOrg.id),
        listOrgTemplates(activeOrg.id),
      ]);
      setClients(cli);
      setProperties(prop);
      setJobs(jbs);
      setProfessionals(profs);
      setMembers(mems);
      setTemplates(tpls);

      const [docs, evs] = await Promise.all([
        listAllOrgDocuments(activeOrg.id, prop),
        listAllOrgEvidence(activeOrg.id, prop),
      ]);
      setAllDocuments(docs);
      setAllEvidence(evs);

      const me = mems.find((m) => m.uid === user.uid);
      if (!me && !isSuperadmin) {
        setMembershipStatus('ausente');
        setAuditLogs([]);
        return;
      }
      if (me && me.status !== 'ativo' && !isSuperadmin) {
        setMembershipStatus('suspenso');
        setAuditLogs([]);
        return;
      }
      setMembershipStatus('ativo');
      const myRole = me?.role ?? 'admin';
      setRole(myRole);

      if (isSuperadmin || hasPermission(myRole, 'audit.view')) {
        try {
          const logs = await listAuditLogs(activeOrg.id);
          setAuditLogs(logs);
        } catch {
          setAuditLogs([]);
        }
      } else {
        setAuditLogs([]);
      }

      if (selectedJob) {
        const updatedJob = jbs.find((j) => j.id === selectedJob.id);
        if (updatedJob) setSelectedJob(updatedJob);
      }
      if (selectedProperty) {
        const updatedProp = prop.find((p) => p.id === selectedProperty.id);
        if (updatedProp) setSelectedProperty(updatedProp);
      }

      if (!isSuperadmin) await refreshQueue();
    } catch (err) {
      console.error('Erro ao atualizar dados da organização:', err);
    } finally {
      setLoadingOrgData(false);
      setHasLoadedOrgData(true);
    }
  }, [activeOrg, user, isSuperadmin, selectedJob?.id, selectedProperty?.id, refreshQueue]);

  useEffect(() => {
    if (activeOrg) {
      refreshOrgData();
    }
  }, [activeOrg?.id]);

  // Automatic UI & form synchronization when an agent executes a mutation via chat
  useEffect(() => {
    if (!activeOrg?.id) return;
    return subscribeDataChangedEvent((detail) => {
      if (detail.orgId !== activeOrg.id) return;
      if (detail.domain === 'organization') {
        void fetchOrganization(activeOrg.id).then((fresh) => {
          if (fresh) {
            setActiveOrg(fresh);
            setAvailableOrgs((prev) =>
              prev.map((item) => (item.id === fresh.id ? fresh : item)),
            );
          }
        });
      }
      void refreshOrgData();
    });
  }, [activeOrg?.id, refreshOrgData]);

  const handleLoadDemo = async () => {
    if (!activeOrg || !hasPermission(role, 'org.manage')) return;
    setLoadingDemo(true);
    setDemoSeedResult(null);
    try {
      const result = await seedExplicitDemoData(activeOrg.id);
      setDemoSeedResult(result);
      await refreshOrgData();
    } catch (err) {
      console.error('Erro ao carregar exemplos:', err);
      setDemoSeedResult({
        ...emptySeedResult(),
        failures: [toUserFriendlyError(err, 'Falha ao carregar dados de demonstração.')],
      });
    } finally {
      setLoadingDemo(false);
    }
  };

  const handleClearDemo = async () => {
    if (!activeOrg || !hasPermission(role, 'org.manage')) return;
    setLoadingDemo(true);
    try {
      await clearDemoData(activeOrg.id);
      setDemoSeedResult(null);
      await refreshOrgData();
    } catch (err) {
      console.error('Erro ao limpar dados de demonstracao:', err);
    } finally {
      setLoadingDemo(false);
    }
  };

  const handleCreateJob = (modality?: JobModality | null) => {
    if (!hasPermission(role, 'jobs.create')) return;
    setOnboardingInitialPropertyId(null);
    setOnboardingInitialProjectId(null);
    setOnboardingInitialModality(modality ?? null);
    setShowCreationFlow(true);
  };

  const startWorkCreation = (modality: JobModality | null, propertyId?: string | null) => {
    if (!hasPermission(role, 'jobs.create')) return;
    setShowCreationFlow(false);
    setOnboardingInitialModality(modality);
    setOnboardingInitialPropertyId(propertyId ?? null);
    setOnboardingInitialProjectId(null);
    setShowJobOnboarding(true);
  };

  const startWorkCreationForProject = (projectId: string) => {
    if (!hasPermission(role, 'jobs.create')) return;
    setShowCreationFlow(false);
    setOnboardingInitialModality(null);
    setOnboardingInitialPropertyId(null);
    setOnboardingInitialProjectId(projectId);
    setShowJobOnboarding(true);
  };

  const startPropertyCreationForProject = (projectId: string) => {
    if (!hasPermission(role, 'properties.write')) return;
    setShowCreationFlow(false);
    setOnboardingInitialModality(null);
    setOnboardingInitialPropertyId(null);
    setOnboardingInitialProjectId(null);
    setPropertyInitialProjectId(projectId);
    setSelectedJob(null);
    setSelectedProperty(null);
    setNav('properties');
    setPropertyCreateRequest((value) => value + 1);
  };

  const startClientCreation = () => {
    if (!hasPermission(role, 'clients.write')) return;
    setShowCreationFlow(false);
    setOnboardingInitialModality(null);
    setOnboardingInitialPropertyId(null);
    setOnboardingInitialProjectId(null);
    setSelectedJob(null);
    setSelectedProperty(null);

    setNav('clients');
    setClientCreateRequest((value) => value + 1);
  };

  const startPropertyCreation = () => {
    if (!hasPermission(role, 'properties.write')) return;
    setShowCreationFlow(false);
    setOnboardingInitialModality(null);
    setOnboardingInitialPropertyId(null);
    setOnboardingInitialProjectId(null);
    setPropertyInitialProjectId(null);
    setSelectedJob(null);
    setSelectedProperty(null);

    setNav('properties');
    setPropertyCreateRequest((value) => value + 1);
  };

  const startDocumentCreation = (propertyId: string) => {
    if (!hasPermission(role, 'documents.write')) return;
    const property = properties.find((item) => item.id === propertyId);
    if (!property) return;
    setShowCreationFlow(false);
    setOnboardingInitialModality(null);
    setOnboardingInitialPropertyId(null);
    setOnboardingInitialProjectId(null);
    setSelectedJob(null);
    setSelectedProperty(property);
    setDossierTab('documentacao');

    setNav('properties');
  };

  const handleCreateJobForProperty = (propertyId: string, modality: JobModality) => {
    if (!hasPermission(role, 'jobs.create')) return;
    setOnboardingInitialPropertyId(propertyId);
    setOnboardingInitialProjectId(null);
    setOnboardingInitialModality(modality);
    setShowCreationFlow(true);
  };

  const handleJobCreated = async (
    job: TechnicalJob,
    createdProperty?: Property,
    createdClient?: Client,
  ) => {
    setShowJobOnboarding(false);
    setOnboardingInitialModality(null);
    setOnboardingInitialPropertyId(null);
    setOnboardingInitialProjectId(null);
    await refreshOrgData();
    setSelectedProperty(null);
    setClientWorkspaceContext(job.projectId ? {
      area: 'projects',
      clientId: job.clientId,
      projectId: job.projectId,
    } : null);
    setSelectedJob(job);
    if (job.projectId) setNav('clients');
  };

  const recommendedOnboardingStep =
    activeOrg && user && hasLoadedOrgData && !loadingOrgData && membershipStatus === 'ativo'
      ? determineInitialOnboardingStep({
          org: activeOrg,
          clients,
          properties,
          jobs,
          draft: loadOnboardingDraft(user.uid),
        })
      : null;

  const openPropertyDossier = (property: Property, context?: ClientWorkspaceContext | null) => {
    setClientWorkspaceContext(context ?? null);
    setSelectedJob(null);
    setSelectedProperty(property);
    setDossierTab('visao_geral');
    setNav('properties');
  };

  const openJobDetail = (job: TechnicalJob, context?: ClientWorkspaceContext | null) => {
    setClientWorkspaceContext(context ?? null);
    setSelectedProperty(null);
    setSelectedJob(job);
    if (context) setNav('clients');
  };

  const navigateTo = (key: NavKey) => {
    if (!(isSuperadmin && !supportSession) && !canAccessNavigation(role, key)) return;
    setSelectedJob(null);
    setSelectedProperty(null);
    setClientWorkspaceContext(null);
    setNav(key);
  };

  const enterCompanySupport = async (organizationRow: Record<string, any>) => {
    if (!isSuperadmin || !user || !organizationRow?.id || supportSession) return;
    setSupportError('');
    try {
      const organization = await fetchOrganization(String(organizationRow.id));
      if (!organization) throw new Error('Não foi possível carregar a empresa selecionada.');
      const previousOrg = activeOrg;
      const sessionId = await startPlatformSupportSession(organization.id, 'Atendimento técnico iniciado pelo painel Super Admin.');
      const startedAt = new Date().toISOString();
      setPlatformSupportAuditContext(sessionId);
      setSupportSession({ organization, previousOrg, startedAt, sessionId });
      setActiveOrg(organization);
      setRole('admin');
      setMembershipStatus('ativo');
      setSelectedJob(null);
      setSelectedProperty(null);
      setClientWorkspaceContext(null);
      setNav('dashboard');
    } catch (error) {
      setSupportError(error instanceof Error ? error.message : 'Não foi possível iniciar o acesso de suporte.');
    }
  };

  const exitCompanySupport = async () => {
    if (!supportSession) return;
    setSupportError('');
    try {
      await endPlatformSupportSession(supportSession.sessionId);
      setPlatformSupportAuditContext(null);
      setActiveOrg(supportSession.previousOrg);
      setSupportSession(null);
      setSelectedJob(null);
      setSelectedProperty(null);
      setClientWorkspaceContext(null);
      setHasLoadedOrgData(false);
      setNav('platformOverview');
    } catch (error) {
      setSupportError(error instanceof Error ? error.message : 'Não foi possível encerrar a sessão de suporte.');
    }
  };

  useEffect(() => {
    if (!supportSession) return;
    const expiresAt = new Date(supportSession.startedAt).getTime() + 60 * 60 * 1000;
    const timeout = window.setTimeout(() => {
      setPlatformSupportAuditContext(null);
      setActiveOrg(supportSession.previousOrg);
      setSupportSession(null);
      setSelectedJob(null);
      setSelectedProperty(null);
      setClientWorkspaceContext(null);
      setHasLoadedOrgData(false);
      setNav('platformOverview');
    }, Math.max(0, expiresAt - Date.now()));
    return () => window.clearTimeout(timeout);
  }, [supportSession?.sessionId]);

  const isVerifiedSession = Boolean(user && (!isEmailVerificationPending(user) || emailVerifiedOverride));
  const isPlatformAdminView = isSuperadmin && !supportSession;
  const visibleSidebarNav = isPlatformAdminView ? SUPERADMIN_NAV : SIDEBAR_NAV.filter((item) => canAccessNavigation(role, item.key));
  const visibleMobileNav = isPlatformAdminView ? SUPERADMIN_MOBILE_NAV : MOBILE_NAV.filter((item) => canAccessNavigation(role, item.key));

  useEffect(() => {
    if (!(isSuperadmin && !supportSession) && !canAccessNavigation(role, nav)) {
      setSelectedJob(null);
      setSelectedProperty(null);
      setNav('dashboard');
    }
  }, [isSuperadmin, role, nav]);

  if (route.kind === 'landing') {
    return (
      <ErrorBoundary>
        <LandingPageView isAuthenticated={isVerifiedSession} onNavigate={navigateToPath} />
      </ErrorBoundary>
    );
  }

  if (route.kind === 'docs_home') {
    return (
      <ErrorBoundary>
        <PublicDocsCenterView isAuthenticated={isVerifiedSession} onNavigate={navigateToPath} />
      </ErrorBoundary>
    );
  }

  if (route.kind === 'guide_detail') {
    return (
      <ErrorBoundary>
        <PublicGuideDetailView
          slug={route.slug}
          isAuthenticated={isVerifiedSession}
          onNavigate={navigateToPath}
        />
      </ErrorBoundary>
    );
  }

  if (route.kind === 'tutorials_index' || route.kind === 'tutorial_detail') {
    return (
      <ErrorBoundary>
        <PublicShell
          isAuthenticated={isVerifiedSession}
          activeSection="tutorials"
          onNavigate={navigateToPath}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
            <TutorialsView
              mode="public"
              initialTutorialId={route.kind === 'tutorial_detail' ? route.slug : null}
              onSelectTutorialRoute={(tutId) =>
                navigateToPath(tutId ? getTutorialPublicPath(tutId) : PUBLIC_STATIC_PATHS.tutorials)
              }
              onBackToDocs={() => navigateToPath(PUBLIC_STATIC_PATHS.docs)}
            />
          </div>
        </PublicShell>
      </ErrorBoundary>
    );
  }

  if (route.kind === 'not_found') {
    return (
      <ErrorBoundary>
        <NotFoundPublicView
          path={route.path}
          isAuthenticated={isVerifiedSession}
          onNavigate={navigateToPath}
        />
      </ErrorBoundary>
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas text-sm text-ink-muted">
        Carregando plataforma...
      </div>
    );
  }

  if (passwordRecoveryMode) {
    return (
      <ErrorBoundary>
        <AuthGate
          mode="login"
          initialSubView="reset_confirm"
          pendingUser={user}
          onNavigatePublic={navigateToPath}
          onPasswordResetComplete={() => {
            setPasswordRecoveryMode(false);
            if (typeof window !== 'undefined' && window.location.search.includes('auth_mode=reset_confirm')) {
              const url = new URL(window.location.href);
              url.searchParams.delete('auth_mode');
              window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
            }
            if (user) {
              void loadVerifiedUserOrgs();
            }
          }}
          onOrgReady={(org) => {
            setPasswordRecoveryMode(false);
            setActiveOrg(org);
            navigateToPath(PUBLIC_STATIC_PATHS.app, true);
          }}
        />
      </ErrorBoundary>
    );
  }

  if (!user) {
    return (
      <ErrorBoundary>
        <AuthGate
          mode="login"
          initialSubView={route.kind === 'auth_register' ? 'register' : 'login'}
          platformInvitationToken={platformInvitationToken}
          organizationInvitationToken={organizationInvitationToken}
          onNavigatePublic={navigateToPath}
          onOrgReady={(org) => {
            setActiveOrg(org);
            navigateToPath(PUBLIC_STATIC_PATHS.app, true);
          }}
        />
      </ErrorBoundary>
    );
  }

  if (isEmailVerificationPending(user) && !emailVerifiedOverride) {
    return (
      <ErrorBoundary>
        <AuthGate
          mode="verify_email"
          pendingUser={user}
          onVerified={(verifiedUser) => {
            setEmailVerifiedOverride(true);
            setUser(verifiedUser);
            void loadVerifiedUserOrgs();
          }}
          onOrgReady={(org) => setActiveOrg(org)}
        />
      </ErrorBoundary>
    );
  }

  // Usuário autenticado, mas e-mail ainda não verificado:
  // bloqueia o onboarding e exibe a tela de confirmação.
  if (!emailVerified) {
    return (
      <ErrorBoundary>
        <EmailVerificationScreen
          onVerified={async () => {
            // Após confirmação, força recarregamento do perfil e orgs.
            try {
              const profile = await getOrCreateUserProfile();
              const orgIds = Array.from(
                new Set([
                  ...(profile?.orgIds ?? []),
                  ...(profile?.defaultOrgId ? [profile.defaultOrgId] : []),
                ]),
              );
              const loadedOrgs: Organization[] = [];
              for (const oid of orgIds) {
                try {
                  const o = await fetchOrganization(oid);
                  if (o) loadedOrgs.push(o);
                } catch {
                  // ignore inaccessible org id
                }
              }
              setAvailableOrgs(loadedOrgs);
              if (loadedOrgs.length > 0) {
                const preferred =
                  loadedOrgs.find((o) => o.id === profile?.defaultOrgId) ?? loadedOrgs[0];
                setActiveOrg(preferred);
              }
            } catch (err) {
              console.error('Erro ao recarregar perfil após verificação:', err);
            }
          }}
          onBackToLogin={() => {
            // Não desloga o usuário durante a confirmação de e-mail.
            // O usuário permanece autenticado; apenas aguarda verificação.
          }}
        />
      </ErrorBoundary>
    );
  }

  const onboardingDraft = user ? loadOnboardingDraft(user.uid) : null;
  const activeOnboardingStep = activeOrg?.onboardingStep;
  const savedOnboardingStep =
    activeOrg && onboardingDraft?.orgId === activeOrg.id
      ? onboardingDraft.step
      : typeof activeOnboardingStep === 'number' &&
          activeOnboardingStep >= 1 &&
          activeOnboardingStep <= 7
        ? (activeOnboardingStep as OnboardingStepNumber)
        : null;
  const shouldResumeFirstAccess =
    !isSuperadmin &&
    !acceptedOrganizationInvitation &&
    !onboardingPausedForSession &&
    Boolean(activeOrg) &&
    (role === 'owner' || role === 'admin') &&
    activeOrg?.onboardingCompleted !== true &&
    (recommendedOnboardingStep !== null ||
      (typeof activeOnboardingStep === 'number' &&
        activeOnboardingStep >= 2 &&
        activeOnboardingStep < 7));

  if (!activeOrg && !isSuperadmin && (platformInvitationToken || hasPendingPlatformInvitation)) {
    return (
      <ErrorBoundary>
        <FirstAccessOnboarding
          user={user}
          existingOrg={null}
          availableOrgs={availableOrgs}
          platformInvitationToken={platformInvitationToken}
          onSelectOrg={(org) => {
            setActiveOrg(org);
            setMembershipStatus('unknown');
          }}
          onOrgCreatedOrUpdated={(org) => {
            setAvailableOrgs((current) => [org, ...current.filter((item) => item.id !== org.id)]);
            setActiveOrg(org);
            setMembershipStatus('unknown');
            setPlatformInvitationToken(null);
            setHasPendingPlatformInvitation(false);
            try { window.localStorage.removeItem('pending_platform_invite'); } catch { /* storage unavailable */ }
            const currentUrl = new URL(window.location.href);
            currentUrl.searchParams.delete('platform_invite');
            window.history.replaceState({}, '', `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`);
          }}
          onPauseToDashboard={(org) => {
            setActiveOrg(org);
            setOnboardingPausedForSession(true);
          }}
          onComplete={(org) => {
            setActiveOrg(org);
            setAvailableOrgs((current) => [org, ...current.filter((item) => item.id !== org.id)]);
            setOnboardingPausedForSession(false);
            setNav('dashboard');
            void refreshOrgData();
          }}
        />
      </ErrorBoundary>
    );
  }

  if (!activeOrg && !isSuperadmin) {
    return (
      <ErrorBoundary>
        <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center p-6">
          <Card className="max-w-lg w-full p-6 sm:p-8 space-y-5">
            <div className="flex items-center gap-3">
              <Building2 className="h-6 w-6 text-[var(--accent-primary-fg)]" aria-hidden="true" />
              <h1 className="font-display text-[24px] font-bold">Organização não vinculada</h1>
            </div>
            {organizationInvitationError ? (
              <AlertBanner tone="error">{organizationInvitationError}</AlertBanner>
            ) : (
              <AlertBanner tone="warning">
                Esta conta já existe, mas ainda não está vinculada a uma empresa. O Super Admin precisa emitir um convite para este mesmo e-mail. Não crie outra conta: depois de receber o link, entre com este acesso e conclua o vínculo empresarial.
              </AlertBanner>
            )}
            {availableOrgs.map((org) => (
              <Button key={org.id} variant="secondary" className="w-full" onClick={() => setActiveOrg(org)}>
                Acessar {org.name}
              </Button>
            ))}
            <Button variant="ghost" className="w-full" onClick={() => void logOutUser()}>
              <LogOut className="h-4 w-4" aria-hidden="true" /> Sair da conta
            </Button>
          </Card>
        </div>
      </ErrorBoundary>
    );
  }

  if (shouldResumeFirstAccess && activeOrg && user) {
    return (
      <ErrorBoundary>
        <FirstAccessOnboarding
          user={user}
          existingOrg={activeOrg}
          availableOrgs={availableOrgs}
          existingClients={clients}
          existingProperties={properties}
          existingJobs={jobs}
          initialStep={savedOnboardingStep ?? recommendedOnboardingStep ?? 2}
          onSelectOrg={(org) => {
            setActiveOrg(org);
            setMembershipStatus('unknown');
          }}
          onOrgCreatedOrUpdated={(org) => {
            setActiveOrg(org);
            setAvailableOrgs((current) => current.map((item) => item.id === org.id ? org : item));
          }}
          onPauseToDashboard={(org) => {
            setActiveOrg(org);
            setOnboardingPausedForSession(true);
          }}
          onComplete={(org) => {
            setActiveOrg(org);
            setAvailableOrgs((current) => [org, ...current.filter((item) => item.id !== org.id)]);
            setOnboardingPausedForSession(false);
            setOnboardingStepOverride(null);
            setNav('dashboard');
            void refreshOrgData();
          }}
        />
      </ErrorBoundary>
    );
  }

  if (!isSuperadmin && (membershipStatus === 'ausente' || membershipStatus === 'suspenso')) {
    return (
      <ErrorBoundary>
        <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center p-6">
          <Card className="max-w-lg w-full p-6 sm:p-8 space-y-5">
            <h1 className="font-display text-[24px] font-bold">
              {membershipStatus === 'suspenso'
                ? 'Vínculo temporariamente suspenso'
                : 'Acesso ainda não confirmado'}
            </h1>
            <AlertBanner tone="warning">
              {membershipStatus === 'suspenso'
                ? 'Seu acesso à organização está suspenso. Solicite a reativação ao administrador para continuar.'
                : 'Não localizamos seu vínculo ativo nesta organização. Verifique novamente ou saia e entre com outra conta.'}
            </AlertBanner>
            <div className="flex flex-wrap gap-2.5 justify-end">
              <Button variant="secondary" onClick={() => logOutUser()}>
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sair
              </Button>
              <Button variant="primary" onClick={() => void refreshOrgData()}>
                Verificar novamente
              </Button>
            </div>
          </Card>
        </div>
      </ErrorBoundary>
    );
  }

  if (
    !isSuperadmin &&
    hasLoadedOrgData &&
    !loadingOrgData &&
    membershipStatus === 'ativo' &&
    !onboardingPausedForSession &&
    (onboardingStepOverride !== null || recommendedOnboardingStep !== null)
  ) {
    return (
      <ErrorBoundary>
        <JobCreationOnboarding
          orgId={activeOrg?.id ?? ''}
          clients={clients}
          properties={properties}
          professionals={[]}
          canManageProjects={role === 'owner' || role === 'admin' || role === 'gestor'}
          onClose={() => {
            setOnboardingPausedForSession(true);
            setOnboardingStepOverride(null);
          }}
          onCreated={(createdJob, createdProperty, createdClient) => {
            setOnboardingPausedForSession(true);
            setOnboardingStepOverride(null);
            setActiveOrg(activeOrg ?? null);
            if (createdJob) setSelectedJob(createdJob);
            if (createdProperty && !properties.some((p) => p.id === createdProperty.id)) {
              // property was created, refresh data
            }
            if (createdClient && !clients.some((c) => c.id === createdClient.id)) {
              // client was created, refresh data
            }
          }}
        />
      </ErrorBoundary>
    );
  }

  const activeOrgRequired = activeOrg as Organization;

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-canvas text-ink flex flex-col lg:flex-row">
        {organizationInvitationError && (
          <div role="alert" className="fixed top-4 left-1/2 z-[100] -translate-x-1/2 max-w-xl rounded-xl border border-[var(--status-error-border)] bg-[var(--status-error-bg)] px-4 py-3 text-sm text-[var(--status-error-fg)] shadow-lg">
            {organizationInvitationError}
          </div>
        )}
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:fixed lg:inset-y-0 bg-[var(--bg-sidebar)] text-[var(--text-sidebar)] border-r border-[var(--border-sidebar)]">
          <div className="px-5 h-15 flex items-center border-b border-[var(--border-sidebar)] shrink-0">
            <span className="font-display text-[17px] font-semibold text-white tracking-tight">
              BaseTécnica
            </span>
          </div>

          <div className="flex flex-col flex-1 min-h-0 overflow-y-auto">
            <nav className="px-3 py-3 space-y-0.5" aria-label="Navegação principal">
              {visibleSidebarNav.map((item, index) => {
                const Icon = item.icon;
                const isActive =
                  (nav === item.key && !selectedJob && !selectedProperty) ||
                  (item.key === 'properties' && Boolean(selectedProperty)) ||
                  (item.key === 'clients' && Boolean(selectedJob) && nav === 'clients') ||
                  (item.key === 'jobs' && Boolean(selectedJob) && nav === 'jobs');
                const groupLabel = 'group' in item && typeof item.group === 'string' ? item.group : '';
                const previousGroup = 'group' in (visibleSidebarNav[index - 1] ?? {}) && typeof (visibleSidebarNav[index - 1] as any).group === 'string' ? (visibleSidebarNav[index - 1] as any).group : '';
                const groupHeading = isPlatformAdminView && groupLabel && groupLabel !== previousGroup
                  ? <p className="px-3 pt-4 pb-1 text-[9px] font-bold tracking-[.16em] text-[var(--text-sidebar-muted)]">{groupLabel}</p>
                  : null;
                if (item.key === 'clients') {
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => navigateTo('clients')}
                      className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-[14px] font-medium transition-colors cursor-pointer ${
                        isActive ? 'bg-[var(--bg-sidebar-active)] text-[var(--text-sidebar-active)]' : 'text-[var(--text-sidebar)] hover:bg-[var(--bg-sidebar-hover)]'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="flex-1 text-left">Clientes e projetos</span>
                    </button>
                  );
                }
                if (item.key === 'properties') {
                  return (
                    <div key={item.key} className="space-y-0.5">
                      <button
                        type="button"
                        onClick={() => navigateTo('properties')}
                        className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-[14px] font-medium transition-colors cursor-pointer ${
                          isActive ? 'bg-[var(--bg-sidebar-active)] text-[var(--text-sidebar-active)]' : 'text-[var(--text-sidebar)] hover:bg-[var(--bg-sidebar-hover)]'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="flex-1 text-left">Imóveis</span>
                      </button>
                      {selectedProperty && (
                        <div className="ml-4 border-l border-[var(--border-sidebar)] pl-2.5 py-1 space-y-0.5">
                          <p className="px-2.5 pt-1 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-sidebar-muted)]">Dossiê do imóvel</p>
                          <p className="px-2.5 pb-1 text-xs font-medium text-white truncate" title={selectedProperty.title}>{selectedProperty.title}</p>
                          {DOSSIER_TABS.map((section) => (
                            <button
                              key={section.key}
                              type="button"
                              onClick={() => { setNav('properties'); setDossierTab(section.key); }}
                              className={`w-full rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors cursor-pointer ${
                                dossierTab === section.key
                                  ? 'bg-[var(--bg-sidebar-active-soft)] text-[var(--text-sidebar-subactive)] font-medium'
                                  : 'text-[var(--text-sidebar-muted)] hover:bg-[var(--bg-sidebar-hover)] hover:text-white'
                              }`}
                            >
                              {section.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                }
                if (item.key === 'tutorials') {
                  return (
                    <div key={item.key} className="space-y-0.5">
                      <button
                        type="button"
                        aria-expanded={tutorialsMenuOpen}
                        onClick={() => {
                          setTutorialsMenuOpen((open) => !open);
                          setSelectedJob(null);
                          setSelectedProperty(null);
                          setNav('tutorials');
                          setTutorialCategory(null);
                        }}
                        className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-[14px] font-medium transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[var(--bg-sidebar-active)] text-[var(--text-sidebar-active)]'
                            : 'text-[var(--text-sidebar)] hover:bg-[var(--bg-sidebar-hover)]'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="flex-1 text-left">Academia</span>
                        <ChevronDown className={`h-4 w-4 shrink-0 transition-transform duration-150 ${tutorialsMenuOpen ? 'rotate-180' : ''}`} />
                      </button>
                      {tutorialsMenuOpen && (
                        <div className="ml-4 border-l border-[var(--border-sidebar)] pl-2.5 py-1 space-y-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedJob(null);
                              setSelectedProperty(null);
                              setTutorialCategory(null);
                              setNav('tutorials');
                            }}
                            className={`w-full rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors cursor-pointer ${
                              nav === 'tutorials' && !tutorialCategory
                                ? 'bg-[var(--bg-sidebar-active-soft)] text-[var(--text-sidebar-subactive)] font-medium'
                                : 'text-[var(--text-sidebar-muted)] hover:bg-[var(--bg-sidebar-hover)] hover:text-white'
                            }`}
                          >
                            Visão geral
                          </button>
                          {TUTORIAL_CATEGORIES.map((course) => (
                            <button
                              key={course.id}
                              type="button"
                              onClick={() => {
                                setSelectedJob(null);
                                setSelectedProperty(null);
                                setTutorialCategory(course.id);
                                setNav('tutorials');
                              }}
                              className={`w-full rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors cursor-pointer ${
                                nav === 'tutorials' && tutorialCategory === course.id
                                  ? 'bg-[var(--bg-sidebar-active-soft)] text-[var(--text-sidebar-subactive)] font-medium'
                                  : 'text-[var(--text-sidebar-muted)] hover:bg-[var(--bg-sidebar-hover)] hover:text-white'
                              }`}
                            >
                              {course.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                }
                if (item.key === 'intelligence') {
                  const subItems: Array<{
                    key: IntelligenceSection;
                    label: string;
                    count?: number;
                    highlight?: boolean;
                  }> = [
                    { key: 'chat', label: 'Conversas' },
                    {
                      key: 'team',
                      label: 'Equipe de especialistas',
                      count: intelligenceCounts.activeAgents || undefined,
                    },
                    {
                      key: 'activity',
                      label: 'Atividades',
                      count: intelligenceCounts.tasks || undefined,
                    },
                    {
                      key: 'approvals',
                      label: 'Aprovações',
                      count: intelligenceCounts.pendingApprovals || undefined,
                      highlight: intelligenceCounts.pendingApprovals > 0,
                    },
                    { key: 'history', label: 'Histórico' },
                  ];
                  return (
                    <div key={item.key} className="space-y-0.5">
                      <button
                        type="button"
                        aria-expanded={intelligenceMenuOpen}
                        onClick={() => {
                          setIntelligenceMenuOpen((open) => !open);
                          if (nav !== 'intelligence') navigateTo('intelligence');
                        }}
                        className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-[14px] font-medium transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[var(--bg-sidebar-active)] text-[var(--text-sidebar-active)]'
                            : 'text-[var(--text-sidebar)] hover:bg-[var(--bg-sidebar-hover)]'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="flex-1 text-left truncate">Central de Inteligência</span>
                        {intelligenceCounts.pendingApprovals > 0 && !intelligenceMenuOpen && (
                          <span className="text-[11px] font-semibold tabular-nums text-[var(--status-warning-fg)]">
                            {intelligenceCounts.pendingApprovals}
                          </span>
                        )}
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 transition-transform duration-150 ${
                            intelligenceMenuOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                      {intelligenceMenuOpen && (
                        <div className="ml-4 border-l border-[var(--border-sidebar)] pl-2.5 py-1 space-y-0.5">
                          {subItems.map((sub) => {
                            const subActive =
                              nav === 'intelligence' &&
                              !selectedJob &&
                              !selectedProperty &&
                              intelligenceSection === sub.key;
                            return (
                              <button
                                key={sub.key}
                                type="button"
                                onClick={() => {
                                  setSelectedJob(null);
                                  setSelectedProperty(null);
                                  setIntelligenceSection(sub.key);
                                  setNav('intelligence');
                                }}
                                className={`w-full flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors cursor-pointer ${
                                  subActive
                                    ? 'bg-[var(--bg-sidebar-active-soft)] text-[var(--text-sidebar-subactive)] font-medium'
                                    : 'text-[var(--text-sidebar-muted)] hover:bg-[var(--bg-sidebar-hover)] hover:text-white'
                                }`}
                              >
                                <span className="truncate">{sub.label}</span>
                                {typeof sub.count === 'number' && sub.count > 0 && (
                                  <span
                                    className={`text-[11px] tabular-nums shrink-0 ${
                                      sub.highlight
                                        ? 'font-semibold text-amber-300'
                                        : 'text-[var(--text-sidebar-muted)]'
                                    }`}
                                  >
                                    {sub.count}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                }
                return (
                  <div key={item.key} className="contents">
                    {groupHeading}
                    <button
                      type="button"
                      onClick={() => navigateTo(item.key)}
                      className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-[14px] font-medium transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[var(--bg-sidebar-active)] text-[var(--text-sidebar-active)]'
                          : 'text-[var(--text-sidebar)] hover:bg-[var(--bg-sidebar-hover)]'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  </div>
                );
              })}
            </nav>

            <div className="px-3 pt-2 pb-3 border-t border-[var(--border-sidebar)] mt-auto space-y-2.5">
              <div className="flex items-center gap-1.5">
                <a
                  href={PUBLIC_STATIC_PATHS.home}
                  onClick={(e) => {
                    e.preventDefault();
                    navigateToPath(PUBLIC_STATIC_PATHS.home);
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[12px] font-medium text-[var(--text-sidebar-muted)] hover:bg-[var(--bg-sidebar-hover)] hover:text-white transition-colors"
                >
                  <Home className="h-3.5 w-3.5" aria-hidden="true" />
                  Início
                </a>
                <a
                  href={PUBLIC_STATIC_PATHS.docs}
                  onClick={(e) => {
                    e.preventDefault();
                    navigateToPath(PUBLIC_STATIC_PATHS.docs);
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[12px] font-medium text-[var(--text-sidebar-muted)] hover:bg-[var(--bg-sidebar-hover)] hover:text-white transition-colors"
                >
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  Docs
                </a>
              </div>
              <ThemeSwitcher variant="sidebar" className="w-full" />
              <div className="px-1 text-xs">
                <p className="font-medium text-white truncate">{isPlatformAdminView ? 'Administração da plataforma' : activeOrg?.name}</p>
                <p className="text-[var(--text-sidebar-muted)] truncate mt-0.5">
                  {isPlatformAdminView ? 'Super Admin' : ROLE_LABELS[role]} · {user?.email}
                </p>
              </div>
              <div className="flex items-center justify-between gap-2">
                <PWAInstallButton />
                <button
                  type="button"
                  onClick={() => logOutUser()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-sidebar)] px-3 py-1.5 text-xs font-medium text-[var(--text-sidebar)] hover:bg-[var(--bg-sidebar-hover)] transition-colors cursor-pointer flex-1"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sair
                </button>
              </div>
            </div>
          </div>
        </aside>

        {/* Main Column */}
        <div className={nav === 'intelligence' && !selectedJob && !selectedProperty ? 'flex-1 lg:pl-60 flex flex-col h-dvh min-h-0 min-w-0 overflow-hidden' : 'flex-1 lg:pl-60 flex flex-col min-h-screen min-w-0'}>
          {/* Mobile utility strip. Primary mobile navigation stays in the bottom bar. */}
          <header className="lg:hidden h-13 bg-surface border-b border-line px-4 flex items-center justify-between gap-3 sticky top-0 z-30">
            <span className="font-display font-semibold text-ink tracking-tight">BaseTécnica</span>
            <div className="flex items-center gap-1.5">
              {!isPlatformAdminView && <button
                type="button"
                onClick={() => navigateTo('intelligence')}
                aria-label="Abrir Central de Inteligência"
                title="Central de Inteligência"
                className={`inline-flex h-10 w-10 items-center justify-center rounded-lg cursor-pointer ${
                  nav === 'intelligence'
                    ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary-fg)]'
                    : 'text-ink-muted hover:text-ink hover:bg-surface-hover'
                }`}
              >
                <BrainCircuit className="h-4 w-4" aria-hidden="true" />
              </button>}
              {!isPlatformAdminView && <button
                type="button"
                onClick={() => {
                  setSelectedJob(null);
                  setSelectedProperty(null);
                  setTutorialCategory(null);
                  setNav('tutorials');
                }}
                aria-label="Abrir Academia"
                title="Academia"
                className={`inline-flex h-10 w-10 items-center justify-center rounded-lg cursor-pointer ${
                  nav === 'tutorials'
                    ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary-fg)]'
                    : 'text-ink-muted hover:text-ink hover:bg-surface-hover'
                }`}
              >
                <GraduationCap className="h-4 w-4" aria-hidden="true" />
              </button>}
              <ThemeSwitcher variant="compact" />
              <PWAInstallButton />
              <button
                type="button"
                onClick={() => logOutUser()}
                aria-label="Sair da conta"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-hover cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </header>

          {!isPlatformAdminView && <>
            <OfflineBanner
              pendingCount={offlineQueue.filter((item) => item.status === 'pendente').length}
              conflictCount={offlineQueue.filter((item) => item.status === 'conflito').length}
            />
            <OfflineConflictReview
              items={offlineQueue}
              onResolved={async () => {
                await refreshQueue();
                await refreshOrgData();
              }}
            />
          </>}

          {/* Main Viewport — Intelligence Center gets full edge-to-edge workspace width & height */}
          {!isPlatformAdminView && nav === 'intelligence' && !selectedJob && !selectedProperty && (
            <div className="lg:hidden shrink-0 border-b border-line bg-surface px-3 py-2 flex items-center gap-2 overflow-x-auto">
              <label htmlFor="mobile-intel-section" className="text-xs font-medium text-ink-muted whitespace-nowrap">
                Central:
              </label>
              <select
                id="mobile-intel-section"
                value={intelligenceSection}
                onChange={(e) => setIntelligenceSection(e.target.value as IntelligenceSection)}
                className="flex-1 min-w-0 h-8 rounded-lg border border-line bg-surface-subtle px-2.5 text-xs font-medium text-ink"
              >
                <option value="chat">Conversas</option>
                <option value="team">Equipe de especialistas</option>
                <option value="activity">Atividades</option>
                <option value="approvals">
                  Aprovações{intelligenceCounts.pendingApprovals > 0 ? ` (${intelligenceCounts.pendingApprovals})` : ''}
                </option>
                <option value="history">Histórico</option>
              </select>
            </div>
          )}
          <main
            className={
              (nav === 'intelligence' || nav === 'platformChat') && !selectedJob && !selectedProperty
                ? 'flex-1 w-full max-w-none p-0 min-h-0 min-w-0 overflow-hidden'
                : 'flex-1 p-4 sm:p-6 lg:p-7 pb-24 lg:pb-8 max-w-7xl w-full mx-auto'
            }
          >
            {supportError && (
              <div role="alert" className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/5 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">{supportError}</div>
            )}
            {supportSession && (
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
                <div className="min-w-0"><p className="font-semibold">Acesso de suporte à empresa</p><p className="truncate text-xs opacity-90">{supportSession.organization.name} · Sua identidade de Super Admin permanece ativa.</p></div>
                <button type="button" onClick={() => void exitCompanySupport()} className="shrink-0 rounded-lg border border-current/30 px-3 py-2 text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/5">Voltar à gestão da plataforma</button>
              </div>
            )}
            {isPlatformAdminView && nav === 'platformChat' ? (
              <PlatformChatWorkspace currentUserName={user.displayName || user.email || 'Super Admin'} />
            ) : isPlatformAdminView ? (
              <SuperAdminWorkspace section={nav} onNavigate={(key) => navigateTo(key as NavKey)} onEnterSupport={enterCompanySupport} currentUserName={user.displayName || user.email || 'Super Admin'} />
            ) : loadingOrgData &&
            jobs.length === 0 &&
            clients.length === 0 &&
            properties.length === 0 ? (
              <div className="rounded-xl border border-line bg-surface p-10 text-center text-sm text-ink-muted">
                Carregando registros da organização...
              </div>
            ) : selectedJob ? (
              <JobDetailView
                org={activeOrgRequired}
                role={role}
                job={selectedJob}
                clients={clients}
                properties={properties}
                professionals={professionals}
                templates={templates}
                onBack={() => setSelectedJob(null)}
                backLabel={clientWorkspaceContext?.projectId ? 'Voltar para o projeto' : clientWorkspaceContext?.clientId ? 'Voltar para o cliente' : 'Voltar aos trabalhos'}
                onOpenPropertyDossier={(property) => openPropertyDossier(property, clientWorkspaceContext)}
                onJobUpdated={refreshOrgData}
                onQueueChanged={refreshQueue}
              />
            ) : selectedProperty ? (
              <PropertyDossierView
                org={activeOrgRequired}
                role={role}
                property={selectedProperty}
                clients={clients}
                jobs={jobs}
                onBack={() => {
                  setSelectedProperty(null);
                  if (clientWorkspaceContext) setNav('clients');
                }}
                backLabel={clientWorkspaceContext?.projectId ? 'Voltar para o projeto' : clientWorkspaceContext?.clientId ? 'Voltar para o cliente' : 'Voltar para imóveis'}
                onPropertyUpdated={refreshOrgData}
                onOpenJob={(job) => openJobDetail(job, clientWorkspaceContext)}
                onCreateJobForProperty={(propId, mod) => {
                  setSelectedProperty(null);
                  handleCreateJobForProperty(propId, mod);
                }}
                activeTab={dossierTab}
                onTabChange={setDossierTab}
              />
            ) : nav === 'dashboard' ? (
              <DashboardView
                properties={properties}
                documents={allDocuments}
                evidence={allEvidence}
                jobs={jobs}
                professionals={professionals}
                auditLogs={auditLogs}
                loadingDemo={loadingDemo}
                canCreateJob={hasPermission(role, 'jobs.create')}
                canManageDemo={hasPermission(role, 'org.manage')}
                demoSeedResult={demoSeedResult}
                onCloseDemoResult={() => setDemoSeedResult(null)}
                onLoadDemo={handleLoadDemo}
                onClearDemo={handleClearDemo}
                clientsCount={clients.length}
                onCreateJob={handleCreateJob}
                onOpenJob={openJobDetail}
                canManageMembers={hasPermission(role, 'members.manage')}
                onNavigate={(target) => navigateTo(target)}
              />
            ) : nav === 'properties' ? (
              <PropertiesView
                orgId={activeOrgRequired.id}
                role={role}
                properties={properties}
                clients={clients}
                jobs={jobs}
                documents={allDocuments}
                evidence={allEvidence}
                onOpenDossier={openPropertyDossier}
                openCreateRequest={propertyCreateRequest}
                initialProjectId={propertyInitialProjectId}
                onRequestCreate={startPropertyCreation}
                onCreateRequestHandled={() => setPropertyCreateRequest(0)}
                onPropertyCreated={async (created, options) => {
                  openPropertyDossier(created, created.projectId ? { area: 'projects', clientId: created.clientId, projectId: created.projectId } : null);
                  if (options.startAutoResearch) {
                    void triggerPropertyAutoResearch({
                      orgId: activeOrgRequired.id,
                      property: created,
                      triggerReason: 'cadastro_inicial',
                    })
                      .then(() => refreshOrgData())
                      .catch(() => {});
                  }
                  await refreshOrgData();
                }}
                onRefresh={refreshOrgData}
              />
            ) : nav === 'documents' ? (
              <DocumentCenterView
                org={activeOrgRequired}
                properties={properties}
                jobs={jobs}
                documents={allDocuments}
                evidence={allEvidence}
                onOpenPropertyDossier={openPropertyDossier}
                onRefresh={refreshOrgData}
              />
            ) : nav === 'field' ? (
              <FieldMobileMode
                orgId={activeOrgRequired.id}
                jobs={jobs}
                properties={properties}
                queue={offlineQueue}
                onRefreshQueue={refreshQueue}
                onRefreshJobs={refreshOrgData}
              />
            ) : nav === 'clients' ? (
              <ClientsView
                orgId={activeOrgRequired.id}
                role={role}
                clients={clients}
                jobs={jobs}
                properties={properties}
                onOpenJob={openJobDetail}
                onOpenPropertyDossier={openPropertyDossier}
                initialContext={clientWorkspaceContext}
                onCreateJobForProject={startWorkCreationForProject}
                onCreatePropertyForProject={startPropertyCreationForProject}
                canCreateJobs={hasPermission(role, 'jobs.create')}
                canCreateProperties={hasPermission(role, 'properties.write')}
                openCreateRequest={clientCreateRequest}
                onRequestCreate={startClientCreation}
                onCreateRequestHandled={() => setClientCreateRequest(0)}
                onRefresh={refreshOrgData}
              />
            ) : nav === 'jobs' ? (
              <JobsListView
                orgId={activeOrgRequired.id}
                role={role}
                jobs={jobs}
                clients={clients}
                properties={properties}
                professionals={professionals}
                onCreateJob={handleCreateJob}
                onOpenJob={openJobDetail}
                onOpenPropertyDossier={openPropertyDossier}
                onRefresh={refreshOrgData}
              />
            ) : nav === 'intelligence' ? (
              <IntelligenceCenterView
                org={activeOrgRequired}
                role={role}
                currentUserName={user.displayName || user.email || 'Você'}
                properties={properties}
                jobs={jobs}
                activeSection={intelligenceSection}
                onSectionChange={setIntelligenceSection}
                onCountsChange={setIntelligenceCounts}
                initialPropertyId={null}
                onOpenPropertyDossier={openPropertyDossier}
              />
            ) : nav === 'tutorials' ? (
              <TutorialsView
                org={activeOrgRequired}
                userId={user.uid}
                initialCategory={tutorialCategory}
                onSelectCategory={setTutorialCategory}
                onNavigateToSection={(target) => navigateTo(target)}
              />
            ) : nav === 'team' ? (
              <TeamAndAuditView
                org={activeOrgRequired}
                role={role}
                currentUserUid={user.uid}
                members={members}
                professionals={professionals}
                auditLogs={auditLogs}
                onRefresh={refreshOrgData}
              />
            ) : (
              <SettingsView
                org={activeOrgRequired}
                role={role}
                templates={templates}
                onRefresh={refreshOrgData}
              />
            )}
          </main>

          {showCreationFlow && (
            <CreationFlow
              properties={properties}
              initialModality={onboardingInitialModality}
              initialPropertyId={onboardingInitialPropertyId}
              onClose={() => {
                setShowCreationFlow(false);
                setOnboardingInitialModality(null);
                setOnboardingInitialPropertyId(null);
              }}
              onCreateClient={startClientCreation}
              onCreateProperty={startPropertyCreation}
              onCreateWork={startWorkCreation}
              onAddDocument={startDocumentCreation}
            />
          )}

          {showJobOnboarding && (
            <JobCreationOnboarding
              orgId={activeOrgRequired.id}
              clients={clients}
              properties={properties}
              professionals={professionals}
              initialModality={onboardingInitialModality}
              initialPropertyId={onboardingInitialPropertyId}
              initialProjectId={onboardingInitialProjectId}
              canManageProjects={role === 'owner' || role === 'admin' || role === 'gestor'}
              onClose={() => {
                setShowJobOnboarding(false);
                setOnboardingInitialModality(null);
                setOnboardingInitialPropertyId(null);
                setOnboardingInitialProjectId(null);
              }}
              onCreated={handleJobCreated}
            />
          )}
        </div>

        {/* Compact icon-only global shortcut to Intelligence chat */}
        {!isPlatformAdminView && !intelligenceOpen && nav !== 'intelligence' && (
          <button
            type="button"
            onClick={() => setIntelligenceOpen(true)}
            aria-label="Abrir Central de Inteligência"
            title="Central de Inteligência"
            className="fixed z-40 bottom-20 right-4 lg:bottom-6 lg:right-6 inline-flex h-11 w-11 items-center justify-center rounded-full bg-brand text-white shadow-md hover:bg-brand-hover transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] cursor-pointer"
          >
            <BrainCircuit className="h-5 w-5" aria-hidden="true" />
          </button>
        )}

        {/* Full-height collaborative chat overlay */}
        {!isPlatformAdminView && intelligenceOpen && (
          <div
            className="fixed inset-0 z-[60] bg-[var(--bg-overlay)] lg:p-4 flex justify-end"
            role="dialog"
            aria-modal="true"
            aria-label="Central de Inteligência"
          >
            <section className="flex h-full w-full flex-col overflow-hidden bg-surface shadow-2xl lg:max-w-5xl lg:rounded-2xl lg:border lg:border-line">
              <div className="flex h-13 shrink-0 items-center justify-between border-b border-line bg-surface px-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <BrainCircuit className="h-4 w-4 text-brand-ink" />
                  <span>Central de Inteligência</span>
                </div>
                <button
                  type="button"
                  onClick={() => setIntelligenceOpen(false)}
                  aria-label="Fechar Central de Inteligência"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-hover hover:text-ink transition-colors cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="min-h-0 flex-1 bg-canvas">
                <IntelligenceCenterView
                  org={activeOrgRequired}
                  role={role}
                  currentUserName={user.displayName || user.email || 'Você'}
                  properties={properties}
                  jobs={jobs}
                  initialPropertyId={selectedProperty?.id || selectedJob?.propertyId || null}
                  onOpenPropertyDossier={openPropertyDossier}
                  compact
                />
              </div>
            </section>
          </div>
        )}

        {/* Mobile Bottom Tab Bar — exactly 5 destinations matching grid-cols-5 */}
        <nav
          aria-label="Navegação móvel"
          className={`lg:hidden fixed bottom-0 inset-x-0 z-40 min-h-16 pb-safe bg-surface/95 backdrop-blur-md border-t border-line ${isPlatformAdminView ? 'flex overflow-x-auto' : 'grid grid-cols-5'}`}
        >
          {visibleMobileNav.map((item) => {
            const Icon = item.icon;
            const active =
              (nav === item.key && !selectedJob && !selectedProperty) ||
              (item.key === 'properties' && Boolean(selectedProperty));
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => navigateTo(item.key)}
                className={`flex flex-col items-center justify-center gap-1 min-h-16 px-2 text-[11px] font-medium transition-colors cursor-pointer ${isPlatformAdminView ? 'min-w-[84px] shrink-0' : ''} ${
                  active ? 'text-brand-ink' : 'text-ink-muted hover:text-ink'
                }`}
              >
                <Icon className="h-5 w-5 shrink-0" />
                <span className="truncate max-w-full">{item.shortLabel}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </ErrorBoundary>
  );
}
// FirstAccessOnboarding (integrado ao JobCreationOnboarding)
