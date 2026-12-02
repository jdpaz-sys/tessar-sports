const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const ALLOWED_IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);

export const MAX_RAW_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MiB antes de optimizar
export const MAX_BACKEND_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MiB límite Go (db.MaxImageBytes)
const MAX_DIMENSION_PX = 1600;
const TARGET_MAX_COMPRESSED_BYTES = 300 * 1024; // ~300 KB objetivo para redes móviles

export interface CompressedImageResult {
  file: File;
  width: number;
  height: number;
  originalBytes: number;
  compressedBytes: number;
  mimeType: string;
}

function getLowerExtension(fileName: string): string {
  const dotIndex = fileName.lastIndexOf(".");
  if (dotIndex < 0) {
    return "";
  }
  return fileName.slice(dotIndex).toLowerCase();
}

export function validateRawImageFile(file: File): string | null {
  if (!file || file.size <= 0) {
    return "El archivo seleccionado está vacío.";
  }

  const ext = getLowerExtension(file.name);
  const mime = file.type.toLowerCase();

  const hasValidMime = ALLOWED_IMAGE_MIME_TYPES.has(mime);
  const hasValidExt = ALLOWED_IMAGE_EXTENSIONS.has(ext);

  if (!hasValidMime || !hasValidExt) {
    return "Formato no permitido. Sube únicamente imágenes JPG, PNG o WebP.";
  }

  if (file.size > MAX_RAW_UPLOAD_BYTES) {
    return "La imagen original supera los 15 MB. Selecciona una foto más liviana.";
  }

  return null;
}

function loadImageElement(objectUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error("No se pudo decodificar la imagen seleccionada."));
    img.src = objectUrl;
  });
}

function canvasToBlobAsync(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

function replaceFileExtension(fileName: string, newExt: string): string {
  const cleanBase = fileName
    .replace(/\.[^.]+$/, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${cleanBase || "complejo-foto"}${newExt}`;
}

export async function compressImageForUpload(
  sourceFile: File
): Promise<CompressedImageResult> {
  const validationError = validateRawImageFile(sourceFile);
  if (validationError) {
    throw new Error(validationError);
  }

  const tempUrl = URL.createObjectURL(sourceFile);
  try {
    const img = await loadImageElement(tempUrl);
    const naturalWidth = img.naturalWidth || img.width;
    const naturalHeight = img.naturalHeight || img.height;

    if (naturalWidth < 1 || naturalHeight < 1) {
      throw new Error("Dimensiones de imagen inválidas.");
    }

    const longestSide = Math.max(naturalWidth, naturalHeight);
    const scale =
      longestSide > MAX_DIMENSION_PX ? MAX_DIMENSION_PX / longestSide : 1;
    const targetWidth = Math.max(1, Math.round(naturalWidth * scale));
    const targetHeight = Math.max(1, Math.round(naturalHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Tu navegador no permitió procesar la imagen.");
    }

    // Fondo blanco preventivo por si hace fallback a JPEG desde un PNG transparente
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const qualities = [0.82, 0.72, 0.62, 0.52] as const;
    let chosenBlob: Blob | null = null;
    let chosenMime = "image/webp";
    let chosenExt = ".webp";

    const probeWebp = await canvasToBlobAsync(canvas, "image/webp", qualities[0]).catch(() => null);
    const supportsWebp =
      probeWebp !== null && probeWebp.type === "image/webp" && probeWebp.size > 0;

    if (supportsWebp && probeWebp) {
      chosenBlob = probeWebp;
      if (chosenBlob.size > TARGET_MAX_COMPRESSED_BYTES) {
        for (const q of qualities.slice(1)) {
          const candidate = await canvasToBlobAsync(canvas, "image/webp", q);
          if (candidate?.type === "image/webp" && candidate.size > 0) {
            chosenBlob = candidate;
            if (candidate.size <= TARGET_MAX_COMPRESSED_BYTES) {
              break;
            }
          }
        }
      }
    } else {
      chosenMime = "image/jpeg";
      chosenExt = ".jpg";
      for (const q of qualities) {
        const candidate = await canvasToBlobAsync(canvas, "image/jpeg", q);
        if (candidate?.type === "image/jpeg" && candidate.size > 0) {
          chosenBlob = candidate;
          if (candidate.size <= TARGET_MAX_COMPRESSED_BYTES) {
            break;
          }
        }
      }
    }

    if (!chosenBlob || chosenBlob.size === 0) {
      throw new Error("No fue posible optimizar la imagen en este dispositivo.");
    }

    if (chosenBlob.size > MAX_BACKEND_IMAGE_BYTES) {
      throw new Error(
        "La imagen optimizada aún supera el límite máximo de 5 MB del servidor."
      );
    }

    const optimizedFile = new File(
      [chosenBlob],
      replaceFileExtension(sourceFile.name, chosenExt),
      {
        type: chosenMime,
        lastModified: Date.now(),
      }
    );

    return {
      file: optimizedFile,
      width: targetWidth,
      height: targetHeight,
      originalBytes: sourceFile.size,
      compressedBytes: optimizedFile.size,
      mimeType: chosenMime,
    };
  } finally {
    URL.revokeObjectURL(tempUrl);
  }
}

export function formatFileSizeKb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 KB";
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
