import { fingerprintCalculationInput, fingerprintCalculationOutput, type CalculationStep } from './calculationCore.js';

export interface FinancialSourceValue { value: number; sourceRef: string; label: string; unit: string }
export interface ResidualCashFlowInput {
  periods: Array<{ id: string; period: number; grossRevenue: FinancialSourceValue; developmentCosts: FinancialSourceValue; developerProfit: FinancialSourceValue }>;
  discountRate: FinancialSourceValue;
  periodUnit: 'month' | 'year';
}
export interface FinancialEngineResult {
  methodId: 'involutivo' | 'capitalizacao_renda' | 'comparacao_direta_custo' | 'quantificacao_custo';
  engineVersion: string; status: 'calculated' | 'blocked'; estimate: number | null;
  inputFingerprint: string; outputFingerprint: string; steps: CalculationStep[];
  warnings: string[]; details: Record<string, unknown>;
}
function requiredText(value: string, label: string): void {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${label} exige fonte/identificação explícita.`);
}
function positive(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${label} deve ser positivo e finito.`);
}
function validateSource(source: FinancialSourceValue, label: string): void {
  requiredText(source.sourceRef, `Fonte de ${label}`);
  requiredText(source.label, `Identificação de ${label}`);
  requiredText(source.unit, `Unidade de ${label}`);
}
function requireUnit(source: FinancialSourceValue, expected: string, label: string): void {
  validateSource(source, label);
  if (source.unit !== expected) throw new Error(`${label}: unidade incompatível; esperado ${expected}, recebido ${source.unit}.`);
}
function nonNegative(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0) throw new Error(`${label} deve ser não negativo e finito.`);
}
function step(id: string, sequence: number, operation: string, expression: string, values: Array<{name:string;value:number;unit:string}>, result: number, unit: string, refs: string[]): CalculationStep {
  return { stepId:id, sequence, operation, expression, inputRefs:refs, inputValues:values, result, resultUnit:unit, ruleId:`explicit-financial/1.0.0:${operation}`, sourceRefs:refs };
}
function finish(methodId: FinancialEngineResult['methodId'], engineVersion: string, input: unknown, estimate: number, steps: CalculationStep[], details: Record<string, unknown>): FinancialEngineResult {
  const inputFingerprint = fingerprintCalculationInput({ methodId, engineVersion, input });
  const output = { methodId, engineVersion, estimate, steps, details, warnings: [] as string[] };
  return { ...output, inputFingerprint, outputFingerprint: fingerprintCalculationOutput(output), status:'calculated', steps, warnings:[], details };
}

export function runResidualCashFlowEngine(input: ResidualCashFlowInput): FinancialEngineResult {
  const engineVersion = 'residual-cash-flow/1.0.0';
  requiredText(input.periodUnit,'Unidade dos períodos');
  if (!Array.isArray(input.periods) || input.periods.length < 1) throw new Error('O estudo involutivo exige ao menos um período de fluxo explícito.');
  nonNegative(input.discountRate.value,'Taxa de desconto');
  requireUnit(input.discountRate, `1/${input.periodUnit}`, 'Taxa de desconto');
  const ids = new Set<string>();
  const steps: CalculationStep[] = [];
  let presentValue = 0;
  input.periods.forEach((period,index) => {
    if (!period.id.trim() || ids.has(period.id)) throw new Error('Identificadores de períodos devem ser únicos.'); ids.add(period.id);
    if (!Number.isInteger(period.period) || period.period < 0) throw new Error('Período deve ser inteiro não negativo.');
    positive(period.grossRevenue.value,'Receita bruta do período');
    nonNegative(period.developmentCosts.value,'Custos do período');
    nonNegative(period.developerProfit.value,'Remuneração/lucro do empreendedor');
    [period.grossRevenue,period.developmentCosts,period.developerProfit].forEach((v)=>requireUnit(v,'BRL','Premissa financeira do período'));
    const net = period.grossRevenue.value - period.developmentCosts.value - period.developerProfit.value;
    const factor = (1 + input.discountRate.value) ** period.period;
    const pv = net / factor;
    presentValue += pv;
    const refs=[period.grossRevenue.sourceRef,period.developmentCosts.sourceRef,period.developerProfit.sourceRef,input.discountRate.sourceRef];
    steps.push(step(`residual-${period.id}`,index+1,'discounted_residual_cash_flow',
      'VPL_t = (receita bruta − custos − remuneração do empreendedor) / (1 + taxa)^período',
      [{name:'receita bruta',value:period.grossRevenue.value,unit:'BRL'},{name:'custos',value:period.developmentCosts.value,unit:'BRL'},{name:'remuneração',value:period.developerProfit.value,unit:'BRL'},{name:'taxa',value:input.discountRate.value,unit:'ratio'},{name:'período',value:period.period,unit:input.periodUnit}],pv,'BRL',refs));
  });
  if (!Number.isFinite(presentValue) || presentValue <= 0) throw new Error('Valor residual não positivo ou não finito; execução bloqueada.');
  return finish('involutivo',engineVersion,input,presentValue,steps,{periods:input.periods.length,discountRate:input.discountRate,periodUnit:input.periodUnit});
}

