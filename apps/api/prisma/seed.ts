import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const jobs = [
  { id: "d2b9c9f0-1f1a-4b2d-9d31-1c3a6a8f0001", title: "AWS Cloud Engineer", department: "Engineering", location: "Indore / Remote", employment: "FULL_TIME", description: "Design, automate and operate secure, scalable cloud infrastructure on AWS. Collaborate with engineering teams to improve reliability, observability and delivery speed.", requirements: ["AWS", "Terraform", "Linux", "Docker", "CI/CD"], status: "OPEN" as const },
  { id: "d2b9c9f0-1f1a-4b2d-9d31-1c3a6a8f0002", title: "Frontend Developer", department: "Product", location: "Remote", employment: "FULL_TIME", description: "Build accessible, responsive product experiences using React and TypeScript. Partner with design and backend teams to deliver high-quality user workflows.", requirements: ["React", "TypeScript", "Tailwind CSS", "REST APIs"], status: "OPEN" as const },
  { id: "d2b9c9f0-1f1a-4b2d-9d31-1c3a6a8f0003", title: "Product Manager", department: "Product", location: "Bengaluru / Hybrid", employment: "FULL_TIME", description: "Own product discovery, roadmap planning and cross-functional delivery for a growing SaaS platform.", requirements: ["Product strategy", "Agile", "Analytics", "Communication"], status: "OPEN" as const }
];
async function main() {
  for (const job of jobs) await prisma.job.upsert({ where: { id: job.id }, update: job, create: job });
  console.log(`Seeded ${jobs.length} sample job openings.`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(async () => prisma.$disconnect());
