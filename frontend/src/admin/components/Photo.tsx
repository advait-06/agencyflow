import { useState } from "react";
export function Photo({ change }: { change: (url: string) => void }) {
  const [message, set] = useState("");
  async function upload(file: File) {
    set("Preparing photo…");
    try {
      if (file.size > 12 * 1024 * 1024) throw Error();
      const image = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      for (const size of [960, 720, 480, 320]) {
        const scale = Math.min(1, size / Math.max(image.width, image.height));
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        const url = canvas.toDataURL("image/jpeg", 0.82);
        if (url.length < 190000) {
          image.close();
          change(url);
          set("Ready to save");
          return;
        }
      }
      throw Error();
    } catch {
      set("Choose a JPEG, PNG or WebP up to 12 MB.");
    }
  }
  return (
    <label className="block text-sm font-medium">
      Upload photo
      <input
        type="file"
        className="my-2 block w-full text-sm file:rounded-lg file:border-0 file:bg-emerald-50 file:p-2 file:text-emerald-800"
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void upload(f);
        }}
      />
      <span role="status">{message}</span>
    </label>
  );
}
