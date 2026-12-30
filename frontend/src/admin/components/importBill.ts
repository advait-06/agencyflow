import { infer } from "./layout";
import pdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import workerPath from "tesseract.js/dist/worker.min.js?url";
import corePath from "tesseract.js-core/tesseract-core-lstm.wasm.js?url";
export async function readBill(file: File, progress: (s: string) => void) {
  if (file.size > 12 * 1024 * 1024) throw Error("Choose a file under 12 MB.");
  const canvas = document.createElement("canvas");
  let text = "";
  if (file.type === "application/pdf") {
    const pdf = await import("pdfjs-dist");
    pdf.GlobalWorkerOptions.workerSrc = pdfWorker;
    const task = pdf.getDocument({
      data: await file.arrayBuffer(),
    });
    try {
      const page = await (await task.promise).getPage(1);
      const unit = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({
        scale: 1900 / Math.max(unit.width, unit.height),
      });
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await page.render({ canvas, viewport }).promise;
      const rows = new Map<number, { x: number; s: string }[]>();
      for (const item of (await page.getTextContent()).items)
        if ("str" in item) {
          const y = Math.round(item.transform[5] / 4);
          if (!rows.has(y)) rows.set(y, []);
          rows.get(y)!.push({ x: item.transform[4], s: item.str });
        }
      text = [...rows.values()]
        .map((row) =>
          row
            .sort((a, b) => a.x - b.x)
            .map((i) => i.s)
            .join(" "),
        )
        .join("\n");
    } finally {
      await task.destroy();
    }
  } else {
    const img = await createImageBitmap(file);
    const scale = Math.min(1, 1900 / Math.max(img.width, img.height));
    canvas.width = img.width * scale;
    canvas.height = img.height * scale;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    img.close();
  }
  const ratio = canvas.width / canvas.height;
  let result = infer(text, ratio);
  if (result.matched < 3) {
    progress("Reading scanned headings on this device…");
    try {
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker("eng", 1, {
        workerPath,
        corePath,
        langPath: location.origin + "/recognition",
        gzip: false,
        workerBlobURL: false,
      });
      try {
        result = infer((await worker.recognize(canvas)).data.text, ratio);
      } finally {
        await worker.terminate();
      }
    } catch {
      progress(
        "Text recognition unavailable. Use the reference to set columns.",
      );
    }
  }
  return { ...result, image: canvas.toDataURL("image/jpeg", 0.85) };
}
