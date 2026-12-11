"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Sparkles,
  ShieldCheck,
  AlertTriangle,
  RefreshCw,
  CheckCircle2,
  Save,
  Wand2,
  Flame,
  ExternalLink,
} from "lucide-react";
import { Badge, Button, Card, Input, Label, Textarea } from "@/components/ui";
import { SocialPreviewCard, type PlatformVariantContent } from "@/components/social-preview";
import { formatApiError } from "@/lib/utils";

export interface SavedBusinessProfile {
  businessName: string;
  businessDetails: string;
}

interface ClaimWarning {
  claim: string;
  reason: string;
}

interface ViralInsightsData {
  summary: string;
  hooksApplied: string[];
  sources: Array<{ title: string; url?: string }>;
}

interface GeneratedPostState {
  id: string;
  caption: string;
  hashtags: string[];
  cta: string;
  platformVariants?: Partial<Record<"FACEBOOK" | "INSTAGRAM", PlatformVariantContent>> | null;
  viralInsights?: ViralInsightsData | null;
  claimsMade: string[];
  isGrounded: boolean;
  claimWarnings: ClaimWarning[];
  langsmithTraceId: string | null;
  status: string;
}

function splitTags(raw: string): string[] {
  return raw
    .split(/[\s,]+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

export function StudioClient({ savedProfiles = [] }: { savedProfiles?: SavedBusinessProfile[] }) {
  const router = useRouter();
  const [businessName, setBusinessName] = useState("");
  const [businessDetails, setBusinessDetails] = useState("");
  const [topic, setTopic] = useState("");
  const [targetAudience, setTargetAudience] = useState("");
  const [tone, setTone] = useState("Warm & Authentic");
  const [platforms, setPlatforms] = useState<Array<"FACEBOOK" | "INSTAGRAM">>([
    "FACEBOOK",
    "INSTAGRAM",
  ]);

  const [post, setPost] = useState<GeneratedPostState | null>(null);
  const [activeEditorTab, setActiveEditorTab] = useState<"FACEBOOK" | "INSTAGRAM">("FACEBOOK");

  // Single-draft state (pre-viral)
  const [editCaption, setEditCaption] = useState("");
  const [editHashtags, setEditHashtags] = useState("");
  const [editCta, setEditCta] = useState("");

  // Separate Facebook & Instagram drafts (post Make It Viral)
  const [fbDraft, setFbDraft] = useState({ caption: "", cta: "", hashtags: "" });
  const [igDraft, setIgDraft] = useState({ caption: "", cta: "", hashtags: "" });

  const [loading, setLoading] = useState(false);
  const [viralizing, setViralizing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const hasPlatformVariants = Boolean(post?.platformVariants?.FACEBOOK || post?.platformVariants?.INSTAGRAM);

  function syncDraftEditors(p: GeneratedPostState) {
    setEditCaption(p.caption);
    setEditHashtags(p.hashtags.join(" "));
    setEditCta(p.cta);
    if (p.platformVariants?.FACEBOOK) {
      setFbDraft({
        caption: p.platformVariants.FACEBOOK.caption,
        cta: p.platformVariants.FACEBOOK.cta,
        hashtags: p.platformVariants.FACEBOOK.hashtags.join(" "),
      });
    }
    if (p.platformVariants?.INSTAGRAM) {
      setIgDraft({
        caption: p.platformVariants.INSTAGRAM.caption,
        cta: p.platformVariants.INSTAGRAM.cta,
        hashtags: p.platformVariants.INSTAGRAM.hashtags.join(" "),
      });
    }
  }

  function loadSample() {
    setBusinessName("GreenBean Roasters");
    setBusinessDetails(
      "Small-batch specialty coffee roaster in Austin, TX. Ethically sourced single-origin beans roasted weekly. Free local delivery on orders over $35. Open Tue-Sun 7am-4pm."
    );
    setTopic("Launch of our Spring Ethiopian Yirgacheffe Roast");
    setTargetAudience("Austin specialty coffee enthusiasts and remote workers");
    setTone("Warm & Artisanal");
    setPlatforms(["FACEBOOK", "INSTAGRAM"]);
    setError(null);
  }

  function togglePlatform(p: "FACEBOOK" | "INSTAGRAM") {
    setPlatforms((prev) =>
      prev.includes(p) ? (prev.length > 1 ? prev.filter((x) => x !== p) : prev) : [...prev, p]
    );
  }

  async function handleGenerate(regenerate = false) {
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessName,
          businessDetails,
          topic,
          targetAudience,
          tone,
          platforms,
          saveAsDraft: true,
          existingPostId: regenerate && post ? post.id : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(formatApiError(data));
        return;
      }
      const p = data.post as GeneratedPostState;
      setPost(p);
      syncDraftEditors(p);
      setNotice(
        regenerate
          ? "Regenerated grounded draft from your brief."
          : "Generated initial draft purely from your input (no internet lookup yet). Click 'Make It Viral' to optimize using live domain trends."
      );
    } catch {
      setError("Network error calling AI generation endpoint.");
    } finally {
      setLoading(false);
    }
  }

  async function handleMakeItViral() {
    if (!post) return;
    setError(null);
    setNotice(null);
    setViralizing(true);
    try {
      const res = await fetch(`/api/posts/${post.id}/viralize`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(formatApiError(data));
        return;
      }
      const p = data.post as GeneratedPostState;
      setPost(p);
      syncDraftEditors(p);
      setActiveEditorTab(platforms[0] ?? "FACEBOOK");
      setNotice(
        "Analyzed top domain trends via LangGraph tool call and generated distinct viral copy for Facebook & Instagram!"
      );
    } catch {
      setError("Network error running viral optimizer.");
    } finally {
      setViralizing(false);
    }
  }

  async function handleSaveEdits() {
    if (!post) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const payload = hasPlatformVariants
        ? {
            platforms,
            platformVariants: {
              FACEBOOK: {
                caption: fbDraft.caption,
                cta: fbDraft.cta,
                hashtags: splitTags(fbDraft.hashtags),
              },
              INSTAGRAM: {
                caption: igDraft.caption,
                cta: igDraft.cta,
                hashtags: splitTags(igDraft.hashtags),
              },
            },
            revalidateClaims: true,
            note: "Edited platform-specific viral copy in AI Studio",
          }
        : {
            caption: editCaption,
            hashtags: splitTags(editHashtags),
            cta: editCta,
            platforms,
            revalidateClaims: true,
            note: "Edited in AI Content Studio",
          };

      const res = await fetch(`/api/posts/${post.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(formatApiError(data));
        return;
      }
      const p = data.post as GeneratedPostState;
      setPost(p);
      syncDraftEditors(p);
      setNotice("Edits saved and claim verification re-run.");
    } catch {
      setError("Failed to save draft edits.");
    } finally {
      setSaving(false);
    }
  }

  async function handleApprove() {
    if (!post) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/posts/${post.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "APPROVED",
          note: "Approved directly from AI Content Studio",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(formatApiError(data));
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("Network error approving post.");
    } finally {
      setSaving(false);
    }
  }

  const livePreviewVariants = hasPlatformVariants
    ? {
        FACEBOOK: {
          caption: fbDraft.caption,
          cta: fbDraft.cta,
          hashtags: splitTags(fbDraft.hashtags),
        },
        INSTAGRAM: {
          caption: igDraft.caption,
          cta: igDraft.cta,
          hashtags: splitTags(igDraft.hashtags),
        },
      }
    : null;

  const activeDraft = activeEditorTab === "FACEBOOK" ? fbDraft : igDraft;
  const setActiveDraft = (patch: Partial<{ caption: string; cta: string; hashtags: string }>) => {
    if (activeEditorTab === "FACEBOOK") {
      setFbDraft((prev) => ({ ...prev, ...patch }));
    } else {
      setIgDraft((prev) => ({ ...prev, ...patch }));
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="font-mono text-[11px] uppercase tracking-widest text-[#d4af37]">
            LangGraph Studio · Claim Grounding & Viralizer
          </span>
          <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight text-[#f0ede6]">
            AI Content Studio
          </h1>
          <p className="text-sm text-[#8b887f]">
            Generate grounded drafts from your brief, then click <strong className="text-[#ece9e1]">Make It Viral</strong> to pull live internet trends and craft distinct Facebook &amp; Instagram copy.
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={loadSample}>
          <Wand2 className="h-3.5 w-3.5 text-[#ff5a1a]" />
          Load Sample Brief
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <h2 className="mb-4 font-display text-lg font-semibold text-[#f0ede6]">
            1. Campaign Brief & Source Facts
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleGenerate(false);
            }}
            className="space-y-4"
          >
            {savedProfiles.length > 0 && (
              <div>
                <Label htmlFor="savedProfile">Reuse Saved Business Profile</Label>
                <select
                  id="savedProfile"
                  defaultValue=""
                  onChange={(e) => {
                    const match = savedProfiles.find((p) => p.businessName === e.target.value);
                    if (match) {
                      setBusinessName(match.businessName);
                      setBusinessDetails(match.businessDetails);
                    }
                  }}
                  className="w-full rounded-lg border border-[#ece9e1]/15 bg-[#0b0b0d] px-3 py-2 text-sm text-[#ece9e1] focus:border-[#ff4d00] focus:outline-none focus:ring-2 focus:ring-[#ff4d00]/20"
                >
                  <option value="">Select a previously used business...</option>
                  {savedProfiles.map((p) => (
                    <option key={p.businessName} value={p.businessName}>
                      {p.businessName}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <Label htmlFor="businessName">Business Name</Label>
              <Input
                id="businessName"
                required
                placeholder="e.g., GreenBean Roasters"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
              />
            </div>

            <div>
              <Label htmlFor="businessDetails">Business Details (Fact-Check Source of Truth)</Label>
              <Textarea
                id="businessDetails"
                required
                rows={4}
                placeholder="Describe verified products, pricing, locations, delivery rules, and hours. Any claim outside these facts will be flagged."
                value={businessDetails}
                onChange={(e) => setBusinessDetails(e.target.value)}
              />
            </div>

            <div>
              <Label htmlFor="topic">Content Topic</Label>
              <Input
                id="topic"
                required
                placeholder="e.g., Weekend launch of Ethiopian single-origin beans"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="audience">Target Audience</Label>
                <Input
                  id="audience"
                  required
                  placeholder="e.g., Local coffee enthusiasts"
                  value={targetAudience}
                  onChange={(e) => setTargetAudience(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="tone">Preferred Tone</Label>
                <Input
                  id="tone"
                  required
                  placeholder="e.g., Warm & Artisanal"
                  value={tone}
                  onChange={(e) => setTone(e.target.value)}
                />
              </div>
            </div>

            <div>
              <Label>Target Platforms (Mock Providers)</Label>
              <div className="flex gap-3">
                {(["FACEBOOK", "INSTAGRAM"] as const).map((p) => {
                  const active = platforms.includes(p);
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => togglePlatform(p)}
                      className={`rounded-lg border px-3 py-1.5 font-mono text-xs font-semibold transition cursor-pointer ${
                        active
                          ? "border-[#ff4d00] bg-[#ff4d00]/15 text-[#ff7a42]"
                          : "border-[#ece9e1]/15 bg-[#0b0b0d] text-[#8b887f] hover:text-[#ece9e1]"
                      }`}
                    >
                      {active ? "✓ " : ""}
                      {p}
                    </button>
                  );
                })}
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-300">
                {error}
              </div>
            )}

            <Button type="submit" className="w-full" disabled={loading || viralizing}>
              <Sparkles className="h-4 w-4" />
              {loading ? "Running LangGraph Pipeline..." : "Generate & Verify Claims"}
            </Button>
          </form>
        </Card>

        <Card className="p-6">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold text-[#f0ede6]">
              2. Generated Draft & Claim Validation
            </h2>
            {post?.langsmithTraceId && (
              <a href="https://smith.langchain.com" target="_blank" rel="noreferrer">
                <Badge tone="violet">LangSmith: {post.langsmithTraceId.slice(0, 8)}…</Badge>
              </a>
            )}
          </div>

          {!post ? (
            <div className="flex h-72 flex-col items-center justify-center rounded-xl border border-dashed border-[#ece9e1]/15 bg-[#0b0b0d]/70 p-6 text-center">
              <Sparkles className="mb-2 h-8 w-8 text-[#ff4d00]/80" />
              <p className="text-sm font-medium text-[#ece9e1]">No draft generated yet</p>
              <p className="mt-1 text-xs text-[#8b887f]">
                Fill in your business details and run the LangGraph workflow to generate a verified draft.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {notice && (
                <div className="rounded-lg border border-[#ff4d00]/30 bg-[#ff4d00]/10 px-3 py-2 text-xs text-[#ff9b6e]">
                  {notice}
                </div>
              )}

              {post.isGrounded ? (
                <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  <div>
                    <p className="text-xs font-semibold text-emerald-300">
                      All Claims Grounded in Business Details
                    </p>
                    <p className="text-xs text-emerald-200/80">
                      Verified claims: {post.claimsMade.join(" · ") || "General brand copy"}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-[#d4af37]/40 bg-[#d4af37]/10 p-3">
                  <div className="flex items-center gap-2 text-[#e0b83a]">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-[#d4af37]" />
                    <p className="text-xs font-semibold">
                      Unsupported Business Claims Flagged (Approval Blocked Until Resolved)
                    </p>
                  </div>
                  <ul className="mt-2 space-y-1 text-xs text-[#ece9e1]/90">
                    {post.claimWarnings.map((w, idx) => (
                      <li key={idx}>
                        • <span className="font-semibold text-[#e0b83a]">{w.claim}:</span> {w.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {post.viralInsights && (
                <div className="rounded-xl border border-[#d4af37]/30 bg-[#0b0b0d] p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#e0b83a]">
                      <Flame className="h-3.5 w-3.5 text-[#ff4d00]" />
                      Viral Insights Applied (Web Trend Tool)
                    </span>
                    <Badge tone="amber">{post.viralInsights.sources.length} Sources</Badge>
                  </div>
                  <p className="text-xs text-[#ece9e1]/90">{post.viralInsights.summary}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {post.viralInsights.hooksApplied.map((hook, i) => (
                      <span
                        key={i}
                        className="rounded-md border border-[#ece9e1]/12 bg-[#141418] px-2 py-0.5 text-[11px] text-[#9b9890]"
                      >
                        {hook}
                      </span>
                    ))}
                  </div>
                  {post.viralInsights.sources.length > 0 && (
                    <div className="pt-1 text-[11px] text-[#8b887f]">
                      <span className="font-mono uppercase text-[10px]">Analyzed: </span>
                      {post.viralInsights.sources.slice(0, 4).map((s, i) => (
                        <span key={i}>
                          {i > 0 ? " · " : ""}
                          {s.url ? (
                            <a
                              href={s.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-0.5 text-[#d4af37] hover:underline"
                            >
                              {s.title.slice(0, 40)}
                              <ExternalLink className="h-2.5 w-2.5" />
                            </a>
                          ) : (
                            s.title.slice(0, 40)
                          )}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {hasPlatformVariants ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label className="mb-0">Platform-Tailored Viral Copy</Label>
                    <div className="flex gap-1.5">
                      {(["FACEBOOK", "INSTAGRAM"] as const).map((tab) => (
                        <button
                          key={tab}
                          type="button"
                          onClick={() => setActiveEditorTab(tab)}
                          className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-semibold cursor-pointer transition ${
                            activeEditorTab === tab
                              ? "bg-[#ff4d00] text-[#0b0b0d]"
                              : "border border-[#ece9e1]/15 bg-[#0b0b0d] text-[#8b887f] hover:text-[#ece9e1]"
                          }`}
                        >
                          {tab}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <Label htmlFor="platformCaption">{activeEditorTab} Caption</Label>
                    <Textarea
                      id="platformCaption"
                      rows={5}
                      value={activeDraft.caption}
                      onChange={(e) => setActiveDraft({ caption: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label htmlFor="platformCta">{activeEditorTab} CTA</Label>
                    <Input
                      id="platformCta"
                      value={activeDraft.cta}
                      onChange={(e) => setActiveDraft({ cta: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label htmlFor="platformHashtags">{activeEditorTab} Hashtags</Label>
                    <Input
                      id="platformHashtags"
                      value={activeDraft.hashtags}
                      onChange={(e) => setActiveDraft({ hashtags: e.target.value })}
                    />
                  </div>
                </div>
              ) : (
                <>
                  <div>
                    <Label htmlFor="editCaption">Caption</Label>
                    <Textarea
                      id="editCaption"
                      rows={5}
                      value={editCaption}
                      onChange={(e) => setEditCaption(e.target.value)}
                    />
                  </div>

                  <div>
                    <Label htmlFor="editCta">Call To Action (CTA)</Label>
                    <Input
                      id="editCta"
                      value={editCta}
                      onChange={(e) => setEditCta(e.target.value)}
                    />
                  </div>

                  <div>
                    <Label htmlFor="editHashtags">Hashtags</Label>
                    <Input
                      id="editHashtags"
                      value={editHashtags}
                      onChange={(e) => setEditHashtags(e.target.value)}
                    />
                  </div>
                </>
              )}

              <div className="flex flex-wrap gap-2 pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleMakeItViral}
                  disabled={viralizing || loading || saving}
                  className="border-[#d4af37]/45 text-[#e0b83a] hover:bg-[#d4af37]/15"
                >
                  <Flame className="h-3.5 w-3.5 text-[#ff4d00]" />
                  {viralizing ? "Researching Trends & Viralizing..." : "Make It Viral"}
                </Button>
                <Button type="button" variant="outline" onClick={handleSaveEdits} disabled={saving}>
                  <Save className="h-3.5 w-3.5" />
                  {saving ? "Saving..." : "Save Edits & Re-check"}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => handleGenerate(true)}
                  disabled={loading || viralizing}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Regenerate
                </Button>
                <Button
                  type="button"
                  onClick={handleApprove}
                  disabled={saving || viralizing || !post.isGrounded}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Approve & Go to Dashboard
                </Button>
              </div>

              <SocialPreviewCard
                businessName={businessName}
                caption={editCaption}
                cta={editCta}
                hashtags={splitTags(editHashtags)}
                platforms={platforms}
                platformVariants={livePreviewVariants}
              />
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
