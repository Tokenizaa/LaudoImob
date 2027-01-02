import { describe, expect, it } from 'vitest';
import {
  runResidualCashFlowEngine,
  runDirectIncomeCapitalizationEngine,
  runDiscountedIncomeCashFlowEngine,
  runCostQuantificationEngine,
  runDirectCostComparisonEngine,
} from '../engine/explicitFinancialEngines';

const source=(value:number,sourceRef:string,unit='BRL')=>({value,sourceRef,label:sourceRef,unit});

describe('motores financeiros determinísticos explícitos',()=>{
  it('calcula residual descontado sem presumir taxa ou premissas',()=>{
    const input={periods:[{id:'p1',period:1,grossRevenue:source(1000,'revenue'),developmentCosts:source(500,'cost'),developerProfit:source(100,'profit')}],discountRate:source(0.1,'rate','1/year'),periodUnit:'year' as const};
    const result=runResidualCashFlowEngine(input);
    expect(result.methodId).toBe('involutivo');
    expect(result.estimate).toBeCloseTo(400/1.1,10);
    expect(result.steps).toHaveLength(1);
    expect(runResidualCashFlowEngine(structuredClone(input))).toEqual(result);
  });

  it('capitaliza renda líquida com taxa e periodicidade explícitas',()=>{
    const result=runDirectIncomeCapitalizationEngine({
      netOperatingIncome:source(100000,'noi','BRL/year'),
      capitalizationRate:source(0.08,'cap-rate','1/year'),
      incomePeriod:'year',
    });
    expect(result.estimate).toBe(1250000);
    expect(result.methodId).toBe('capitalizacao_renda');
  });

  it('desconta fluxos e valor terminal sem taxa padrão',()=>{
    const result=runDiscountedIncomeCashFlowEngine({
      cashFlows:[{id:'y1',period:1,netOperatingIncome:source(100,'flow-1','BRL')}],
      discountRate:source(0.1,'discount','1/year'),
      terminalValue:source(121,'terminal','BRL'),
      periodUnit:'year',
    });
    expect(result.estimate).toBeCloseTo(100/1.1+121/1.1,10);
    expect(result.steps).toHaveLength(2);
  });

  it('quantifica custos por composição e BDI informados',()=>{
    const result=runCostQuantificationEngine({
      components:[{id:'service-1',description:'Serviço A',quantity:10,quantitySourceRef:'quantity-source',unit:'m2',unitCost:source(100,'cost-source','BRL/m2')}],
      indirectCosts:source(100,'indirect-source','BRL'),
      bdiFactor:source(1.2,'bdi-source','multiplier'),
    });
    expect(result.estimate).toBe(1320);
    expect(result.steps).toHaveLength(3);
  });

  it('compara referências de custo com ajustes e tendência declarados',()=>{
    const result=runDirectCostComparisonEngine({
      references:[
        {id:'a',description:'A',unitCost:100,unit:'m2',sourceRef:'s1',adjustmentFactor:1,adjustmentSourceRef:'a1'},
        {id:'b',description:'B',unitCost:120,unit:'m2',sourceRef:'s2',adjustmentFactor:1,adjustmentSourceRef:'a2'},
        {id:'c',description:'C',unitCost:140,unit:'m2',sourceRef:'s3',adjustmentFactor:1,adjustmentSourceRef:'a3'},
      ],
      quantity:10,quantityUnit:'m2',quantitySourceRef:'quantity-source',centralTendency:'median',
    });
    expect(result.estimate).toBe(1200);
    expect(result.methodId).toBe('comparacao_direta_custo');
  });


  it('blocks discount and capitalization rates whose time basis differs from the cash flow period',()=>{
    expect(()=>runResidualCashFlowEngine({
      periods:[{id:'p1',period:1,grossRevenue:source(1000,'r'),developmentCosts:source(500,'c'),developerProfit:source(100,'p')}],
      discountRate:source(0.1,'rate','1/month'),periodUnit:'year',
    })).toThrow(/unidade incompatível/i);
    expect(()=>runDirectIncomeCapitalizationEngine({
      netOperatingIncome:source(100000,'noi','BRL/year'),
      capitalizationRate:source(0.08,'rate','1/month'),incomePeriod:'year',
    })).toThrow(/unidade incompatível/i);
  });


  it('requires BDI to be an explicit multiplier, not a percentage or sub-one ratio',()=>{
    expect(()=>runCostQuantificationEngine({
      components:[{id:'service-1',description:'Serviço A',quantity:10,quantitySourceRef:'quantity-source',unit:'m2',unitCost:source(100,'cost-source','BRL/m2')}],
      indirectCosts:source(100,'indirect-source','BRL'),bdiFactor:source(0.2,'bdi-source','ratio'),
    })).toThrow(/multiplicador/i);
  });

  it('blocks cost inputs whose monetary unit does not match the declared service unit',()=>{
    expect(()=>runCostQuantificationEngine({
      components:[{id:'service-1',description:'Serviço A',quantity:10,quantitySourceRef:'quantity-source',unit:'m2',unitCost:source(100,'cost-source','BRL/m3')}],
      indirectCosts:source(100,'indirect-source','BRL'),bdiFactor:source(1.2,'bdi-source','ratio'),
    })).toThrow(/unidade incompatível/i);
  });

  it('bloqueia ausência de fonte, custo negativo e menos de três referências',()=>{
    expect(()=>runDirectIncomeCapitalizationEngine({netOperatingIncome:source(100,''),capitalizationRate:source(0.1,'rate'),incomePeriod:'year'})).toThrow(/fonte/i);
    expect(()=>runCostQuantificationEngine({components:[{id:'x',description:'X',quantity:1,quantitySourceRef:'q',unit:'m2',unitCost:source(100,'c')}],indirectCosts:source(-1,'i'),bdiFactor:source(1,'b')})).toThrow(/não negativo/i);
    expect(()=>runDirectCostComparisonEngine({references:[],quantity:1,quantityUnit:'m2',quantitySourceRef:'q',centralTendency:'median'})).toThrow(/três referências/i);
  });
});
