import { query } from '../db';

// ─── Types ───────────────────────────────────────────────────────────────────

interface Contact {
    id: number;
    phoneNumber: string | null;
    email: string | null;
    linkedId: number | null;
    linkPrecedence: 'primary' | 'secondary';
    createdAt: Date;
    updatedAt: Date;
    deletedAt: Date | null;
}

interface IdentifyResponse {
    contact: {
        primaryContactId: number;
        emails: string[];
        phoneNumbers: string[];
        secondaryContactIds: number[];
    };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** De-duplicate an array, removing nulls/undefined */
function unique<T>(arr: (T | null | undefined)[]): T[] {
    const seen = new Set<T>();
    const result: T[] = [];
    for (const item of arr) {
        if (item != null && !seen.has(item)) {
            seen.add(item);
            result.push(item);
        }
    }
    return result;
}

/**
 * Given a list of contacts (any mix of primary / secondary),
 * return the root primary ID for each one.
 */
function getRootPrimaryId(contact: Contact): number {
    return contact.linkPrecedence === 'primary' ? contact.id : contact.linkedId!;
}

// ─── Service ──────────────────────────────────────────────────────────────────

export async function identifyContact(
    email: string | null | undefined,
    phoneNumber: string | null | undefined
): Promise<IdentifyResponse> {
    const normalizedEmail = email?.trim() || null;
    const normalizedPhone = phoneNumber?.trim() || null;

    // ── Step 1: Find all directly matching contacts ───────────────────────────
    const conditions: string[] = [];
    const values: unknown[] = [];
    let idx = 1;

    if (normalizedEmail) {
        conditions.push(`email = $${idx++}`);
        values.push(normalizedEmail);
    }
    if (normalizedPhone) {
        conditions.push(`"phoneNumber" = $${idx++}`);
        values.push(normalizedPhone);
    }

    const matchQuery = `
    SELECT * FROM "Contact"
    WHERE (${conditions.join(' OR ')})
      AND "deletedAt" IS NULL
  `;
    const matchResult = await query(matchQuery, values);
    const directMatches: Contact[] = matchResult.rows;

    // ── Step 2: No matches → create brand new primary ────────────────────────
    if (directMatches.length === 0) {
        const insertResult = await query(
            `INSERT INTO "Contact" (email, "phoneNumber", "linkPrecedence", "linkedId", "createdAt", "updatedAt")
       VALUES ($1, $2, 'primary', NULL, NOW(), NOW())
       RETURNING *`,
            [normalizedEmail, normalizedPhone]
        );
        const newContact: Contact = insertResult.rows[0];
        return buildResponse(newContact, []);
    }

    // ── Step 3: Collect all root primary IDs from the direct matches ──────────
    const rootPrimaryIds = unique(directMatches.map(getRootPrimaryId));

    // ── Step 4: Fetch the full clusters for all root primaries ─────────────────
    const clusterResult = await query(
        `SELECT * FROM "Contact"
     WHERE (id = ANY($1::int[]) OR "linkedId" = ANY($1::int[]))
       AND "deletedAt" IS NULL
     ORDER BY "createdAt" ASC`,
        [rootPrimaryIds]
    );
    let clusterContacts: Contact[] = clusterResult.rows;

    // ── Step 5: Resolve primaries (in case a primary was demoted, re-fetch) ───
    let primaries = clusterContacts.filter((c) => c.linkPrecedence === 'primary');

    // ── Step 6: Merge clusters if there are multiple primaries ────────────────
    if (primaries.length > 1) {
        // Sort by createdAt ascending — oldest wins
        primaries.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

        const winnerPrimary = primaries[0];
        const losingPrimaries = primaries.slice(1);

        for (const loser of losingPrimaries) {
            // Demote the losing primary itself
            await query(
                `UPDATE "Contact"
         SET "linkPrecedence" = 'secondary', "linkedId" = $1, "updatedAt" = NOW()
         WHERE id = $2`,
                [winnerPrimary.id, loser.id]
            );

            // Re-link all contacts that were linked to the loser → now link to winner
            await query(
                `UPDATE "Contact"
         SET "linkedId" = $1, "updatedAt" = NOW()
         WHERE "linkedId" = $2`,
                [winnerPrimary.id, loser.id]
            );
        }

        // Re-fetch the merged cluster
        const reFetch = await query(
            `SELECT * FROM "Contact"
       WHERE (id = $1 OR "linkedId" = $1)
         AND "deletedAt" IS NULL
       ORDER BY "createdAt" ASC`,
            [winnerPrimary.id]
        );
        clusterContacts = reFetch.rows;
        primaries = [clusterContacts.find((c) => c.id === winnerPrimary.id)!];
    }

    const primary = primaries[0];
    const secondaries = clusterContacts.filter((c) => c.linkPrecedence === 'secondary');

    // ── Step 7: Check if incoming request introduces new info ─────────────────
    const allEmails = unique(clusterContacts.map((c) => c.email));
    const allPhones = unique(clusterContacts.map((c) => c.phoneNumber));

    const isNewEmail = normalizedEmail && !allEmails.includes(normalizedEmail);
    const isNewPhone = normalizedPhone && !allPhones.includes(normalizedPhone);

    if (isNewEmail || isNewPhone) {
        const insertResult = await query(
            `INSERT INTO "Contact" (email, "phoneNumber", "linkPrecedence", "linkedId", "createdAt", "updatedAt")
       VALUES ($1, $2, 'secondary', $3, NOW(), NOW())
       RETURNING *`,
            [normalizedEmail, normalizedPhone, primary.id]
        );
        secondaries.push(insertResult.rows[0]);
    }

    return buildResponse(primary, secondaries);
}

// ─── Response Builder ─────────────────────────────────────────────────────────

function buildResponse(primary: Contact, secondaries: Contact[]): IdentifyResponse {
    const emails = unique([primary.email, ...secondaries.map((c) => c.email)]);
    const phoneNumbers = unique([primary.phoneNumber, ...secondaries.map((c) => c.phoneNumber)]);

    return {
        contact: {
            primaryContactId: primary.id,
            emails,
            phoneNumbers,
            secondaryContactIds: secondaries.map((c) => c.id),
        },
    };
}
