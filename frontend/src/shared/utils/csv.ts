export function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = 0;

  while (i < text.length) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
        } else {
          inQuotes = false;
          i++;
        }
      } else {
        field += ch;
        i++;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
        i++;
      } else if (ch === ',') {
        row.push(field);
        field = '';
        i++;
      } else if (ch === '\r') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
        i++;
        if (text[i] === '\n') i++;
      } else if (ch === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
        i++;
      } else {
        field += ch;
        i++;
      }
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  while (rows.length > 0 && rows[rows.length - 1].every((c) => c === '')) {
    rows.pop();
  }

  return rows;
}

export function parseCSVWithHeaders<T extends Record<string, string> = Record<string, string>>(
  text: string,
): { rows: T[]; headers: string[] } {
  const allRows = parseCSV(text);
  if (allRows.length === 0) return { rows: [], headers: [] };

  const headers = allRows[0].map((h) => h.trim().toLowerCase());
  const dataRows = allRows.slice(1);
  const rows: T[] = dataRows.map((r) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => {
      obj[h] = r[i] ?? '';
    });
    return obj as T;
  });

  return { rows, headers };
}

export function pickField(row: Record<string, string>, candidates: string[]): string {
  for (const c of candidates) {
    const key = c.toLowerCase();
    if (row[key] != null && row[key].trim() !== '') return row[key].trim();
  }
  return '';
}
