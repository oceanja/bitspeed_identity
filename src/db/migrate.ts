import { query } from './index';

const migrate = async () => {
    await query(`
    CREATE TABLE IF NOT EXISTS "Contact" (
      id            SERIAL PRIMARY KEY,
      "phoneNumber" TEXT,
      email         TEXT,
      "linkedId"    INTEGER REFERENCES "Contact"(id),
      "linkPrecedence" TEXT NOT NULL CHECK ("linkPrecedence" IN ('primary', 'secondary')),
      "createdAt"   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "updatedAt"   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "deletedAt"   TIMESTAMPTZ
    );
  `);
    console.log('Migration complete: Contact table ready.');
};

migrate()
    .then(() => process.exit(0))
    .catch((err) => {
        console.error('Migration failed:', err);
        process.exit(1);
    });
