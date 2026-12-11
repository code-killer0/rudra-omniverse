"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Sparkles, LayoutDashboard, LogOut, PlusCircle } from "lucide-react";
import { Button } from "./ui";

export function Navbar({ user }: { user: { name: string; email: string } }) {
  const pathname = usePathname();
  const router = useRouter();

  async function handleLogout() {
    await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "logout" }),
    });
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-40 border-b border-[#ece9e1]/10 bg-[#0b0b0d]/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#ff4d00] text-[#0b0b0d] shadow-[0_0_20px_-4px_rgba(255,77,0,0.7)]">
              <Sparkles className="h-4 w-4" />
            </span>
            <div className="leading-none">
              <span className="font-display text-base font-semibold tracking-tight text-[#f0ede6]">
                RudraOmniverse
              </span>
              <span className="ml-2 rounded border border-[#d4af37]/35 bg-[#d4af37]/10 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-widest text-[#e0b83a]">
                Social AI
              </span>
            </div>
          </Link>

          <nav className="flex items-center gap-1">
            <Link
              href="/"
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                pathname === "/"
                  ? "bg-[#ece9e1]/10 text-[#f0ede6] border border-[#ece9e1]/15"
                  : "text-[#8b887f] hover:bg-[#ece9e1]/5 hover:text-[#ece9e1]"
              }`}
            >
              <LayoutDashboard className="h-4 w-4" />
              Dashboard
            </Link>
            <Link
              href="/create"
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                pathname === "/create"
                  ? "bg-[#ece9e1]/10 text-[#f0ede6] border border-[#ece9e1]/15"
                  : "text-[#8b887f] hover:bg-[#ece9e1]/5 hover:text-[#ece9e1]"
              }`}
            >
              <PlusCircle className="h-4 w-4" />
              AI Studio
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden text-right sm:block">
            <p className="text-xs font-medium text-[#ece9e1]">{user.name}</p>
            <p className="font-mono text-[11px] text-[#8b887f]">{user.email}</p>
          </div>
          <Button variant="outline" size="sm" onClick={handleLogout}>
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </Button>
        </div>
      </div>
    </header>
  );
}
