import type { Area } from 'react-easy-crop';

function createImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.addEventListener('load', () => resolve(image));
    image.addEventListener('error', (error) => reject(error));
    image.setAttribute('crossOrigin', 'anonymous');
    image.src = url;
  });
}

const MAX_OUTPUT_WIDTH_PX = 1200;

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

/**
 * Recorta a imagem na área selecionada, limita a largura máxima para economia de
 * armazenamento/banda e exporta em WebP (com fallback para JPEG).
 */
export async function getCroppedImageBlob(
  imageSrc: string,
  pixelCrop: Area,
  targetWidth: number,
  targetHeight: number
): Promise<Blob> {
  const image = await createImage(imageSrc);

  const scale =
    targetWidth > MAX_OUTPUT_WIDTH_PX ? MAX_OUTPUT_WIDTH_PX / targetWidth : 1;
  const finalWidth = Math.round(targetWidth * scale);
  const finalHeight = Math.round(targetHeight * scale);

  const canvas = document.createElement('canvas');
  canvas.width = finalWidth;
  canvas.height = finalHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Não foi possível inicializar o canvas para ajuste da imagem.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  ctx.drawImage(
    image,
    pixelCrop.x,
    pixelCrop.y,
    pixelCrop.width,
    pixelCrop.height,
    0,
    0,
    finalWidth,
    finalHeight
  );

  const webpBlob = await canvasToBlob(canvas, 'image/webp', 0.8);
  if (webpBlob && webpBlob.type === 'image/webp') {
    return webpBlob;
  }

  const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', 0.82);
  if (!jpegBlob) {
    throw new Error('Falha ao gerar imagem ajustada.');
  }
  return jpegBlob;
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/**
 * Redimensiona e comprime uma foto extra (até maxWidth px) em WebP/JPEG para
 * reduzir consumo de banda e Firebase Storage sem exigir recorte manual.
 */
export async function compressImageFile(
  file: File,
  maxWidth = MAX_OUTPUT_WIDTH_PX
): Promise<Blob> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await createImage(objectUrl);
    const scale = image.width > maxWidth ? maxWidth / image.width : 1;
    const finalWidth = Math.max(1, Math.round(image.width * scale));
    const finalHeight = Math.max(1, Math.round(image.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = finalWidth;
    canvas.height = finalHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Não foi possível processar a imagem.');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, finalWidth, finalHeight);

    const webpBlob = await canvasToBlob(canvas, 'image/webp', 0.8);
    if (webpBlob && webpBlob.type === 'image/webp') {
      return webpBlob;
    }

    const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', 0.82);
    if (!jpegBlob) {
      throw new Error('Falha ao comprimir a imagem.');
    }
    return jpegBlob;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
