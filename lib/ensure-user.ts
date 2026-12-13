import type { User } from "@supabase/supabase-js";
import { db } from "@/lib/db";
import { users } from "@/db/schema";

/**
 * アプリ側の users 行を用意する。
 *
 * 認証は Supabase Auth が持っているが、books / quotes / tags などは
 * すべて public.users を参照する外部キーを持つため、この行が無いと
 * 何も作れない（FK 違反 23503 になる）。
 * ログイン直後と、データを作る前に必ず通すこと。
 */
export async function ensureUserRow(user: User) {
  await db
    .insert(users)
    .values({
      id: user.id,
      email: user.email!,
      name: user.user_metadata?.full_name ?? null,
      avatarUrl: user.user_metadata?.avatar_url ?? null,
    })
    .onConflictDoNothing();
}
