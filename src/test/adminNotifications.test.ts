import { describe, it, expect } from 'vitest';
import { AdminRequestNotification, notificationDescription, requestUrl, soundNotes, titleWithCount, unseenRequests } from '@/lib/adminNotifications';

const request: AdminRequestNotification = {
  id: 'new-1', kind: 'meeting', request_id: 'meeting-1', title: 'Planejamento', requester_name: 'Ana Silva',
  meeting_date: '2026-12-03', start_time: '10:00', end_time: '11:00', location: 'Auditório',
  created_at: '2026-12-02T12:00:00Z', read_at: null,
};

describe('avisos administrativos de solicitações', () => {
  it('não repete alerta para a mesma solicitação', () => {
    expect(unseenRequests([request], new Set(['new-1']), true)).toEqual([]);
  });
  it('gera novo alerta para uma nova solicitação', () => {
    expect(unseenRequests([request], new Set(['old-1']), true).map(n => n.id)).toEqual(['new-1']);
  });
  it('leitura compartilhada remove a solicitação dos alertas', () => {
    expect(unseenRequests([{ ...request, read_at: '2026-12-02T12:01:00Z' }], new Set(), true)).toEqual([]);
  });
  it('não reproduz o histórico ao acessar novamente o sistema', () => {
    expect(unseenRequests([request], new Set(), false)).toEqual([]);
  });
  it('aviso de reunião inclui tema, nome completo, data, horário e local', () => {
    expect(notificationDescription(request)).toBe('Planejamento — Ana Silva • 03/12/2026 • 10:00–11:00 • Auditório');
  });
  it('sons de chamados e reuniões são distintos', () => {
    expect(soundNotes.ticket).not.toEqual(soundNotes.meeting);
    expect(soundNotes.ticket.length).toBe(2);
    expect(soundNotes.meeting.length).toBe(3);
  });
  it('cada aviso abre a solicitação correspondente', () => {
    expect(requestUrl('ticket', 'ticket-1')).toBe('/dashboard?chamado=ticket-1');
    expect(requestUrl('meeting', 'meeting-1')).toBe('/reunioes?reuniao=meeting-1');
  });
  it('o indicador conta solicitações e restaura o título após leitura', () => {
    expect(titleWithCount('CTIChamados', 2)).toBe('(2) CTIChamados');
    expect(titleWithCount('CTIChamados', 0)).toBe('CTIChamados');
  });
});