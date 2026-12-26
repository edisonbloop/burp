"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { createLibraryItem, createTopic, updateLibraryItem } from "@/lib/library-actions";
import { getSupabaseBrowserClient } from "@/lib/supabase-client";
import RichTextEditor from "@/components/RichTextEditor";
import CoverPicker from "@/components/library/CoverPicker";
import { uploadImage } from "@/components/library/uploadImage";
import { LIBRARY_TYPES, htmlToPlain, isRichHtml, plainToHtml, videoDescription as descriptionOf } from "@/lib/library-format";
import type { Topic, LibraryType, LibraryItem } from "@/types/library";

interface LibrarySubmitFormProps {
  initialTopics: Topic[];
  initialType?: string;
  initialTopic?: string;
  /** Pass an existing item to activate edit mode */
  editItem?: LibraryItem;
}

const PLACEHOLDER: Record<LibraryType, string> = {
  "long-messages": "Write or paste the full message here…",
  "write-ups": "Write your reflection here…",
  poems: "Write your poem here.\nLine breaks stay exactly as you type them.",
  videos: "https://www.youtube.com/watch?v=…",
  others: "A quote, a short prayer, some notes…",
};

const LABEL = "block text-sm font-semibold text-ink mb-2";
const FIELD =
  "w-full h-12 px-4 rounded-xl border border-stone-edge bg-white text-base text-ink placeholder:text-stone focus:outline-none focus:border-gold focus:ring-1 focus:ring-gold transition";

const isRichType = (type: LibraryType) => type !== "poems" && type !== "videos";

