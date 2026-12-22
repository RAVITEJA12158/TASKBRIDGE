# TaskBridge

<div align="center">

**A trusted marketplace for small tasks, expert work, and on-demand services**

[![Node.js](https://img.shields.io/badge/Node.js-20+-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=0B1F33)](https://react.dev/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Prisma](https://img.shields.io/badge/Prisma-6-2D3748?logo=prisma&logoColor=white)](https://www.prisma.io/)

Discover providers, agree on an offer, pay securely, deliver the work, and approve the result — with clear roles and a built-in commission.

</div>

---

## Why TaskBridge?

| For customers | For providers | For administrators |
| --- | --- | --- |
| Find local or specialist providers | Showcase skills and portfolio work | Review provider verification requests |
| Discuss requirements and receive offers | Manage offers, jobs, and deliverables | Monitor transactions and disputes |
| Track progress and approve completed work | Receive manual payouts after work approval | Confirm payments and manage platform settings |

---

## Platform Overview

```mermaid
flowchart LR
    C[Customer] -->|Browse & message| FE[React + Vite]
    P[Provider] -->|Offers & delivery| FE
    A[Admin] -->|Review & payouts| FE

    FE -->|REST + Bearer JWT| API[Express API]
    FE <-->|Socket.IO notifications| RT[Realtime room]

    API --> DB[(PostgreSQL)]
    API --> PRISMA[Prisma ORM]
    PRISMA --> DB

    API -->|Show platform QR and record manual payment state| PAY[UPI / bank transfer]
    API --> CL[Cloudinary]
    API --> UP[Local uploads]
```

### Technology stack

| Layer | Technology | Responsibility |
| --- | --- | --- |
| Frontend | React 18, Vite 5, React Router | Provider discovery and role-based dashboards |
| Backend | Node.js 20+, Express 4 | Authentication, jobs, uploads, payments, and administration |
| Database | PostgreSQL 16, Prisma 6 | Typed data access, migrations, and demo seeding |
| Realtime | Socket.IO | Job chat and refresh notifications |
| Media | Cloudinary or local disk | Profile photos, portfolios, and verification documents |
| Payments | QR payments and manual confirmation | Payment records, commission splits, and manually sent payouts |

---

## Core Workflow

```mermaid
sequenceDiagram
    actor Customer
    actor Provider
    participant Platform as TaskBridge

    Customer->>Platform: Discover provider
    Customer->>Provider: Send requirement
    Provider->>Platform: Submit offer
    Customer->>Platform: Accept offer
    Platform-->>Customer: Create fixed-price agreement
    Platform-->>Customer: Show platform payment QR
    Customer->>Platform: Report payment
    Admin->>Platform: Confirm payment manually
    Provider->>Platform: Submit deliverable
    Customer->>Platform: Approve or request revision
    Admin->>Provider: Send provider share manually
    Admin->>Platform: Record payout as paid
```

### From request to payout

1. **Discover:** A customer opens a provider profile and discusses the task.
2. **Offer:** Both parties agree on the same price and commission terms.
3. **Pay:** The customer scans the TaskBridge QR. An admin confirms the payment before work starts.
4. **Deliver:** The provider submits a link, file, or written deliverable.
5. **Review:** The customer approves the work or requests a revision.
6. **Payout:** After approval, the admin sends the provider's share manually and retains the commission.

---

## Quick Start

### Requirements

- Node.js **20+**
- Docker, or PostgreSQL **14+**

### 1. Start PostgreSQL

```bash
docker compose up -d
```

The local database is published at `localhost:5433`.

### 2. Configure and start the API

```bash
cd backend
cp .env.example .env
npm install
npm run db:deploy
npm run db:seed
npm run dev
```

Set `JWT_SECRET` to a long random value before starting the API. Set `PAYMENT_QR_IMAGE_URL` and `PAYMENT_UPI_ID` before enabling payments.

API: **http://localhost:4000**  
Health check: **http://localhost:4000/api/health**

Database readiness: **http://localhost:4000/api/ready**

### 3. Start the frontend

Open a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Frontend: **http://localhost:5173**

To open the development app on a phone connected to the same Wi-Fi, find your
computer's local network address and visit `http://<computer-ip>:5173`. Keep the
API running on the computer; Vite forwards `/api` and Socket.IO traffic to it.
For a deployed frontend, set `VITE_API_URL` to the backend's public origin before
building the frontend. Set it to the backend origin, such as
`https://api.example.com` (a trailing `/api` is also accepted). In Vercel, add
`VITE_API_URL` under the project's Environment Variables, then redeploy. The
included `frontend/vercel.json` routes direct visits and refreshes of React pages
back to the frontend app. The backend must be deployed separately
with its database and backend environment variables configured; this repository
does not provide a Vercel API function or rewrite for the Express server. The
login URL is a `POST` endpoint, so opening `/api/auth/login` directly in a
browser is not a login check.

---

## Try a Complete Flow

1. Sign in with a customer account.
2. Open a provider profile and send a message.
3. Sign in as the provider in another browser window.
4. Reply and submit an offer.
5. Accept the offer as the customer and choose **Pay now**.
6. Submit a deliverable as the provider.
7. Approve the delivery as the customer.
8. Open the admin dashboard to review the commission and payout state.

Providers can request profile review after completing a headline, about section, skills, and at least one portfolio item. An approved badge means that TaskBridge reviewed the **profile and portfolio**, not the provider's identity or background.

---

## Database Options

### Docker PostgreSQL

The included [docker-compose.yml](./docker-compose.yml) creates a PostgreSQL 16 instance with persistent data:

```text
Host:     localhost
Port:     5433
Database: taskbridge
User:     postgres
Password: postgres
```

### Supabase PostgreSQL

In `backend/.env`, configure both Prisma URLs:

- `DATABASE_URL`: transaction pooler, port `6543`, with `?pgbouncer=true`
- `DIRECT_URL`: session pooler, port `5432`

URL-encode reserved characters in the database password, then apply the schema:

```bash
cd backend
npm run db:deploy
npm run db:seed
npm run dev
```

Use seeded accounts only in a development project.

---

## Environment Configuration

Copy [backend/.env.example](./backend/.env.example) and keep the generated `.env` private.

```dotenv
DATABASE_URL="postgresql://postgres:postgres@localhost:5433/taskbridge"
DIRECT_URL="postgresql://postgres:postgres@localhost:5433/taskbridge"
JWT_SECRET="replace-with-a-long-random-secret"
CLIENT_URL="http://localhost:5173"
PORT=4000
PAYMENT_QR_IMAGE_URL=https://your-domain.example/payment-qr.png
PAYMENT_UPI_ID=your-upi-id@bank
```

Generate a strong encryption key for provider payout details:

```bash
cd backend
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

---

## Media Uploads

### Cloudinary

Set these values in `backend/.env`:

```dotenv
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
```

- Profile photos and portfolios use public Cloudinary assets.
- Identity verification scans use authenticated Cloudinary assets.
- Authorized reviewers access private verification assets through the API.
- Verification assets are removed after an approval or rejection decision.

Without Cloudinary configuration, upload features return a configuration error.

### Local development storage

The backend may store files in `backend/uploads`. This directory is intentionally excluded from Git and is not suitable for hosts with ephemeral filesystems.

---

## Payments

All amounts are stored as integer paise. The initial release uses a platform owned QR code: customers scan and pay the agreed amount, report that they paid, and an admin confirms the transfer against the account statement before work starts. After customer approval, an admin sends the provider's share manually and records it in the admin dashboard. Dispute refunds are also handled manually.

Set `PAYMENT_QR_IMAGE_URL` to a publicly reachable image URL and `PAYMENT_UPI_ID` to the displayed UPI ID in `backend/.env`. Do not enable customer payments until the QR has been configured.

---
## API Map

| Area | Main routes |
| --- | --- |
| Authentication | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me` |
| Providers | `GET /api/providers`, `GET /api/providers/:id`, `PATCH /api/providers/me` |
| Verification | Provider verification request and admin review routes under `/api/verification` |
| Jobs | Details, messages, offers, deliverables, approval, revision, disputes, reviews, and cancellation under `/api/jobs` |
| Payments | `POST /api/payments/jobs/:id/order`, `POST /api/payments/:paymentId/mark-sent`, admin confirmation under `/api/admin/payments/:id/confirm` |
| Admin | Overview, settings, transactions, disputes, manual payout records, and reviewers under `/api/admin` |
| Health | `GET /api/health` (process), `GET /api/ready` (database) |

Chat messages are saved through REST. Socket.IO only informs participants that they should refresh data; authorization remains enforced by the API.

---

## Security

- Passwords use bcrypt.
- JWT bearer sessions and role checks protect sensitive routes.
- Job details, chat, and files are restricted to participants.
- Zod validates request inputs.
- Helmet and a `CLIENT_URL`-restricted CORS policy are enabled.
- Sign-in and registration have rate limiting.
- Payment confirmations and payout records require an admin action.
- Duplicate payment state transitions are guarded.
- Uploads are limited to 50 MB; executable types are blocked.
- Files are served only to job participants with `nosniff`.
- Money and dispute actions are recorded in the audit log.
- `BANK_DATA_ENCRYPTION_KEY` protects stored provider payout details.

---

## Project Structure

```text
taskbridge/
├── frontend/
│   ├── src/
│   │   ├── components/       # Shared layout and UI pieces
│   │   ├── pages/            # Providers, jobs, admin, login, and verification
│   │   ├── api.js            # REST client
│   │   ├── auth.jsx          # Authentication state
│   │   └── socket.js         # Socket.IO client
│   └── package.json
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma     # Application data model
│   │   └── seed.js           # Demo data
│   └── src/
│       ├── routes/           # REST endpoints
│       ├── services/         # Payments, payouts, uploads, and money
│       ├── lib/              # Auth and HTTP utilities
│       └── server.js         # Application entry point
├── docker-compose.yml
└── README.md
```

---

## Production Checklist

- [ ] Move uploads from local disk to durable Cloudinary or object storage.
- [ ] Rotate JWT, database, payment, Cloudinary, and encryption secrets.
- [ ] Replace bearer tokens in `localStorage` with an `httpOnly` cookie if required by your threat model.
- [ ] Configure the owner's payment QR and verify the account receiving funds.
- [ ] Add email verification, password reset, and notifications.
- [ ] Add automated tests and CI validation.
- [ ] Set up structured logging, backups, monitoring, and restore drills.
- [ ] If running multiple API instances, configure a Socket.IO adapter and sticky sessions for realtime events.
- [ ] Publish terms, refund/dispute policies, and provider responsibilities.
- [ ] Confirm applicable GST and platform tax obligations.
