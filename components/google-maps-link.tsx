import { ExternalLink } from "lucide-react";
import { googleMapsSearch, parseGoogleMapsLink } from "@/lib/google-maps";

export function GoogleMapsLink({
  url,
  query,
}: {
  url?: string | null;
  query?: string;
}) {
  const savedUrl = url ? parseGoogleMapsLink(url)?.url : undefined;
  const href = savedUrl ?? (query ? googleMapsSearch(query) : undefined);
  if (!href) return null;
  return (
    <a
      className="button small secondary"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
    >
      <ExternalLink size={14} /> Google Maps
    </a>
  );
}
