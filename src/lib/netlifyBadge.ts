/** Hide only the public hosting badge; invoice frames and the private Netlify toolbar stay intact. */
export function removeNetlifyBadge() {
  const selector = 'iframe#nl-badge-frame[title="Powered by Netlify"]';
  const removeFrom = (node: Node) => {
    if (!(node instanceof Element)) return;
    if (node.matches(selector)) {
      node.remove();
      return;
    }
    node.querySelectorAll(selector).forEach(badge => badge.remove());
  };

  const observer = new MutationObserver(mutations => {
    for (const mutation of mutations) {
      if (mutation.type === 'attributes') removeFrom(mutation.target);
      else mutation.addedNodes.forEach(removeFrom);
    }
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['id', 'title'],
  });
  removeFrom(document.documentElement);
  return () => observer.disconnect();
}
