// osu! uses client-side navigation and replaces the header on difficulty changes.
let queued = false;
new MutationObserver(() => {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; mount(); mountGderTags(); });
}).observe(document.body, { childList: true, characterData: true, subtree: true,
  attributes: true, attributeFilter: ["href"] });
const mountPage = () => { mount(); mountGderTags(); };
window.addEventListener("popstate", mountPage);
document.addEventListener("turbo:load", mountPage);
document.addEventListener("turbolinks:load", mountPage);
mount();
mountGderTags();
