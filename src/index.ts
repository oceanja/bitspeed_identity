import dotenv from 'dotenv';
dotenv.config();

import { query } from './db';
import app from './app';

const PORT = process.env.PORT || 3000;

const startServer = async () => {
    // Run migrations before starting
    try {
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
        console.log('✅ Database migration complete');
    } catch (err) {
        console.error('❌ Migration failed:', err);
        process.exit(1);
    }

    app.listen(PORT, () => {
        console.log(`🚀 Server running on port ${PORT}`);
    });
};

startServer();
