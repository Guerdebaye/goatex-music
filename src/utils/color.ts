export interface ArtworkPalette {
  accent: string;
  rgb: string; // "r, g, b"
  secondaryRgb: string;
}

const DEFAULT_PALETTE: ArtworkPalette = {
  accent: '#2F7BFF',
  rgb: '47, 123, 255',
  secondaryRgb: '56, 232, 255',
};

/**
 * Offline multi-tone dominant color extraction from cover art data URL.
 */
export function extractArtworkPalette(dataUrl?: string): Promise<ArtworkPalette> {
  if (!dataUrl) return Promise.resolve(DEFAULT_PALETTE);

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 28;
        canvas.height = 28;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(DEFAULT_PALETTE);
        ctx.drawImage(img, 0, 0, 28, 28);
        const data = ctx.getImageData(0, 0, 28, 28).data;

        let bestScore = -1;
        let best = [47, 123, 255];
        let secondScore = -1;
        let second = [56, 232, 255];

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const sat = max === 0 ? 0 : (max - min) / max;
          const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
          if (lum < 0.16 || lum > 0.86) continue;

          const lumWeight = 1 - Math.abs(lum - 0.52) * 1.6;
          const score = sat * 1.85 + Math.max(0, lumWeight);

          if (score > bestScore) {
            bestScore = score;
            best = [r, g, b];
          } else if (score > secondScore) {
            const dist = Math.abs(r - best[0]) + Math.abs(g - best[1]) + Math.abs(b - best[2]);
            if (dist > 110) {
              secondScore = score;
              second = [r, g, b];
            }
          }
        }

        resolve({
          accent: `rgb(${best[0]}, ${best[1]}, ${best[2]})`,
          rgb: `${best[0]}, ${best[1]}, ${best[2]}`,
          secondaryRgb: `${second[0]}, ${second[1]}, ${second[2]}`,
        });
      } catch {
        resolve(DEFAULT_PALETTE);
      }
    };
    img.onerror = () => resolve(DEFAULT_PALETTE);
    img.src = dataUrl;
  });
}
