import { useEffect, useRef } from 'react';

// Torchlight on stone: one warm key light from the upper left, breathing slowly. No particles:
// the player found floating dust distracting (2026-12-14). WebGPU only; the CSS layer is the fallback.
export function Ambience() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !('gpu' in navigator) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let inst: { destroy(): void } | null = null;
    let dead = false;
    (async () => {
      const [{ createShader }, studio] = await Promise.all([
        import('shaders/js'),
        import('shaders/core/StudioBackground'),
      ]);
      if (dead) return;
      inst = await createShader(
        canvas,
        {
          components: [
            {
              type: 'StudioBackground', id: 'room',
              props: {
                color: '#16110b', keyColor: '#b07a3a', keyIntensity: 34, keySoftness: 78,
                fillColor: '#3a2a1a', fillIntensity: 6, fillSoftness: 90, fillAngle: 20,
                backColor: '#0b0806', backIntensity: 4, backSoftness: 90,
                brightness: 9, vignette: 62, center: { x: 0.18, y: 0.12 }, lightTarget: 70,
                wallCurvature: 0, ambientIntensity: 30, ambientSpeed: 0.4, seed: 7,
              },
            },
          ],
        } as never,
        {
          components: [(studio as any).default],
          disableTelemetry: true,
          onReady: () => document.body.classList.add('fx-ready'),
          onError: () => document.body.classList.remove('fx-ready'),
        } as never,
      );
      if (dead) inst?.destroy();
    })().catch(() => document.body.classList.remove('fx-ready'));
    return () => { dead = true; inst?.destroy(); document.body.classList.remove('fx-ready'); };
  }, []);
  return (
    <div className="ambience" aria-hidden>
      <div className="ambience-css" />
      <canvas ref={ref} className="ambience-gpu" />
    </div>
  );
}
