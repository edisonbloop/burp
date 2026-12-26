"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { uploadImage } from "./uploadImage";

/** Optional cover image: click or drop to add, then replace or remove. */
export default function CoverPicker({
  value,
  onChange,
  onBusyChange,
  signedIn,
}: {
  value: string | null;
  onChange: (url: string | null) => void;
  onBusyChange: (busy: boolean) => void;
  signedIn: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");

  async function pick(file: File | undefined) {
    if (!file || busy) return;
    setError("");
    setBusy(true);
    onBusyChange(true);
    try {
      onChange(await uploadImage(file));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't upload the image.");
    } finally {
      setBusy(false);
      onBusyChange(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  const open = () => inputRef.current?.click();
  const pill =
    "h-10 rounded-full bg-vellum/95 px-4 text-sm font-semibold text-ink hover:bg-white transition-colors disabled:opacity-60";

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (signedIn) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (signedIn) pick(e.dataTransfer.files[0]);
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label="Cover image file"
        onChange={(e) => pick(e.target.files?.[0])}
      />
      {value ? (
        <div className="relative aspect-[16/9] overflow-hidden rounded-2xl bg-parchment-deep">
          <Image src={value} alt="Cover preview" fill sizes="(min-width: 768px) 720px, 100vw" className="object-cover" />
          <div className="absolute bottom-3 right-3 flex gap-2">
            <button type="button" onClick={open} disabled={busy} className={pill}>
              {busy ? "Uploading…" : "Replace"}
            </button>
            <button type="button" onClick={() => onChange(null)} disabled={busy} className={pill}>
              Remove
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={open}
          disabled={!signedIn || busy}
          className={`w-full rounded-2xl border border-dashed px-6 py-8 text-center transition-colors disabled:cursor-not-allowed ${
            dragging ? "border-gold bg-gold-wash" : "border-stone-light bg-parchment-soft enabled:hover:border-gold"
          }`}
        >
          <span className="block text-sm font-semibold text-ink">{busy ? "Uploading…" : "Add a cover image"}</span>
          <span className="mt-1 block text-sm text-stone">
            {signedIn
              ? "Optional. Shows on the library page and when the link is shared."
              : "Sign in to add images. You can still submit without them."}
          </span>
        </button>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger-earthen">
          {error}
        </p>
      )}
    </div>
  );
}
