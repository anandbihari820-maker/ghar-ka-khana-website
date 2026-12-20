import { authenticatedFetch } from "./supabaseClient";
import { useEffect, useState } from "react";

const photoCategories = [["food", "Food"], ["kitchen", "Kitchen"]];

async function preparePhoto(file) {
  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const jpeg = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
    if (!jpeg || jpeg.size > 2 * 1024 * 1024) throw new Error("Photo is too large.");
    return jpeg;
  } finally {
    URL.revokeObjectURL(source);
  }
}

export default function CookPhotos({ apiBase, cookId, accessToken }) {
  const [photos, setPhotos] = useState(null);
  const [readError, setReadError] = useState(false);
  const [writeError, setWriteError] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const endpoint = `${apiBase}/api/cooks/${cookId}/photos`;
  const refresh = () => setAttempt((next) => next + 1);

  useEffect(() => {
    const controller = new AbortController();
    setReadError(false);
    authenticatedFetch(endpoint, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Could not load photos.");
        return response.json();
      })
      .then((data) => {
        if (!Array.isArray(data)) throw new Error("Unexpected photo response.");
        if (!controller.signal.aborted) setPhotos(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setReadError(true);
      });
    return () => controller.abort();
  }, [endpoint, attempt]);

  async function addPhoto(event, name) {
    const [file] = event.target.files;
    event.target.value = "";
    if (!file || !name || busy) return;
    setBusy(true);
    setWriteError("");
    try {
      const body = await preparePhoto(file);
      const response = await fetch(`${endpoint}/${name}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "image/jpeg" },
        body,
      });
      if (!response.ok) throw new Error("Upload failed.");
    } catch {
      setWriteError("We couldn’t add the photo. Try again with a JPEG, PNG, or WebP image.");
    } finally {
      setPhotos(null);
      refresh();
      setBusy(false);
    }
  }

  async function removePhoto(name) {
    if (busy) return;
    setBusy(true);
    setWriteError("");
    try {
      const response = await fetch(`${endpoint}/${name}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!response.ok) throw new Error("Removal failed.");
      setPhotos((current) => current.filter((photo) => photo.name !== name));
    } catch {
      setWriteError("We couldn’t remove the photo. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (photos?.length === 0 && !accessToken && !readError) return null;

  return (
    <section className="cook-onboard-card" aria-labelledby="cook-photos-title">
      <h3 id="cook-photos-title">Kitchen and food photos</h3>
      {accessToken && <p className="muted small">Photos appear on your cook profile. Add up to four food photos and four kitchen photos.</p>}
      {readError && (
        <>
          <p role="alert" className="auth-error">We couldn’t load the photos.</p>
          <button type="button" className="btn-sm btn-ghost" onClick={refresh}>Retry photos</button>
        </>
      )}
      {!photos && !readError && <p role="status" className="muted small">Loading photos…</p>}
      {writeError && <p role="alert" className="auth-error">{writeError}</p>}
      {photos && photoCategories.map(([category, label]) => {
        const group = photos.filter(({ name }) => name.startsWith(`${category}-`));
        const available = [1, 2, 3, 4].map((slot) => `${category}-${slot}.jpg`)
          .find((name) => !group.some((photo) => photo.name === name));
        if (!accessToken && group.length === 0) return null;
        return (
          <div className="cook-photo-group" key={category}>
            <h4>{label}</h4>
            <div className="cook-photo-grid">
              {group.map(({ name, url }, index) => (
                <figure key={name}>
                  <img src={url} alt={`${label} photo ${index + 1}`} width="320" height="240" loading="lazy" />
                  {accessToken && (
                    <button type="button" className="btn-sm btn-ghost" disabled={busy}
                      aria-label={`Remove ${label.toLowerCase()} photo ${index + 1}`} onClick={() => removePhoto(name)}>
                      Remove
                    </button>
                  )}
                </figure>
              ))}
            </div>
            {accessToken && available && (
              <label className="cook-photo-upload">
                <span>Add {label.toLowerCase()} photo</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy || readError}
                  onChange={(event) => addPhoto(event, available)} />
              </label>
            )}
          </div>
        );
      })}
      {busy && <p className="muted small" role="status">Updating photos…</p>}
    </section>
  );
}
