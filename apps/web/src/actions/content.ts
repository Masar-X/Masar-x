'use server';

import { createClient } from '@/lib/supabase/server';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { revalidatePath } from 'next/cache';
import { resolveAdminRole } from '@/lib/api-auth';
import { z } from 'zod';

// Validation schemas

// Security hardening: z.string().url() alone accepts `javascript:`,
// `data:`, and `file:` URLs (zod only validates URL *shape*). These rows
// are rendered as `<a href>`/`<iframe src>`/`window.open` sinks on student
// clients (LectureContentTabs, CourseContent, DocumentReader), so an
// admin-inserted scheme like `javascript:alert(1)` becomes click-triggered
// script execution. Restrict stored content URLs to http(s).
const httpUrlSchema = (message: string) =>
  z
    .string()
    .url(message)
    .refine(
      (value) => {
        try {
          return ['http:', 'https:'].includes(new URL(value).protocol);
        } catch {
          return false;
        }
      },
      'URL must use http or https',
    );

const addFileSchema = z.object({
  title: z.string().min(3, "Title must be at least 3 characters"),
  subject: z.string(),
  fileUrl: httpUrlSchema('Invalid file URL'),
  description: z.string().optional(),
  lectureKey: z.string().optional(),
});

const addVideoSchema = z.object({
  title: z.string().min(3, "Title must be at least 3 characters"),
  subject: z.string(),
  url: httpUrlSchema('Invalid video URL'),
  language: z.enum(['ar', 'en']).default('ar'),
  lectureKey: z.string().optional(),
});

/**
 * Common security check for admin/instructor roles.
 *
 * Security-hardening audit: this used to trust app_metadata.role ONLY —
 * inconsistent with the proxy's app_metadata-OR-admins-row policy and the
 * metrics route's table-only policy (two different definitions of admin).
 * ensureAdmin now delegates to the single policy in `resolveAdminRole`:
 * server-managed app_metadata.role OR an `admins` row, failing closed on
 * any error.
 */
async function ensureAdmin() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { user: null, error: 'Not authenticated' };

  const role = await resolveAdminRole(user);
  if (!role) return { user, error: 'Not authorized' };
  return { user, error: null };
}

/**
 * Resolves the subject UUID and (optionally) the lecture UUID for a given
 * subject name + lecture key combo. Returns nulls if not found.
 *
 * Casts results to `never` + explicit shape because Supabase JS v2.97's
 * generic inference resolves the admin client result to `never`.
 */
async function resolveSubjectAndLecture(
  subjectName: string,
  lectureKey: string | undefined,
): Promise<{ subjectId: string | null; lectureId: string | null }> {
  const admin = getSupabaseAdmin();

  const { data: subjectRows } = await admin
    .from('subjects')
    .select('id')
    .eq('name', subjectName)
    .limit(1);

  const subjectId = (subjectRows as { id: string }[] | null)?.[0]?.id ?? null;

  if (!lectureKey || !subjectId) {
    return { subjectId, lectureId: null };
  }

  const { data: lectureRows } = await admin
    .from('subject_lectures')
    .select('id')
    .eq('subject', subjectName)
    .eq('lecture_key', lectureKey)
    .limit(1);

  const lectureId = (lectureRows as { id: string }[] | null)?.[0]?.id ?? null;
  return { subjectId, lectureId };
}

/**
 * Adds a new file to a subject/lecture.
 *
 * Migrated from pg + Drizzle to Supabase JS service-role client.
 */
export async function addFile(_prevState: unknown, formData: FormData) {
  const { user, error: authError } = await ensureAdmin();
  if (authError) return { success: false, error: authError };

  const rawData = {
    title: formData.get('title') as string,
    subject: formData.get('subject') as string,
    fileUrl: formData.get('fileUrl') as string,
    description: formData.get('description') as string,
    lectureKey: formData.get('lectureKey') as string,
  };

  const validated = addFileSchema.safeParse(rawData);
  if (!validated.success) {
    return { success: false, error: validated.error.issues[0].message };
  }

  try {
    const admin = getSupabaseAdmin();
    const { subjectId, lectureId } = await resolveSubjectAndLecture(
      validated.data.subject,
      validated.data.lectureKey,
    );

    const { error: insertError } = await admin
      .from('files')
      .insert({
        id: crypto.randomUUID(),
        title: validated.data.title,
        subject: validated.data.subject,
        subject_id: subjectId,
        file_url: validated.data.fileUrl,
        description: validated.data.description || null,
        user_id: user!.id,
        lecture_key: validated.data.lectureKey || null,
        lecture_id: lectureId,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      } as never);

    if (insertError) throw insertError;

    revalidatePath(`/[locale]/subjects/${encodeURIComponent(validated.data.subject)}`, 'page');
    return { success: true, message: 'File added successfully' };
  } catch (error) {
    console.error('Error adding file:', error);
    return { success: false, error: 'Internal server error' };
  }
}

/**
 * Adds a new video to a subject/lecture.
 */
export async function addVideo(_prevState: unknown, formData: FormData) {
  const { user, error: authError } = await ensureAdmin();
  if (authError) return { success: false, error: authError };

  const rawData = {
    title: formData.get('title') as string,
    subject: formData.get('subject') as string,
    url: formData.get('url') as string,
    language: formData.get('language') as 'ar' | 'en',
    lectureKey: formData.get('lectureKey') as string,
  };

  const validated = addVideoSchema.safeParse(rawData);
  if (!validated.success) {
    return { success: false, error: validated.error.issues[0].message };
  }

  try {
    const admin = getSupabaseAdmin();
    const { subjectId, lectureId } = await resolveSubjectAndLecture(
      validated.data.subject,
      validated.data.lectureKey,
    );

    const { error: insertError } = await admin
      .from('videos')
      .insert({
        id: crypto.randomUUID(),
        title: validated.data.title,
        subject: validated.data.subject,
        subject_id: subjectId,
        url: validated.data.url,
        language: validated.data.language,
        user_id: user!.id,
        lecture_key: validated.data.lectureKey || null,
        lecture_id: lectureId,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      } as never);

    if (insertError) throw insertError;

    revalidatePath(`/[locale]/subjects/${encodeURIComponent(validated.data.subject)}`, 'page');
    return { success: true, message: 'Video added successfully' };
  } catch (error) {
    console.error('Error adding video:', error);
    return { success: false, error: 'Internal server error' };
  }
}
