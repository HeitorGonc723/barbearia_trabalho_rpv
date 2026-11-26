export function formatDateForInput(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
}

export function parseDateFromInput(value) {
  const normalized = value.trim();
  if (!normalized) return '';

  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(normalized)
    || /^(\d{2})(\d{2})(\d{4})$/.exec(normalized);
  if (!match) return null;

  const [, day, month, year] = match;
  const isoDate = `${year}-${month}-${day}`;
  const parsed = new Date(`${isoDate}T00:00:00.000Z`);

  if (Number(year) < 1 || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== isoDate) {
    return null;
  }

  return isoDate;
}
