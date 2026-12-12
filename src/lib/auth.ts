import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { config, isSupabaseConfigured } from "./config";
import type { AppUser, Role } from "./types";

const DEMO_USER: AppUser = { id: "demo-admin", email: "demo@local", name: "Demo admin", role: "admin", demo: true };

const PERMISSIONS: Record<string, Role[]> = {
  "content.generate": ["admin", "marketer"],
  "content.edit": ["admin", "marketer"],
  "content.approve": ["admin", "reviewer"],
  "content.schedule": ["admin", "marketer", "reviewer"],
  "content.publish": ["admin"],
  "library.edit": ["admin", "marketer"],
  "library.confirm": ["admin", "reviewer"],
  "brand.edit": ["admin"],
  "settings.edit": ["admin"],
};

export type Permission = keyof typeof PERMISSIONS;

export class AuthError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/**
 * Current user. In demo mode (no Supabase) a single local admin is used and
 * the UI says so. With Supabase, the session cookie is verified server-side
 * and the role is read from the `profiles` table.
 */
export async function currentUser(): Promise<AppUser | null> {
  if (!isSupabaseConfigured()) return DEMO_USER;
  const store = await cookies();
  const supabase = createServerClient(config.supabase.url!, config.supabase.anonKey!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (all) => {
        try {
          all.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Called from a Server Component: cookies are refreshed by middleware.
        }
      },
    },
  });
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const { data: profile } = await supabase.from("profiles").select("role, full_name").eq("id", data.user.id).maybeSingle();
  return { id: data.user.id, email: data.user.email ?? "", name: profile?.full_name ?? data.user.email ?? "User", role: (profile?.role as Role) ?? "viewer", demo: false };
}

export async function requireUser(permission?: Permission): Promise<AppUser> {
  const user = await currentUser();
  if (!user) throw new AuthError("Sign in required", 401);
  if (permission && !PERMISSIONS[permission].includes(user.role)) throw new AuthError(`Your role (${user.role}) cannot ${permission.replace(".", " ")}.`, 403);
  return user;
}

export function can(user: AppUser, permission: Permission) {
  return PERMISSIONS[permission].includes(user.role);
}
