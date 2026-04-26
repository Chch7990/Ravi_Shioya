import * as XLSX from "xlsx";

export const TABULAR_FILE_ACCEPT = ".csv,.xls,.xlsx,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export async function parseTabularFile(
  file: File,
): Promise<Record<string, string>[]> {
  const name = file.name.toLowerCase();
  const isExcel = name.endsWith(".xlsx") || name.endsWith(".xls");

  if (!isExcel) {
    const text = await file.text();
    return parseCsv(text);
  }

  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) return [];
  const ws = wb.Sheets[firstSheet];
  if (!ws) return [];
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    raw: false,
    defval: "",
    blankrows: false,
  });
  if (aoa.length === 0) return [];
  const rawHeaders = (aoa[0] as unknown[]).map((h) => String(h ?? "").trim());
  const headers = dedupeHeaders(rawHeaders);
  const out: Record<string, string>[] = [];
  for (let i = 1; i < aoa.length; i++) {
    const row = aoa[i] as unknown[];
    const r: Record<string, string> = {};
    let hasAny = false;
    headers.forEach((h, j) => {
      const v = row[j];
      const s = v == null ? "" : String(v).trim();
      if (s !== "") hasAny = true;
      r[h] = s;
    });
    if (hasAny) out.push(r);
  }
  return out;
}

/**
 * Suffixes duplicate headers with `_2`, `_3`, etc. Excel/CSV files
 * commonly repeat headers like "Date of Birth" for applicant + co-applicant —
 * without this, the second column would overwrite the first when keyed.
 */
function dedupeHeaders(headers: string[]): string[] {
  const seen = new Map<string, number>();
  return headers.map((h) => {
    const count = seen.get(h) ?? 0;
    seen.set(h, count + 1);
    return count === 0 ? h : `${h}_${count + 1}`;
  });
}

function parseCsvRow(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQ = false;
      } else {
        cur += ch;
      }
    } else {
      if (ch === ",") {
        out.push(cur);
        cur = "";
      } else if (ch === '"' && cur === "") {
        inQ = true;
      } else {
        cur += ch;
      }
    }
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

export function parseCsv(text: string): Record<string, string>[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  if (lines.length === 0) return [];
  const headers = dedupeHeaders(parseCsvRow(lines[0]!).map((h) => h.trim()));
  const rows: Record<string, string>[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvRow(lines[i]!);
    const r: Record<string, string> = {};
    headers.forEach((h, j) => {
      r[h] = cols[j] ?? "";
    });
    rows.push(r);
  }
  return rows;
}

export function toCsv(rows: Array<Record<string, unknown>>, columns?: string[]): string {
  if (rows.length === 0) return "";
  const cols = columns ?? Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const escape = (v: unknown) => {
    if (v == null) return "";
    const s = String(v);
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const lines = [cols.join(",")];
  for (const r of rows) {
    lines.push(cols.map((c) => escape(r[c])).join(","));
  }
  return lines.join("\n");
}

export function downloadCsv(filename: string, rows: Array<Record<string, unknown>>, columns?: string[]) {
  const csv = toCsv(rows, columns);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export type XlsxSheet = {
  name: string;
  rows: Array<Record<string, unknown>>;
  columns?: string[];
};

export function downloadXlsx(filename: string, sheets: XlsxSheet[]) {
  const wb = XLSX.utils.book_new();
  if (sheets.length === 0) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["No data"]]), "Empty");
  } else {
    for (const s of sheets) {
      const cols = s.columns ?? Array.from(new Set(s.rows.flatMap((r) => Object.keys(r))));
      const data: unknown[][] = [cols];
      for (const r of s.rows) {
        data.push(cols.map((c) => (r[c] == null ? "" : r[c])));
      }
      const ws = XLSX.utils.aoa_to_sheet(data);
      const safeName = s.name.replace(/[\\/?*[\]:]/g, "_").slice(0, 31) || "Sheet";
      XLSX.utils.book_append_sheet(wb, ws, safeName);
    }
  }
  XLSX.writeFile(wb, filename);
}
