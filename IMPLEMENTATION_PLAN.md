# Plano de implementação do SonorityDAW

## Objetivo
Estabilizar a plataforma para uso real, com fluxo confiável de gravação, persistência sem falhas e melhor experiência de uso em ambiente web e desktop.

## Fase 1 — Estabilização de áudio e gravação
- Garantir que o `AudioContext` seja sempre resumido corretamente após interação do usuário.
- Tratar falhas de entrada física e gravador virtual com mensagens claras.
- Limpar nós de gravação sem vazamentos de memória ou desconexões inconsistentes.
- Suportar fallback de gravação para dispositivos indisponíveis.

## Fase 2 — Supabase e sincronização
- Validar configuração do Supabase antes de sincronizar em nuvem.
- Persistir localmente sempre que a nuvem falhar.
- Configurar retry com backoff para upload, consulta e sincronização.
- Exibir avisos quando a operação está local-only.

## Fase 3 — UX de erro, loading e retry
- Mostrar feedback visível durante save/load.
- Capturar erros do projeto e da gravação em alertas amigáveis.
- Permitir retry em operações críticas.
- Centralizar feedback de carregamento para não deixar o app em estado silencioso.

## Fase 4 — Code splitting
- Separar cargas pesadas em chunks independentes.
- Carregar telas e modais sob demanda.
- Reduzir payload inicial e melhorar tempo de carregamento.

## Execução atual
- [x] Diagnóstico dos pontos críticos.
- [x] Aplicação de correções de estabilidade e sincronização.
- [x] Melhoria de UX nos fluxos de save/error.
- [x] Divisão do bundle para otimização de build.
