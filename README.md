# LaudoImob

Plataforma SaaS para Engenharia de Avaliações e Perícias Imobiliárias, estruturada em torno de evidências rastreáveis, metodologia explícita, cálculos determinísticos, documentos versionados e revisão profissional.

## Documentação oficial

Comece por [docs/INDICE.md](docs/INDICE.md).

Documentos centrais:
- [Governança técnica e arquitetural](docs/GOVERNANCA.md)
- [Estado atual auditado — 01/01/2027](docs/ESTADO_ATUAL_2027-01-01.md)
- [Registro de decisões arquiteturais (ADRs)](docs/adr/README.md)
- [Núcleo técnico determinístico](docs/NUCLEO_TECNICO_DETERMINISTICO.md)
- [Índice dos seis módulos técnicos](docs/nucleo-tecnico/README.md)

## Arquitetura e princípios

- Cliente → Projeto → Imóvel → Trabalho técnico.
- Multiempresa com isolamento organizacional e autorização no servidor/banco.
- Supabase/PostgreSQL como persistência oficial.
- Pesquisa de mercado com fonte, snapshot, hash, proveniência por campo e revisão profissional.
- Somente amostras aprovadas e rastreáveis podem alimentar cálculos reais.
- Motor matemático determinístico; IA auxilia, mas não inventa dados nem substitui aprovação profissional.
- Laudo e dossiê versionados, rastreáveis e sujeitos a Quality Gate.
- Dados demonstrativos/sintéticos identificados e isolados de avaliações reais.

## Desenvolvimento

Consulte o `package.json` para os scripts disponíveis e os documentos de governança antes de executar alterações estruturais. Não presumir nomes de scripts, variáveis de ambiente ou configuração de serviços a partir de documentação histórica.

## Política de contribuição

Toda mudança deve seguir [docs/GOVERNANCA.md](docs/GOVERNANCA.md). Mudanças arquiteturais exigem ADR aceito; toda entrega deve atualizar os documentos afetados e registrar evidências de testes, CI, migration e deploy, sem confundir estados não verificados.
