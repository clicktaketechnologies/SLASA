// Shared formatting + CSV export helpers

export const fmtDate = (ts?: { seconds: number } | null): string => {
  if (!ts || !ts.seconds) return '—';
  return new Date(ts.seconds * 1000).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
};

export const fmtDateTime = (ts?: { seconds: number } | null): string => {
  if (!ts || !ts.seconds) return '—';
  return new Date(ts.seconds * 1000).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const fmtTime = (ts?: { seconds: number } | null): string => {
  if (!ts || !ts.seconds) return '—';
  return new Date(ts.seconds * 1000).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const fmtMoney = (n: number): string =>
  new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: 'GBP',
  }).format(n || 0);

export const isOverdue = (p: { status: string; dueDate?: { seconds: number } }): boolean => {
  if (p.status !== 'pending') return false;
  if (!p.dueDate?.seconds) return false;
  return p.dueDate.seconds * 1000 < Date.now();
};

// ---------- CSV export ----------

export function exportCsv(
  filename: string,
  columns: string[],
  rows: (string | number | undefined | null)[][]
): void {
  const esc = (v: string | number | undefined | null) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [columns.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// Simple e-mail sanity check shared by public forms
export const isEmail = (v: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());

// UK mobile sanity check (accepts 07…, +447…, 447…)
export const isPhone = (v: string): boolean => {
  const digits = v.replace(/[\s()-]/g, '');
  return /^(\+?44|0)7\d{9}$/.test(digits) || /^(\+?44|0)\d{10}$/.test(digits);
};
