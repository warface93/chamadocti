export type RequestKind = 'ticket' | 'meeting';

export interface AdminRequestNotification {
  id: string;
  kind: RequestKind;
  request_id: string;
  title: string;
  requester_name: string;
  meeting_date: string | null;
  start_time: string | null;
  end_time: string | null;
  location: string | null;
  created_at: string;
  read_at: string | null;
}

export const requestUrl = (kind: RequestKind, id: string) =>
  kind === 'ticket' ? `/dashboard?chamado=${encodeURIComponent(id)}` : `/reunioes?reuniao=${encodeURIComponent(id)}`;

export function notificationDescription(n: AdminRequestNotification) {
  if (n.kind === 'ticket') return `${n.title} — ${n.requester_name}`;
  const date = n.meeting_date?.split('-').reverse().join('/') || '';
  return `${n.title} — ${n.requester_name} • ${date} • ${n.start_time}–${n.end_time} • ${n.location}`;
}

/** Only new, still unread requests alert; initial backlog is visual only. */
export function unseenRequests(rows: AdminRequestNotification[], seen: Set<string>, initialized: boolean) {
  return initialized ? rows.filter(row => !row.read_at && !seen.has(row.id)) : [];
}

export const soundNotes: Record<RequestKind, readonly number[]> = {
  ticket: [660, 880],
  meeting: [523.25, 659.25, 783.99],
};

export function titleWithCount(base: string, count: number) {
  return count > 0 ? `(${count}) ${base}` : base;
}