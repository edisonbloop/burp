"use server";

import { getSupabase } from "./supabase";
import type { LibraryItem, Topic, LibraryItemFormData, LibraryType } from "@/types/library";
import { revalidatePath } from "next/cache";
import { excerptOf, isLibraryImage } from "./library-format";
import { sanitizeContent } from "./library-sanitize";

const MAX_IMAGE_BYTES = 750 * 1024; // the browser compresses to ≤700 KB; server actions cap bodies at 1 MB

/** The signed-in member behind a browser access token, or null. */
async function memberId(accessToken: string | null | undefined) {
  if (!accessToken) return null;
  try {
    const { data } = await getSupabase().auth.getUser(accessToken);
    return data.user?.id ?? null;
  } catch {
    return null;
  }
}

function saveError(message: string) {
  return message.includes("cover_url")
    ? "Cover images aren't switched on yet. Remove the cover to save, and ask an admin to run schema-library-images.sql."
    : message;
}

/** Upload one (already compressed) image for a cover or article. Members only. */
export async function uploadLibraryImage(formData: FormData): Promise<{ url?: string; error?: string }> {
  const token = formData.get("token");
  if (!(await memberId(typeof token === "string" ? token : null))) {
    return { error: "Please sign in to add images." };
  }
  const file = formData.get("file");
  if (!(file instanceof File)) return { error: "No image received." };
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return { error: "Please choose a JPG, PNG or WebP image." };
  if (file.size > MAX_IMAGE_BYTES) return { error: "That image is too large." };

  try {
    const bucket = getSupabase().storage.from("library");
    const path = `images/${crypto.randomUUID()}.${file.type.split("/")[1].replace("jpeg", "jpg")}`;
    const { error } = await bucket.upload(path, Buffer.from(await file.arrayBuffer()), {
      contentType: file.type,
      cacheControl: "31536000",
    });
    if (error) return { error: "Couldn't upload the image. " + error.message };
    return { url: bucket.getPublicUrl(path).data.publicUrl };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn't upload the image." };
  }
}

/**
 * Fetch topics ordered alphabetically
 */
export async function getTopics(): Promise<Topic[]> {
  let supabase;
  try {
    supabase = getSupabase();
  } catch {
    return [];
  }
  const { data, error } = await supabase
    .from("topics")
    .select("*")
    .order("name", { ascending: true });

  if (error) {
    console.error("Error fetching topics:", error);
    return [];
  }
  return data ?? [];
}

/**
 * Dynamically suggest and add a new topic category
 */
export async function createTopic(name: string): Promise<{ data?: Topic; error?: string }> {
  try {
    const supabase = getSupabase();
    const cleanName = name.trim();
    
    if (!cleanName) {
      return { error: "Topic name cannot be empty" };
    }

    // Check if topic already exists to prevent unique constraint failures
    const { data: existing, error: checkError } = await supabase
      .from("topics")
      .select("*")
      .eq("name", cleanName);
      
    if (checkError) return { error: checkError.message };
    
    if (existing && existing.length > 0) {
      return { data: existing[0] };
    }

    // Insert new topic
    const { data, error } = await supabase
      .from("topics")
      .insert({ name: cleanName })
      .select()
      .single();

    if (error) return { error: error.message };
    
    revalidatePath("/library/submit");
    return { data };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Something went wrong" };
  }
}

/**
 * Fetch library items with optional filters for type, topic tag, and text search query.
 * Public mode (default) only returns approved items.
 * Admin mode returns all items regardless of approval status.
 */
