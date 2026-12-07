import "dotenv/config";
import { defineConfig, env } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "node prisma/seed.js",
  },
  // Prisma CLI operations use the session-mode pooler. The app runtime uses DATABASE_URL.
  datasource: {
    url: env("DIRECT_URL"),
  },
});