export function runDirectIncomeCapitalizationEngine(input: {
  netOperatingIncome: FinancialSourceValue; capitalizationRate: FinancialSourceValue; incomePeriod: 'month'|'year';
}): FinancialEngineResult {
  const engineVersion='direct-income-capitalization/1.0.0';
  positive(input.netOperatingIncome.value,'Renda líquida operacional');
  positive(input.capitalizationRate.value,'Taxa de capitalização');
  requireUnit(input.netOperatingIncome, `BRL/${input.incomePeriod}`, 'Renda líquida operacional');
  requireUnit(input.capitalizationRate, `1/${input.incomePeriod}`, 'Taxa de capitalização');
  const estimate=input.netOperatingIncome.value/input.capitalizationRate.value;
  if (!Number.isFinite(estimate) || estimate<=0) throw new Error('Valor capitalizado inválido.');
  const refs=[input.netOperatingIncome.sourceRef,input.capitalizationRate.sourceRef];
  const steps=[step('income-capitalization',1,'direct_income_capitalization','V = renda líquida operacional do período / taxa de capitalização correspondente',
    [{name:'renda líquida',value:input.netOperatingIncome.value,unit:`BRL/${input.incomePeriod}`},{name:'taxa',value:input.capitalizationRate.value,unit:'ratio'}],estimate,'BRL',refs)];
  return finish('capitalizacao_renda',engineVersion,input,estimate,steps,{incomePeriod:input.incomePeriod,netOperatingIncome:input.netOperatingIncome,capitalizationRate:input.capitalizationRate});
}

export function runDiscountedIncomeCashFlowEngine(input: {
  cashFlows:Array<{id:string;period:number;netOperatingIncome:FinancialSourceValue}>;
  discountRate:FinancialSourceValue; terminalValue:FinancialSourceValue; periodUnit:'month'|'year';
}): FinancialEngineResult {
  const engineVersion='discounted-income-cash-flow/1.0.0';
  if (!input.cashFlows.length) throw new Error('FCD exige fluxos líquidos explícitos.');
  nonNegative(input.discountRate.value,'Taxa de desconto');
  positive(input.terminalValue.value,'Valor terminal');
  requireUnit(input.discountRate, `1/${input.periodUnit}`, 'Taxa de desconto');
  requireUnit(input.terminalValue, 'BRL', 'Valor terminal');
  const ids=new Set<string>();let estimate=0;const steps:CalculationStep[]=[];
  input.cashFlows.forEach((flow,index)=>{
    if (!flow.id.trim()||ids.has(flow.id)) throw new Error('Fluxos devem possuir identificadores únicos.');ids.add(flow.id);
    if (!Number.isInteger(flow.period)||flow.period<1) throw new Error('Período do fluxo deve ser inteiro positivo.');
    nonNegative(flow.netOperatingIncome.value,'Fluxo líquido');
    requireUnit(flow.netOperatingIncome, 'BRL', 'Fluxo líquido do período');
    const pv=flow.netOperatingIncome.value/((1+input.discountRate.value)**flow.period);estimate+=pv;
    const refs=[flow.netOperatingIncome.sourceRef,input.discountRate.sourceRef];
    steps.push(step(`income-flow-${flow.id}`,index+1,'discounted_income_flow','VP_t = renda líquida_t / (1 + taxa)^período',
      [{name:'renda líquida',value:flow.netOperatingIncome.value,unit:'BRL'},{name:'taxa',value:input.discountRate.value,unit:input.discountRate.unit},{name:'período',value:flow.period,unit:input.periodUnit}],pv,'BRL',refs));
  });
  const terminalPeriod=Math.max(...input.cashFlows.map(f=>f.period));
  const terminalPv=input.terminalValue.value/((1+input.discountRate.value)**terminalPeriod);
  estimate+=terminalPv;
  steps.push(step('terminal-value',steps.length+1,'discounted_terminal_value','VP_terminal = valor terminal / (1 + taxa)^último período',
    [{name:'valor terminal',value:input.terminalValue.value,unit:'BRL'},{name:'taxa',value:input.discountRate.value,unit:input.discountRate.unit},{name:'período',value:terminalPeriod,unit:input.periodUnit}],terminalPv,'BRL',[input.terminalValue.sourceRef,input.discountRate.sourceRef]));
  if (!Number.isFinite(estimate)||estimate<=0) throw new Error('Valor presente total inválido.');
  return finish('capitalizacao_renda',engineVersion,input,estimate,steps,{cashFlows:input.cashFlows.length,discountRate:input.discountRate,terminalValue:input.terminalValue,periodUnit:input.periodUnit});
}

