import andreCarvalhoPortrait from '../assets/images/agent_andre_carvalho_1797950494161.jpg';
import beatrizMartinsPortrait from '../assets/images/agent_beatriz_martins_1797950494574.jpg';
import brunoTeixeiraPortrait from '../assets/images/agent_bruno_teixeira_1797950494714.jpg';
import camilaDuartePortrait from '../assets/images/agent_camila_duarte_1797950492089.jpg';
import carlosEduardoLimaPortrait from '../assets/images/agent_carlos_eduardo_lima_1797949031998.jpg';
import carolinaMonteiroPortrait from '../assets/images/agent_carolina_monteiro_1797949032615.jpg';
import claraMendesPortrait from '../assets/images/agent_clara_mendes_1797949031436.jpg';
import eduardoBarrosPortrait from '../assets/images/agent_eduardo_barros_1797811462338.jpg';
import fernandaRibeiroPortrait from '../assets/images/agent_fernanda_ribeiro_1797811460981.jpg';
import gustavoRochaPortrait from '../assets/images/agent_gustavo_rocha_1797949034597.jpg';
import helenaCostaPortrait from '../assets/images/agent_helena_costa_1797811460285.jpg';
import henriqueMoreiraPortrait from '../assets/images/agent_henrique_moreira_1797949032312.jpg';
import julianaBarbosaPortrait from '../assets/images/agent_juliana_barbosa_1797950498539.jpg';
import lucasFerreiraPortrait from '../assets/images/agent_lucas_ferreira_1797949033752.jpg';
import marceloNogueiraPortrait from '../assets/images/agent_marcelo_nogueira_1797811461542.jpg';
import marianaSouzaPortrait from '../assets/images/agent_mariana_souza_1797811461639.jpg';
import rafaelOliveiraPortrait from '../assets/images/agent_rafael_oliveira_1797950494640.jpg';
import ricardoAlmeidaPortrait from '../assets/images/agent_ricardo_almeida_1797811459720.jpg';

/**
 * Retratos fotográficos locais da equipe (fonte única exclusiva para o frontend via Vite).
 * Separado de `identities.ts` para que o backend Node.js/Vercel (`server.ts`) possa
 * importar identidades e catálogo sem tentar resolver arquivos `.jpg`.
 */
export const AGENT_PORTRAITS: Readonly<Record<string, string>> = {
  // Direção, Coordenação e Implantação
  technical_director: ricardoAlmeidaPortrait,
  chief_of_staff: helenaCostaPortrait,
  onboarding_guide: claraMendesPortrait,

  // Líderes de Departamento (100% cobertos)
  market_research_lead: marceloNogueiraPortrait,
  valuation_engineering_lead: fernandaRibeiroPortrait,
  documentation_lead: marianaSouzaPortrait,
  compliance_lead: henriqueMoreiraPortrait,
  inspection_lead: carlosEduardoLimaPortrait,
  technical_reports_lead: carolinaMonteiroPortrait,
  quality_audit_lead: eduardoBarrosPortrait,

  // Especialistas prioritários (Pesquisa de Mercado, Engenharia de Avaliações e Documentação)
  property_market_researcher: lucasFerreiraPortrait,
  public_data_researcher: camilaDuartePortrait,
  geospatial_analyst: rafaelOliveiraPortrait,
  comparable_data_analyst: beatrizMartinsPortrait,
  comparative_method_specialist: gustavoRochaPortrait,
  statistical_analyst: andreCarvalhoPortrait,
  valuation_calculation_reviewer: julianaBarbosaPortrait,
  document_reader: brunoTeixeiraPortrait,
};

export const CORE_PORTRAIT_AGENT_IDS: ReadonlyArray<string> = Object.keys(AGENT_PORTRAITS);

export function getAgentPortrait(agentId: string): string | undefined {
  return AGENT_PORTRAITS[agentId];
}
