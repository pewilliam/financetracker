function scrollbarAtPointer(event) {
  const root = document.documentElement;
  if (event.clientX >= root.clientWidth || event.clientY >= root.clientHeight) return root;

  const element = event.target;
  if (!(element instanceof HTMLElement) || element === root || element === document.body) return null;

  const { clientWidth, clientHeight, offsetWidth, offsetHeight, scrollWidth, scrollHeight } = element;
  const vertical = offsetWidth > clientWidth && scrollHeight > clientHeight;
  const horizontal = offsetHeight > clientHeight && scrollWidth > clientWidth;
  if (!vertical && !horizontal) return null;

  // Scrollbar events target the scroller and fall outside its client area.
  const bounds = element.getBoundingClientRect();
  const x = (event.clientX - bounds.left) * offsetWidth / bounds.width - element.clientLeft;
  const y = (event.clientY - bounds.top) * offsetHeight / bounds.height - element.clientTop;
  return (vertical && (x < 0 || x >= clientWidth)) || (horizontal && y >= clientHeight)
    ? element
    : null;
}

export function setupScrollbarHover() {
  if (!CSS.supports("selector(::-webkit-scrollbar)")) return;

  const hoverMedia = window.matchMedia("(any-hover: hover) and (any-pointer: fine)");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const animations = new WeakMap();
  let hovered = null;

  function setExpanded(element, expanded) {
    // Animate the inherited property because native scrollbar parts do not transition directly.
    const property = "--scrollbar-thumb-inset";
    const start = getComputedStyle(element).getPropertyValue(property);
    animations.get(element)?.cancel();
    element.toggleAttribute("data-scrollbar-hover", expanded);

    if (!reducedMotion.matches) {
      const end = getComputedStyle(element).getPropertyValue(property);
      animations.set(element, element.animate(
        [{ [property]: start }, { [property]: end }],
        { duration: 150, easing: "ease-out" },
      ));
    }
  }

  function updateHovered(next) {
    if (next === hovered) return;
    if (hovered) setExpanded(hovered, false);
    hovered = next;
    if (hovered) setExpanded(hovered, true);
  }

  window.addEventListener("pointermove", event => {
    if (hoverMedia.matches && event.pointerType === "mouse") {
      updateHovered(scrollbarAtPointer(event));
    }
  }, { capture: true, passive: true });
  window.addEventListener("pointerout", event => {
    if (!event.relatedTarget) updateHovered(null);
  }, { passive: true });
  window.addEventListener("blur", () => updateHovered(null));
}
