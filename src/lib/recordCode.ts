export type RecordCodeKind = 'CH' | 'RE';

export const normalizeRecordSearch = (value: string) => value.trim().toLowerCase();

export const matchesRecordCode = (
  code: string | null | undefined,
  search: string,
) => {
  const term = normalizeRecordSearch(search);
  return Boolean(term && code?.toLowerCase().includes(term));
};

export const isRecordCodeSearch = (search: string, kind: RecordCodeKind) => {
  const term = normalizeRecordSearch(search);
  return term.startsWith(`${kind.toLowerCase()}-`);
};
