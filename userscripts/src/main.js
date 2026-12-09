// osu! uses client-side navigation and replaces the header on difficulty changes.
let queued = false;
new MutationObserver(() => {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; mount(); });
}).observe(document.body, { childList: true, subtree: true });
window.addEventListener("popstate", mount);
document.addEventListener("turbo:load", mount);
document.addEventListener("turbolinks:load", mount);
mount();
