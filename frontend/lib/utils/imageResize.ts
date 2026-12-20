/**
 * Client-side image downscaling before upload.
 *
 * Phone photos weigh several megabytes; the booking catalog only needs a
 * card-sized picture. Any failure returns the original file untouched.
 */

/** Largest side kept, in pixels */
export const CATALOG_PHOTO_MAX_SIDE = 1200;

/** Scale `width` x `height` down so the largest side is at most `maxSide` (never upscales) */
export const fitWithin = (width: number, height: number, maxSide: number): { width: number; height: number } => {
    const largest = Math.max(width, height);
    if (!Number.isFinite(largest) || largest <= 0 || maxSide <= 0 || largest <= maxSide) {
        return { width: Math.round(width), height: Math.round(height) };
    }
    const ratio = maxSide / largest;
    return { width: Math.max(1, Math.round(width * ratio)), height: Math.max(1, Math.round(height * ratio)) };
};

const loadImage = (file: File): Promise<HTMLImageElement> =>
    new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read image')); };
        img.src = url;
    });

/**
 * Re-encode a photo as JPEG with its largest side capped at `maxSide`.
 * SVG and GIF files, and photos already small enough, are returned as is.
 */
export async function downscaleImage(file: File, maxSide: number = CATALOG_PHOTO_MAX_SIDE, quality = 0.82): Promise<File> {
    if (typeof document === 'undefined' || !file.type.startsWith('image/') || file.type === 'image/svg+xml' || file.type === 'image/gif') {
        return file;
    }
    try {
        const img = await loadImage(file);
        const target = fitWithin(img.naturalWidth, img.naturalHeight, maxSide);
        if (target.width === img.naturalWidth && target.height === img.naturalHeight && file.size <= 400 * 1024) {
            return file;
        }
        const canvas = document.createElement('canvas');
        canvas.width = target.width;
        canvas.height = target.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return file;
        // JPEG has no transparency: paint a white background first
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, target.width, target.height);
        ctx.drawImage(img, 0, 0, target.width, target.height);
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
        if (!blob || blob.size >= file.size) return file;
        const name = file.name.replace(/\.[^.]+$/, '') || 'photo';
        return new File([blob], `${name}.jpg`, { type: 'image/jpeg' });
    } catch {
        return file;
    }
}
