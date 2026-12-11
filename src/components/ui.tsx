import * as React from "react";
import { cn } from "@/lib/utils";

export function Button({
  className,
  variant = "primary",
  size = "md",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "outline" | "danger" | "ghost";
  size?: "sm" | "md";
}) {
  const variants = {
    primary:
      "bg-[#ff4d00] text-[#0b0b0d] font-semibold hover:bg-[#ff5a1a] shadow-[0_0_24px_-6px_rgba(255,77,0,0.55)]",
    secondary:
      "bg-[#1a1a1f] text-[#ece9e1] border border-[#ece9e1]/12 hover:bg-[#23232a]",
    outline:
      "border border-[#ece9e1]/20 bg-transparent text-[#ece9e1] hover:border-[#ece9e1]/40 hover:bg-[#ece9e1]/5",
    danger:
      "bg-rose-600/90 text-white hover:bg-rose-500",
    ghost:
      "text-[#9b9890] hover:bg-[#ece9e1]/8 hover:text-[#ece9e1]",
  };
  const sizes = {
    sm: "h-8 px-3 text-xs",
    md: "h-9 px-4 text-sm",
  };
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed",
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    />
  );
}

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-[#ece9e1]/12 bg-[#101013]/90 backdrop-blur-sm shadow-[0_12px_40px_-20px_rgba(0,0,0,0.9)]",
        className
      )}
      {...props}
    />
  );
}

export function Badge({
  className,
  tone = "slate",
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & {
  tone?: "slate" | "indigo" | "emerald" | "amber" | "rose" | "sky" | "violet";
}) {
  const tones = {
    slate: "bg-[#ece9e1]/8 text-[#9b9890] border-[#ece9e1]/15",
    indigo: "bg-[#ff4d00]/15 text-[#ff7a42] border-[#ff4d00]/35",
    emerald: "bg-emerald-500/12 text-emerald-300 border-emerald-500/30",
    amber: "bg-[#d4af37]/15 text-[#e0b83a] border-[#d4af37]/35",
    rose: "bg-rose-500/15 text-rose-300 border-rose-500/35",
    sky: "bg-sky-500/12 text-sky-300 border-sky-500/30",
    violet: "bg-[#d4af37]/15 text-[#e0b83a] border-[#d4af37]/40",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium tracking-tight",
        tones[tone],
        className
      )}
      {...props}
    />
  );
}

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "w-full rounded-lg border border-[#ece9e1]/15 bg-[#0b0b0d] px-3 py-2 text-sm text-[#ece9e1] placeholder:text-[#6b6860] focus:border-[#ff4d00] focus:outline-none focus:ring-2 focus:ring-[#ff4d00]/20",
        className
      )}
      {...props}
    />
  );
}

export function Textarea({ className, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        "w-full rounded-lg border border-[#ece9e1]/15 bg-[#0b0b0d] px-3 py-2 text-sm text-[#ece9e1] placeholder:text-[#6b6860] focus:border-[#ff4d00] focus:outline-none focus:ring-2 focus:ring-[#ff4d00]/20",
        className
      )}
      {...props}
    />
  );
}

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn(
        "block font-mono text-[11px] font-medium uppercase tracking-widest text-[#8b887f] mb-1.5",
        className
      )}
      {...props}
    />
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#ece9e1]/15 bg-[#101013] p-6 text-[#ece9e1] shadow-2xl">
        <div className="mb-4 flex items-center justify-between border-b border-[#ece9e1]/10 pb-3">
          <h3 className="font-display text-lg font-semibold text-[#f0ede6]">{title}</h3>
          <button
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-sm text-[#8b887f] hover:bg-[#ece9e1]/10 hover:text-[#ece9e1] cursor-pointer"
          >
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
