// Minimal chart surface; each test supplies its own drawing-recording methods.
function createChartCanvas(methods = {}) {
  const ctx = new Proxy({
    measureText: text => ({ width: text.length * 6 }),
    ...methods,
  }, { get: (object, key) => key in object ? object[key] : () => {} });
  const wrap = { clientWidth: 600, clientHeight: 400, dataset: {}, hidden: false };
  const canvas = {
    style: {}, parentElement: wrap, getContext: () => ctx,
    classList: { add() {}, remove() {}, toggle() {} },
    getBoundingClientRect: () => ({ left: 10, top: 20 }),
  };
  return { ctx, wrap, canvas };
}

module.exports = { createChartCanvas };
