export function trackSettingsPopup({
  element, anchor, isActive, update, onInvalid,
}) {
  const doc = element.ownerDocument;
  const win = doc.defaultView;
  const motion = win.matchMedia("(prefers-reduced-motion: reduce)");
  let destroyed = false;
  let frame = 0;
  let followUntil = 0;

  function tick(now) {
    frame = 0;
    if (destroyed || doc.hidden || !isActive()) return;
    if (
      !element.isConnected || !anchor?.isConnected ||
      anchor.disabled || anchor.getClientRects().length === 0
    ) {
      destroy();
      onInvalid();
      return;
    }
    update();
    if (
      !destroyed && !frame && !doc.hidden && isActive() &&
      !motion.matches && now < followUntil
    ) {
      frame = win.requestAnimationFrame(tick);
    }
  }

  function refresh(followMs = 0) {
    if (destroyed || doc.hidden || !isActive()) return;
    if (motion.matches) {
      followUntil = 0;
    } else if (followMs > 0) {
      followUntil = Math.max(followUntil, win.performance.now() + followMs);
    }
    if (!frame) frame = win.requestAnimationFrame(tick);
  }

  const onResize = () => refresh(400);
  const onScroll = () => refresh();
  const onTransition = event => {
    const target = event.target;
    if (
      target === anchor ||
      (typeof target?.contains === "function" && target.contains(anchor))
    ) {
      // The ending event needs a final update, not another follow window.
      refresh(event.type === "transitionrun" ? 800 : 0);
    }
  };
  const onVisibility = () => {
    if (doc.hidden) {
      win.cancelAnimationFrame(frame);
      frame = 0;
      followUntil = 0;
    } else {
      refresh(400);
    }
  };
  const onMotionChange = () => {
    followUntil = 0;
    refresh();
  };
  const observer = new win.ResizeObserver(() => refresh());
  observer.observe(element);
  observer.observe(anchor);
  win.addEventListener("resize", onResize, { passive: true });
  doc.addEventListener("scroll", onScroll, { capture: true, passive: true });
  doc.addEventListener("transitionrun", onTransition, true);
  doc.addEventListener("transitionend", onTransition, true);
  doc.addEventListener("transitioncancel", onTransition, true);
  doc.addEventListener("visibilitychange", onVisibility);
  win.addEventListener("pagehide", destroy, { once: true });
  motion.addEventListener("change", onMotionChange);

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    win.cancelAnimationFrame(frame);
    frame = 0;
    followUntil = 0;
    observer.disconnect();
    win.removeEventListener("resize", onResize);
    doc.removeEventListener("scroll", onScroll, true);
    doc.removeEventListener("transitionrun", onTransition, true);
    doc.removeEventListener("transitionend", onTransition, true);
    doc.removeEventListener("transitioncancel", onTransition, true);
    doc.removeEventListener("visibilitychange", onVisibility);
    win.removeEventListener("pagehide", destroy);
    motion.removeEventListener("change", onMotionChange);
  }

  refresh(800);
  return { refresh, destroy };
}