(() => {
  const video = document.getElementById("marketplace-hero-video");
  if (!video) return;
  const fallback = video.parentElement.querySelector(".hero-motion-fallback");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const showFallback = () => { video.hidden = true; if (fallback) fallback.hidden = false; };
  video.addEventListener("error", showFallback);
  const source = video.querySelector("source");
  if (source) source.addEventListener("error", showFallback);
  if (video.error) { showFallback(); return; }
  const start = () => {
    if (reduced.matches) { video.pause(); return; }
    video.muted = true;
    video.play().catch(() => { /* Poster and playback controls remain available. */ });
  };
  start();
  reduced.addEventListener("change", () => { if (reduced.matches) video.pause(); });
})();
