// Saving a chart from the browser as a picture (SVG, PNG, JPEG, PDF) or as
// its data (CSV, XLSX). Everything is built here, on the user's machine: no
// request is sent and no library is needed.

export type ExportFormat = "svg" | "png" | "jpeg" | "csv" | "xlsx" | "pdf";

/** A table to save: one header row, then rows of text or numbers (null = empty cell). */
export interface ExportTable {
  sheetName: string;
  headers: string[];
  rows: (string | number | null)[][];
}

export interface LegendEntry {
  label: string;
  color: string;
}

const encoder = new TextEncoder();
const xml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function save(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // The download has started by the next task; the address is no longer needed.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const FONT = "'Noto Sans', 'Segoe UI', Arial, sans-serif";
const TITLE_HEIGHT = 40;
const LEGEND_HEIGHT = 34;

/**
 * A stand-alone picture of the chart: white background, a title above and the
 * legend below (on screen those two are ordinary page text, outside the chart).
 */
export function chartPicture(chart: SVGSVGElement, title: string, legend: LegendEntry[]) {
  const width = chart.width.baseVal.value;
  const chartHeight = chart.height.baseVal.value;
  const height = TITLE_HEIGHT + chartHeight + LEGEND_HEIGHT;
  const entryWidth = 150;
  const legendLeft = (width - legend.length * entryWidth) / 2;
  const legendY = TITLE_HEIGHT + chartHeight + 14;
  const markup =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${FONT}" font-size="12">` +
    `<rect width="${width}" height="${height}" fill="#ffffff"/>` +
    `<text x="16" y="26" font-size="15" font-weight="600" fill="#2B2B2B">${xml(title)}</text>` +
    `<g transform="translate(0 ${TITLE_HEIGHT})">${chart.innerHTML}</g>` +
    legend
      .map((entry, i) => {
        const x = legendLeft + i * entryWidth;
        return (
          `<line x1="${x}" x2="${x + 22}" y1="${legendY}" y2="${legendY}" stroke="${entry.color}" stroke-width="1.6"/>` +
          `<circle cx="${x + 11}" cy="${legendY}" r="2.8" fill="${entry.color}"/>` +
          `<text x="${x + 28}" y="${legendY + 4}" fill="#2B2B2B">${xml(entry.label)}</text>`
        );
      })
      .join("") +
    `</svg>`;
  return { markup, width, height };
}

/** Draws the picture on a canvas, twice as large so it stays sharp when printed. */
async function toCanvas(picture: { markup: string; width: number; height: number }): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(new Blob([picture.markup], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("The chart could not be drawn"));
      image.src = url;
    });
    const scale = 2;
    const canvas = document.createElement("canvas");
    canvas.width = picture.width * scale;
    canvas.height = picture.height * scale;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("The chart could not be drawn");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const canvasBlob = (canvas: HTMLCanvasElement, type: string) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The picture could not be made"))), type, 0.92),
  );

