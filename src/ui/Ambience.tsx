import { useEffect, useRef } from 'react';

// Torchlight on stone: one warm key from the upper left and slow, dim dust drifting through it.
// From the Tidepatch lesson: StudioBackground + dim FloatingParticles reads as dust in lamp light,
// where an aurora reads cold and digital. WebGPU only, so the CSS layer under it is the real fallback.
export function Ambience() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !('gpu' in navigator) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let inst: { destroy(): void } | null = null;
    let dead = false;
    (async () => {
      const [{ createShader }, studio, dust] = await Promise.all([
        import('shaders/js'),
        import('shaders/core/StudioBackground'),
        import('shaders/core/FloatingParticles'),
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
            {
              type: 'FloatingParticles', id: 'dust',
              props: {
                particleColor: '#e2b878', count: 140, particleSize: 0.7, softness: 0.7, speed: 0.04,
                angle: 75, speedVariance: 0.6, angleVariance: 50, randomness: 0.8, twinkle: 0.35, cursorStrength: 0,
              },
            },
          ],
        } as never,
        {
          components: [(studio as any).default, (dust as any).default],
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
