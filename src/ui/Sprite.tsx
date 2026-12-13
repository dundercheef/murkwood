import type { CSSProperties } from 'react';
import type { SpriteData } from '../tree/renderer';

// Show one frame of a GGG sprite atlas as a CSS background, sized to `size` px.
export function spriteStyle(data: SpriteData, patch: string, find: number | string, size: number): CSSProperties | undefined {
  const row = typeof find === 'number' ? data.sprites[find] : data.sprites.find((s) => s[0] === find);
  if (!row) return undefined;
  const [, ai, x, y, w, h] = row;
  const a = data.atlases[ai];
  const k = size / Math.max(w, h);
  return {
    backgroundImage: `url(${import.meta.env.BASE_URL}data/${patch}/${a.image})`,
    backgroundSize: `${a.w * k}px ${a.h * k}px`,
    backgroundPosition: `${-x * k}px ${-y * k}px`,
  };
}

export function Sprite({ data, patch, find, size, className }: { data: SpriteData; patch: string; find: number | string; size: number; className?: string }) {
  return <span className={className} style={{ display: 'inline-block', width: size, height: size, ...spriteStyle(data, patch, find, size) }} aria-hidden />;
}

export const GEM_COLOR = { str: 'var(--str)', dex: 'var(--dex)', int: 'var(--int)', none: '#8a8070' } as const;
export function Gem({ color, support }: { color: string; support?: boolean }) {
  return <i className={`gem${support ? ' support' : ''}`} style={{ ['--g' as string]: color }} aria-hidden />;
}
