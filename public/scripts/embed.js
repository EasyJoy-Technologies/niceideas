// Embedded post page in NiceNote web's iframe: tells the embedding page (that origin only) what is shown,
// since it cannot see an error page from outside. Contract: docs/api/nicenote.md.
(() => {
  const { embedParent, embedSlug, embedState } = document.body.dataset;
  if (!embedParent || window.parent === window) return;
  window.parent.postMessage({ source: "niceideas", type: "embed", slug: embedSlug, state: embedState }, embedParent);
})();
