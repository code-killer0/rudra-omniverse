import { redirect } from "next/navigation";
import { JobStatus, PostStatus } from "@prisma/client";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { Navbar } from "@/components/navbar";
import { DashboardClient, type PostItem } from "@/components/dashboard-client";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }

  const [posts, failedJobs] = await Promise.all([
    prisma.post.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      include: {
        approvalLogs: { orderBy: { createdAt: "desc" } },
        publishJobs: { orderBy: { createdAt: "desc" } },
      },
    }),
    prisma.publishJob.count({
      where: { post: { userId: user.id }, status: JobStatus.FAILED },
    }),
  ]);

  const statusCounts = posts.reduce<Record<string, number>>((acc, item) => {
    acc[item.status] = (acc[item.status] ?? 0) + 1;
    return acc;
  }, {});

  const serializedPosts = JSON.parse(JSON.stringify(posts)) as PostItem[];

  return (
    <div className="min-h-screen bg-[#0b0b0d]">
      <Navbar user={user} />
      <DashboardClient
        initialPosts={serializedPosts}
        initialMetrics={{
          totalPosts: posts.length,
          scheduledPosts: statusCounts[PostStatus.SCHEDULED] ?? 0,
          publishedPosts: statusCounts[PostStatus.PUBLISHED] ?? 0,
          failedJobs,
          statusCounts,
        }}
      />
    </div>
  );
}
