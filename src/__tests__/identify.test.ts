import dotenv from 'dotenv';
dotenv.config({ path: '.env.test' });

import request from 'supertest';
import app from '../app';
import { query } from '../db';
import pool from '../db';

// ── Setup/Teardown ─────────────────────────────────────────────────────────
beforeAll(async () => {
    // Create table if needed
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
});

beforeEach(async () => {
    // Clear table before each test to ensure isolation
    await query(`TRUNCATE TABLE "Contact" RESTART IDENTITY CASCADE`);
});

afterAll(async () => {
    await pool.end();
});

// ── Helper ─────────────────────────────────────────────────────────────────
const post = (body: object) =>
    request(app).post('/identify').set('Content-Type', 'application/json').send(body);

// ── Tests ──────────────────────────────────────────────────────────────────

describe('POST /identify', () => {
    /**
     * Test 1: No match → new primary contact created
     */
    it('creates a new primary when no match found', async () => {
        const res = await post({ email: 'new@example.com', phoneNumber: '111111' });
        expect(res.status).toBe(200);
        const { contact } = res.body;
        expect(contact.emails).toContain('new@example.com');
        expect(contact.phoneNumbers).toContain('111111');
        expect(contact.secondaryContactIds).toHaveLength(0);
        expect(contact.primaryContactId).toBeDefined();
    });

    /**
     * Test 2: Exact duplicate → no new rows, same response
     */
    it('returns the same contact on exact duplicate request', async () => {
        await post({ email: 'dup@example.com', phoneNumber: '222222' });
        const res = await post({ email: 'dup@example.com', phoneNumber: '222222' });
        expect(res.status).toBe(200);
        const { contact } = res.body;
        expect(contact.secondaryContactIds).toHaveLength(0);
        expect(contact.emails).toEqual(['dup@example.com']);
        expect(contact.phoneNumbers).toEqual(['222222']);
    });

    /**
     * Test 3: Phone match + new email → new secondary created (Example A from spec)
     */
    it('creates a secondary when phone matches but email is new', async () => {
        // Seed primary
        await post({ email: 'lorraine@hillvalley.edu', phoneNumber: '123456' });

        const res = await post({ email: 'mcfly@hillvalley.edu', phoneNumber: '123456' });
        expect(res.status).toBe(200);
        const { contact } = res.body;
        expect(contact.emails[0]).toBe('lorraine@hillvalley.edu'); // primary email first
        expect(contact.emails).toContain('mcfly@hillvalley.edu');
        expect(contact.phoneNumbers).toEqual(['123456']);
        expect(contact.secondaryContactIds).toHaveLength(1);
    });

    /**
     * Test 4: Two separate primaries merge (Example B from spec)
     */
    it('merges two separate clusters, older primary wins', async () => {
        // Seed two independent primaries
        await query(
            `INSERT INTO "Contact" (email, "phoneNumber", "linkPrecedence", "createdAt", "updatedAt")
       VALUES ('george@hillvalley.edu', '919191', 'primary', '2023-04-11T00:00:00Z', '2023-04-11T00:00:00Z'),
              ('biffsucks@hillvalley.edu', '717171', 'primary', '2023-04-21T00:00:00Z', '2023-04-21T00:00:00Z')`
        );

        // Request that links both
        const res = await post({ email: 'george@hillvalley.edu', phoneNumber: '717171' });
        expect(res.status).toBe(200);
        const { contact } = res.body;

        // Older primary (george) should be the primary
        expect(contact.emails[0]).toBe('george@hillvalley.edu');
        expect(contact.emails).toContain('biffsucks@hillvalley.edu');
        expect(contact.phoneNumbers).toContain('919191');
        expect(contact.phoneNumbers).toContain('717171');
        // biffsucks contact should now be a secondary
        expect(contact.secondaryContactIds.length).toBeGreaterThanOrEqual(1);
    });

    /**
     * Test 5: Email-only request
     */
    it('matches by email only when no phoneNumber provided', async () => {
        await post({ email: 'email@example.com', phoneNumber: '555555' });
        const res = await post({ email: 'email@example.com' });
        expect(res.status).toBe(200);
        expect(res.body.contact.emails).toContain('email@example.com');
    });

    /**
     * Test 6: Phone-only request
     */
    it('matches by phoneNumber only when no email provided', async () => {
        await post({ email: 'phone@example.com', phoneNumber: '666666' });
        const res = await post({ phoneNumber: '666666' });
        expect(res.status).toBe(200);
        expect(res.body.contact.phoneNumbers).toContain('666666');
    });

    /**
     * Test 7: Missing both fields → 400 error
     */
    it('returns 400 when both email and phoneNumber are missing', async () => {
        const res = await post({});
        expect(res.status).toBe(400);
        expect(res.body.error).toBeDefined();
    });

    /**
     * Test 8: Chained secondaries re-linked when cluster merges
     */
    it('re-links chained secondaries to the winner primary on merge', async () => {
        // Primary A with a secondary
        const primaryAResult = await query(
            `INSERT INTO "Contact" (email, "phoneNumber", "linkPrecedence", "createdAt", "updatedAt")
       VALUES ('a@example.com', '100000', 'primary', '2023-01-01T00:00:00Z', '2023-01-01T00:00:00Z')
       RETURNING id`
        );
        const primaryAId: number = primaryAResult.rows[0].id;

        await query(
            `INSERT INTO "Contact" (email, "phoneNumber", "linkPrecedence", "linkedId", "createdAt", "updatedAt")
       VALUES ('a2@example.com', '100001', 'secondary', $1, '2023-01-02T00:00:00Z', '2023-01-02T00:00:00Z')`,
            [primaryAId]
        );

        // Primary B (newer)
        await query(
            `INSERT INTO "Contact" (email, "phoneNumber", "linkPrecedence", "createdAt", "updatedAt")
       VALUES ('b@example.com', '200000', 'primary', '2023-06-01T00:00:00Z', '2023-06-01T00:00:00Z')`
        );

        // Merge: link A's phone to B's email
        const res = await post({ email: 'b@example.com', phoneNumber: '100000' });
        expect(res.status).toBe(200);
        const { contact } = res.body;
        expect(contact.primaryContactId).toBe(primaryAId);
        // B and A's secondary should both be in secondaryContactIds
        expect(contact.secondaryContactIds.length).toBeGreaterThanOrEqual(2);

        // Verify in DB: no secondary still points to the demoted primary B
        const leaked = await query(
            `SELECT * FROM "Contact" WHERE "linkedId" != $1 AND "linkedId" IS NOT NULL AND "linkPrecedence" = 'secondary'`,
            [primaryAId]
        );
        expect(leaked.rows).toHaveLength(0);
    });
});
