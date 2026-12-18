import fs from 'fs';
import path from 'path';
const p = process.env.GOVBRIDGE_DB || path.join(process.cwd(), 'data', 'govbridge.db');
for (const f of [p, p + '-wal', p + '-shm']) if (fs.existsSync(f)) fs.rmSync(f);
(async () => {
  const { seedBase, seedHistory, DEMO_PASSWORD } = await import('../lib/seed');
  seedBase(); seedHistory();
  console.log('Seeded', p, '- demo password for every account:', DEMO_PASSWORD);
})();
