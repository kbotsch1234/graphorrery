import { useEffect, useRef, useState, type CSSProperties, type MutableRefObject } from "react";

// useStoredHeight — keeps the height the user gives a CSS-resizable frame (`resize: vertical`, the browser's handle in
// its bottom-right corner) in this browser under `key`, and starts the frame at that height on the next load. Only a
// height the user set is saved: the browser writes the dragged height into the element's inline style, and that is
// what is read (a frame never dragged keeps its stylesheet height).
export function useStoredHeight<T extends HTMLElement>(key: string): { ref: MutableRefObject<T | null>; style: CSSProperties | undefined } {
  const ref = useRef<T | null>(null);
  const [initial] = useState(() => localStorage.getItem(key));
  useEffect(() => {
    const el = ref.current; if (!el) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const save = () => { clearTimeout(timer); timer = setTimeout(() => { if (el.style.height) localStorage.setItem(key, el.style.height); }, 200); };
    const observer = new ResizeObserver(save);
    observer.observe(el);
    return () => { observer.disconnect(); clearTimeout(timer); };
  }, [key]);
  return { ref, style: initial ? { height: initial } : undefined };
}
