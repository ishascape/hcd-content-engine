import { cva, type VariantProps } from "class-variance-authority";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import * as React from "react";
import type { PostStatus } from "@/lib/types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[10px] text-[14px] font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-accent text-white hover:bg-[#095c58]",
        secondary: "border border-line bg-surface text-ink hover:bg-subtle",
        ghost: "text-ink-2 hover:bg-subtle hover:text-ink",
        danger: "border border-line bg-surface text-st-failed hover:bg-[#fdecea]",
        dark: "bg-inverse text-white hover:bg-black",
      },
      size: { sm: "h-8 px-3 text-[13px]", md: "h-9 px-4", lg: "h-10 px-5", icon: "size-9" },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, ...props }, ref) => (
  <button ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />
));
Button.displayName = "Button";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input ref={ref} className={cn("h-9 w-full rounded-[10px] border border-line bg-surface px-3 text-[14px] outline-none placeholder:text-ink-3 focus:border-accent", className)} {...props} />
));
Input.displayName = "Input";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn("w-full rounded-[10px] border border-line bg-surface px-3 py-2 text-[14px] outline-none placeholder:text-ink-3 focus:border-accent", className)} {...props} />
));
Textarea.displayName = "Textarea";

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(({ className, ...props }, ref) => (
  <select ref={ref} className={cn("h-9 w-full rounded-[10px] border border-line bg-surface px-2 text-[14px] outline-none focus:border-accent", className)} {...props} />
));
Select.displayName = "Select";

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("mb-1 block text-[12px] font-medium text-ink-2", className)} {...props} />;
}

export function Panel({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-[14px] border border-line bg-surface", className)} {...props} />;
}

const STATUS: Record<PostStatus, { label: string; color: string }> = {
  draft: { label: "Draft", color: "#8A9491" },
  generating: { label: "Generating", color: "#7C5CFA" },
  ready_for_review: { label: "Ready for review", color: "#C98A0B" },
  changes_requested: { label: "Changes requested", color: "#D9622B" },
  approved: { label: "Approved", color: "#178A4E" },
  scheduled: { label: "Scheduled", color: "#2563EB" },
  published: { label: "Published", color: "#0E1A1F" },
  failed: { label: "Failed", color: "#D92D20" },
  archived: { label: "Archived", color: "#8A9491" },
};

export function StatusBadge({ status, className }: { status: PostStatus; className?: string }) {
  const s = STATUS[status];
  return (
    <span className={cn("inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium", className)} style={{ color: s.color, background: `color-mix(in srgb, ${s.color} 12%, white)` }}>
      <span className="size-1.5 rounded-full" style={{ background: s.color }} />
      {s.label}
    </span>
  );
}

export function Chip({ active, className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex h-[30px] items-center gap-1.5 rounded-full border px-3 text-[13px] transition-colors",
        active ? "border-inverse bg-inverse text-white" : "border-line bg-surface text-ink-2 hover:border-line-strong hover:text-ink",
        className,
      )}
      {...props}
    />
  );
}

export function Tag({ tone = "neutral", className, ...props }: React.HTMLAttributes<HTMLSpanElement> & { tone?: "neutral" | "warn" | "ok" | "bad" | "info" }) {
  const tones = {
    neutral: "bg-subtle text-ink-2",
    warn: "bg-[#fbf3e2] text-[#8a5d00]",
    ok: "bg-[#e6f4ec] text-st-approved",
    bad: "bg-[#fdecea] text-st-failed",
    info: "bg-[#e8effd] text-st-scheduled",
  };
  return <span className={cn("inline-flex h-5 items-center rounded-[6px] px-1.5 text-[11px] font-medium", tones[tone], className)} {...props} />;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-[28px] font-semibold leading-[34px] tracking-[-0.6px]">{title}</h1>
        {subtitle ? <p className="mt-1 text-ink-2">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex items-center gap-3">{actions}</div> : null}
    </div>
  );
}

export function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between">
      <h2 className="text-[16px] font-semibold leading-[22px] tracking-[-0.2px]">{children}</h2>
      {action}
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[14px] border border-dashed border-line-strong bg-surface px-6 py-12 text-center">
      <p className="font-medium">{title}</p>
      <p className="mt-1 max-w-md text-ink-2">{body}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function DemoNote({ children }: { children: React.ReactNode }) {
  return <p className="mono mt-6 text-ink-3">{children}</p>;
}
