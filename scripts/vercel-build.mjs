import { execSync } from 'node:child_process';

function run(cmd) {
  console.log(`[build] > ${cmd}`);
  execSync(cmd, { stdio: 'inherit' });
}

try {
  process.loadEnvFile?.('.env.local');
} catch {
  // Ignore when absent (e.g. Vercel uses injected process.env)
}

run('npx prisma generate');

const dbUrl = process.env.DATABASE_URL || '';
const isVercel = process.env.VERCEL === '1';
const isLocalDb = dbUrl.includes('localhost') || dbUrl.includes('127.0.0.1');

if (dbUrl && (isVercel || !isLocalDb || process.env.RUN_MIGRATE_ON_BUILD === 'true')) {
  run('npx prisma migrate deploy');
} else {
  console.log('[build] Skipping prisma migrate deploy (no remote DATABASE_URL during local build).');
}

run('npx next build');
