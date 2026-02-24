# Bitespeed Identity Reconciliation API

A Node.js/TypeScript REST API that resolves customer identity across multiple purchases made with different emails and phone numbers.

## 🚀 Live Endpoint

> **`POST https://bitespeed-identity-ji52.onrender.com/identify`**
> *(Update this URL after deployment)*

---

## 📖 API Reference

### `POST /identify`

Resolves and consolidates customer identity.

**Request Body** *(JSON)*:
```json
{
  "email": "lorraine@hillvalley.edu",
  "phoneNumber": "123456"
}
```
At least one of `email` or `phoneNumber` must be provided.

**Response** `200 OK`:
```json
{
  "contact": {
    "primaryContactId": 1,
    "emails": ["lorraine@hillvalley.edu", "mcfly@hillvalley.edu"],
    "phoneNumbers": ["123456"],
    "secondaryContactIds": [23]
  }
}
```

**Error Response** `400 Bad Request`:
```json
{
  "error": "At least one of email or phoneNumber must be provided."
}
```

---

## 🏗️ Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js (TypeScript) |
| Framework | Express.js |
| Database | PostgreSQL |
| Hosting | Render.com |

---

## 🗃️ Database Schema

```sql
CREATE TABLE "Contact" (
  id              SERIAL PRIMARY KEY,
  "phoneNumber"   TEXT,
  email           TEXT,
  "linkedId"      INTEGER REFERENCES "Contact"(id),
  "linkPrecedence" TEXT NOT NULL CHECK ("linkPrecedence" IN ('primary', 'secondary')),
  "createdAt"     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt"     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "deletedAt"     TIMESTAMPTZ
);
```

---

## 🛠️ Local Development

### Prerequisites
- Node.js ≥ 18
- PostgreSQL running locally

### Setup

```bash
git clone https://github.com/your-username/bitespeed-identity.git
cd bitespeed-identity

# Install dependencies
npm install

# Set up environment
cp .env.example .env
# Edit .env and set DATABASE_URL

# Start development server
npm run dev
```

### Test it locally with curl

```bash
# New contact
curl -X POST http://localhost:3000/identify \
  -H "Content-Type: application/json" \
  -d '{"email":"lorraine@hillvalley.edu","phoneNumber":"123456"}'

# New secondary contact (new email, same phone)
curl -X POST http://localhost:3000/identify \
  -H "Content-Type: application/json" \
  -d '{"email":"mcfly@hillvalley.edu","phoneNumber":"123456"}'

# Merge two clusters
curl -X POST http://localhost:3000/identify \
  -H "Content-Type: application/json" \
  -d '{"email":"george@hillvalley.edu","phoneNumber":"717171"}'
```

---

## ✅ Running Tests

```bash
# Set up test environment
cp .env.example .env.test
# Edit .env.test and set DATABASE_URL to your test database

npm test
```

The test suite covers:
- New primary creation (no match)
- Exact duplicate (no new rows)
- New secondary (same phone, new email)
- Two-cluster merge (older primary wins)
- Email-only and phone-only requests
- Validation error (missing both fields)
- Chained secondaries re-linked on merge

---

## 📦 Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start server with ts-node (hot reload) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Start compiled server (`dist/index.js`) |
| `npm test` | Run integration tests |
| `npm run migrate` | Run DB migration manually |

---

## 📁 Project Structure

```
src/
├── db/
│   ├── index.ts          # PostgreSQL connection pool
│   └── migrate.ts        # Migration script
├── routes/
│   └── identify.ts       # POST /identify handler
├── services/
│   └── identityService.ts  # Core reconciliation logic
├── __tests__/
│   └── identify.test.ts  # Integration tests
├── app.ts                # Express app setup
└── index.ts              # Server entry point
```

---

## 🚀 Deploying to Render.com

1. Push this repo to GitHub
2. Go to [render.com](https://render.com) → **New** → **Blueprint**
3. Connect your GitHub repo — Render will detect `render.yaml` automatically
4. It creates:
   - A free PostgreSQL database (`bitespeed-db`)
   - A web service that auto-deploys on push
5. The `DATABASE_URL` is automatically injected from the database
6. Update the **Live Endpoint** URL at the top of this README
