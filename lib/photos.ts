import { getSupabase } from "./supabase";

export const maxPhotos = 6;
export function validatePhotos(files: File[], existing = 0) {
  if (files.length + existing > maxPhotos)
    throw new Error("Choose up to 6 photos.");
  if (
    files.some(
      (file) => !["image/jpeg", "image/png", "image/webp"].includes(file.type),
    )
  )
    throw new Error("Choose JPG, PNG, or WebP photos.");
  if (files.some((file) => file.size > 5 * 1024 * 1024))
    throw new Error("Each photo must be 5 MB or smaller.");
}

async function photoStore() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("sidequest-photos", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("photos");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(new Error("Browser photo storage is unavailable."));
  });
}
async function localPhoto(
  path: string,
  action: "get" | "put" | "delete",
  blob?: Blob,
) {
  const db = await photoStore();
  try {
    return await new Promise<Blob | undefined>((resolve, reject) => {
      const transaction = db.transaction(
        "photos",
        action === "get" ? "readonly" : "readwrite",
      );
      const store = transaction.objectStore("photos");
      const request =
        action === "get"
          ? store.get(path)
          : action === "put"
            ? store.put(blob, path)
            : store.delete(path);
      transaction.oncomplete = () =>
        resolve(action === "get" ? request.result : undefined);
      transaction.onerror = () =>
        reject(
          new Error("Could not store this photo. Check your browser storage."),
        );
      transaction.onabort = () =>
        reject(new Error("Photo storage was interrupted."));
    });
  } finally {
    db.close();
  }
}

async function compressPhoto(file: File) {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Photo processing is unavailable.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) =>
          blob
            ? resolve(blob)
            : reject(new Error("Could not read this photo.")),
        "image/jpeg",
        0.82,
      ),
    );
  } finally {
    bitmap.close();
  }
}
export async function removePhotos(paths: string[], demo: boolean) {
  if (!paths.length) return;
  if (demo) await Promise.all(paths.map((path) => localPhoto(path, "delete")));
  else {
    const { error } = await getSupabase()!
      .storage.from("couple-photos")
      .remove(paths);
    if (error) throw new Error("Could not remove unused photos.");
  }
}
export async function uploadPhotos(
  files: File[],
  demo: boolean,
  coupleId: string,
  userId: string,
) {
  validatePhotos(files);
  const paths: string[] = [];
  try {
    for (const file of files) {
      const blob = await compressPhoto(file);
      const path = demo
        ? `demo/${crypto.randomUUID()}`
        : `${coupleId}/${userId}/${crypto.randomUUID()}.jpg`;
      if (demo) await localPhoto(path, "put", blob);
      else {
        const { error } = await getSupabase()!
          .storage.from("couple-photos")
          .upload(path, blob, { contentType: "image/jpeg", upsert: false });
        if (error) throw new Error("Photo upload failed. Please try again.");
      }
      paths.push(path);
    }
    return paths;
  } catch (error) {
    await removePhotos(paths, demo).catch(() => {});
    throw error;
  }
}
export async function photoUrls(paths: string[]) {
  if (!paths.length) return [];
  if (paths.every((path) => path.startsWith("demo/"))) {
    const urls: string[] = [];
    try {
      for (const path of paths) {
        const blob = await localPhoto(path, "get");
        if (!blob)
          throw new Error("A saved photo is no longer in this browser.");
        urls.push(URL.createObjectURL(blob));
      }
      return urls;
    } catch (error) {
      urls.forEach(URL.revokeObjectURL);
      throw error;
    }
  }
  const { data, error } = await getSupabase()!
    .storage.from("couple-photos")
    .createSignedUrls(paths, 3600);
  if (error || data?.some((item) => !item.signedUrl))
    throw new Error("Photos could not load. Please try again.");
  return data!.map((item) => item.signedUrl!);
}
