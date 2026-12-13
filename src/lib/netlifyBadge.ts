const badgeSelector = 'iframe#nl-badge-frame, button#nl-badge.nl-badge[aria-controls="nl-card"]';

export function removeNetlifyBadge() {
  const removeFrom = (node: Node) => {
    if (!(node instanceof Element)) return;
    if (node.matches(badgeSelector)) {
      node.remove();
      return;
    }
    node.querySelectorAll(badgeSelector).forEach((badge) => badge.remove());
  };

  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type === 'childList') mutation.addedNodes.forEach(removeFrom);
      else if (mutation.target instanceof Element && mutation.target.matches(badgeSelector)) mutation.target.remove();
    }
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['id', 'class', 'aria-controls'],
  });
  removeFrom(document.documentElement);
  return () => observer.disconnect();
}
