# Ticket Booking Platform

Core PostgreSQL schema and REST API for a high-concurrency ticket booking platform.

## Stack

- Node.js 20+
- Express + TypeScript
- Prisma ORM (v6)
- PostgreSQL

## Setup

1. Copy environment file and set your database URL:

```bash
cp .env.example .env
```

2. Install dependencies:

```bash
npm install
```

3. Run migrations and generate the Prisma client:

```bash
npx prisma migrate deploy
npx prisma generate
```

4. Start the API:

```bash
npm run dev
```

Server listens on `PORT` (default `3000`).

## API

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/health` | Liveness check |
| `GET` | `/api/events` | List non-deleted events with seat availability |
| `GET` | `/api/events/:id/seats` | List seat states for an event |
| `POST` | `/api/reservations` | Reserve a seat (baseline, non-thread-safe) |

### Reserve body

```json
{
  "userId": "<uuid>",
  "eventId": "<uuid>",
  "seatId": "<uuid>"
}
```

`POST /api/reservations` intentionally performs no row locking, transactions, or optimistic version checks so it can be used as a concurrency baseline.
