import { describe, expect, it } from 'vitest';
import { validateReportReadinessForEmission } from '../engine/dossierIntelligence';

const fingerprint='sha256:'+'a'.repeat(64);
const base={
  property:{id:'property-1',title:'Imóvel teste',city:'Porto Alegre',state:'RS',privateArea:100,isDemo:false} as never,
  samples:[
    {id:'s1',code:'S1',source:'Portal A',totalPrice:100000,area:100,areaType:'privativa' as const,transactionType:'transacao' as const,excluded:false},
    {id:'s2',code:'S2',source:'Portal B',totalPrice:110000,area:100,transactionType:'transacao' as const,excluded:false},
    {id:'s3',code:'S3',source:'Portal C',totalPrice:120000,area:100,transactionType:'transacao' as const,excluded:false},
  ] as never,
  hasSavedCalculation:true,
  valuationMethod:'comparativo_direto',
  clientName:'Contratante',objective:'Identificar valor de mercado',purpose:'Avaliação imobiliária',
  referenceDate:'2027-01-02',responsibleName:'Responsável técnico',responsibleCouncil:'CREA',artRrtNumber:'ART-123',
};
describe('Quality Gate de revisão da memória determinística',()=>{
  it('blocks report readiness until the active calculation has a matching professional approval',()=>{
    const result=validateReportReadinessForEmission({
      ...base,
      calculations:[{id:'calc-1',method:'comparativo_direto',estimatedValue:100000,estimatedUnitValue:1000,versionNumber:1,parameters:{subjectArea:100,subjectAreaType:'privativa'},runStatus:'pending_review'}],
    });
    expect(result.ready).toBe(false);
    expect(result.blockers.some((blocker)=>blocker.includes('aprovação profissional'))).toBe(true);
  });


  it('blocks mixed useful, private, built, and land area types in comparables',()=>{
    const result=validateReportReadinessForEmission({
      ...base,
      samples:[
        {id:'s1',code:'S1',source:'Portal A',totalPrice:100000,area:100,areaType:'privativa',transactionType:'transacao',excluded:false},
        {id:'s2',code:'S2',source:'Portal B',totalPrice:110000,area:100,areaType:'util',transactionType:'transacao',excluded:false},
        {id:'s3',code:'S3',source:'Portal C',totalPrice:120000,area:100,areaType:'privativa',transactionType:'transacao',excluded:false},
      ] as never,
      calculations:[{
        id:'calc-1',method:'comparativo_direto',estimatedValue:100000,estimatedUnitValue:1000,
        versionNumber:1,parameters:{subjectArea:100,subjectAreaType:'privativa'},runStatus:'pending_review',
        professionalReview:{decision:'approved',inputFingerprint:fingerprint,outputFingerprint:fingerprint},
      }],
    });
    expect(result.blockers.some((blocker)=>blocker.includes('misturam áreas úteis'))).toBe(true);
  });

  it('accepts only an approval bound to the current input and output fingerprints',()=>{
    const approved=validateReportReadinessForEmission({
      ...base,
      calculations:[{
        id:'calc-1',method:'comparativo_direto',estimatedValue:100000,estimatedUnitValue:1000,
        versionNumber:1,runStatus:'pending_review',
        professionalReview:{decision:'approved',inputFingerprint:fingerprint,outputFingerprint:fingerprint},
      }],
    });
    expect(approved.blockers.some((blocker)=>blocker.includes('aprovação profissional'))).toBe(false);
    const stale=validateReportReadinessForEmission({
      ...base,
      calculations:[{
        id:'calc-1',method:'comparativo_direto',estimatedValue:100000,estimatedUnitValue:1000,
        versionNumber:1,runStatus:'pending_review',
        professionalReview:{decision:'stale',inputFingerprint:fingerprint,outputFingerprint:fingerprint},
      }],
    });
    expect(stale.blockers.some((blocker)=>blocker.includes('aprovação profissional'))).toBe(true);
  });
});
