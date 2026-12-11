"use client";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Camera, X } from "lucide-react";
import { photoUrls, validatePhotos } from "@/lib/photos";

export function PhotoGallery({
  paths = [],
  title,
  onRemove,
}: {
  paths?: string[];
  title: string;
  onRemove?: (path: string) => void;
}) {
  const [urlsByPath, setUrlsByPath] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const urlsRef = useRef<Record<string, string>>({});
  const blobUrlsRef = useRef<Record<string, string>>({});
  const lastRetryRef = useRef(0);
  const key = JSON.stringify(paths);

  useEffect(() => {
    const blobs = blobUrlsRef;
    const urls = urlsRef;
    return () => {
      Object.values(blobs.current).forEach(URL.revokeObjectURL);
      blobs.current = {};
      urls.current = {};
    };
  }, []);

  useEffect(() => {
    let active = true;
    const currentPaths: string[] = JSON.parse(key);
    const uniquePaths = Array.from(new Set(currentPaths));
    const pathSet = new Set(uniquePaths);

    let pruned = false;
    for (const existingPath of Object.keys(urlsRef.current)) {
      if (!pathSet.has(existingPath)) {
        const blobUrl = blobUrlsRef.current[existingPath];
        if (blobUrl) {
          URL.revokeObjectURL(blobUrl);
          delete blobUrlsRef.current[existingPath];
        }
        delete urlsRef.current[existingPath];
        pruned = true;
      }
    }

    const isRetry = retry !== lastRetryRef.current;
    lastRetryRef.current = retry;
    const missingPaths = uniquePaths.filter((path) => !urlsRef.current[path]);

    if (pruned) {
      const snapshot = { ...urlsRef.current };
      const clearError = missingPaths.length === 0;
      queueMicrotask(() => {
        if (!active) return;
        setUrlsByPath(snapshot);
        if (clearError) setError("");
      });
    }

    async function loadPaths(targetPaths: string[]) {
      if (!targetPaths.length) return;
      try {
        const nextUrls = await photoUrls(targetPaths);
        if (!active) {
          nextUrls
            .filter((url) => url.startsWith("blob:"))
            .forEach(URL.revokeObjectURL);
          return;
        }
        targetPaths.forEach((path, index) => {
          const url = nextUrls[index];
          if (!url) return;
          const previousBlob = blobUrlsRef.current[path];
          if (previousBlob && previousBlob !== url) {
            URL.revokeObjectURL(previousBlob);
            delete blobUrlsRef.current[path];
          }
          if (url.startsWith("blob:")) {
            blobUrlsRef.current[path] = url;
          }
          urlsRef.current[path] = url;
        });
        setUrlsByPath({ ...urlsRef.current });
        setError("");
      } catch (err) {
        if (active)
          setError(
            err instanceof Error ? err.message : "Photos could not load.",
          );
      }
    }

    const remotePaths = uniquePaths.filter(
      (path) => !blobUrlsRef.current[path] && !path.startsWith("demo/"),
    );
    const initialLoad =
      missingPaths.length > 0 ? missingPaths : isRetry ? remotePaths : [];
    if (initialLoad.length) {
      void loadPaths(initialLoad);
    }

    const timer =
      remotePaths.length > 0
        ? setInterval(() => void loadPaths(remotePaths), 50 * 60 * 1000)
        : null;

    return () => {
      active = false;
      if (timer !== null) clearInterval(timer);
    };
  }, [key, retry]);

  if (!paths.length) return null;
  const visible = paths.flatMap((path) => {
    const url = urlsByPath[path];
    return url ? [{ path, url }] : [];
  });

  return (
    <div className="photo-gallery">
      {error && (
        <p role="alert">
          {error}{" "}
          <button type="button" onClick={() => setRetry((count) => count + 1)}>
            Retry photos
          </button>
        </p>
      )}
      {visible.map(({ path, url }, index) => (
        <div className="photo-tile" key={path}>
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            aria-label={`Open ${title} photo ${index + 1}`}
          >
            <Image
              unoptimized
              src={url}
              alt={`${title} photo ${index + 1}`}
              width={640}
              height={480}
            />
          </a>
          {onRemove && (
            <button
              type="button"
              className="photo-remove"
              aria-label={`Remove saved photo ${index + 1}`}
              onClick={() => onRemove(path)}
            >
              <X size={14} />
            </button>
          )}
        </div>
      ))}
      {!visible.length && !error && <p role="status">Loading photos…</p>}
    </div>
  );
}

export function PhotoPicker({
  files,
  onChange,
  existingCount = 0,
  disabled = false,
}: {
  files: File[];
  onChange: (files: File[]) => void;
  existingCount?: number;
  disabled?: boolean;
}) {
  const [error, setError] = useState("");
  const [previews, setPreviews] = useState<string[]>([]);
  useEffect(() => {
    const urls = files.map((file) => URL.createObjectURL(file));
    let active = true;
    queueMicrotask(() => {
      if (active) setPreviews(urls);
    });
    return () => {
      active = false;
      urls.forEach(URL.revokeObjectURL);
    };
  }, [files]);
  return (
    <div className="photo-picker">
      <label className="photo-upload">
        <Camera size={16} /> Add photos <span>(optional)</span>
        <input
          aria-label="Add photos"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          disabled={disabled}
          onChange={(event) => {
            try {
              const selected = [
                ...files,
                ...Array.from(event.target.files || []),
              ];
              validatePhotos(selected, existingCount);
              onChange(selected);
              setError("");
            } catch (error) {
              setError(
                error instanceof Error
                  ? error.message
                  : "Could not add photos.",
              );
            }
            event.target.value = "";
          }}
        />
      </label>
      <small>Up to 6 JPG, PNG, or WebP photos, 5 MB each.</small>
      {error && <p role="alert">{error}</p>}
      <div className="photo-previews">
        {previews.map((url, index) => (
          <div className="photo-tile" key={url}>
            <Image
              unoptimized
              src={url}
              alt={`New photo ${index + 1}`}
              width={160}
              height={120}
            />
            <button
              type="button"
              disabled={disabled}
              className="photo-remove"
              aria-label={`Remove new photo ${index + 1}`}
              onClick={() => onChange(files.filter((_, i) => i !== index))}
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
