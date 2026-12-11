"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  XCircle,
  Pencil,
  Send,
  Clock,
  AlertTriangle,
  History,
  PlusCircle,
  RefreshCw,
  ShieldCheck,
  Trash2,
  RotateCcw,
  Ban,
  ExternalLink,
  Flame,
} from "lucide-react";
import { Badge, Button, Card, Input, Label, Modal, Textarea } from "@/components/ui";
import { SocialPreviewCard, type PlatformVariantContent } from "@/components/social-preview";
import { formatApiError } from "@/lib/utils";

interface ApprovalLogItem {
  id: string;
  action: string;
  note: string | null;
  createdAt: string;
}

interface PublishJobItem {
  id: string;
  platform: "FACEBOOK" | "INSTAGRAM";
  idempotencyKey: string;
  bullmqJobId: string | null;
  status: string;
  attempts: number;
  maxAttempts: number;
  simulateFailure: boolean;
  scheduledFor: string | null;
  completedAt: string | null;
  externalPostId: string | null;
  lastError: string | null;
}

interface ClaimWarning {
  claim: string;
  reason: string;
}

export interface PostItem {
  id: string;
  businessName: string;
  businessDetails: string;
  topic: string;
  targetAudience: string;
  tone: string;
  platforms: Array<"FACEBOOK" | "INSTAGRAM">;
  caption: string;
  hashtags: string[];
  cta: string;
  platformVariants?: Partial<Record<"FACEBOOK" | "INSTAGRAM", PlatformVariantContent>> | null;
  viralInsights?: {
    summary: string;
    hooksApplied: string[];
    sources: Array<{ title: string; url?: string }>;
  } | null;
  isGrounded: boolean;
  claimWarnings: ClaimWarning[];
  langsmithTraceId: string | null;
  status: string;
  scheduledFor: string | null;
  publishedAt: string | null;
  createdAt: string;
  approvalLogs: ApprovalLogItem[];
  publishJobs: PublishJobItem[];
}

export interface DashboardMetrics {
  totalPosts: number;
  scheduledPosts: number;
  publishedPosts: number;
  failedJobs: number;
  statusCounts: Record<string, number>;
}

const STATUS_TABS = [
  "ALL",
  "DRAFT",
  "APPROVED",
  "QUEUED",
  "SCHEDULED",
  "PROCESSING",
  "PUBLISHED",
  "FAILED",
  "REJECTED",
] as const;

function statusTone(status: string) {
  switch (status) {
    case "PUBLISHED":
      return "emerald";
    case "APPROVED":
      return "indigo";
    case "QUEUED":
    case "SCHEDULED":
      return "sky";
    case "PROCESSING":
      return "violet";
    case "FAILED":
    case "REJECTED":
      return "rose";
    default:
      return "slate";
  }
}

