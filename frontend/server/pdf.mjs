import {customPdf} from "./custom-pdf.mjs"
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { money } from "../src/admin/components/invoice.ts";
import { need } from "./core.mjs";

export function makePdf(s, d, t, demo,layout) {
  if(layout)return customPdf(s,d,t,demo,layout)
  const doc = new jsPDF({
    unit: "pt",
    format: "letter",
    compress: true,
    putOnlyUsedFonts: true,
  });
  const left = 30,
    right = 582,
    width = 552;
  doc.setProperties({ title: d.number + " - " + s.shop });
  doc.setLineWidth(0.65);
  function text(
    str,
    x,
    y,
    size = 9,
    align = "left",
    bold = false,
    maxWidth = 540,
  ) {
    doc.setFont("times", bold ? "bold" : "normal").setFontSize(size);
    const lines = doc.splitTextToSize(String(str), maxWidth);
    doc.text(lines, x, y, { align, lineHeightFactor: 1.15 });
    return y + lines.length * size * 1.15;
  }
  doc.rect(left, 21, width, 68);
  text("GSTIN : " + s.gstin, 33, 31, 8, "left", true, 170);
  text("Foods Lic.No. " + s.licence, 33, 41, 8);
  text(s.jurisdiction, 306, 31, 8, "center");
  text("TAX INVOICE", 306, 45, 12, "center");
  text("Ph. PhonePe / GPay " + s.phone, 579, 31, 8, "right");
  text("Email : " + s.email, 579, 41, 8, "right");
  text(s.shop, 306, 62, 17, "center");
  text(s.address, 306, 76, 11, "center");
  if (demo) text("SAMPLE ONLY - NO PAYMENT DUE", 306, 86, 8, "center", true);
  let y = text("To   " + d.buyer, 34, 101, 10, "left", true, 300);
  if (d.address) y = text(d.address, 34, y, 9, "left", false, 300);
  y = text(
    "GSTIN : " + (d.gstin || "-") + "     Ph. " + d.mobile,
    34,
    y,
    9,
    "left",
    false,
    300,
  );
  text("Inv No. " + d.number, 345, 101, 9, "left", true);
  text("Date : " + d.date.split("-").reverse().join("/"), 578, 101, 9, "right");
  y = Math.max(y, text("Memo : " + d.memo, 345, 113, 9, "left", false, 225));
  doc.rect(left, 89, width, y - 89);
  const widths = [49, 126, 68, 33, 41, 30, 29, 45, 60, 71];
  autoTable(doc, {
    startY: y,
    margin: { left, right: 30, top: 34, bottom: 35 },
    theme: "plain",
    rowPageBreak: "avoid",
    head: [
      [
        "HSN",
        "Particular",
        "Pack",
        "%GST",
        "MRP",
        "PCs",
        "Free",
        "Disc.",
        "Rate",
        "Amount",
      ],
    ],
    body: t.lines.map((l) => [
      l.hsn,
      l.label,
      l.pack,
      d.tax === "none" ? "" : l.gst,
      l.mrp,
      l.qty,
      l.free,
      l.discount,
      money(Math.round(+l.rate * 100)),
      money(l.total),
    ]),
    styles: {
      font: "times",
      fontSize: 8.5,
      textColor: 0,
      lineColor: 0,
      cellPadding: 2.5,
      overflow: "linebreak",
      lineWidth: { left: 0.5, right: 0.5 },
    },
    headStyles: { fontStyle: "bold", lineWidth: 0.6, cellPadding: 4 },
    columnStyles: Object.fromEntries(
      widths.map((cellWidth, i) => [
        i,
        { cellWidth, halign: i >= 3 ? "right" : "left" },
      ]),
    ),
    didParseCell(data) {
      if (data.column.index >= 3) data.cell.styles.halign = "right";
    },
    didDrawPage(data) {
      if (data.pageNumber > 1)
        text(s.shop + "   /   " + d.number, 30, 24, 10, "left", true);
      doc.line(left, data.cursor.y, right, data.cursor.y);
    },
  });
  y = doc.lastAutoTable.finalY;
  if (y < 292 && doc.getNumberOfPages() === 1) {
    let x = left;
    doc.setLineWidth(0.5);
    for (const w of [...widths, 0]) {
      doc.line(x, y, x, 292);
      x += w;
    }
    y = 292;
  }
  const totals = [
    ["SubTotal", t.subtotal],
    ["Add Hamali", t.hamali],
    ...(d.tax === "split"
      ? [
          ["Add sGST", t.sgst],
          ["Add cGST", t.cgst],
        ]
      : d.tax === "igst"
        ? [["Add IGST", t.tax]]
        : []),
    ...(t.adjustment ? [["Round off", t.adjustment]] : []),
    ["Total", t.total],
  ];
  const notes = [
    s.bank,
    "AC NO. " + s.account + "    IFSC " + s.ifsc,
    ...(d.tax === "none"
      ? []
      : t.breakdown.map(
          (g) =>
            g.rate / 100 +
            "% Amt : " +
            money(g.base) +
            "     GST : " +
            money(g.value),
        )),
    "Items : " +
      t.lines.length +
      "    PCs : " +
      t.qty +
      (t.free ? "    Free : " + t.free : ""),
    d.note,
  ].filter(Boolean);
  doc.setFont("times", "normal").setFontSize(9);
  const lines = notes.flatMap((v) => doc.splitTextToSize(v, 365));
  const h = Math.max(lines.length, totals.length) * 11 + 10;
  need(
    h < 655,
    422,
    "Please shorten the invoice note or reduce the number of tax groups.",
  );
  if (y + h + 40 > 760) {
    doc.addPage();
    text(s.shop + "   /   " + d.number, 30, 25, 10, "left", true);
    y = 35;
  }
  doc.setLineWidth(0.65);
  doc.rect(left, y, width, h);
  lines.forEach((line, i) => text(line, 34, y + 11 + i * 11, 9));
  totals.forEach(([k, v], i) => {
    const bold = k === "Total";
    text(k, 410, y + 11 + i * 11, 9, "left", bold);
    text(money(v), 578, y + 11 + i * 11, bold ? 10 : 9, "right", bold);
  });
  doc.rect(left, y + h, width, 38);
  text("Buyer's Sign.", 34, y + h + 11);
  text("For " + s.shop, 578, y + h + 11, 9, "right");
  return Buffer.from(doc.output("arraybuffer")).toString("base64");
}
