import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
dotenv.config();

const url = process.env.SUPABASE_URL || '';
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const sources = [
  {
    nome: 'Presidência da República - Legislação Federal',
    instituicao: 'Presidência da República - Secretaria-Geral',
    url: 'https://www.planalto.gov.br/ccivil_03/',
    categoria: 'legislacao_federal',
    tipo_fonte: 'portal_legislacao',
    frequencia_verificacao: 'mensal',
    licenca: 'Domínio público',
    observacoes: 'Portal de legislação federal do Planalto. Constituição, leis, decretos.',
  },
  {
    nome: 'Supremo Tribunal Federal - STF',
    instituicao: 'Supremo Tribunal Federal',
    url: 'https://portal.stf.jus.br/',
    categoria: 'stf',
    tipo_fonte: 'portal_tribunal',
    frequencia_verificacao: 'mensal',
    licenca: 'Domínio público',
    observacoes: 'Acórdãos, decisões monocráticas, súmulas, temas de repercussão geral.',
  },
  {
    nome: 'Superior Tribunal de Justiça - STJ',
    instituicao: 'Superior Tribunal de Justiça',
    url: 'https://www.stj.jus.br/',
    categoria: 'stj',
    tipo_fonte: 'portal_tribunal',
    frequencia_verificacao: 'mensal',
    licenca: 'Domínio público',
    observacoes: 'Acórdãos, súmulas, recursos repetitivos, informativos de jurisprudência.',
  },
  {
    nome: 'Tribunal de Justiça do Rio Grande do Sul - TJRS',
    instituicao: 'Tribunal de Justiça do Rio Grande do Sul',
    url: 'https://www.tjrs.jus.br/',
    categoria: 'tj',
    tipo_fonte: 'portal_tribunal',
    frequencia_verificacao: 'mensal',
    licenca: 'Domínio público',
    observacoes: 'Jurisprudência do TJRS, acórdãos, decisões.',
  },
  {
    nome: 'Tribunal Regional Federal da 4ª Região - TRF4',
    instituicao: 'Tribunal Regional Federal da 4ª Região',
    url: 'https://www.trf4.jus.br/',
    categoria: 'trf',
    tipo_fonte: 'portal_tribunal',
    frequencia_verificacao: 'mensal',
    licenca: 'Domínio público',
    observacoes: 'Jurisprudência do TRF4, acórdãos, decisões.',
  },
  {
    nome: 'Conselho Nacional de Justiça - CNJ',
    instituicao: 'Conselho Nacional de Justiça',
    url: 'https://www.cnj.jus.br/',
    categoria: 'cnj',
    tipo_fonte: 'portal_legislacao',
    frequencia_verificacao: 'mensal',
    licenca: 'Domínio público',
    observacoes: 'Atos normativos, Resolução 233/2016, DataJud, cadastro de peritos.',
  },
  {
    nome: 'Diário Oficial da União',
    instituicao: 'Presidência da República - Secretaria-Geral',
    url: 'https://www.in.gov.br/',
    categoria: 'diario_oficial',
    tipo_fonte: 'diario_oficial',
    frequencia_verificacao: 'semanal',
    licenca: 'Domínio público',
    observacoes: 'Publicação oficial de atos normativos.',
  },
];

async function main() {
  for (const s of sources) {
    const { data, error } = await sb.from('knowledge_legal_sources').insert(s).select().single();
    if (error) {
      console.log('ERRO ' + s.nome + ': ' + error.message);
    } else {
      console.log('Cadastrado: ' + data.id + ' — ' + s.nome);
    }
  }
}

main().catch(function(e) { console.error('Fatal:', e); process.exit(1); });
