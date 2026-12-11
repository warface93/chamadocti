import { describe, expect, it } from 'vitest';
import {
  MEETING_EXPORT_HEADER,
  TICKET_EXPORT_HEADER,
  meetingExportValues,
  ticketExportValues,
} from '@/lib/reportExport';
import type { Ticket } from '@/types';

const ticket: Ticket = {
  id: 'uuid-ticket',
  code: 'CH-2026-000125',
  title: 'Computador sem acesso',
  description: 'Não acessa o sistema',
  category: 'computador',
  status: 'open',
  user_id: 'uuid-user',
  created_at: '2026-12-11T10:00:00Z',
  updated_at: '2026-12-11T10:00:00Z',
};

describe('exportações com códigos de identificação', () => {
  it('inclui o código CH na lista de chamados exportada', () => {
    const row = ticketExportValues(ticket, 0, 'Computador', 'Aberto', 'Maria Silva');
    expect(TICKET_EXPORT_HEADER[1]).toBe('Código');
    expect(row[1]).toBe('CH-2026-000125');
  });

  it('inclui o código RE e os dados da reunião na exportação', () => {
    const row = meetingExportValues({
      id: 'uuid-meeting',
      code: 'RE-2026-000125',
      user_id: 'uuid-user',
      meeting_date: '2026-12-12',
      start_time: '10:00',
      end_time: '11:00',
      location: 'Auditório',
      status: 'em_uso',
      theme: 'Planejamento',
      created_at: '2026-12-11T10:00:00Z',
      equipment: ['Notebook (x1)'],
    }, 'Maria Silva');

    expect(MEETING_EXPORT_HEADER[0]).toBe('Código');
    expect(row[0]).toBe('RE-2026-000125');
    expect(row[7]).toBe('Reservado');
    expect(row[8]).toBe('Maria Silva');
  });
});