export default function LibrarySubmitForm({
  initialTopics,
  initialType,
  initialTopic,
  editItem,
}: LibrarySubmitFormProps) {
  const isEditing = !!editItem;

  // For video items, content is stored as "url\n\ndescription" — split it out
  const editVideoUrl = editItem?.type === "videos"
    ? (editItem.content.split("\n")[0] ?? "")
    : "";
  const editVideoDesc = editItem?.type === "videos"
    ? descriptionOf(editItem.content)
    : "";

  const [type, setType] = useState<LibraryType>(() => {
    // Use || not ?? so empty strings fall through to the default
    const candidate = (editItem?.type || initialType) as LibraryType;
    return LIBRARY_TYPES.some((t) => t.id === candidate) ? candidate : "write-ups";
  });
  const [title, setTitle] = useState(editItem?.title ?? "");
  const [author, setAuthor] = useState(editItem?.author ?? "");
  const [topic, setTopic] = useState(editItem?.topic ?? initialTopic ?? "");
  const [content, setContent] = useState(() => {
    if (!editItem) return "";
    if (editItem.type === "videos") return editVideoUrl;
    // Older pieces are plain text; convert so the rich editor keeps their line breaks
    return isRichType(editItem.type) ? plainToHtml(editItem.content) : editItem.content;
  });
  const [coverUrl, setCoverUrl] = useState<string | null>(editItem?.cover_url ?? null);
  const [coverBusy, setCoverBusy] = useState(false);
  const [editorBusy, setEditorBusy] = useState(false);
  const uploading = coverBusy || editorBusy;
  const [videoDescription, setVideoDescription] = useState(editVideoDesc);

  const [topics, setTopics] = useState<Topic[]>(initialTopics);
  const [showNewTopicInput, setShowNewTopicInput] = useState(false);
  const [newTopicName, setNewTopicName] = useState("");
  const [topicError, setTopicError] = useState("");
  const [isAddingTopic, setIsAddingTopic] = useState(false);

  const [sourceUrl, setSourceUrl] = useState(editItem?.source_url ?? "");
  const [signedIn, setSignedIn] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [isSuccess, setIsSuccess] = useState(false);
  const [fetchingTitle, setFetchingTitle] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Pre-fill author from the signed-in Burp It profile
  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) return;
      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name")
        .eq("id", session.user.id)
        .single();
      setSignedIn(true);
      const name = profile?.full_name || session.user.email || null;
      if (name) {
        setAuthor((prev) => prev || name); // only fill if field is still empty
      }
    });
  }, []);

  const isVideo = type === "videos";

  // Auto-fetch YouTube title via the public oEmbed API (no API key needed)
  async function fetchYouTubeTitle(url: string) {
    const clean = url.trim();
    if (!clean.includes("youtube.com") && !clean.includes("youtu.be")) return;
    setFetchingTitle(true);
    try {
      const res = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(clean)}&format=json`
      );
      if (res.ok) {
        const data = await res.json();
        if (data.title) setTitle(data.title);
      }
    } catch {
      // silently ignore — user can type the title manually
    } finally {
      setFetchingTitle(false);
    }
  }

  function handleVideoUrlChange(val: string) {
    setContent(val);
    // Debounce so we don't fire on every keystroke while pasting
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => fetchYouTubeTitle(val), 600);
  }

  // Carry the writing across when the type changes, unless a video link is involved
  function handleTypeChange(next: LibraryType) {
    if (next === type) return;
    if (next === "videos" || isVideo) setContent("");
    else if (isRichType(next)) setContent(plainToHtml(content));
    else if (isRichHtml(content)) setContent(htmlToPlain(content));
    setType(next);
  }

  const handleAddTopic = async (e: React.MouseEvent) => {
    e.preventDefault();
    setTopicError("");
    const cleanName = newTopicName.trim();
    if (!cleanName) { setTopicError("Topic name cannot be empty"); return; }

    const exists = topics.some((t) => t.name.toLowerCase() === cleanName.toLowerCase());
    if (exists) {
      setTopic(cleanName);
      setShowNewTopicInput(false);
      setNewTopicName("");
      return;
    }

    setIsAddingTopic(true);
    const result = await createTopic(cleanName);
    setIsAddingTopic(false);

    if (result.error) {
      setTopicError(result.error);
    } else if (result.data) {
      setTopics((prev) => [...prev, result.data!].sort((a, b) => a.name.localeCompare(b.name)));
      setTopic(result.data.name);
      setShowNewTopicInput(false);
      setNewTopicName("");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError("");

    if (!title.trim()) { setSubmitError("Title is required"); return; }
    if (!topic) { setSubmitError("Please choose a topic"); return; }
    const isEmptyRich = isRichHtml(content) && !htmlToPlain(content) && !content.includes("<img");
    if (!content.trim() || isEmptyRich) {
      setSubmitError(isVideo ? "YouTube link is required" : "Please write something first");
      return;
    }
    if (isVideo && !content.includes("youtube.com") && !content.includes("youtu.be")) {
      setSubmitError("Please enter a valid YouTube URL (youtube.com or youtu.be)");
      return;
    }

    // For videos, store URL in content and optional description as excerpt hint
    const finalContent = isVideo
      ? content.trim() + (videoDescription.trim() ? `\n\n${videoDescription.trim()}` : "")
      : content;

    setIsSubmitting(true);
    const { data: { session } } = await getSupabaseBrowserClient().auth.getSession();
    const token = session?.access_token ?? null;
    const cover = isVideo ? null : coverUrl;
    const payload = {
      type,
      title,
      author: author.trim() || undefined,
      topic,
      content: finalContent,
      sourceUrl: sourceUrl.trim() || undefined,
      // Only sent when it changed
      coverUrl: cover === (editItem?.cover_url ?? null) ? undefined : cover,
    };
    const response = isEditing
      ? await updateLibraryItem(editItem.id, payload, token)
      : await createLibraryItem(payload, token);
    setIsSubmitting(false);

    if (response.error) {
      setSubmitError(response.error);
    } else {
      setIsSuccess(true);
    }
  };

  if (isSuccess) {
    const secondary =
      "inline-flex h-12 items-center justify-center rounded-full border border-stone-edge px-6 text-sm font-semibold text-ink hover:border-gold transition-colors";
    const primary =
      "inline-flex h-12 items-center justify-center rounded-full bg-ink px-6 text-sm font-semibold text-vellum hover:bg-gold-deep transition-colors";
    return (
      <div className="py-16 text-center max-w-md mx-auto" role="status">
        <h2 className="text-4xl font-bold text-ink mb-3" style={{ fontFamily: "var(--font-display)" }}>
          {isEditing ? "Changes saved" : "Thank you for sharing"}
        </h2>
        <p className="text-stone leading-relaxed mb-8">
          An admin will review {isEditing ? "your changes" : "your piece"} before {isEditing ? "they go" : "it goes"} live
          in the library.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          {isEditing ? (
            <Link href="/dashboard" className={primary}>
              Back to dashboard
            </Link>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setTitle("");
                  setContent("");
                  setCoverUrl(null);
                  setSourceUrl("");
                  setVideoDescription("");
                  setIsSuccess(false);
                }}
                className={secondary}
              >
                Share another
              </button>
              <Link href="/library" className={primary}>
                Back to the library
              </Link>
            </>
          )}
        </div>
      </div>
    );
  }

  const titleField = (
    <div>
      <label htmlFor="submit-title" className={LABEL}>
        Title {fetchingTitle && <span className="font-normal text-stone">Fetching from YouTube…</span>}
      </label>
      <input
        id="submit-title"
        type="text"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder={isVideo ? "Fills in from the link" : "Give it a title"}
        required
        className="w-full h-14 px-4 rounded-xl border border-stone-edge bg-white text-2xl font-bold text-ink placeholder:font-normal placeholder:text-stone focus:outline-none focus:border-gold focus:ring-1 focus:ring-gold transition"
        style={{ fontFamily: "var(--font-display)" }}
      />
    </div>
  );

  return (
    <form onSubmit={handleSubmit} className="space-y-8">
      {/* What kind of piece */}
      {!isEditing && (
        <fieldset>
          <legend className={LABEL}>What are you sharing?</legend>
          <div className="flex flex-wrap gap-2">
            {LIBRARY_TYPES.map((t) => (
              <label
                key={t.id}
                className={`flex h-11 cursor-pointer items-center rounded-full border px-5 text-sm font-medium transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-gold ${
                  type === t.id
                    ? "border-ink bg-ink text-vellum"
                    : "border-stone-edge bg-white text-stone hover:border-gold hover:text-ink"
                }`}
              >
                <input
                  type="radio"
                  name="type"
                  value={t.id}
                  checked={type === t.id}
                  onChange={() => handleTypeChange(t.id)}
                  disabled={uploading}
                  className="sr-only"
                />
                {t.id === "others" ? "Something else" : t.singular}
              </label>
            ))}
          </div>
          <p className="mt-2 text-sm text-stone">{LIBRARY_TYPES.find((t) => t.id === type)?.desc}</p>
        </fieldset>
      )}

      {isVideo ? (
        <>
          <div>
            <label htmlFor="submit-content" className={LABEL}>
              YouTube link
            </label>
            <input
              id="submit-content"
              type="url"
              value={content}
              onChange={(e) => handleVideoUrlChange(e.target.value)}
              placeholder={PLACEHOLDER.videos}
              required
              className={FIELD}
            />
          </div>
          {titleField}
          <div>
            <label htmlFor="submit-video-desc" className={LABEL}>
              What is it about? <span className="font-normal text-stone">Optional</span>
            </label>
            <textarea
              id="submit-video-desc"
              value={videoDescription}
              onChange={(e) => setVideoDescription(e.target.value)}
              rows={3}
              className={`${FIELD} h-auto py-3 resize-y`}
            />
          </div>
        </>
      ) : (
        <>
          <CoverPicker value={coverUrl} onChange={setCoverUrl} onBusyChange={setCoverBusy} signedIn={signedIn} />
          {titleField}
          <div>
            {isRichType(type) ? (
              <>
                <p className={LABEL}>{type === "others" ? "Your piece" : "Your writing"}</p>
                <RichTextEditor
                  key={type}
                  value={content}
                  onChange={setContent}
                  placeholder={PLACEHOLDER[type]}
                  minHeight={type === "others" ? "200px" : "420px"}
                  uploadImage={uploadImage}
                  onBusyChange={setEditorBusy}
                />
              </>
            ) : (
              <>
                <label htmlFor="submit-content" className={LABEL}>
                  Your poem
                </label>
                <textarea
                  id="submit-content"
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  rows={14}
                  placeholder={PLACEHOLDER.poems}
                  required
                  className="w-full rounded-xl border border-stone-edge bg-white px-5 py-4 text-xl leading-[1.6] text-ink placeholder:text-stone focus:outline-none focus:border-gold focus:ring-1 focus:ring-gold transition resize-y"
                  style={{ fontFamily: "var(--font-display)" }}
                />
              </>
            )}
          </div>
        </>
      )}

      {/* Details */}
      <div className="grid gap-6 sm:grid-cols-2 border-t border-stone-edge pt-8">
        <div>
          <label htmlFor="submit-topic" className={LABEL}>
            Topic
          </label>
          <select
            id="submit-topic"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            required
            className={`${FIELD} cursor-pointer`}
          >
            <option value="" disabled>
              Choose a topic
            </option>
            {topics.map((t) => (
              <option key={t.id} value={t.name}>
                {t.name}
              </option>
            ))}
          </select>
          {showNewTopicInput ? (
            <div className="mt-3">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newTopicName}
                  onChange={(e) => setNewTopicName(e.target.value)}
                  aria-label="New topic"
                  placeholder="New topic"
                  autoFocus
                  className={`${FIELD} min-w-0 flex-1`}
                />
                <button
                  type="button"
                  onClick={handleAddTopic}
                  disabled={isAddingTopic}
                  className="h-12 rounded-xl bg-ink px-4 text-sm font-semibold text-vellum hover:bg-gold-deep disabled:opacity-60 transition-colors"
                >
                  {isAddingTopic ? "Adding…" : "Add"}
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowNewTopicInput(false);
                  setNewTopicName("");
                  setTopicError("");
                }}
                className="mt-2 text-sm text-stone hover:text-ink"
              >
                Cancel
              </button>
              {topicError && (
                <p role="alert" className="mt-2 text-sm text-danger-earthen">
                  {topicError}
                </p>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowNewTopicInput(true)}
              className="mt-2 text-sm font-medium text-gold-deep hover:text-ink"
            >
              Can&rsquo;t find it? Add a topic
            </button>
          )}
        </div>

        <div>
          <label htmlFor="submit-author" className={LABEL}>
            {isVideo ? "Speaker" : "Author"} <span className="font-normal text-stone">Optional</span>
          </label>
          <input
            id="submit-author"
            type="text"
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
            placeholder="Anonymous"
            className={FIELD}
          />
        </div>

        {!isVideo && (
          <div className="sm:col-span-2">
            <label htmlFor="submit-source-url" className={LABEL}>
              First published somewhere else? <span className="font-normal text-stone">Optional</span>
            </label>
            <input
              id="submit-source-url"
              type="url"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="Paste the link to the original"
              className={FIELD}
            />
          </div>
        )}
      </div>

      <div>
        {submitError && (
          <p role="alert" className="mb-4 rounded-xl border border-danger-earthen/30 bg-danger-earthen/5 px-4 py-3 text-sm text-danger-earthen">
            {submitError}
          </p>
        )}
        <button
          type="submit"
          disabled={isSubmitting || uploading}
          className="w-full sm:w-auto h-12 px-8 rounded-full bg-ink text-sm font-semibold text-vellum hover:bg-gold-deep transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {uploading ? "Uploading image…" : isSubmitting ? "Sending…" : isEditing ? "Save changes" : "Submit for review"}
        </button>
        <p className="mt-3 text-sm text-stone">An admin reviews every piece before it goes live.</p>
      </div>
    </form>
  );
}
