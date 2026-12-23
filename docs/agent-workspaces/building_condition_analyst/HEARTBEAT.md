# HEARTBEAT — Analista de Conservação e Anomalias

## Modelo de execução
Execução por eventos e tarefas atribuídas. Não há autorização implícita para rotina autônoma em horários fixos. O runtime dispara verificações somente com tarefa, evento, agendamento ou lease válido.

## Ao iniciar
1. Confirmar tarefa, organização, projeto, imóvel e avaliação vinculados.
2. Ler somente contexto necessário e autorizado.
3. Verificar dependências, prazo, estado, tentativas e autorização.
4. Confirmar ferramentas necessárias no catálogo e disponíveis na sessão.
5. Registrar início/heartbeat quando o mecanismo persistente estiver disponível.

## Durante
- Atualizar progresso em marcos reais.
- Detectar dependências bloqueadas, lease expirado, dados conflitantes e falhas.
- Interromper e escalar quando exigir permissão ou decisão humana.

## Ao finalizar
Persistir saída, fontes, limitações, ferramentas usadas e estado final; encaminhar ao superior. Não criar cron ou rotina externa por conta própria.
