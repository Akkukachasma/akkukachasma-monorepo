import * as ExcelJS from 'exceljs';
import { cellToString } from './product-import.validator';
import { ImportLookup, LookupType, RawImportRow } from './product-import.types';

const LOOKUP_SHEET = '_lookup';
const PRODUCTS_SHEET = 'Products';

export interface ParsedWorkbook {
  rows: RawImportRow[];
  lookup: ImportLookup;
}

function normalizeHeader(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
    .replace(/[^\w]/g, '');
}

function readRows(sheet: ExcelJS.Worksheet): RawImportRow[] {
  const headers: string[] = [];
  sheet.getRow(1).eachCell((cell, col) => {
    headers[col] = normalizeHeader(cell.text);
  });

  const rows: RawImportRow[] = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const raw: RawImportRow = {};
    let hasValue = false;
    headers.forEach((header, col) => {
      if (!header) return;
      const value = row.getCell(col).value;
      if (cellToString(value)) hasValue = true;
      raw[header] = value;
    });
    if (hasValue) rows.push(raw);
  });

  return rows;
}

/**
 * Reads the hidden `_lookup` sheet written by the template. Files created
 * before this sheet existed return `present: false` and fall back to legacy
 * name matching.
 */
function readLookup(workbook: ExcelJS.Workbook): ImportLookup {
  const byType = new Map<LookupType, Map<string, string>>();
  const sheet = workbook.getWorksheet(LOOKUP_SHEET);
  if (!sheet) return { present: false, byType };

  const headers: string[] = [];
  sheet.getRow(1).eachCell((cell, col) => {
    headers[col] = normalizeHeader(cell.text);
  });

  const typeCol = headers.indexOf('type');
  const labelCol = headers.indexOf('label');
  const idCol = headers.indexOf('id');
  if (typeCol < 0 || labelCol < 0 || idCol < 0) {
    return { present: false, byType };
  }

  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const type = cellToString(row.getCell(typeCol).value) as LookupType;
    const label = cellToString(row.getCell(labelCol).value);
    const id = cellToString(row.getCell(idCol).value);
    if (!type || !label || !id) return;

    const map = byType.get(type) ?? new Map<string, string>();
    map.set(label, id);
    byType.set(type, map);
  });

  return { present: true, byType };
}

export async function readProductRows(
  filePath: string,
): Promise<ParsedWorkbook> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);

  const sheet =
    workbook.getWorksheet(PRODUCTS_SHEET) ??
    workbook.worksheets.find((worksheet) => worksheet.name !== LOOKUP_SHEET);

  return {
    rows: sheet ? readRows(sheet) : [],
    lookup: readLookup(workbook),
  };
}
