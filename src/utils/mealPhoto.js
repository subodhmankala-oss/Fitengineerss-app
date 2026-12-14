// Shrinks a camera photo on the phone before it goes to the meal reader:
// longest side ≤ 1024 px, JPEG ~0.72 → usually 120–300 KB. Smaller photo =
// fewer AI tokens (more free checks a day) and a faster upload. Returns a
// data: URL held in memory only — never saved.
export const MAX_SIDE = 1024;

export function fitSize(w, h, max = MAX_SIDE) {
  if (!w || !h) return { width: max, height: max };
  const scale = Math.min(1, max / Math.max(w, h));
  return { width: Math.round(w * scale), height: Math.round(h * scale) };
}

async function loadImage(file) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* fall back */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function shrinkPhoto(file, { max = MAX_SIDE, quality = 0.72 } = {}) {
  const img = await loadImage(file);
  const { width, height } = fitSize(img.width, img.height, max);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, width, height);
  if (typeof img.close === 'function') img.close();
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  canvas.width = 0; canvas.height = 0;
  return dataUrl;
}

// Meal-chat plate photos loaded in this visit, by meal id: the card shows
// them, and the client's fix form reuses them instead of fetching again.
export const photoCache = new Map();
export const cachedMealPhoto = (mealId) => photoCache.get(mealId) || null;
