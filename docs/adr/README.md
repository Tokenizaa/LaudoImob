# Registro de decisões arquiteturais (ADR)

ADRs são decisões versionadas, não tarefas nem relatórios de progresso. Cada decisão tem identificador permanente e estado explícito.

## Índice

| ID | Decisão | Estado | Data |
|---|---|---|---|
| [ADR-0001](ADR-0001-main-como-linha-canonica.md) | Repositório e branch canônicos | Aceito | 2027-01-01 |
| [ADR-0002](ADR-0002-persistencia-supabase-e-isolamento-organizacional.md) | Supabase/Postgres e isolamento por organização | Aceito | 2027-01-01 |
| [ADR-0003](ADR-0003-pipeline-unico-e-proveniencia-de-pesquisa.md) | Pipeline único, evidência e aprovação de amostras | Aceito | 2027-01-01 |
| [ADR-0004](ADR-0004-meta-de-pesquisa-definida-pelo-operador.md) | Meta de pesquisa definida pelo operador | Aceito | 2027-01-01 |
| [ADR-0005](ADR-0005-governanca-de-fontes-e-bloqueios.md) | Fontes autorizadas e bloqueios fail-closed | Aceito | 2027-01-01 |
| [ADR-0006](ADR-0006-biblioteca-conhecimento-pgvector-embeddings.md) | Biblioteca: PGVector, embeddings NVIDIA e recuperação híbrida | Aceito | 2027-01-02 |\n| [ADR-0007](ADR-0007-fundamentacao-metodologica-tecnica-juridica.md) | Fundamentação metodológica técnica/jurídica e gate normativo fail-closed | Aceito | 2027-01-02 |

## Regras

- Próximo identificador disponível: **ADR-0007**.
- Estados: Proposto, Aceito, Substituído, Rejeitado ou Obsoleto.
- Não editar decisão aceita para mudar seu significado. Criar novo ADR que a substitua.
- Um ADR proposto não autoriza implementação estrutural.
- Toda alteração deve apontar para os arquivos, testes, migrations e entregas que materializam a decisão.
- ADRs descrevem decisões; estado de implementação deve ser registrado no documento de estado e nos planos de execução.
- O registro não declara que toda decisão já esteja implementada ou homologada; consulte o estado atual.
