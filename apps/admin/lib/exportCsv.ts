import { showAlert } from '@ecom/shared/dialog';

function sanitizeCsvFormulaCell(text: string): string {
  // Neutralize spreadsheet formula prefixes (=, +, -, @, tab, CR)
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

export function exportToCSV<T extends object>(filename: string, data: T[]) {
  if (!data || !data.length) {
    void showAlert('No data to export', 'Nothing to export');
    return;
  }

  // Flatten nested objects (like category.name)
  const flattenedData: Record<string, unknown>[] = data.map(item => {
    const flat: Record<string, unknown> = {};
    const record = item as Record<string, unknown>;
    for (const key of Object.keys(record)) {
      const value = record[key];
      if (typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Date)) {
        const subRecord = value as Record<string, unknown>;
        for (const subKey of Object.keys(subRecord)) {
          flat[`${key}.${subKey}`] = subRecord[subKey];
        }
      } else {
        flat[key] = value;
      }
    }
    return flat;
  });

  const keys = Array.from(new Set(flattenedData.flatMap(d => Object.keys(d))));

  const csvContent = [
    keys.map(k => {
      const safeHeader = sanitizeCsvFormulaCell(k).replace(/"/g, '""');
      return /("|,|\n|\r)/.test(safeHeader) ? `"${safeHeader}"` : safeHeader;
    }).join(','),
    ...flattenedData.map(row =>
      keys
        .map(k => {
          const val = row[k];
          let formatted: string;
          if (val === null || val === undefined) formatted = '';
          else if (val instanceof Date) formatted = val.toISOString();
          else if (Array.isArray(val)) {
            formatted = val.map(v => (typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v))).join('; ');
          } else if (typeof val === 'object') formatted = JSON.stringify(val);
          else formatted = String(val);

          const safe = sanitizeCsvFormulaCell(formatted).replace(/"/g, '""');
          if (/("|,|\n|\r)/.test(safe)) {
            return `"${safe}"`;
          }
          return safe;
        })
        .join(','),
    ),
  ].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
