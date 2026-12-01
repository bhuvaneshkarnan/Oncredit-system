import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { PrismaClient } from '@/generated/prisma/client';

const globalForPrisma = globalThis as unknown as {
  pgPool?: Pool;
  prisma?: PrismaClient;
};

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

/**
 * Serverless-safe singleton Prisma 7 client using @prisma/adapter-pg.
 * Caps pool connections (max: 3 on Vercel) to avoid exhausting Postgres connection limits.
 */
export function getPrisma(): PrismaClient {
  if (globalForPrisma.prisma) return globalForPrisma.prisma;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not configured in .env.local.');
  }

  const pool =
    globalForPrisma.pgPool ??
    new Pool({
      connectionString,
      max: process.env.VERCEL ? 3 : 5,
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 10_000,
    });

  if (!globalForPrisma.pgPool) {
    pool.on('error', (err) => {
      console.warn('[pg.Pool] Idle client error:', err.message);
    });
  }

  const adapter = new PrismaPg(pool);
  const client = new PrismaClient({ adapter });

  globalForPrisma.pgPool = pool;
  globalForPrisma.prisma = client;

  return client;
}
