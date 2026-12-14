"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, CalendarDays, CheckSquare, Home, Megaphone, Package, Palette, Settings, Sparkles } from "lucide-react";
import { cn } from "@/components/ui";
import type { AppUser } from "@/lib/types";

const NAV = [
  { href: "/", label: "Overview", icon: Home },
  { href: "/studio", label: "Content Studio", icon: Sparkles },
  { href: "/approvals", label: "Approval Queue", icon: CheckSquare },
  { href: "/calendar", label: "Content Calendar", icon: CalendarDays },
  { href: "/campaigns", label: "Campaigns", icon: Megaphone },
  { href: "/products", label: "Product Library", icon: Package },
  { href: "/brand", label: "Brand Kit", icon: Palette },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
];

export function Sidebar({ user, modes }: { user: AppUser | null; modes: { name: string; live: boolean; label: string }[] }) {
  const path = usePathname();
  const publishing = modes.find((m) => m.name.includes("publishing"));
  const ai = modes.find((m) => m.name.includes("AI"));
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  return (
    <aside className="sticky top-0 flex h-screen w-[248px] shrink-0 flex-col border-r border-line bg-canvas px-3 py-5">
      <Link href="/" className="mb-6 flex items-center gap-3 px-2">
        <span className="grid size-9 place-items-center rounded-[10px] bg-inverse text-white">
          <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden>
            <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z" />
          </svg>
        </span>
        <span>
          <span className="block text-[15px] font-semibold leading-5">Content Engine</span>
          <span className="block text-[12px] text-ink-2">HealthCare Direct (K) Ltd</span>
        </span>
      </Link>
      <nav className="flex flex-col gap-0.5">
        {NAV.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className={cn("flex h-9 items-center gap-3 rounded-[10px] px-3 text-[14px] text-ink-2 hover:bg-subtle hover:text-ink", active(href) && "bg-surface font-medium text-ink shadow-[0_1px_2px_rgba(14,26,31,0.06)]")}
          >
            <Icon className="size-[18px]" strokeWidth={1.75} />
            {label}
          </Link>
        ))}
      </nav>
      <div className="mt-auto space-y-3">
        <div className="rounded-[14px] border border-line bg-surface p-3">
          <p className="flex items-center gap-2 text-[13px] font-medium">
            <span className={cn("size-2 rounded-full", publishing?.live ? "bg-st-approved" : "bg-st-review")} />
            {publishing?.live ? "Live publishing" : "Simulated publishing"}
          </p>
          <p className="mt-1 text-[12px] leading-4 text-ink-2">{publishing?.live ? "Approved posts go to Meta." : "Meta accounts not connected. Nothing will go live."}</p>
          <p className="mt-2 flex items-center gap-2 text-[12px] text-ink-2">
            <span className={cn("size-2 rounded-full", ai?.live ? "bg-st-approved" : "bg-st-review")} />
            {ai?.label}
          </p>
        </div>
        <Link href="/settings" className={cn("flex h-9 items-center gap-3 rounded-[10px] px-3 text-ink-2 hover:bg-subtle", active("/settings") && "bg-surface text-ink")}>
          <Settings className="size-[18px]" strokeWidth={1.75} /> Settings
        </Link>
        {user ? (
          <div className="flex items-center gap-3 px-2">
            <span className="grid size-8 place-items-center rounded-full bg-accent-subtle text-[12px] font-semibold text-accent">{user.name.slice(0, 1)}</span>
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-medium">{user.name}</span>
              <span className="block text-[12px] capitalize text-ink-2">{user.role}{user.demo ? " · demo" : ""}</span>
            </span>
          </div>
        ) : null}
      </div>
    </aside>
  );
}
