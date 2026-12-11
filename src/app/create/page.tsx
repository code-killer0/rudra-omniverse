import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { Navbar } from "@/components/navbar";
import { StudioClient, type SavedBusinessProfile } from "@/components/studio-client";

export const dynamic = "force-dynamic";

export default async function CreatePage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }

  const recentPosts = await prisma.post.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: { businessName: true, businessDetails: true },
  });

  const seen = new Set<string>();
  const savedProfiles: SavedBusinessProfile[] = [];
  for (const row of recentPosts) {
    const key = row.businessName.trim().toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      savedProfiles.push({
        businessName: row.businessName,
        businessDetails: row.businessDetails,
      });
    }
  }

  return (
    <div className="min-h-screen bg-[#0b0b0d]">
      <Navbar user={user} />
      <StudioClient savedProfiles={savedProfiles} />
    </div>
  );
}
