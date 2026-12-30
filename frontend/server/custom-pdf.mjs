import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { money } from "../src/admin/components/invoice.ts";
export function customPdf(s, d, t, demo, l) {
  const doc = new jsPDF({
    unit: "pt",
    format: l.paper,
    compress: true,
    putOnlyUsedFonts: true,
  });
  const margin = 23,
    width = doc.internal.pageSize.getWidth() - 2 * margin;
  const size = l.paper === "a5" ? 8 : 9;
  const style = {
    font: l.font,
    fontSize: size,
    textColor: 25,
    cellPadding: 4,
    overflow: "linebreak",
  };
  const cell = (content, styles = {}) => ({ content, styles });
  const bold = { fontStyle: "bold" };
  let y = margin;
  function block(body, options = {}) {
    autoTable(doc, {
      theme: "plain",
      styles: style,
      startY: y,
      body,
      rowPageBreak: "avoid",
      margin: { left: margin, right: margin, top: 36, bottom: 32 },
      ...options,
    });
    y = doc.lastAutoTable.finalY + 6;
  }
  const line = (label, v) => (v ? label + " " + v : "");
  const join = (...a) => a.filter(Boolean).join("   ");
  const address = [
    s.address,
    join(line("GSTIN", s.gstin), line("Licence", s.licence)),
    join(s.phone, s.email, s.jurisdiction),
  ]
    .filter(Boolean)
    .join("\n");
  const align = { halign: l.align };
  block([
    [cell(l.title, { ...align, ...bold, textColor: l.color, fontSize: 12 })],
    [cell(s.shop, { ...align, ...bold, fontSize: 16 })],
    [cell(address, align)],
    ...(demo
      ? [[cell("SAMPLE ONLY - NO PAYMENT DUE", { ...bold, halign: "center" })]]
      : []),
  ]);
  block(
    [
      [
        [
          l.buyer + "  " + d.buyer,
          d.address,
          join(line("GSTIN", d.gstin), line("Ph.", d.mobile)),
        ]
          .filter(Boolean)
          .join("\n"),
        cell(
          ["No. " + d.number, d.date.split("-").reverse().join("/"), d.memo]
            .filter(Boolean)
            .join("\n"),
          { halign: "right" },
        ),
      ],
    ],
    {
      styles: { ...style, fillColor: [244, 246, 246] },
      columnStyles: { 0: { cellWidth: width * 0.59 } },
    },
  );
  const keys = [...l.order];
  for (const k of ["discount", "free", "gst"])
    if (
      !keys.includes(k) &&
      t.lines.some((r) => +r[k] > 0) &&
      (k !== "gst" || d.tax !== "none")
    )
      keys.splice(keys.indexOf("total"), 0, k);
  const weights = {
    label: 24,
    hsn: 9,
    pack: 12,
    gst: 7,
    mrp: 8,
    qty: 6,
    free: 6,
    discount: 9,
    rate: 11,
    total: 13,
  };
  const sum = keys.reduce((n, k) => n + weights[k], 0);
  block(
    t.lines.map((r) =>
      keys.map((k) =>
        k === "total"
          ? money(r.total)
          : k === "rate"
            ? money(Math.round(+r.rate * 100))
            : k === "gst" && d.tax === "none"
              ? ""
              : r[k],
      ),
    ),
    {
      theme: l.grid ? "grid" : "striped",
      head: [keys.map((k) => l.labels[k])],
      headStyles: { fillColor: l.color, textColor: 255, fontStyle: "bold" },
      styles: { ...style, fontSize: size - 1, cellPadding: 2.5 },
      columnStyles: Object.fromEntries(
        keys.map((k, i) => [
          i,
          {
            cellWidth: (width * weights[k]) / sum,
            halign: ["label", "pack", "hsn"].includes(k) ? "left" : "right",
          },
        ]),
      ),
    },
  );
  const totals = [
    ["Subtotal", t.subtotal],
    [l.charge, t.hamali],
    ...(d.tax === "split"
      ? [
          ["SGST", t.sgst],
          ["CGST", t.cgst],
        ]
      : d.tax === "igst"
        ? [["IGST", t.tax]]
        : []),
    ...(t.adjustment ? [["Round off", t.adjustment]] : []),
    ["Total (INR)", t.total],
  ];
  const notes = [
    s.bank,
    line("A/c", s.account),
    line("IFSC", s.ifsc),
    "Units " + t.qty + (t.free ? "  Free " + t.free : ""),
    ...(d.tax === "none"
      ? []
      : t.breakdown.map(
          (x) =>
            x.rate / 100 + "% on " + money(x.base) + "  GST " + money(x.value),
        )),
    d.note,
    l.terms,
  ].filter(Boolean);
  block(
    [
      [
        notes.join("\n"),
        cell(totals.map(([k, v]) => k + "   " + money(v)).join("\n"), {
          ...bold,
          halign: "right",
        }),
      ],
    ],
    { columnStyles: { 0: { cellWidth: width * 0.54 } } },
  );
  block(
    [
      [
        "Buyer's signature",
        cell("For " + s.shop + "\n\n" + l.signature, { halign: "right" }),
      ],
    ],
    { styles: { ...style, lineWidth: 0.3, lineColor: l.color } },
  );
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont(l.font, "normal").setFontSize(8).setTextColor(60);
    if (i > 1) doc.text(s.shop.slice(0, 40) + " / " + d.number, margin, 22);
    doc.text(
      i + " / " + pages,
      margin + width,
      doc.internal.pageSize.getHeight() - 14,
      { align: "right" },
    );
  }
  return Buffer.from(doc.output("arraybuffer")).toString("base64");
}
