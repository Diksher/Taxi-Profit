import type { CropRegion } from "./crop-selector";

export async function preprocessImage(file: File, crop?: CropRegion): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const maxDimension = 2400;
  const sourceX = crop ? Math.round(crop.x * bitmap.width) : 0;
  const sourceY = crop ? Math.round(crop.y * bitmap.height) : 0;
  const sourceWidth = crop ? Math.max(1, Math.round(crop.width * bitmap.width)) : bitmap.width;
  const sourceHeight = crop ? Math.max(1, Math.round(crop.height * bitmap.height)) : bitmap.height;
  const scale = Math.min(2, maxDimension / Math.max(sourceWidth, sourceHeight));
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) {
    bitmap.close();
    throw new Error("Не удалось подготовить изображение для распознавания");
  }

  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, width, height);
  bitmap.close();

  const image = context.getImageData(0, 0, width, height);
  const pixels = image.data;
  for (let index = 0; index < pixels.length; index += 4) {
    const gray = Math.round(pixels[index] * 0.299 + pixels[index + 1] * 0.587 + pixels[index + 2] * 0.114);
    const contrast = Math.max(0, Math.min(255, (gray - 128) * 1.22 + 128));
    pixels[index] = contrast;
    pixels[index + 1] = contrast;
    pixels[index + 2] = contrast;
  }
  context.putImageData(image, 0, 0);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Не удалось подготовить изображение"));
    }, "image/png");
  });
}

export async function sha256File(file: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function sha256Text(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
