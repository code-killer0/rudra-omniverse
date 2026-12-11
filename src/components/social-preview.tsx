"use client";

import { useState } from "react";
import { Heart, MessageCircle, Share2, Bookmark, ThumbsUp } from "lucide-react";

export interface PlatformVariantContent {
  caption: string;
  cta: string;
  hashtags: string[];
}

export function SocialPreviewCard({
  businessName,
  caption,
  cta,
  hashtags,
  platforms,
  platformVariants,
}: {
  businessName: string;
  caption: string;
  cta: string;
  hashtags: string[];
  platforms: Array<"FACEBOOK" | "INSTAGRAM">;
  platformVariants?: Partial<Record<"FACEBOOK" | "INSTAGRAM", PlatformVariantContent>> | null;
}) {
  const available: Array<"FACEBOOK" | "INSTAGRAM"> =
    platforms.length > 0 ? platforms : ["FACEBOOK"];
  const [selected, setSelected] = useState<"FACEBOOK" | "INSTAGRAM">(available[0]);
  const active = available.includes(selected) ? selected : available[0];
  const activeVariant = platformVariants?.[active];
  const displayCaption = activeVariant?.caption ?? caption;
  const displayCta = activeVariant?.cta ?? cta;
  const displayHashtags = activeVariant?.hashtags ?? hashtags;
  const initials = (businessName || "AI").slice(0, 2).toUpperCase();

  return (
    <div className="rounded-xl border border-[#ece9e1]/12 bg-[#0b0b0d] p-3.5">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[10px] font-medium uppercase tracking-widest text-[#8b887f]">
            Platform Preview · Mock
          </span>
          {activeVariant && (
            <span className="rounded border border-[#d4af37]/35 bg-[#d4af37]/10 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-[#e0b83a]">
              {active} Viral Copy
            </span>
          )}
        </div>
        <div className="flex gap-1">
          {available.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setSelected(p)}
              className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold cursor-pointer transition ${
                active === p
                  ? "bg-[#ff4d00] text-[#0b0b0d]"
                  : "bg-[#1a1a1f] text-[#9b9890] border border-[#ece9e1]/12 hover:text-[#ece9e1]"
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-[#ece9e1]/12 bg-[#141418] p-3.5">
        <div className="mb-2.5 flex items-center gap-2.5">
          <div
            className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-white ${
              active === "INSTAGRAM"
                ? "bg-gradient-to-tr from-[#ff4d00] via-rose-500 to-[#d4af37]"
                : "bg-blue-600"
            }`}
          >
            {initials}
          </div>
          <div>
            <p className="text-xs font-semibold text-[#f0ede6]">{businessName || "Your Brand"}</p>
            <p className="font-mono text-[10px] text-[#8b887f]">
              {active === "INSTAGRAM" ? "Feed · Mock IG" : "Public · Mock FB"}
            </p>
          </div>
        </div>

        <p className="whitespace-pre-wrap text-xs leading-relaxed text-[#ece9e1]">
          {displayCaption}
        </p>
        {displayCta && (
          <p className="mt-2.5 rounded-lg border border-[#ff4d00]/25 bg-[#ff4d00]/10 px-2.5 py-1.5 text-xs font-medium text-[#ff8a57]">
            {displayCta}
          </p>
        )}
        {displayHashtags.length > 0 && (
          <p className="mt-2 font-mono text-[11px] text-[#d4af37]">
            {displayHashtags.join(" ")}
          </p>
        )}

        <div className="mt-3 flex items-center justify-between border-t border-[#ece9e1]/10 pt-2 text-[11px] text-[#8b887f]">
          {active === "INSTAGRAM" ? (
            <>
              <div className="flex items-center gap-3">
                <Heart className="h-3.5 w-3.5" />
                <MessageCircle className="h-3.5 w-3.5" />
                <Share2 className="h-3.5 w-3.5" />
              </div>
              <Bookmark className="h-3.5 w-3.5" />
            </>
          ) : (
            <>
              <span className="inline-flex items-center gap-1">
                <ThumbsUp className="h-3.5 w-3.5" /> Like
              </span>
              <span className="inline-flex items-center gap-1">
                <MessageCircle className="h-3.5 w-3.5" /> Comment
              </span>
              <span className="inline-flex items-center gap-1">
                <Share2 className="h-3.5 w-3.5" /> Share
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
