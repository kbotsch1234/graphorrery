// ui/scrollbars — the auto-hiding scrollbar: while an element scrolls it carries the class `go-scrolling` (which shows
// its thumb, styles.css); the class is removed once that element has not scrolled for HIDE_AFTER_MS. One listener on
// the document (scroll events do not bubble, so it listens in the capture phase) covers every scroll container.
const HIDE_AFTER_MS = 900;

export function installScrollbarAutoHide(): () => void {
  const timers = new Map<Element, number>();
  const onScroll = (e: Event) => {
    const el = e.target instanceof Element ? e.target : document.scrollingElement;
    if (!el) return;
    el.classList.add("go-scrolling");
    window.clearTimeout(timers.get(el));
    timers.set(el, window.setTimeout(() => { el.classList.remove("go-scrolling"); timers.delete(el); }, HIDE_AFTER_MS));
  };
  document.addEventListener("scroll", onScroll, { capture: true, passive: true });
  return () => {
    document.removeEventListener("scroll", onScroll, { capture: true });
    timers.forEach((t, el) => { window.clearTimeout(t); el.classList.remove("go-scrolling"); });
  };
}
