import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();
const hash = (p) => bcrypt.hashSync(p, 12);

async function provider(name, email, p, { verifiedDemo = false, reviewerId } = {}) {
  const user = await prisma.user.upsert({
    where: { email },
    update: {},
    create: { name, email, role: "PROVIDER", passwordHash: hash("Demo@12345"), provider: { create: p } },
  });
  if (verifiedDemo) {
    const now = new Date();
    const latest = await prisma.verificationRequest.findFirst({ where: { providerId: user.id }, orderBy: { createdAt: "desc" }, select: { status: true } });
    if (latest?.status !== "APPROVED") {
      await prisma.verificationRequest.create({ data: {
        providerId: user.id, reviewerId, consentAt: now, decidedAt: now, status: "APPROVED",
      } });
    }
    await prisma.providerProfile.update({
      where: { userId: user.id },
      data: { verificationStatus: "VERIFIED", verificationRequestedAt: now, verifiedAt: now, verificationNote: "" },
    });
  }
  return user;
}

async function main() {
  await prisma.platformSetting.upsert({ where: { id: 1 }, update: { commissionRate: 15 }, create: { id: 1, commissionRate: 15 } });
  await prisma.user.upsert({ where: { email: "admin@taskbridge.dev" }, update: {}, create: { name: "Admin", email: "admin@taskbridge.dev", role: "ADMIN", passwordHash: hash("Admin@12345") } });
  const reviewer = await prisma.user.upsert({ where: { email: "reviewer@taskbridge.dev" }, update: {}, create: { name: "Reviewer", email: "reviewer@taskbridge.dev", role: "REVIEWER", passwordHash: hash("Reviewer@12345") } });
  await prisma.user.upsert({ where: { email: "asha@demo.dev" }, update: {}, create: { name: "Asha Verma", email: "asha@demo.dev", role: "CUSTOMER", passwordHash: hash("Demo@12345") } });

  await provider("Ravi Kumar", "ravi@demo.dev", {
    headline: "Python and data automation specialist", location: "Hyderabad, India", razorpayAccountId: process.env.RAZORPAY_MOCK === "true" ? "acc_MOCKDEMO" : undefined, skills: ["Python", "Data cleaning", "Debugging", "Excel automation"], startingPrice: 30000,
    about: "I build and fix small scripts, bots and data pipelines. I use AI coding tools to move quickly, then test every deliverable by hand.",
    ratingAvg: 4.8, ratingCount: 42, jobsDone: 42,
    works: { create: [{ title: "CSV cleanup for a retail shop", description: "Merged 12 inconsistent sales files into one clean monthly report." }, { title: "Order alert bot", description: "Telegram bot that posts new orders to a team group." }] },
  }, { verifiedDemo: true, reviewerId: reviewer.id });
  await provider("Meera Nair", "meera@demo.dev", {
    headline: "Writer and presentation designer", location: "Kochi, India", razorpayAccountId: process.env.RAZORPAY_MOCK === "true" ? "acc_MOCKDEMO" : undefined, skills: ["Résumés", "Blog posts", "Slide decks", "Proofreading"], startingPrice: 20000,
    about: "AI-assisted drafting, then edited and fact-checked by me. I keep your voice and your facts intact.",
    ratingAvg: 4.6, ratingCount: 65, jobsDone: 65,
    works: { create: [{ title: "Résumé rewrite for a fresher", description: "Reworked a one-page résumé. The client received three interview calls." }] },
  });
  await provider("Kiran Rao", "kiran@demo.dev", {
    headline: "UI designer and web developer", location: "Bengaluru, India", razorpayAccountId: process.env.RAZORPAY_MOCK === "true" ? "acc_MOCKDEMO" : undefined, skills: ["React", "Tailwind", "Landing pages", "Figma"], startingPrice: 60000,
    about: "I turn rough ideas into clean, responsive pages. AI helps me move fast while the design decisions stay human.",
    ratingAvg: 4.9, ratingCount: 28, jobsDone: 28,
    works: { create: [{ title: "Landing page for a tutoring centre", description: "Responsive React page, live in three days." }] },
  }, { verifiedDemo: true, reviewerId: reviewer.id });
  console.log("Seeded. Ravi and Kiran are verified demo providers. Logins: admin@taskbridge.dev / Admin@12345, reviewer@taskbridge.dev / Reviewer@12345, asha@demo.dev and providers / Demo@12345");
}

main().finally(() => prisma.$disconnect());
