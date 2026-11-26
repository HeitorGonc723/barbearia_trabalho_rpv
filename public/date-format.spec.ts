import { formatDateForInput, parseDateFromInput } from './date-format.js';

describe('Brazilian date format', () => {
  it('formats ISO calendar dates as DD/MM/YYYY', () => {
    expect(formatDateForInput('2026-11-26')).toBe('26/11/2026');
  });

  it('parses valid Brazilian dates into ISO calendar dates', () => {
    expect(parseDateFromInput('26/11/2026')).toBe('2026-11-26');
    expect(parseDateFromInput('29/02/2024')).toBe('2024-02-29');
    expect(parseDateFromInput('26112026')).toBe('2026-11-26');
  });

  it('rejects invalid dates and returns empty for a cleared field', () => {
    expect(parseDateFromInput('31/02/2026')).toBeNull();
    expect(parseDateFromInput('2/3/2026')).toBeNull();
    expect(parseDateFromInput('')).toBe('');
  });
});