function join(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** A one-page PDF that holds the JPEG picture, page sized to the picture. */
function pdfOf(jpeg: Uint8Array, pixelWidth: number, pixelHeight: number, pointWidth: number, pointHeight: number) {
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (data: string | Uint8Array) => {
    const bytes = typeof data === "string" ? encoder.encode(data) : data;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (id: number, body: string) => {
    offsets[id] = length;
    push(`${id} 0 obj\n${body}\nendobj\n`);
  };
  const content = `q ${pointWidth} 0 0 ${pointHeight} 0 0 cm /Im0 Do Q`;
  push("%PDF-1.4\n");
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  object(
    3,
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pointWidth} ${pointHeight}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`,
  );
  offsets[4] = length;
  push(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${pixelWidth} /Height ${pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
  );
  push(jpeg);
  push("\nendstream\nendobj\n");
  object(5, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  const xref = length;
  push(
    `xref\n0 6\n0000000000 65535 f \n` +
      [1, 2, 3, 4, 5].map((id) => `${String(offsets[id]).padStart(10, "0")} 00000 n \n`).join("") +
      `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`,
  );
  return join(parts);
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** A zip archive with its files stored as they are (no compression), which is all a small workbook needs. */
function zipOf(files: { name: string; text: string }[]) {
  const local: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.name);
    const data = encoder.encode(file.text);
    const crc = crc32(data);
    const header = new DataView(new ArrayBuffer(30));
    header.setUint32(0, 0x04034b50, true);
    header.setUint16(4, 20, true); // version needed
    header.setUint16(6, 0x0800, true); // names are UTF-8
    header.setUint16(8, 0, true); // stored
    header.setUint16(10, 0, true); // time
    header.setUint16(12, 0x21, true); // date: 1 Jan 1980
    header.setUint32(14, crc, true);
    header.setUint32(18, data.length, true);
    header.setUint32(22, data.length, true);
    header.setUint16(26, name.length, true);
    header.setUint16(28, 0, true);
    local.push(new Uint8Array(header.buffer), name, data);

    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(8, 0x0800, true);
    entry.setUint16(10, 0, true);
    entry.setUint16(12, 0, true);
    entry.setUint16(14, 0x21, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, data.length, true);
    entry.setUint32(24, data.length, true);
    entry.setUint16(28, name.length, true);
    entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const centralSize = central.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  return join([...local, ...central, new Uint8Array(end.buffer)]);
}

/** "A", "B", … "Z", "AA": the letter name of a spreadsheet column. */
function columnName(index: number): string {
  let name = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

/** A workbook with one sheet; numbers stay numbers, so they can be summed in Excel. */
function xlsxOf(table: ExportTable) {
  const cell = (value: string | number | null, column: number, row: number) => {
    const ref = `${columnName(column)}${row}`;
    if (value === null) return "";
    return typeof value === "number"
      ? `<c r="${ref}"><v>${value}</v></c>`
      : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
  };
  const rows = [table.headers, ...table.rows]
    .map((row, r) => `<row r="${r + 1}">${row.map((value, c) => cell(value, c, r + 1)).join("")}</row>`)
    .join("");
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  return zipOf([
    {
      name: "[Content_Types].xml",
      text: `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    },
    {
      name: "_rels/.rels",
      text: `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      name: "xl/workbook.xml",
      text: `${head}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xml(table.sheetName.slice(0, 31))}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      text: `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    },
    {
      name: "xl/worksheets/sheet1.xml",
      text: `${head}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="1" width="22" customWidth="1"/><col min="2" max="${table.headers.length}" width="18" customWidth="1"/></cols><sheetData>${rows}</sheetData></worksheet>`,
    },
  ]);
}

function csvOf(table: ExportTable): string {
  const field = (value: string | number | null) => {
    if (value === null) return "";
    const text = String(value);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return [table.headers, ...table.rows].map((row) => row.map(field).join(",")).join("\r\n") + "\r\n";
}

export interface ChartExport {
  /** File name without its ending. */
  fileName: string;
  /** Written above the chart in the picture formats. */
  title: string;
  legend: LegendEntry[];
  /** The chart as drawn on screen; needed for the picture formats. */
  chart: SVGSVGElement | null;
  table: ExportTable;
}

/** Builds the file in the asked format and hands it to the browser to save. */
export async function exportChart(format: ExportFormat, source: ChartExport): Promise<void> {
  const name = `${source.fileName}.${format === "jpeg" ? "jpg" : format}`;
  if (format === "csv") {
    // The leading mark tells Excel the file is UTF-8, so "°C" is read correctly.
    return save(new Blob(["﻿", csvOf(source.table)], { type: "text/csv;charset=utf-8" }), name);
  }
  if (format === "xlsx") {
    return save(
      new Blob([xlsxOf(source.table)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
      name,
    );
  }
  if (!source.chart) throw new Error("The chart is not on screen yet");
  const picture = chartPicture(source.chart, source.title, source.legend);
  if (format === "svg") {
    return save(new Blob([picture.markup], { type: "image/svg+xml;charset=utf-8" }), name);
  }
  const canvas = await toCanvas(picture);
  if (format === "png") return save(await canvasBlob(canvas, "image/png"), name);
  const jpeg = await canvasBlob(canvas, "image/jpeg");
  if (format === "jpeg") return save(jpeg, name);
  // PDF: the page is the size of the chart, at 0.75 pt per screen pixel.
  const bytes = new Uint8Array(await jpeg.arrayBuffer());
  const page = pdfOf(bytes, canvas.width, canvas.height, Math.round(picture.width * 0.75), Math.round(picture.height * 0.75));
  save(new Blob([page], { type: "application/pdf" }), name);
}
