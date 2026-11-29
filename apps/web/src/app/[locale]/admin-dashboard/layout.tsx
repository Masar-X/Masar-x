import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCachedUser } from "../../../lib/supabase/server";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  // Spec 061 (audit WS2 / MID-2 remainder): the proxy is the single admin
  // gate — it resolves admin status metadata-first with an admins-table
  // fallback, and app_metadata.role is server-synced from public.admins
  // (baseline 20261031000000). The former per-render `admins` re-query
  // duplicated that decision at the cost of one PostgREST roundtrip per
  // admin render (and could bounce a metadata-role admin the proxy admits).
  // Only the free anonymous redirect stays: getCachedUser dedupes with the
  // [locale] layout's call in the same render pass (spec 033 Track C).
  const user = await getCachedUser();

  if (!user) {
    // Locale-prefixed redirects: bare paths rely on middleware locale
    // detection and can flip the visitor's language (review 2026-11-07 D2).
    redirect(`/${locale}/login`);
  }

  return children;
}
