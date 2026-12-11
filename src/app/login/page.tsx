"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles, KeyRound } from "lucide-react";
import { Button, Card, Input, Label } from "@/components/ui";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submitAuth(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          mode === "login"
            ? { action: "login", email, password }
            : { action: "register", email, name, password }
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Authentication failed");
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  }

  function fillDemo() {
    setMode("login");
    setEmail("demo@omniverse.ai");
    setPassword("DemoPass123!");
    setError(null);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#0b0b0d] p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-[#ece9e1]/15 bg-[#101013] px-3 py-1 font-mono text-[11px] uppercase tracking-widest text-[#d4af37]">
            <Sparkles className="h-3 w-3 text-[#ff4d00]" />
            RudraOmniverse Ecosystem
          </span>
          <h1 className="mt-4 font-display text-3xl font-semibold tracking-tight text-[#f0ede6]">
            From Prompt to Published.
          </h1>
          <p className="mt-1.5 text-sm text-[#8b887f]">
            LangGraph Claim Validation · Explicit Approval · BullMQ Scheduler
          </p>
        </div>

        <Card className="p-6 sm:p-8">
          <div className="mb-5 rounded-xl border border-[#d4af37]/30 bg-[#d4af37]/8 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#e0b83a]">
                  Demo Access
                </p>
                <p className="mt-0.5 font-mono text-xs text-[#ece9e1]">
                  demo@omniverse.ai / DemoPass123!
                </p>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={fillDemo}>
                <KeyRound className="h-3.5 w-3.5 text-[#e0b83a]" />
                Fill Demo
              </Button>
            </div>
          </div>

          <form onSubmit={submitAuth} className="space-y-4">
            {mode === "register" && (
              <div>
                <Label htmlFor="name">Full Name</Label>
                <Input
                  id="name"
                  required
                  placeholder="Alex Rivera"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
            )}

            <div>
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                required
                placeholder="you@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div>
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                required
                minLength={6}
                placeholder="••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            {error && (
              <p className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {error}
              </p>
            )}

            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "Authenticating..." : mode === "login" ? "Enter Workspace" : "Create Account"}
            </Button>
          </form>

          <div className="mt-5 text-center text-xs text-[#8b887f]">
            {mode === "login" ? (
              <>
                Need a new workspace account?{" "}
                <button
                  type="button"
                  onClick={() => setMode("register")}
                  className="font-semibold text-[#ff5a1a] hover:underline cursor-pointer"
                >
                  Register
                </button>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <button
                  type="button"
                  onClick={() => setMode("login")}
                  className="font-semibold text-[#ff5a1a] hover:underline cursor-pointer"
                >
                  Sign In
                </button>
              </>
            )}
          </div>
        </Card>
      </div>
    </main>
  );
}
