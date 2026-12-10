# Códigos únicos de chamados e reuniões
- [x] Gerar códigos CH/RE anuais, únicos e imutáveis no banco; preencher registros antigos pelo ano de criação.
- [ ] Exibir códigos nos cards e detalhes e incluí-los nas pesquisas de usuário e administrador sem remover filtros.
- [ ] Incluir códigos nos relatórios e exportações XLSX/CSV e atualizar a base de conhecimento da IArpe.
- [ ] Testar criação, concorrência, imutabilidade, registros antigos, permissões, pesquisa, exportação, responsividade e compilação.

# Seleção de quantidades de equipamentos
- [ ] Analisar reservas, disponibilidade e empréstimos atuais; adicionar dropdowns de quantidade na criação e edição sem campos numéricos manuais.
- [ ] Persistir quantidades solicitadas e validar estoque atomicamente no banco, inclusive em solicitações simultâneas, sem alterar empréstimos/devoluções.
- [ ] Testar limites, estoque zerado, concorrência, edição, empréstimo/devolução, responsividade e compilação.

# Atualização atual
- [ ] Implementar avisos administrativos persistentes de novos chamados e reuniões com leitura compartilhada e Realtime privado.
- [ ] Integrar sons distintos, controles de áudio/permissão, avisos nativos em segundo plano e indicadores de aba.
- [ ] Testar criação, leitura entre administradores, isolamento de usuários, reconexão e telas; conferir compilação.
- [x] Ocultar quantidades na seleção de equipamentos de criação/edição; validar estados 1/0, equipamento vinculado, empréstimo e devolução reais com estoque restaurado.
- [x] Documento de notificações: análise inicial identificou integração no cabeçalho, canais existentes e necessidade de leitura compartilhada de reuniões; implementação não incluída no ajuste restrito à seleção.
- [x] Investigar saldo/API, custo e limites de uso da IArpe; responder antes de implementar.
- Medição, painel e proteções de IA adiados: usuário pediu somente estudo, sem alterações agora.
- [ ] Substituir autoria da IArpe e republicar/testar a resposta.
- [ ] Integrar Fone Headset, Caixinha de Som e Passador Slider em solicitações, edição, inventário e disponibilidade no banco.
- [ ] Preservar empréstimos, devoluções e notificações existentes; testar os novos tipos.
- [ ] Corrigir globalmente limites e rolagem de modais e testar em desktop/notebook/mobile.

# CTI meeting and ticket improvements
- [x] Rename navigation, reservation labels and Login/Senha category without changing identifiers.
- [x] Exclusive first Sem Equipamentos option and shared fifteen-minute creation/edit slots.
- [x] Persist and validate Outro Local description in creation, editing and details.
- [x] Confirm cancellation with protected audit history and safe outstanding loans.
- [x] Verify automated rules, live persistence, realtime and mobile/tablet/desktop layouts.

# Melhorias no Atendimento (novo documento)
## Chamados
- [ ] 1. Admin altera categoria do chamado no modal (salva, atualiza card/relatórios, registra histórico).
- [ ] 2. Remover "Responsável por"/"Atendido por" dos cards (manter no histórico interno).
- [ ] 3. Histórico completo de alterações do chamado (tabela ticket_history, autor real, imutável).
- [ ] 4. Usuário edita próprio chamado (título, descrição, anexo) com histórico.
- [ ] 5. Observação opcional "Detalhes da resolução" ao marcar Resolvido.
- [ ] 6. Remover botão excluir da janela de detalhes do chamado.
## Reuniões e equipamentos
- [ ] 7. Clique no card da reunião abre detalhes (remover botão "Detalhe"; botões internos sem propagação).
- [ ] 8. Seção "Equipamentos emprestados" nos detalhes da reunião (nome, marca, tombamento, qtd emprestada/devolvida/pendente, status).
- [ ] 9. Usuário solicita devolução (X) com motivo obrigatório e quantidade; sem liberar estoque.
- [ ] 10. Notificação realtime ao admin sobre devolução pendente.
- [ ] 11. Admin confirma recebimento (libera estoque) ou recusa com motivo.
- [ ] 12. Botão "Cancelar Reunião" vermelho ao lado de "Finalizar Reunião" com motivo obrigatório.
- [ ] 13. Edição completa da reunião (todos os campos, revalidação de conflitos/estoque).
## Banco, sync e testes
- [ ] 14. Migrações: ticket_history, resolution_note, return_requests, cancel reason; RLS e grants.
- [ ] 15. Realtime das novas tabelas sem duplicatas.
- [ ] Testes: regras novas (vitest), build, verificação visual.
