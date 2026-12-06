import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { currencyDecimals } from "@/lib/currencies";
import { formatDate } from "@/lib/utils";
import { transactionLabels } from "@/lib/transaction-meta";
import type { Transaction } from "@/types";

export interface ReceiptParties {
  senderName?: string;
  recipientName?: string;
  senderAccount?: string;
  recipientAccount?: string;
}

type Color = [number, number, number];
const navy: Color = [18, 39, 62];
const mint: Color = [86, 219, 173];
const muted: Color = [101, 116, 133];
const line: Color = [225, 233, 239];
const statuses: Record<Transaction["status"], { label: string; fill: Color; ink: Color }> = {
  completed: { label: "Completed", fill: [210, 247, 230], ink: [20, 102, 67] },
  pending: { label: "Pending", fill: [255, 235, 191], ink: [133, 82, 12] },
  failed: { label: "Failed", fill: [255, 221, 221], ink: [158, 43, 48] },
  cancelled: { label: "Cancelled", fill: [255, 221, 221], ink: [158, 43, 48] },
  scheduled: { label: "Scheduled", fill: [223, 230, 255], ink: [67, 76, 145] },
  reversed: { label: "Reversed", fill: [225, 234, 242], ink: [68, 87, 107] },
};

/** ISO codes keep supported currencies legible with the PDF's standard font. */
export function receiptAmount(amount: number, currency: string) {
  const decimals = currencyDecimals(currency);
  return `${currency} ${new Intl.NumberFormat("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(amount)}`;
}

export function receiptFilename(reference: string) {
  const safe = reference.replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 90) || "transaction";
  return `receipt-${safe}.pdf`;
}

