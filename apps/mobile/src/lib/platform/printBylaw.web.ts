import type { PrintHtmlResult } from "./printBylaw.types";

/** 웹에서 인쇄 대화상자로 PDF 저장 (FR-F07 P1) */
export async function printHtml(html: string): Promise<PrintHtmlResult> {
  if (typeof window === "undefined") return "failed";
  const frame = window.open("", "_blank");
  if (!frame) return "failed";
  frame.document.open();
  frame.document.write(html);
  frame.document.close();
  frame.focus();
  frame.print();
  return "opened";
}