export async function getLibraryItems(
  type?: LibraryType | string,
  topic?: string,
  search?: string,
  adminMode = false
): Promise<LibraryItem[]> {
  let supabase;
  try {
    supabase = getSupabase();
  } catch {
    return [];
  }

  let query = supabase.from("library_items").select("*");

  // Public pages only show approved content
  if (!adminMode) {
    query = query.eq("approved", true);
  }

  if (type && type !== "all") {
    query = query.eq("type", type);
  }

  if (topic && topic !== "all") {
    query = query.eq("topic", topic);
  }

  if (search && search.trim()) {
    const cleanSearch = search.trim();
    query = query.or(
      `title.ilike.%${cleanSearch}%,content.ilike.%${cleanSearch}%,author.ilike.%${cleanSearch}%`
    );
  }

  // Featured first, then newest
  query = query
    .order("featured", { ascending: false })
    .order("created_at", { ascending: false });

  const { data, error } = await query;

  if (error) {
    console.error("Error fetching library items:", error);
    return [];
  }
  return data ?? [];
}

/**
 * Fetch a single library item by UUID
 */
export async function getLibraryItemById(id: string): Promise<LibraryItem | null> {
  let supabase;
  try {
    supabase = getSupabase();
  } catch {
    return null;
  }

  const { data, error } = await supabase
    .from("library_items")
    .select("*")
    .eq("id", id)
    .single();

  if (error) {
    console.error(`Error fetching library item ${id}:`, error);
    return null;
  }
  return data;
}

/**
 * Submit new spiritual content material
 */
export async function createLibraryItem(
  data: LibraryItemFormData,
  accessToken: string | null
): Promise<{ error?: string }> {
  try {
    const supabase = getSupabase();
    
    const title = data.title.trim();
    const content = sanitizeContent(data.content.trim());
    const author = data.author?.trim() || null;
    const topic = data.topic.trim();

    if (!title || !content || !topic) {
      return { error: "Missing required fields (Title, Content, and Topic are mandatory)" };
    }

    const excerpt = excerptOf({ type: data.type, content });
    const userId = await memberId(accessToken);

    // Insert library item
    const { error } = await supabase.from("library_items").insert({
      type: data.type,
      title,
      excerpt,
      content,
      author,
      topic,
      source_url: data.sourceUrl?.trim() || null,
      user_id: userId,
      ...(data.coverUrl && isLibraryImage(data.coverUrl) ? { cover_url: data.coverUrl } : {}),
      featured: false,
      approved: false,
      view_count: 0,
    });

    if (error) return { error: saveError(error.message) };

    // Revalidate paths so browser views update instantly
    revalidatePath("/library");
    revalidatePath(`/library/type/${data.type}`);

    return {};
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Something went wrong" };
  }
}

/**
 * Update an existing library item (owner only).
 * Resets approved → false so the admin re-reviews any changes.
 */
export async function updateLibraryItem(
  itemId: string,
  data: LibraryItemFormData,
  accessToken: string | null
): Promise<{ error?: string }> {
  try {
    const supabase = getSupabase();

    // Verify ownership before touching anything
    const { data: existing, error: fetchErr } = await supabase
      .from("library_items")
      .select("user_id, type")
      .eq("id", itemId)
      .single();

    if (fetchErr || !existing) return { error: "Item not found." };
    const userId = await memberId(accessToken);
    if (!userId || existing.user_id !== userId) return { error: "You don't have permission to edit this item." };

    const title   = data.title.trim();
    const content = sanitizeContent(data.content.trim());
    const author  = data.author?.trim() || null;
    const topic   = data.topic.trim();

    if (!title || !content || !topic) {
      return { error: "Title, content, and topic are required." };
    }

    const excerpt = excerptOf({ type: existing.type, content });

    const { error } = await supabase
      .from("library_items")
      .update({
        title,
        excerpt,
        content,
        author,
        topic,
        source_url: data.sourceUrl?.trim() || null,
        ...(data.coverUrl !== undefined
          ? { cover_url: data.coverUrl && isLibraryImage(data.coverUrl) ? data.coverUrl : null }
          : {}),
        approved: false, // back to pending after any edit
      })
      .eq("id", itemId);

    if (error) return { error: saveError(error.message) };

    revalidatePath("/library");
    revalidatePath(`/library/type/${data.type}`);
    revalidatePath(`/library/item/${itemId}`);
    revalidatePath("/dashboard");

    return {};
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Something went wrong" };
  }
}
