import {
  Activity,
  Bot,
  Building2,
  BriefcaseBusiness,
  CreditCard,
  FolderKanban,
  LayoutDashboard,
  Mail,
  MessageSquare,
  ShieldCheck,
  Users,
} from 'lucide-react';

export const PLATFORM_NAV_ITEMS = [
  { key: 'platformOverview', label: 'Visão geral', shortLabel: 'Visão geral', icon: LayoutDashboard, group: 'PLATAFORMA' },
  { key: 'platformCompanies', label: 'Empresas', shortLabel: 'Empresas', icon: Building2, group: 'PLATAFORMA' },
  { key: 'platformProjects', label: 'Projetos das empresas', shortLabel: 'Projetos', icon: FolderKanban, group: 'OPERAÇÃO' },
  { key: 'platformClients', label: 'Clientes', shortLabel: 'Clientes', icon: Users, group: 'OPERAÇÃO' },
  { key: 'platformJobs', label: 'Trabalhos técnicos', shortLabel: 'Trabalhos', icon: BriefcaseBusiness, group: 'OPERAÇÃO' },
  { key: 'platformChat', label: 'Chat / Central de Inteligência', shortLabel: 'Chat', icon: MessageSquare, group: 'INTELIGÊNCIA ARTIFICIAL' },
  { key: 'platformAgents', label: 'Equipe de agentes', shortLabel: 'Agentes', icon: Bot, group: 'INTELIGÊNCIA ARTIFICIAL' },
  { key: 'platformExecutions', label: 'Execuções e aprovações', shortLabel: 'Execuções', icon: Activity, group: 'INTELIGÊNCIA ARTIFICIAL' },
  { key: 'platformInvitations', label: 'Convites', shortLabel: 'Convites', icon: Mail, group: 'ACESSO E IDENTIDADE' },
  { key: 'platformUsers', label: 'Usuários e equipes', shortLabel: 'Usuários', icon: Users, group: 'ACESSO E IDENTIDADE' },
  { key: 'platformBilling', label: 'Financeiro e assinaturas', shortLabel: 'Financeiro', icon: CreditCard, group: 'FINANCEIRO' },
  { key: 'platformRecords', label: 'Acervo global', shortLabel: 'Acervo', icon: BriefcaseBusiness, group: 'GOVERNANÇA' },
  { key: 'platformAudit', label: 'Auditoria global', shortLabel: 'Auditoria', icon: ShieldCheck, group: 'GOVERNANÇA' },
] as const;

export type PlatformNavKey = (typeof PLATFORM_NAV_ITEMS)[number]['key'];

export const PLATFORM_MOBILE_PRIMARY_KEYS: PlatformNavKey[] = [
  'platformOverview',
  'platformCompanies',
  'platformProjects',
  'platformChat',
  'platformClients',
];
