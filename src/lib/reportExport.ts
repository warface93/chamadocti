import { format } from 'date-fns';
import type { Ticket } from '@/types';

export interface MeetingReportRecord {
  id: string;
  code: string;
  user_id: string;
  meeting_date: string;
  start_time: string;
  end_time: string;
  location: string;
  other_description?: string | null;
  status: string;
  theme?: string | null;
  ramal?: string | null;
  created_at: string;
  cancelled_at?: string | null;
  cancelled_by_name?: string | null;
  cancel_reason?: string | null;
  equipment?: string[];
}

export const TICKET_EXPORT_HEADER = [
  'Nº', 'Código', 'Título', 'Categoria', 'Descrição', 'Status',
  'Data Abertura', 'Data Atualização', 'Solicitante', 'Avaliação',
];

export const MEETING_EXPORT_HEADER = [
  'Código', 'Tema', 'Data', 'Início', 'Término', 'Local', 'Descrição do local',
  'Status', 'Solicitante', 'Ramal', 'Equipamentos', 'Criado em',
  'Cancelada em', 'Cancelada por', 'Motivo do cancelamento',
];

const meetingStatusLabels: Record<string, string> = {
  em_uso: 'Reservado',
  finalizado: 'Aguardando devolução',
  devolvido: 'Devolvido',
  cancelada: 'Cancelada',
};

const dateTime = (value?: string | null) =>
  value ? format(new Date(value), 'dd/MM/yyyy HH:mm') : '';

const meetingDate = (value: string) =>
  format(new Date(`${value}T00:00:00`), 'dd/MM/yyyy');

export function ticketExportValues(
  ticket: Ticket,
  index: number,
  category: string,
  status: string,
  requester: string,
) {
  return [
    index + 1,
    ticket.code,
    ticket.title,
    category,
    ticket.description || '',
    status,
    dateTime(ticket.created_at),
    dateTime(ticket.updated_at),
    requester,
    ticket.rating ? `${ticket.rating} estrelas` : 'Sem avaliação',
  ];
}

export function meetingExportValues(meeting: MeetingReportRecord, requester: string) {
  return [
    meeting.code,
    meeting.theme || 'Sem tema',
    meetingDate(meeting.meeting_date),
    meeting.start_time,
    meeting.end_time,
    meeting.location,
    meeting.other_description || '',
    meetingStatusLabels[meeting.status] || meeting.status,
    requester,
    meeting.ramal || '',
    meeting.equipment?.join(', ') || 'Sem Equipamentos',
    dateTime(meeting.created_at),
    dateTime(meeting.cancelled_at),
    meeting.cancelled_by_name || '',
    meeting.cancel_reason || '',
  ];
}

export function downloadCsvFile(filename: string, lines: string[]) {
  const blob = new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export async function downloadXlsxFile(filename: string, rows: Array<Array<string | number>>) {
  const XLSX = await import('xlsx');
  const worksheet = XLSX.utils.aoa_to_sheet(rows);
  worksheet['!cols'] = rows[0]?.map((_, column) => ({
    wch: Math.min(60, Math.max(10, ...rows.map(row => String(row[column] ?? '').length + 2))),
  })) || [];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Relatório');
  XLSX.writeFile(workbook, filename, { compression: true });
}
