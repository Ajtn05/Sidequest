"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Popup, type Map } from "maplibre-gl";
import { X } from "lucide-react";

export default function MapCard({
  map,
  latitude,
  longitude,
  title,
  subtitle,
  initial,
  onClose,
  children,
}: {
  map: Map;
  latitude: number;
  longitude: number;
  title: string;
  subtitle: string;
  initial?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const [host] = useState(() => document.createElement("div"));
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const container = map.getContainer();
    const stop = (event: Event) => event.stopPropagation();
    const events = [
      "click",
      "dblclick",
      "pointerdown",
      "mousedown",
      "touchstart",
      "wheel",
    ];
    events.forEach((event) => host.addEventListener(event, stop));
    container.dispatchEvent(new Event("sidequest:close-map-card"));
    const popup = new Popup({
      className: "sidequest-map-popup",
      closeButton: false,
      closeOnClick: true,
      maxWidth: "380px",
      offset: {
        center: [0, -24],
        top: [0, 8],
        "top-left": [0, 8],
        "top-right": [0, 8],
        bottom: [0, -52],
        "bottom-left": [0, -52],
        "bottom-right": [0, -52],
        left: [24, -24],
        right: [-24, -24],
      },
    })
      .setLngLat([longitude, latitude])
      .setDOMContent(host)
      .addTo(map);
    const dismiss = () => close.current();
    popup.on("close", dismiss);
    const fitCard = () => {
      const pin = map.project([longitude, latitude]);
      const height = container.clientHeight;
      const y = Math.min(height, Math.max(0, pin.y));
      const room = Math.max(y, height - y);
      host.style.setProperty(
        "--map-card-height",
        `${Math.max(180, Math.floor(room - 56))}px`,
      );
    };
    const resize = new ResizeObserver(() => {
      fitCard();
      popup.setLngLat([longitude, latitude]);
    });
    fitCard();
    map.on("move", fitCard);
    resize.observe(container);
    resize.observe(host);
    const closeOther = () => popup.remove();
    container.addEventListener("sidequest:close-map-card", closeOther);
    return () => {
      resize.disconnect();
      map.off("move", fitCard);
      events.forEach((event) => host.removeEventListener(event, stop));
      container.removeEventListener("sidequest:close-map-card", closeOther);
      popup.off("close", dismiss);
      popup.remove();
    };
  }, [map, latitude, longitude, host]);
  return host
    ? createPortal(
        <section className="map-info-card" aria-label={title} role="dialog">
          <button
            className="map-card-close"
            aria-label="Close map card"
            onClick={onClose}
          >
            <X size={17} />
          </button>
          <header className="map-card-heading">
            {initial && <span className="map-card-initial">{initial}</span>}
            <div>
              <span className="map-card-subtitle">{subtitle}</span>
              <h2>{title}</h2>
            </div>
          </header>
          <div className="map-card-body">{children}</div>
        </section>,
        host,
      )
    : null;
}