export function runCostQuantificationEngine(input: {
  components:Array<{id:string;description:string;quantity:number;quantitySourceRef:string;unit:string;unitCost:FinancialSourceValue}>;
  indirectCosts:FinancialSourceValue; bdiFactor:FinancialSourceValue;
}): FinancialEngineResult {
  const engineVersion='cost-quantification/1.0.0';
  if (!input.components.length) throw new Error('Quantificação exige ao menos um serviço/componente.');
  nonNegative(input.indirectCosts.value,'Custos indiretos');
  positive(input.bdiFactor.value,'Multiplicador BDI');
  if (input.bdiFactor.value < 1) throw new Error('BDI deve ser informado como multiplicador (1 + percentual), não como percentual isolado.');
  requireUnit(input.indirectCosts, 'BRL', 'Custos indiretos');
  requireUnit(input.bdiFactor, 'multiplier', 'Multiplicador BDI');
  const ids=new Set<string>();let direct=0;const steps:CalculationStep[]=[];
  input.components.forEach((component,index)=>{
    if (!component.id.trim()||ids.has(component.id)) throw new Error('Componentes de custo devem possuir IDs únicos.');ids.add(component.id);
    requiredText(component.description,'Descrição do serviço');requiredText(component.unit,'Unidade do serviço');
    positive(component.quantity,'Quantidade do serviço');requiredText(component.quantitySourceRef,'Fonte da quantidade do serviço');positive(component.unitCost.value,'Custo unitário');
    requireUnit(component.unitCost, `BRL/${component.unit}`, 'Custo unitário do serviço');
    const amount=component.quantity*component.unitCost.value;direct+=amount;
    steps.push(step(`cost-${component.id}`,index+1,'quantified_direct_cost','Custo do serviço = quantidade × custo unitário',
      [{name:'quantidade',value:component.quantity,unit:component.unit},{name:'custo unitário',value:component.unitCost.value,unit:`BRL/${component.unit}`}],amount,'BRL',[component.quantitySourceRef,component.unitCost.sourceRef]));
  });
  const base=direct+input.indirectCosts.value;
  steps.push(step('cost-indirect',steps.length+1,'indirect_costs','Custo base = custos diretos + custos indiretos',
    [{name:'custos diretos',value:direct,unit:'BRL'},{name:'custos indiretos',value:input.indirectCosts.value,unit:'BRL'}],base,'BRL',[input.indirectCosts.sourceRef]));
  const estimate=base*input.bdiFactor.value;
  steps.push(step('cost-bdi',steps.length+1,'bdi_application','Custo total = custo base × fator BDI',
    [{name:'custo base',value:base,unit:'BRL'},{name:'fator BDI',value:input.bdiFactor.value,unit:input.bdiFactor.unit}],estimate,'BRL',[input.bdiFactor.sourceRef]));
  if (!Number.isFinite(estimate)||estimate<=0) throw new Error('Custo quantificado inválido.');
  return finish('quantificacao_custo',engineVersion,input,estimate,steps,{directCosts:direct,indirectCosts:input.indirectCosts,bdiFactor:input.bdiFactor,componentCount:input.components.length});
}

