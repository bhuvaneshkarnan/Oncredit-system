import { defineConfig } from 'prisma/config';

try {
  process.loadEnvFile?.('.env.local');
} catch {
  // Ignore when .env.local does not exist yet
}

try {
  process.loadEnvFile?.('.env');
} catch {
  // Ignore when .env does not exist yet
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url:
      process.env.DATABASE_URL ??
      'postgresql://postgres:postgres@localhost:5432/boldlabs_oncredit?schema=public',
  },
});
