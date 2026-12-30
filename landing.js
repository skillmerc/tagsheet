const link = document.getElementById("watch"), dlg = document.getElementById("player");
if (link && dlg && typeof dlg.showModal === "function") {
  const video = dlg.querySelector("video"), close = document.getElementById("player-close"), play = document.getElementById("player-play");
  link.addEventListener("click", (e) => { e.preventDefault(); if (video.preload === "none") video.preload = "metadata"; if (!dlg.open) dlg.showModal(); close.focus(); });
  play.addEventListener("click", () => {
    video.controls = true; video.muted = true; play.hidden = true; video.focus();
    const started = video.play();
    if (started && started.catch) started.catch(() => {});
  });
  close.addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", (e) => {
    const r = dlg.getBoundingClientRect();
    if (e.target === dlg && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) dlg.close();
  });
  dlg.addEventListener("close", () => { video.pause(); video.controls = false; play.hidden = false; link.focus(); });
}
