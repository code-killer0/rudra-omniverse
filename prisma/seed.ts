import { PrismaClient, Platform, PostStatus, JobStatus, ApprovalAction } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash("DemoPass123!", 10);

  const user = await prisma.user.upsert({
    where: { email: "demo@omniverse.ai" },
    update: {},
    create: {
      email: "demo@omniverse.ai",
      name: "Demo Marketing Lead",
      passwordHash,
    },
  });

  const existingCount = await prisma.post.count({ where: { userId: user.id } });
  if (existingCount > 0) {
    console.log("Seed data already exists, skipping sample posts.");
    return;
  }

  // 1. Published post with full approval & job history
  await prisma.post.create({
    data: {
      userId: user.id,
      businessName: "GreenBean Roasters",
      businessDetails:
        "Small-batch specialty coffee roaster in Austin, TX. Ethically sourced single-origin beans roasted weekly. Free local delivery on orders over $35.",
      topic: "Weekly Single-Origin Ethiopian Roast Drop",
      targetAudience: "Specialty coffee lovers in Austin",
      tone: "Warm & Artisanal",
      platforms: [Platform.FACEBOOK, Platform.INSTAGRAM],
      caption:
        "Fresh out of our Austin roaster this morning: single-origin Ethiopian beans roasted in small batches for bright berry and cocoa notes. Order over $35 for free local delivery straight to your door.",
      hashtags: ["#AustinCoffee", "#SingleOrigin", "#SmallBatchRoaster", "#SpecialtyCoffee"],
      cta: "Order your fresh bag today and enjoy free Austin delivery on orders over $35.",
      claimsMade: [
        "Roasted in small batches in Austin",
        "Single-origin Ethiopian beans",
        "Free local delivery on orders over $35",
      ],
      claimWarnings: [],
      isGrounded: true,
      status: PostStatus.PUBLISHED,
      publishedAt: new Date(Date.now() - 3600_000 * 6),
      approvalLogs: {
        create: [
          {
            userId: user.id,
            action: ApprovalAction.CREATED,
            note: "Generated via LangGraph content pipeline",
          },
          {
            userId: user.id,
            action: ApprovalAction.APPROVED,
            note: "Verified all claims match Austin roastery details",
          },
        ],
      },
      publishJobs: {
        create: [
          {
            platform: Platform.FACEBOOK,
            idempotencyKey: "seed-pub-fb-1",
            status: JobStatus.PUBLISHED,
            attempts: 1,
            completedAt: new Date(Date.now() - 3600_000 * 6),
            externalPostId: "fb_mock_1001",
            providerResponse: { provider: "MOCK_FACEBOOK", ok: true },
          },
          {
            platform: Platform.INSTAGRAM,
            idempotencyKey: "seed-pub-ig-1",
            status: JobStatus.PUBLISHED,
            attempts: 1,
            completedAt: new Date(Date.now() - 3600_000 * 6),
            externalPostId: "ig_mock_2001",
            providerResponse: { provider: "MOCK_INSTAGRAM", ok: true },
          },
        ],
      },
    },
  });

  // 2. Draft post with a flagged unsupported claim for reviewer demo
  await prisma.post.create({
    data: {
      userId: user.id,
      businessName: "GreenBean Roasters",
      businessDetails:
        "Small-batch specialty coffee roaster in Austin, TX. Ethically sourced single-origin beans roasted weekly.",
      topic: "Weekend Cold Brew Concentrate Launch",
      targetAudience: "Busy professionals & remote workers",
      tone: "Energetic",
      platforms: [Platform.INSTAGRAM],
      caption:
        "Meet your new morning ritual: GreenBean Cold Brew Concentrate! Smooth, ethically sourced, and ready in 10 seconds. Claim 50% off your first bottle today!",
      hashtags: ["#ColdBrew", "#MorningFuel", "#EthicallySourced"],
      cta: "Grab your bottle before the weekend rush!",
      claimsMade: ["Ethically sourced", "50% off your first bottle"],
      claimWarnings: [
        {
          claim: "50% off your first bottle",
          reason: "No 50% discount or promotional pricing is stated in the provided business details.",
        },
      ],
      isGrounded: false,
      status: PostStatus.DRAFT,
      approvalLogs: {
        create: [
          {
            userId: user.id,
            action: ApprovalAction.CREATED,
            note: "Flagged 1 unsupported promotional claim — awaiting edit before approval",
          },
        ],
      },
    },
  });

  // 3. Approved post ready to schedule or publish immediately
  await prisma.post.create({
    data: {
      userId: user.id,
      businessName: "PulseFit Studio",
      businessDetails:
        "Boutique strength & mobility gym in Chicago offering 45-minute coached small-group classes and a 7-day intro pass for new members.",
      topic: "7-Day Intro Mobility & Strength Pass",
      targetAudience: "Chicago young professionals",
      tone: "Motivating & Clear",
      platforms: [Platform.FACEBOOK, Platform.INSTAGRAM],
      caption:
        "Build real strength without spending two hours in the gym. Our 45-minute coached small-group sessions blend mobility and progressive lifting—try us out with our 7-day intro pass in Chicago.",
      hashtags: ["#ChicagoFitness", "#SmallGroupTraining", "#StrengthAndMobility"],
      cta: "Book your 7-day intro pass today.",
      claimsMade: ["45-minute coached small-group sessions", "7-day intro pass"],
      claimWarnings: [],
      isGrounded: true,
      status: PostStatus.APPROVED,
      approvalLogs: {
        create: [
          { userId: user.id, action: ApprovalAction.CREATED },
          {
            userId: user.id,
            action: ApprovalAction.APPROVED,
            note: "Ready for immediate or scheduled publishing",
          },
        ],
      },
    },
  });

  // 4. Failed job example for Dashboard visibility
  await prisma.post.create({
    data: {
      userId: user.id,
      businessName: "PulseFit Studio",
      businessDetails:
        "Boutique strength & mobility gym in Chicago offering 45-minute coached small-group classes.",
      topic: "Saturday Morning Mobility Workshop",
      targetAudience: "Runners in Chicago",
      tone: "Friendly",
      platforms: [Platform.FACEBOOK],
      caption:
        "Runners: unlock tighter hips and stronger strides at our Saturday small-group mobility session in Chicago.",
      hashtags: ["#ChicagoRunners", "#MobilityWorkshop"],
      cta: "Reserve your spot for Saturday.",
      claimsMade: ["Small-group mobility session in Chicago"],
      claimWarnings: [],
      isGrounded: true,
      status: PostStatus.FAILED,
      approvalLogs: {
        create: [
          { userId: user.id, action: ApprovalAction.CREATED },
          { userId: user.id, action: ApprovalAction.APPROVED },
        ],
      },
      publishJobs: {
        create: [
          {
            platform: Platform.FACEBOOK,
            idempotencyKey: "seed-fail-fb-1",
            status: JobStatus.FAILED,
            attempts: 3,
            maxAttempts: 3,
            simulateFailure: true,
            lastError: "MockSocialAPIError: Simulated transient rate-limit (429) after 3 attempts",
          },
        ],
      },
    },
  });

  console.log("Seeded demo user (demo@omniverse.ai / DemoPass123!) and 4 sample posts.");
}

main()
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
