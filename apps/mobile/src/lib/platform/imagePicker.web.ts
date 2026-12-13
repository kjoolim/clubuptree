import type { ImagePicker, PickedImage } from "./imagePicker.types";

function openFileDialog(maxCount: number): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/jpeg,image/png,image/webp,image/heic,image/heif";
    input.multiple = maxCount > 1;
    input.style.display = "none";
    const cleanup = () => {
      input.remove();
    };
    input.addEventListener("change", () => {
      const files = Array.from(input.files ?? []).slice(0, maxCount);
      cleanup();
      resolve(files);
    });
    // 취소 시 change가 안 올 수 있음 — focus로 대략 감지
    window.addEventListener(
      "focus",
      () => {
        window.setTimeout(() => {
          if (!input.files?.length) {
            cleanup();
            resolve([]);
          }
        }, 400);
      },
      { once: true },
    );
    document.body.appendChild(input);
    input.click();
  });
}

export const imagePicker: ImagePicker = {
  async pickImages(maxCount) {
    const files = await openFileDialog(Math.max(1, Math.min(30, maxCount)));
    const out: PickedImage[] = [];
    for (const file of files) {
      out.push({
        clientId: crypto.randomUUID(),
        mime: file.type || "image/jpeg",
        source: file,
        name: file.name,
      });
    }
    return out;
  },
};
