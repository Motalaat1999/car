import ExcelJS from 'exceljs';

export interface ExcelColumn {
  header: string;
  key: string;
  width?: number;
  numFmt?: string;
}

export interface ExcelExportOptions {
  sheetName: string;
  title?: string;
  columns: ExcelColumn[];
  rows: Array<Record<string, string | number | boolean | Date | null | undefined>>;
}

/**
 * Generates an RTL Arabic-ready Excel (.xlsx) workbook buffer using ExcelJS.
 */
export async function buildRtlExcelBuffer(options: ExcelExportOptions): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'AutoERP';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(options.sheetName.slice(0, 31), {
    views: [{ rightToLeft: true }],
  });

  sheet.columns = options.columns.map((col) => ({
    header: col.header,
    key: col.key,
    width: col.width ?? 20,
    style: col.numFmt ? { numFmt: col.numFmt } : undefined,
  }));

  if (options.title) {
    sheet.insertRow(1, [options.title]);
    const lastCol = Math.max(1, options.columns.length);
    sheet.mergeCells(1, 1, 1, lastCol);
    const titleCell = sheet.getCell(1, 1);
    titleCell.font = { size: 14, bold: true, color: { argb: 'FF0F172A' } };
    titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
    sheet.getRow(1).height = 28;
  }

  const headerRowIndex = options.title ? 2 : 1;
  const headerRow = sheet.getRow(headerRowIndex);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F172A' },
  };
  headerRow.alignment = { horizontal: 'center', vertical: 'middle' };
  headerRow.height = 24;

  for (const row of options.rows) {
    sheet.addRow(row);
  }

  sheet.eachRow((row, rowNumber) => {
    if (rowNumber > headerRowIndex) {
      row.alignment = { horizontal: 'right', vertical: 'middle' };
    }
    row.eachCell((cell) => {
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
    });
  });

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export function excelResponse(buffer: Buffer, filename: string): Response {
  const safeName = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(safeName)}`,
      'Cache-Control': 'no-store',
    },
  });
}
