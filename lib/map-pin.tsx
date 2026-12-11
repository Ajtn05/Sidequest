const PIN_PATH =
  "M20 1.5a18.5 18.5 0 0 0-18.5 18.5C1.5 33 20 46.5 20 46.5S38.5 33 38.5 20A18.5 18.5 0 0 0 20 1.5Z";

export type MapPinIconName =
  | "flag"
  | "heart"
  | "lightbulb"
  | "calendar"
  | "camera";

export type MapPinIcon = { icon: MapPinIconName } | { text: string };

const LUCIDE_ICONS: Record<
  MapPinIconName,
  { className: string; body: string }
> = {
  flag: {
    className: "lucide lucide-flag",
    body: '<path d="M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528"></path>',
  },
  heart: {
    className: "lucide lucide-heart",
    body: '<path d="M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5"></path>',
  },
  lightbulb: {
    className: "lucide lucide-lightbulb",
    body: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"></path><path d="M9 18h6"></path><path d="M10 22h4"></path>',
  },
  calendar: {
    className: "lucide lucide-calendar-days",
    body: '<path d="M8 2v3"></path><path d="M16 2v3"></path><rect x="3" y="3" width="18" height="18" rx="2"></rect><path d="M3 9h18"></path><path d="M8 13h.01"></path><path d="M12 13h.01"></path><path d="M16 13h.01"></path><path d="M8 17h.01"></path><path d="M12 17h.01"></path><path d="M16 17h.01"></path>',
  },
  camera: {
    className: "lucide lucide-camera",
    body: '<path d="M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z"></path><circle cx="12" cy="13" r="3"></circle>',
  },
};

function renderPinIcon(iconHost: HTMLElement, content: MapPinIcon) {
  if ("text" in content) {
    delete iconHost.dataset.icon;
    let span = iconHost.firstElementChild;
    if (!span || span.tagName !== "SPAN" || iconHost.childElementCount !== 1) {
      iconHost.replaceChildren();
      span = document.createElement("span");
      iconHost.append(span);
    }
    if (span.textContent !== content.text) {
      span.textContent = content.text;
    }
    return;
  }
  if (iconHost.dataset.icon === content.icon) return;
  const spec = LUCIDE_ICONS[content.icon];
  iconHost.dataset.icon = content.icon;
  iconHost.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="${spec.className}" aria-hidden="true">${spec.body}</svg>`;
}

export function createMapPin(
  label: string,
  icon: MapPinIcon,
  className: string,
  selected = false,
  interactive = true,
): HTMLElement {
  const element = document.createElement(interactive ? "button" : "div");
  if (interactive) (element as HTMLButtonElement).type = "button";
  const tokens = className.split(/\s+/).filter(Boolean);
  element.classList.add("map-pin", ...tokens);
  if (selected) element.classList.add("selected");
  element.dataset.pinClass = tokens.join(" ");
  element.title = label;
  element.setAttribute("aria-label", label);

  const shape = document.createElement("span");
  shape.className = "map-pin-shape";
  shape.setAttribute("aria-hidden", "true");
  shape.innerHTML = `<svg viewBox="0 0 40 48" focusable="false"><path class="ring" d="${PIN_PATH}" transform="translate(20 24) scale(1.14) translate(-20 -24)"></path><path class="body" d="${PIN_PATH}"></path></svg>`;
  element.append(shape);

  const iconHost = document.createElement("span");
  iconHost.className = "map-pin-icon";
  renderPinIcon(iconHost, icon);
  element.append(iconHost);

  return element;
}

export function updateMapPin(
  element: HTMLElement,
  options: {
    label?: string;
    className?: string;
    selected?: boolean;
    icon?: MapPinIcon;
  },
) {
  if (options.label !== undefined) {
    if (element.title !== options.label) element.title = options.label;
    if (element.getAttribute("aria-label") !== options.label) {
      element.setAttribute("aria-label", options.label);
    }
  }
  if (options.className !== undefined) {
    const prev = (element.dataset.pinClass ?? "").split(/\s+/).filter(Boolean);
    const next = options.className.split(/\s+/).filter(Boolean);
    if (prev.join(" ") !== next.join(" ")) {
      if (prev.length) element.classList.remove(...prev);
      if (next.length) element.classList.add(...next);
      element.dataset.pinClass = next.join(" ");
    }
  }
  if (options.selected !== undefined) {
    element.classList.toggle("selected", options.selected);
  }
  if (options.icon !== undefined) {
    const iconHost = element.querySelector<HTMLElement>(".map-pin-icon");
    if (iconHost) renderPinIcon(iconHost, options.icon);
  }
}