export function runDirectCostComparisonEngine(input: {
  references:Array<{id:string;description:string;unitCost:number;unit:string;sourceRef:string;adjustmentFactor:number;adjustmentSourceRef:string}>;
  quantity:number; quantityUnit:string; quantitySourceRef:string; centralTendency:'arithmetic_mean'|'median';
}): FinancialEngineResult {
  const engineVersion='direct-cost-comparison/1.0.0';
  if (input.references.length<3) throw new Error('Comparação direta de custo exige ao menos três referências independentes.');
  positive(input.quantity,'Quantidade do item avaliando');
  requiredText(input.quantityUnit,'Unidade da quantidade avalianda');
  requiredText(input.quantitySourceRef,'Fonte da quantidade avalianda');
  const ids=new Set<string>();
  const adjusted=input.references.map((reference)=>{
    if (!reference.id.trim()||ids.has(reference.id)) throw new Error('Referências de custo devem ser únicas.');ids.add(reference.id);
    requiredText(reference.description,'Descrição da referência');requiredText(reference.unit,'Unidade da referência');
    if(reference.unit!==input.quantityUnit)throw new Error('Unidade da quantidade avalianda deve corresponder à unidade de todas as referências.');
    positive(reference.unitCost,'Custo unitário');positive(reference.adjustmentFactor,'Fator de ajuste');
    requiredText(reference.sourceRef,'Fonte do custo');requiredText(reference.adjustmentSourceRef,'Fonte do fator de ajuste');
    return {...reference,adjustedUnitCost:reference.unitCost*reference.adjustmentFactor};
  });
  const values=adjusted.map(r=>r.adjustedUnitCost).sort((a,b)=>a-b);
  const unitEstimate=input.centralTendency==='median'
    ? (values.length%2?values[(values.length-1)/2]:(values[values.length/2-1]+values[values.length/2])/2)
    : values.reduce((sum,v)=>sum+v,0)/values.length;
  const estimate=unitEstimate*input.quantity;
  const steps=adjusted.map((r,index)=>step(`cost-reference-${r.id}`,index+1,'adjusted_cost_reference','Custo unitário ajustado = custo observado × fator explícito',
    [{name:'custo observado',value:r.unitCost,unit:`BRL/${r.unit}`},{name:'fator de ajuste',value:r.adjustmentFactor,unit:'ratio'}],r.adjustedUnitCost,`BRL/${r.unit}`,[r.sourceRef,r.adjustmentSourceRef]));
  steps.push(step('cost-central-tendency',steps.length+1,'cost_central_tendency',input.centralTendency==='median'?'Mediana dos custos unitários ajustados':'Média aritmética dos custos unitários ajustados',
    values.map((v,i)=>({name:`referência ${i+1}`,value:v,unit:`BRL/${input.quantityUnit}`})),unitEstimate,`BRL/${input.quantityUnit}`,adjusted.flatMap(r=>[r.sourceRef,r.adjustmentSourceRef])));
  steps.push(step('cost-total',steps.length+1,'cost_total','Custo estimado = custo unitário de referência × quantidade',
    [{name:'custo unitário',value:unitEstimate,unit:`BRL/${input.quantityUnit}`},{name:'quantidade',value:input.quantity,unit:input.quantityUnit}],estimate,'BRL',[input.quantitySourceRef,...adjusted.flatMap(r=>[r.sourceRef,r.adjustmentSourceRef])]));
  if (!Number.isFinite(estimate)||estimate<=0) throw new Error('Custo comparado inválido.');
  return finish('comparacao_direta_custo',engineVersion,input,estimate,steps,{unitEstimate,quantity:input.quantity,centralTendency:input.centralTendency,references:adjusted,quantityUnit:input.quantityUnit,quantitySourceRef:input.quantitySourceRef});
}
