import { uploadLibraryImage } from "@/lib/library-actions";
import { getSupabaseBrowserClient } from "@/lib/supabase-client";
import { compressImage } from "@/components/birthday/compress";

/** Shrink, upload and return the public URL. Throws with a readable message. */
export async function uploadImage(file: File): Promise<string> {
  const { data } = await getSupabaseBrowserClient().auth.getSession();
  if (!data.session) throw new Error("Please sign in to add images.");
  const form = new FormData();
  form.append("file", await compressImage(file));
  form.append("token", data.session.access_token);
  const result = await uploadLibraryImage(form);
  if (!result.url) throw new Error(result.error ?? "Couldn't upload the image.");
  return result.url;
}
