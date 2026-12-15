(() => {
  const slider = document.querySelector(".naturals-slider");
  if (!slider) return;
  const slides = [...slider.querySelectorAll(".naturals-slide")];
  const controls = slider.querySelector(".naturals-slider-controls");
  const previous = slider.querySelector(".naturals-prev");
  const next = slider.querySelector(".naturals-next");
  const pause = slider.querySelector(".naturals-pause");
  const count = slider.querySelector(".naturals-slider-count");
  if (slides.length < 2 || !controls || !previous || !next || !pause || !count) return;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  let index = 0, timer = null, paused = reduced.matches, hovering = false, focused = false;
  function render() {
    slides.forEach((slide, i) => { slide.hidden = i !== index; });
    count.textContent = (index + 1) + " / " + slides.length;
    pause.textContent = paused ? "Play slideshow" : "Pause slideshow";
  }
  function schedule() {
    clearInterval(timer);
    timer = null;
    if (!paused && !hovering && !focused && !document.hidden) {
      timer = setInterval(() => { index = (index + 1) % slides.length; render(); }, 5000);
    }
  }
  function move(delta) { index = (index + delta + slides.length) % slides.length; render(); schedule(); }
  previous.addEventListener("click", () => move(-1));
  next.addEventListener("click", () => move(1));
  pause.addEventListener("click", () => { paused = !paused; render(); schedule(); });
  slider.addEventListener("mouseenter", () => { hovering = true; schedule(); });
  slider.addEventListener("mouseleave", () => { hovering = false; schedule(); });
  slider.addEventListener("focusin", () => { focused = true; schedule(); });
  slider.addEventListener("focusout", (event) => { if (!slider.contains(event.relatedTarget)) { focused = false; schedule(); } });
  document.addEventListener("visibilitychange", schedule);
  reduced.addEventListener("change", () => { if (reduced.matches) { paused = true; render(); schedule(); } });
  controls.hidden = false;
  render();
  schedule();
})();
