export function startDrag(event, scroller, onDrop) {
  if (
    event.button !== 0 ||
    !event.isPrimary ||
    (event.pointerType !== "mouse" && !event.target.closest(".handle"))
  )
    return;
  const source = event.currentTarget,
    id = source.dataset.card;
  const firstX = event.clientX,
    firstY = event.clientY,
    ptr = event.pointerId;
  let ghost, dest, before, marker, frame, x, y, dx, dy, column;
  function clear() {
    column?.classList.remove("dropping");
    marker?.remove();
    column = null;
    dest = null;
    before = null;
  }
  function locate() {
    const col = document.elementFromPoint(x, y)?.closest("[data-col]");
    if (!col || !scroller.contains(col)) {
      clear();
      return;
    }
    if (col !== column) {
      clear();
      column = col;
      col.classList.add("dropping");
    }
    dest = col.dataset.col;
    const cards = col.querySelector(".cards");
    const next = [...cards.querySelectorAll("[data-card]")].find((el) => {
      const r = el.getBoundingClientRect();
      return el !== source && y < r.top + r.height * 0.5;
    });
    before = next?.dataset.card;
    if (marker.parentNode !== cards) cards.append(marker);
    marker.style.top =
      (next ? next.offsetTop : cards.offsetHeight + 10) - 7 + "px";
  }
  let lastFrame = 0;
  function auto(now) {
    const scale = Math.min(32, lastFrame ? now - lastFrame : 16) / 16.67;
    lastFrame = now;
    const r = scroller.getBoundingClientRect();
    const speed = (v, min, max) =>
      v < min + 52
        ? -scale * Math.min(10, (min + 52 - v) / 5)
        : v > max - 52
          ? scale * Math.min(10, (v - max + 52) / 5)
          : 0;
    const sx = speed(x, r.left, r.right);
    if (sx) scroller.scrollLeft += sx;
    const sy = speed(y, r.top + 76, r.bottom);
    if (sy) scroller.scrollTop += sy;
    if (sx || sy) locate();
    frame = requestAnimationFrame(auto);
  }
  function move(e) {
    if (e.pointerId !== ptr) return;
    x = e.clientX;
    y = e.clientY;
    if (!ghost) {
      if (Math.hypot(x - firstX, y - firstY) < 6) return;
      const r = source.getBoundingClientRect();
      dx = firstX - r.left;
      dy = firstY - r.top;
      ghost = source.cloneNode(true);
      ghost.removeAttribute("data-card");
      ghost.classList.add("ghost");
      ghost.style.width = r.width + "px";
      document.body.append(ghost);
      source.classList.add("dragging");
      document.body.classList.add("moving");
      marker = document.createElement("div");
      marker.className = "marker";
      frame = requestAnimationFrame(auto);
    }
    ghost.style.transform =
      "translate3d(" + (x - dx) + "px," + (y - dy) + "px,0) rotate(2deg)";
    locate();
  }
  function finish(e) {
    if (e.pointerId != null && e.pointerId !== ptr) return;
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", finish);
    window.removeEventListener("pointercancel", finish);
    window.removeEventListener("blur", finish);
    window.removeEventListener("keydown", escape);
    if (!ghost) return;
    cancelAnimationFrame(frame);
    const stop = (ev) => {
      ev.stopPropagation();
      ev.preventDefault();
    };
    window.addEventListener("click", stop, true);
    setTimeout(() => window.removeEventListener("click", stop, true), 80);
    ghost.remove();
    source.classList.remove("dragging");
    document.body.classList.remove("moving");
    if (e.type === "pointerup" && dest)
      onDrop(id, dest, before, column.dataset.lane);
    clear();
  }
  function escape(e) {
    if (e.key === "Escape") finish(e);
  }
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", finish);
  window.addEventListener("pointercancel", finish);
  window.addEventListener("blur", finish);
  window.addEventListener("keydown", escape);
}