/** Build locally: no remote logo/font request, account balance or invented verification stamp. */
export function buildReceiptPdf(transaction: Transaction, parties: ReceiptParties = {}) {
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: false });
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const margin = 14;
  const content = width - 2 * margin;
  const right = width - margin;
  const status = statuses[transaction.status];
  const generated = formatDate(new Date(), { dateStyle: "medium", timeStyle: "short" });
  const text = (value: string, x: number, y: number, size: number, color: Color, bold = false, align: "left" | "right" = "left") => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size); doc.setCharSpace(0); doc.setTextColor(...color);
    doc.text(value, x, y, { align });
  };
  const logo = (x: number, y: number, dark: boolean) => {
    doc.setFillColor(...(dark ? mint : navy));
    doc.roundedRect(x, y, 11, 11, 3, 3, "F");
    doc.setLineWidth(0.9); doc.setDrawColor(...(dark ? navy : [255, 255, 255] as Color));
    doc.line(x + 2.5, y + 8, x + 2.5, y + 3);
    doc.line(x + 2.5, y + 3, x + 6, y + 7);
    doc.line(x + 6, y + 7, x + 6, y + 3);
    doc.line(x + 6, y + 3, x + 9, y + 8);
    text("NovaBank", x + 15, y + 7.6, 17, dark ? [255, 255, 255] : navy, true);
  };
  doc.setProperties({ title: "NovaBank Transaction Receipt", subject: "Transaction receipt", creator: "NovaBank" });
  doc.setFillColor(...navy);
  doc.roundedRect(margin, 14, content, 78, 6, 6, "F");
  logo(22, 22, true);
  text("TRANSACTION RECEIPT", right - 8, 27, 8.5, [213, 230, 240], true, "right");
  text(transaction.direction === "credit" ? "AMOUNT RECEIVED" : "AMOUNT SENT", 22, 47, 8, [190, 213, 224], true);
  const amount = `${transaction.direction === "credit" ? "+" : "-"} ${receiptAmount(transaction.amount, transaction.currency)}`;
  doc.setFont("helvetica", "bold"); doc.setFontSize(28);
  const amountSize = Math.min(28, 28 * 116 / Math.max(116, doc.getTextWidth(amount)));
  text(amount, 22, 63, amountSize, [255, 255, 255], true);
  doc.setFillColor(...status.fill);
  doc.roundedRect(right - 49, 45, 41, 11, 5.5, 5.5, "F");
  doc.setFontSize(9); doc.setFont("helvetica", "bold");
  const statusWidth = doc.getTextWidth(status.label);
  text(status.label, right - 28.5 - statusWidth / 2, 52, 9, status.ink, true);
  doc.setDrawColor(58, 79, 98); doc.setLineWidth(0.25);
  doc.line(22, 72, right - 8, 72);
  text(transactionLabels[transaction.type] || "Transaction", 22, 83, 10, [225, 238, 244]);
  text(formatDate(transaction.createdAt, { dateStyle: "medium", timeStyle: "short" }), right - 8, 83, 8.5, [225, 238, 244], false, "right");

  const tableEnd = () => (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 100;
  const nextSection = (minimum: number) => {
    const y = tableEnd() + 10;
    if (y + minimum <= height - 28) return y;
    doc.addPage(); return 34;
  };
  autoTable(doc, {
    startY: 101, theme: "plain", margin: { left: margin, right: margin, top: 34, bottom: 28 }, tableWidth: content,
    head: [["FROM", "TO"]],
    body: [[
      [parties.senderName || "Not provided", parties.senderAccount || ""].filter(Boolean).join("\n"),
      [parties.recipientName || "Not provided", parties.recipientAccount || transaction.counterpartyAccount || ""].filter(Boolean).join("\n"),
    ]],
    styles: { font: "helvetica", fontSize: 11, textColor: navy, fillColor: [243, 248, 250], cellPadding: { top: 5, bottom: 6, left: 8, right: 8 }, overflow: "linebreak" },
    headStyles: { fontSize: 8, textColor: muted, cellPadding: { top: 5, bottom: 0, left: 8, right: 8 }, fontStyle: "bold" },
    columnStyles: { 0: { cellWidth: content / 2 }, 1: { cellWidth: content / 2 } },
  });

  const detailsY = nextSection(25);
  doc.setFillColor(...mint); doc.roundedRect(margin, detailsY - 3.7, 1.3, 5, 0.6, 0.6, "F");
  text("Transaction details", margin + 4.5, detailsY, 11, navy, true);
  const rows: [string, string][] = [
    ["Reference number", transaction.reference],
    ["Transaction ID", transaction.id],
    ["Description", transaction.description],
  ];
  if (transaction.recipientBank) rows.push(["Recipient bank", transaction.recipientBank]);
  rows.push(["Processing fee", receiptAmount(transaction.fee ?? 0, transaction.currency)], ["Currency", transaction.currency]);
  autoTable(doc, {
    startY: detailsY + 5, body: rows, theme: "plain", tableWidth: content,
    margin: { left: margin, right: margin, top: 34, bottom: 28 }, rowPageBreak: "auto",
    styles: { font: "helvetica", fontSize: 9.5, textColor: navy, overflow: "linebreak", lineColor: line, lineWidth: { bottom: 0.2 }, cellPadding: { top: 4, bottom: 4, left: 6, right: 6 } },
    columnStyles: { 0: { cellWidth: 43, fontSize: 8.5, fontStyle: "bold", textColor: muted }, 1: { cellWidth: content - 43 } },
  });
  if (transaction.note?.trim()) {
    const warning = transaction.noteType === "warning";
    const color: Color = warning ? [135, 83, 20] : [27, 101, 84];
    const fill: Color = warning ? [255, 248, 231] : [235, 249, 243];
    autoTable(doc, {
      startY: nextSection(26), head: [[warning ? "Warning" : "Note"]], body: [[transaction.note]], theme: "plain", tableWidth: content,
      margin: { left: margin, right: margin, top: 34, bottom: 28 }, rowPageBreak: "auto", showHead: "everyPage",
      styles: { font: "helvetica", textColor: color, fillColor: fill, fontSize: 9.5, overflow: "linebreak", cellPadding: { top: 3, bottom: 5, left: 6, right: 6 } },
      headStyles: { fontStyle: "bold", fontSize: 10, cellPadding: { top: 5, bottom: 0, left: 6, right: 6 } },
    });
  }
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    if (page > 1) {
      logo(margin, 12, false);
      text("Transaction receipt - continued", right, 20, 8.5, muted, false, "right");
      doc.setDrawColor(...line); doc.setLineWidth(0.2); doc.line(margin, 28, right, 28);
    }
    doc.setDrawColor(...line); doc.setLineWidth(0.2); doc.line(margin, height - 20, right, height - 20);
    text("novabankofficial.app", margin, height - 14, 8, navy, true);
    text(`Page ${page} of ${pages}`, right, height - 14, 8, muted, false, "right");
    text(`Generated ${generated}`, margin, height - 9, 7, muted);
  }
  return doc;
}
