# Wallet Ledger System

A digital wallet backend (Paytm/PhonePe-style core) built around **correctness**: money is never lost, duplicated or created from nothing, even under concurrent requests and network retries.

**Live demo:** https://wallet-ledger-system-a1i1.onrender.com
(Free hosting: the first request after inactivity can take ~50 seconds.)

![Dashboard](docs/dashboard.png)

## The problem it solves

Money systems fail in three ways:

1. **Partial failure**: money leaves A, the server crashes, B never receives it.
2. **Duplicate requests**: a client retries a slow request and gets charged twice.
3. **Race conditions**: two simultaneous transfers both read the same balance and overspend it.

This project prevents all three, and proves it with tests.

## Key features

- JWT authentication with bcrypt password hashing
- Wallet top-up and wallet-to-wallet transfers
- **Double-entry ledger**: every transaction creates a DEBIT and a CREDIT entry; entries are append-only
- **ACID transactions** with row-level locking (`SELECT ... FOR UPDATE`)
- **Deadlock avoidance**: wallets are always locked in ascending id order
- **Atomic balance check**: `UPDATE ... WHERE balance >= ?` (no read-then-write gap)
- **Idempotency keys**: retrying a transfer with the same `Idempotency-Key` returns the original response instead of charging again
- Database `CHECK` constraints as a last line of defence against negative balances
- Input validation (Joi), centralized error handling, rate limiting, structured logging (Winston), graceful shutdown
- Automated tests including a concurrency test

## Tech stack

Node.js, Express.js, MySQL 8 (InnoDB, raw SQL via mysql2), JWT, bcryptjs, Joi, Helmet, Winston, Jest, Supertest, vanilla JS frontend. Deployed on Render with Aiven MySQL.

## Architecture

```
Client (browser / Postman)
        |
   Express app  -- helmet, cors, rate limit, logging
        |
   Routes -> Validation (Joi) -> Auth (JWT)
        |
   Controllers   (HTTP only)
        |
   Services      (business logic, transactions)
        |
   MySQL pool -> users, wallets, transactions, ledger_entries, idempotency_keys
```

## Proof it works

### Race condition demo

`scripts/race-demo.js` runs 10 simultaneous transfers of Rs 300 from a Rs 1000 balance, first with a deliberately unsafe implementation, then with the real service.

| | Unsafe (no lock) | Safe (row lock + atomic check) |
|---|---|---|
| Transfers succeeded | 10 of 10 | 3 of 10 |
| Total money in system | 3700 (2700 created from nothing) | 1000 |
| Ledger matches balances | No | Yes |

![Race demo](docs/race-demo.png)

### Automated tests

4 suites, 12 tests (auth, wallet, idempotency, concurrency). The concurrency test fires 10 parallel transfers and asserts exactly 3 succeed, then verifies total money is conserved and every wallet balance equals the sum of its ledger entries.

![Tests](docs/tests.png)

## API

| Method | Endpoint | Description |
|---|---|---|
| POST | /api/auth/register | Create user and wallet |
| POST | /api/auth/login | Get JWT |
| GET | /api/auth/me | Profile and balance |
| GET | /api/wallet | Balance |
| POST | /api/wallet/topup | Add money |
| POST | /api/wallet/transfer | Send money (supports `Idempotency-Key` header) |
| GET | /api/wallet/transactions | Paginated history |

## Run locally

```bash
git clone https://github.com/anika932/wallet-ledger-system.git
cd wallet-ledger-system
npm install
cp .env.example .env        # fill in DB password and a 32+ character JWT_SECRET
mysql -u root -p < database/schema.sql
npm run dev
```

Open http://localhost:3000. Run tests with `npm test` (uses a separate `wallet_test` database; create `.env.test` first).

## Design decisions and trade-offs

- **Raw SQL instead of an ORM** to keep transactions and locks explicit.
- **DECIMAL(15,2), never FLOAT**, to avoid rounding errors.
- **Balance column is a cache; the ledger is the source of truth.** An audit query compares them.
- **Known limitations:** top-ups lock a single system wallet row (a hot-row bottleneck); the idempotency key is not tied to a request hash; the JWT is stored in sessionStorage rather than an httpOnly cookie.

## Possible improvements

Request-hash check for idempotency keys, refresh tokens with httpOnly cookies, sharded system accounts, message queue for notifications, Docker and CI (GitHub Actions), OpenAPI docs.