import { useState, useEffect } from 'react';

/**
 * Hook to animate a numeric value smoothly from 0 to target over durationMs.
 */
export function useCountUp(target: number, durationMs: number = 600): number {
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    if (typeof target !== 'number' || isNaN(target)) {
      setCurrent(0);
      return;
    }
    if (target === 0) {
      setCurrent(0);
      return;
    }

    let startTimestamp: number | null = null;
    let animationFrameId: number;

    const step = (timestamp: number) => {
      if (!startTimestamp) startTimestamp = timestamp;
      const progress = Math.min((timestamp - startTimestamp) / durationMs, 1);
      // Cubic ease-out
      const easeProgress = 1 - Math.pow(1 - progress, 3);
      setCurrent(Math.round(easeProgress * target));

      if (progress < 1) {
        animationFrameId = requestAnimationFrame(step);
      }
    };

    animationFrameId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(animationFrameId);
  }, [target, durationMs]);

  return current;
}

