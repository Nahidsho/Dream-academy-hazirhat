import type React from 'react';
import defaultSchoolLogoAsset from '../assets/images/school_crest_logo_1796222288713.jpg';
import defaultBoyAvatarAsset from '../assets/images/student_avatar_boy_1796222287624.jpg';
import defaultGirlAvatarAsset from '../assets/images/student_avatar_girl_1796222289089.jpg';

export const DEFAULT_SCHOOL_LOGO = defaultSchoolLogoAsset;

const INLINE_CREST_FALLBACK_SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="30" fill="#1e3a8a" stroke="#facc15" stroke-width="3"/><path d="M16 26l16-8 16 8-16 8-16-8zm4 6v10c0 4 5.4 8 12 8s12-4 12-8V32l-12 6-12-6z" fill="#ffffff"/></svg>'
  );

export interface SchoolTitleImageLike {
  smallTitleImage?: string | null;
  largeTitleImage?: string | null;
}

export function getStudentAvatarFallback(gender?: string | null): string {
  return gender === 'Female' ? defaultGirlAvatarAsset : defaultBoyAvatarAsset;
}

export function handleSchoolLogoError(e: React.SyntheticEvent<HTMLImageElement>): void {
  const img = e.currentTarget;
  const step = img.dataset.fallbackStep || '';
  if (!step) {
    img.dataset.fallbackStep = 'default';
    if (img.src !== DEFAULT_SCHOOL_LOGO) {
      img.src = DEFAULT_SCHOOL_LOGO;
      return;
    }
  }
  if (img.dataset.fallbackStep !== 'svg') {
    img.dataset.fallbackStep = 'svg';
    img.src = INLINE_CREST_FALLBACK_SVG;
  }
}

/**
 * Returns the fitted school logo / small title image URL, falling back to
 * the large title image if only a banner was uploaded, or the default crest.
 */
export function getSchoolLogoUrl(source?: SchoolTitleImageLike | null): string {
  const small = (source?.smallTitleImage || '').trim();
  if (small) return small;
  const large = (source?.largeTitleImage || '').trim();
  if (large) return large;
  return DEFAULT_SCHOOL_LOGO;
}

/**
 * Returns the school's large title / header banner image URL if configured,
 * or falls back to the small logo if only that was provided.
 */
export function getSchoolBannerUrl(source?: SchoolTitleImageLike | null): string {
  const large = (source?.largeTitleImage || '').trim();
  if (large) return large;
  const small = (source?.smallTitleImage || '').trim();
  if (small) return small;
  return '';
}

/**
 * Reads any uploaded image file and proportionally fits/optimizes it inside
 * maxWidth × maxHeight via Canvas so it fits cleanly across all headers,
 * receipts, ID cards, admit cards, marksheets, and reports without distortion.
 */
export function optimizeImageFileToDataUrl(
  file: File,
  options: { maxWidth: number; maxHeight: number; quality?: number } = {
    maxWidth: 400,
    maxHeight: 400,
    quality: 0.88,
  }
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a valid image file (PNG, JPG, WebP, or SVG).'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawDataUrl) {
        reject(new Error('Empty image file.'));
        return;
      }

      if (file.type === 'image/svg+xml') {
        if (rawDataUrl.length > 350_000) {
          reject(new Error('SVG file is too large (max ~250 KB).'));
          return;
        }
        resolve(rawDataUrl);
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error('Unable to decode uploaded image.'));
      img.onload = () => {
        const srcW = img.naturalWidth || img.width || 1;
        const srcH = img.naturalHeight || img.height || 1;
        const scale = Math.min(1, options.maxWidth / srcW, options.maxHeight / srcH);
        const targetW = Math.max(1, Math.round(srcW * scale));
        const targetH = Math.max(1, Math.round(srcH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.clearRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        // Preserve transparency for PNG/WebP/GIF; use compact WebP/PNG
        const hasAlphaCandidate =
          file.type === 'image/png' || file.type === 'image/webp' || file.type === 'image/gif';
        const outputMime = hasAlphaCandidate ? 'image/webp' : 'image/jpeg';
        const encoded = canvas.toDataURL(outputMime, options.quality ?? 0.88);
        resolve(encoded);
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function getSchoolAppIconUrl(
  source?: (SchoolTitleImageLike & { appIconImage?: string | null }) | null
): string {
  const icon = (source?.appIconImage || '').trim();
  if (icon) return icon;
  const small = (source?.smallTitleImage || '').trim();
  if (small) return small;
  const large = (source?.largeTitleImage || '').trim();
  if (large) return large;
  return '/pwa-512x512.png';
}

/**
 * Converts any uploaded image file into a crisp square 512x512 PNG Data URL
 * suitable for Android launcher icons, Web App Manifest, and Play Store listing.
 */
export function optimizeSquarePngAppIcon(file: File, size = 512): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a valid image file (PNG, JPG, WebP, or SVG).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawDataUrl) {
        reject(new Error('Empty image file.'));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('Unable to decode uploaded icon image.'));
      img.onload = () => {
        const srcW = img.naturalWidth || img.width || 1;
        const srcH = img.naturalHeight || img.height || 1;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        ctx.clearRect(0, 0, size, size);
        // Contain with clean padding inside square icon
        const padding = Math.round(size * 0.04);
        const avail = size - padding * 2;
        const scale = Math.min(avail / srcW, avail / srcH);
        const drawW = Math.max(1, Math.round(srcW * scale));
        const drawH = Math.max(1, Math.round(srcH * scale));
        const offsetX = Math.round((size - drawW) / 2);
        const offsetY = Math.round((size - drawH) / 2);
        ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}