export function DashboardClient({
  initialPosts,
  initialMetrics,
}: {
  initialPosts: PostItem[];
  initialMetrics: DashboardMetrics;
}) {
  const [posts, setPosts] = useState<PostItem[]>(initialPosts);
  const [metrics, setMetrics] = useState<DashboardMetrics>(initialMetrics);
  const [filter, setFilter] = useState<string>("ALL");
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Modals
  const [editingPost, setEditingPost] = useState<PostItem | null>(null);
  const [editCaption, setEditCaption] = useState("");
  const [editCta, setEditCta] = useState("");
  const [editHashtags, setEditHashtags] = useState("");

  const [publishingPost, setPublishingPost] = useState<PostItem | null>(null);
  const [publishMode, setPublishMode] = useState<"now" | "schedule">("now");
  const [scheduleDatetime, setScheduleDatetime] = useState("");
  const [simulateFailure, setSimulateFailure] = useState(false);

  const [historyPost, setHistoryPost] = useState<PostItem | null>(null);
  const [rejectingPost, setRejectingPost] = useState<PostItem | null>(null);
  const [rejectNote, setRejectNote] = useState("Needs tone or claim adjustment");
  const [deletingPost, setDeletingPost] = useState<PostItem | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/posts", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setPosts(data.posts);
      setMetrics(data.metrics);
    } catch {
      // ignore background poll errors
    }
  }, []);

  // Poll every 3s while any post is active in BullMQ
  useEffect(() => {
    const hasActiveJobs = posts.some((p) =>
      ["QUEUED", "SCHEDULED", "PROCESSING"].includes(p.status)
    );
    if (!hasActiveJobs) return;
    const timer = setInterval(refresh, 3000);
    return () => clearInterval(timer);
  }, [posts, refresh]);

  const visiblePosts = filter === "ALL" ? posts : posts.filter((p) => p.status === filter);

  async function handleReview(postId: string, action: "APPROVED" | "REJECTED", note?: string) {
    setBannerError(null);
    setBusyId(postId);
    try {
      const res = await fetch(`/api/posts/${postId}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          note: note ?? (action === "APPROVED" ? "Approved via Dashboard" : undefined),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBannerError(formatApiError(data));
        return;
      }
      setRejectingPost(null);
      await refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleRetry(postId: string) {
    setBannerError(null);
    setBusyId(postId);
    try {
      const res = await fetch(`/api/posts/${postId}/retry`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ simulateFailure: false }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBannerError(formatApiError(data));
        return;
      }
      await refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancelSchedule(postId: string) {
    setBannerError(null);
    setBusyId(postId);
    try {
      const res = await fetch(`/api/posts/${postId}/cancel`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setBannerError(formatApiError(data));
        return;
      }
      await refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleViralize(postId: string) {
    setBannerError(null);
    setBusyId(postId);
    try {
      const res = await fetch(`/api/posts/${postId}/viralize`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setBannerError(formatApiError(data));
        return;
      }
      await refresh();
    } finally {
      setBusyId(null);
    }
  }

  function openEdit(post: PostItem) {
    setEditingPost(post);
    setEditCaption(post.caption);
    setEditCta(post.cta);
    setEditHashtags(post.hashtags.join(" "));
  }

  async function submitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingPost) return;
    setBusyId(editingPost.id);
    setBannerError(null);
    try {
      const hashtags = editHashtags
        .split(/[\s,]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      const res = await fetch(`/api/posts/${editingPost.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          caption: editCaption,
          cta: editCta,
          hashtags,
          revalidateClaims: true,
          note: "Edited from Dashboard",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBannerError(data.error || "Edit failed");
        return;
      }
      setEditingPost(null);
      await refresh();
    } finally {
      setBusyId(null);
    }
  }

  function openPublish(post: PostItem) {
    setPublishingPost(post);
    setPublishMode("now");
    const inTwoMin = new Date(Date.now() + 2 * 60_000);
    setScheduleDatetime(inTwoMin.toISOString().slice(0, 16));
    setSimulateFailure(false);
  }

  async function submitPublish(e: React.FormEvent) {
    e.preventDefault();
    if (!publishingPost) return;
    setBusyId(publishingPost.id);
    setBannerError(null);
    try {
      const scheduledFor =
        publishMode === "schedule" && scheduleDatetime
          ? new Date(scheduleDatetime).toISOString()
          : null;
      const res = await fetch(`/api/posts/${publishingPost.id}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scheduledFor, simulateFailure }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBannerError(data.error || "Publish failed");
        return;
      }
      setPublishingPost(null);
      await refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDelete() {
    if (!deletingPost) return;
    setBusyId(deletingPost.id);
    try {
      const res = await fetch(`/api/posts/${deletingPost.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json();
        setBannerError(formatApiError(data));
        return;
      }
      setDeletingPost(null);
      await refresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="font-mono text-[11px] uppercase tracking-widest text-[#d4af37]">
            Command Center · Approval & Queue Telemetry
          </span>
          <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight text-[#f0ede6]">
            Publishing Workflow Dashboard
          </h1>
          <p className="text-sm text-[#8b887f]">
            Review AI drafts, enforce explicit approvals, and monitor BullMQ publishing jobs (Mock Facebook & Instagram providers).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={refresh}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
          <Link href="/create">
            <Button size="sm">
              <PlusCircle className="h-3.5 w-3.5" />
              New AI Post
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="font-mono text-[11px] uppercase tracking-widest text-[#8b887f]">Total Posts</p>
          <p className="mt-1.5 font-display text-3xl font-semibold text-[#f0ede6]">{metrics.totalPosts}</p>
        </Card>
        <Card className="p-4">
          <p className="font-mono text-[11px] uppercase tracking-widest text-sky-400">Scheduled Posts</p>
          <p className="mt-1.5 font-display text-3xl font-semibold text-sky-300">{metrics.scheduledPosts}</p>
        </Card>
        <Card className="p-4">
          <p className="font-mono text-[11px] uppercase tracking-widest text-emerald-400">Published Posts</p>
          <p className="mt-1.5 font-display text-3xl font-semibold text-emerald-300">{metrics.publishedPosts}</p>
        </Card>
        <Card className="p-4">
          <p className="font-mono text-[11px] uppercase tracking-widest text-rose-400">Failed Jobs</p>
          <p className="mt-1.5 font-display text-3xl font-semibold text-rose-300">{metrics.failedJobs}</p>
        </Card>
      </div>

      {bannerError && (
        <div className="mb-4 flex items-center justify-between rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          <span>{bannerError}</span>
          <button onClick={() => setBannerError(null)} className="text-xs font-bold cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Status Tabs */}
      <div className="mb-5 flex flex-wrap gap-1.5">
        {STATUS_TABS.map((tab) => {
          const count = tab === "ALL" ? posts.length : metrics.statusCounts[tab] ?? 0;
          const active = filter === tab;
          return (
            <button
              key={tab}
              onClick={() => setFilter(tab)}
              className={`rounded-lg px-3 py-1.5 font-mono text-[11px] font-semibold transition cursor-pointer ${
                active
                  ? "bg-[#ff4d00] text-[#0b0b0d]"
                  : "border border-[#ece9e1]/15 bg-[#101013] text-[#8b887f] hover:border-[#ece9e1]/30 hover:text-[#ece9e1]"
              }`}
            >
              {tab} ({count})
            </button>
          );
        })}
      </div>

      {/* Post List */}
      {visiblePosts.length === 0 ? (
        <Card className="p-10 text-center">
          <p className="text-sm font-medium text-[#ece9e1]">No posts in {filter} status.</p>
          <p className="mt-1 text-xs text-[#8b887f]">
            Head to the AI Studio to generate and verify a new social post.
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          {visiblePosts.map((post) => {
            const isBusy = busyId === post.id;
            const canApprove =
              post.isGrounded && ["DRAFT", "REJECTED"].includes(post.status);
            const canReject = ["DRAFT", "APPROVED"].includes(post.status);
            const canEdit = !["PUBLISHED", "PROCESSING"].includes(post.status);
            const canPublish = post.status === "APPROVED";

            return (
              <Card key={post.id} className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-base font-semibold text-[#f0ede6]">
                        {post.businessName} — {post.topic}
                      </h3>
                      <Badge tone={statusTone(post.status)}>{post.status}</Badge>
                      {post.isGrounded ? (
                        <Badge tone="emerald">
                          <ShieldCheck className="h-3 w-3" /> Claims Verified
                        </Badge>
                      ) : (
                        <Badge tone="amber">
                          <AlertTriangle className="h-3 w-3" /> Unsupported Claims
                        </Badge>
                      )}
                      {post.platformVariants && (
                        <Badge tone="amber">
                          <Flame className="h-3 w-3 text-[#ff4d00]" /> FB + IG Viral Copy
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-[#8b887f]">
                      Audience: {post.targetAudience} · Tone: {post.tone} · Platforms:{" "}
                      {post.platforms.join(", ")} [MOCK]
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {canEdit && (
                      <Button size="sm" variant="outline" onClick={() => openEdit(post)} disabled={isBusy}>
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </Button>
                    )}
                    {canEdit && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => handleViralize(post.id)}
                        disabled={isBusy}
                        className="border-[#d4af37]/35 text-[#e0b83a]"
                      >
                        <Flame className="h-3.5 w-3.5 text-[#ff4d00]" /> Make It Viral
                      </Button>
                    )}
                    {["DRAFT", "REJECTED"].includes(post.status) && (
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => handleReview(post.id, "APPROVED")}
                        disabled={isBusy || !canApprove}
                        title={
                          !post.isGrounded
                            ? "Fix unsupported business claims before approving"
                            : "Approve for publishing"
                        }
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                      </Button>
                    )}
                    {canReject && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setRejectNote("Needs tone or claim adjustment");
                          setRejectingPost(post);
                        }}
                        disabled={isBusy}
                      >
                        <XCircle className="h-3.5 w-3.5" /> Reject
                      </Button>
                    )}
                    {post.status === "FAILED" && (
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => handleRetry(post.id)}
                        disabled={isBusy}
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Retry Failed Job
                      </Button>
                    )}
                    {post.status === "SCHEDULED" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleCancelSchedule(post.id)}
                        disabled={isBusy}
                      >
                        <Ban className="h-3.5 w-3.5" /> Cancel Schedule
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant={canPublish ? "primary" : "secondary"}
                      onClick={() => openPublish(post)}
                      disabled={isBusy || !canPublish}
                      title={
                        canPublish
                          ? "Enqueue immediate or scheduled publishing"
                          : "Explicit approval required before publishing"
                      }
                    >
                      <Send className="h-3.5 w-3.5" /> Publish / Schedule
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setHistoryPost(post)}>
                      <History className="h-3.5 w-3.5" /> History & Jobs ({post.publishJobs.length})
                    </Button>
                    {post.status !== "PROCESSING" && (
                      <Button size="sm" variant="ghost" onClick={() => setDeletingPost(post)} disabled={isBusy}>
                        <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                      </Button>
                    )}
                  </div>
                </div>

                {post.platformVariants ? (
                  <div className="mt-3 grid gap-3 md:grid-cols-2">
                    {(["FACEBOOK", "INSTAGRAM"] as const).map((plat) => {
                      const v = post.platformVariants?.[plat];
                      if (!v) return null;
                      return (
                        <div
                          key={plat}
                          className="rounded-xl border border-[#ece9e1]/10 bg-[#0b0b0d]/80 p-3.5 text-sm text-[#ece9e1]"
                        >
                          <div className="mb-1.5 flex items-center justify-between">
                            <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-[#d4af37]">
                              {plat} Variant
                            </span>
                          </div>
                          <p className="whitespace-pre-wrap text-xs leading-relaxed">{v.caption}</p>
                          <p className="mt-2 text-xs font-semibold text-[#ff7a42]">CTA: {v.cta}</p>
                          <p className="mt-1 font-mono text-[11px] text-[#d4af37]">
                            {v.hashtags.join(" ")}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="mt-3 rounded-xl border border-[#ece9e1]/10 bg-[#0b0b0d]/80 p-3.5 text-sm text-[#ece9e1]">
                    <p className="whitespace-pre-wrap leading-relaxed">{post.caption}</p>
                    <p className="mt-2.5 text-xs font-semibold text-[#ff7a42]">CTA: {post.cta}</p>
                    <p className="mt-1 font-mono text-xs text-[#d4af37]">{post.hashtags.join(" ")}</p>
                  </div>
                )}

                {!post.isGrounded && post.claimWarnings?.length > 0 && (
                  <div className="mt-3 rounded-lg border border-[#d4af37]/35 bg-[#d4af37]/10 px-3 py-2 text-xs text-[#e0b83a]">
                    <span className="font-semibold">Claim Warnings: </span>
                    {post.claimWarnings.map((w) => `${w.claim} (${w.reason})`).join(" | ")}
                  </div>
                )}

                {post.publishJobs.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {post.publishJobs.map((job) => (
                      <div
                        key={job.id}
                        className="flex items-center gap-2 rounded-lg border border-[#ece9e1]/12 bg-[#0b0b0d] px-2.5 py-1 text-xs"
                      >
                        <span className="font-mono font-semibold text-[#ece9e1]">{job.platform}</span>
                        <Badge tone={statusTone(job.status)}>{job.status}</Badge>
                        <span className="font-mono text-[11px] text-[#8b887f]">
                          Attempts: {job.attempts}/{job.maxAttempts}
                        </span>
                        {job.externalPostId && (
                          <span className="font-mono text-[11px] text-emerald-400">
                            {job.externalPostId}
                          </span>
                        )}
                        {job.scheduledFor && job.status === "SCHEDULED" && (
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-sky-300">
                            <Clock className="h-3 w-3" />
                            {new Date(job.scheduledFor).toLocaleString()}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Edit Modal */}
      <Modal
        open={Boolean(editingPost)}
        onClose={() => setEditingPost(null)}
        title="Edit Post Draft (Resets Status to DRAFT)"
      >
        <form onSubmit={submitEdit} className="space-y-4">
          <div>
            <Label>Caption</Label>
            <Textarea
              rows={5}
              required
              value={editCaption}
              onChange={(e) => setEditCaption(e.target.value)}
            />
          </div>
          <div>
            <Label>CTA</Label>
            <Input required value={editCta} onChange={(e) => setEditCta(e.target.value)} />
          </div>
          <div>
            <Label>Hashtags</Label>
            <Input value={editHashtags} onChange={(e) => setEditHashtags(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEditingPost(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={Boolean(busyId)}>
              Save & Re-Verify Claims
            </Button>
          </div>
        </form>
      </Modal>

      {/* Publish / Schedule Modal */}
      <Modal
        open={Boolean(publishingPost)}
        onClose={() => setPublishingPost(null)}
        title="Enqueue Publishing Job (BullMQ · Mock Social Provider)"
      >
        <form onSubmit={submitPublish} className="space-y-4">
          <div className="rounded-lg border border-[#d4af37]/30 bg-[#d4af37]/10 px-3 py-2 text-xs text-[#ece9e1]">
            Target platforms: <strong className="text-[#e0b83a]">{publishingPost?.platforms.join(", ")}</strong> (clearly labelled mock Facebook & Instagram Graph API providers). Idempotency prevents duplicate publishing.
          </div>

          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setPublishMode("now")}
              className={`flex-1 rounded-lg border p-3 text-left text-xs cursor-pointer transition ${
                publishMode === "now"
                  ? "border-[#ff4d00] bg-[#ff4d00]/12 font-semibold text-[#f0ede6]"
                  : "border-[#ece9e1]/15 bg-[#0b0b0d] text-[#8b887f]"
              }`}
            >
              Publish Immediately
              <p className="mt-0.5 font-normal text-[#8b887f]">Enqueues BullMQ job with 0ms delay.</p>
            </button>
            <button
              type="button"
              onClick={() => setPublishMode("schedule")}
              className={`flex-1 rounded-lg border p-3 text-left text-xs cursor-pointer transition ${
                publishMode === "schedule"
                  ? "border-[#ff4d00] bg-[#ff4d00]/12 font-semibold text-[#f0ede6]"
                  : "border-[#ece9e1]/15 bg-[#0b0b0d] text-[#8b887f]"
              }`}
            >
              Schedule for Later
              <p className="mt-0.5 font-normal text-[#8b887f]">Enqueues delayed BullMQ job.</p>
            </button>
          </div>

          {publishMode === "schedule" && (
            <div>
              <Label>Scheduled Date & Time (Local)</Label>
              <Input
                type="datetime-local"
                required
                value={scheduleDatetime}
                onChange={(e) => setScheduleDatetime(e.target.value)}
              />
            </div>
          )}

          <label className="flex items-center gap-2 rounded-lg border border-[#ece9e1]/15 bg-[#0b0b0d] p-3 text-xs text-[#ece9e1] cursor-pointer">
            <input
              type="checkbox"
              checked={simulateFailure}
              onChange={(e) => setSimulateFailure(e.target.checked)}
            />
            <span>
              <strong>Simulate transient failure on attempt #1</strong> (demonstrates BullMQ automatic exponential retry & recovery on attempt #2)
            </span>
          </label>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setPublishingPost(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={Boolean(busyId)}>
              {publishMode === "now" ? "Enqueue Immediate Publish" : "Schedule Publish Job"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* History & Job Details Modal */}
      <Modal
        open={Boolean(historyPost)}
        onClose={() => setHistoryPost(null)}
        title={`Audit Trail & BullMQ Jobs — ${historyPost?.businessName ?? ""}`}
      >
        {historyPost && (
          <div className="space-y-5">
            {historyPost.langsmithTraceId && (
              <div className="flex items-center justify-between rounded-lg border border-[#d4af37]/35 bg-[#d4af37]/10 px-3 py-2 text-xs text-[#ece9e1]">
                <span>
                  LangSmith Trace ID: <span className="font-mono text-[#e0b83a]">{historyPost.langsmithTraceId}</span>
                </span>
                <a
                  href="https://smith.langchain.com"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-[#e0b83a] hover:underline"
                >
                  Open LangSmith <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            )}

            <SocialPreviewCard
              businessName={historyPost.businessName}
              caption={historyPost.caption}
              cta={historyPost.cta}
              hashtags={historyPost.hashtags}
              platforms={historyPost.platforms}
              platformVariants={historyPost.platformVariants}
            />

            <div>
              <h4 className="mb-2 font-mono text-[11px] font-bold uppercase tracking-widest text-[#8b887f]">
                Approval & Edit History
              </h4>
              <div className="space-y-2">
                {historyPost.approvalLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex items-start justify-between rounded-lg border border-[#ece9e1]/12 bg-[#0b0b0d] px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-mono font-semibold text-[#f0ede6]">{log.action}</span>
                      {log.note && <p className="text-[#8b887f]">{log.note}</p>}
                    </div>
                    <span className="font-mono text-[11px] text-[#6b6860]">
                      {new Date(log.createdAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h4 className="mb-2 font-mono text-[11px] font-bold uppercase tracking-widest text-[#8b887f]">
                BullMQ Publish Jobs
              </h4>
              {historyPost.publishJobs.length === 0 ? (
                <p className="text-xs text-[#8b887f]">No publish jobs queued yet.</p>
              ) : (
                <div className="space-y-2">
                  {historyPost.publishJobs.map((job) => (
                    <div
                      key={job.id}
                      className="rounded-lg border border-[#ece9e1]/12 bg-[#0b0b0d] p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-semibold text-[#f0ede6]">
                          {job.platform} [MOCK PROVIDER]
                        </span>
                        <Badge tone={statusTone(job.status)}>{job.status}</Badge>
                      </div>
                      <p className="font-mono text-[11px] text-[#8b887f]">
                        Idempotency Key: {job.idempotencyKey}
                      </p>
                      <p className="font-mono text-[11px] text-[#8b887f]">
                        BullMQ Job ID: {job.bullmqJobId ?? "—"} · Attempts: {job.attempts}/{job.maxAttempts}
                      </p>
                      {job.externalPostId && (
                        <p className="font-mono text-emerald-400">
                          External Mock Post ID: {job.externalPostId}
                        </p>
                      )}
                      {job.lastError && (
                        <p className="rounded border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300">
                          {job.lastError}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Reject Reason Modal */}
      <Modal
        open={Boolean(rejectingPost)}
        onClose={() => setRejectingPost(null)}
        title="Reject Post Draft"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (rejectingPost) {
              handleReview(rejectingPost.id, "REJECTED", rejectNote);
            }
          }}
          className="space-y-4"
        >
          <div>
            <Label>Rejection Note (Saved to Approval History)</Label>
            <Textarea
              rows={3}
              value={rejectNote}
              onChange={(e) => setRejectNote(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRejectingPost(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" disabled={Boolean(busyId)}>
              Confirm Rejection
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deletingPost)}
        onClose={() => setDeletingPost(null)}
        title="Delete Post"
      >
        <div className="space-y-4">
          <p className="text-sm text-[#8b887f]">
            Delete <strong className="text-[#f0ede6]">{deletingPost?.businessName} — {deletingPost?.topic}</strong> and its approval/job history?
          </p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setDeletingPost(null)}>
              Cancel
            </Button>
            <Button type="button" variant="danger" onClick={confirmDelete} disabled={Boolean(busyId)}>
              Delete Post
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
