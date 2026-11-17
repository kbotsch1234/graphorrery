import { useEffect, useState } from "react";

// useFrameRate — the browser's frames per second, sampled every half second from requestAnimationFrame. While the force
// layout settles, a low number means the main thread (physics + draw) is the bottleneck; the P0 measurement readout.
export function useFrameRate(): number {
  const [fps, setFps] = useState(0);
  useEffect(() => {
    let raf = 0, frames = 0, start = performance.now();
    const tick = (t: number) => {
      frames++;
      if (t - start >= 500) { setFps(Math.round((frames * 1000) / (t - start))); frames = 0; start = t; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return fps;
}
