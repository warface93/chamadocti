import { describe, expect, it } from 'vitest';
import { isRecordCodeSearch, matchesRecordCode, normalizeRecordSearch } from '@/lib/recordCode';

describe('record code search', () => {
  it('trims and ignores case when matching a complete ticket code', () => {
    expect(matchesRecordCode('CH-2026-000125', '  ch-2026-000125  ')).toBe(true);
  });

  it('matches a complete meeting code', () => {
    expect(matchesRecordCode('RE-2026-000125', 're-2026-000125')).toBe(true);
  });

  it('does not match a different code', () => {
    expect(matchesRecordCode('CH-2026-000125', 'CH-2026-000126')).toBe(false);
  });

  it('recognizes code searches so they can bypass unrelated filters', () => {
    expect(isRecordCodeSearch(' CH-2026-000125 ', 'CH')).toBe(true);
    expect(isRecordCodeSearch('RE-2026-000125', 'RE')).toBe(true);
    expect(isRecordCodeSearch('computador', 'CH')).toBe(false);
  });

  it('normalizes unnecessary surrounding spaces', () => {
    expect(normalizeRecordSearch('  RE-2026-000001  ')).toBe('re-2026-000001');
  });
});
