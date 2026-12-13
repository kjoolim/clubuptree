/** 웹: 서명 URL·blob URL을 파일로 저장 (FR-G08 개별 저장) */
export async function saveImageFromUrl(
  url: string,
  fileName = "photo.jpg",
): Promise<"downloaded" | "failed"> {
  try {
    if (typeof document === "undefined") return "failed";
    const res = await fetch(url);
    if (!res.ok) return "failed";
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objectUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    return "downloaded";
  } catch {
    return "failed";
  }
}
