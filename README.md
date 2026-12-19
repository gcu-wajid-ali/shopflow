# ShopFlow

**ShopFlow** is a portfolio-style Node.js microservices monorepo demonstrating auth, catalogue, cart, checkout, and notifications over a single managed PostgreSQL database. It is published under the **MIT Licence** by **Wajid Ali** as personal/demo work and is **not affiliated with any employer**.

There is **no Docker Compose**. PostgreSQL is expected via `DATABASE_URL` (for example [Neon](https://neon.tech), Amazon RDS, or another managed provider).

## Architecture

```mermaid
flowchart TB
  client[Client / curl]
  gw[AWS API Gateway HTTP API]
  auth[auth-service :3001]
  catalog[catalog-service :3002]
  cart[cart-service :3003]
  orders[order-service :3004]
  notify[notification-service :3005]
  db[(PostgreSQL)]
  client --> gw
  gw --> auth
  gw --> catalog
  gw --> cart
  gw --> orders
  gw --> notify
  auth --> db
  catalog --> db
  cart --> db
  orders --> db
  notify --> db
  cart -.->|HTTP enrich| catalog
  orders -.->|HTTP cart + notify| cart
  orders -.-> notify
```

| Service | Port (local) | Gateway prefix | Schema |
|--------|--------------|----------------|--------|
| auth-service | 3001 | `/auth` | `auth` |
| catalog-service | 3002 | `/catalog` | `catalog` |
| cart-service | 3003 | `/cart` | `cart` |
| order-service | 3004 | `/orders` | `orders` |
| notification-service | 3005 | `/notify` | `notify` |

Each service runs idempotent SQL migrations for **its own schema** on startup. Initialise the database once with `sql/init.sql` (schemas + `pgcrypto`).

**Inter-service communication**

- **cart-service** calls **catalog-service** over HTTP to enrich line items with name and price.
- **order-service** reads the user’s cart via **cart-service**, persists an order, clears the cart, then **POST**s to **notification-service** `/notify` (fire-and-forget) with header `X-Internal-Service-Secret`.
- `POST /notify` rejects callers without a matching `INTERNAL_SERVICE_SECRET` (**403**). Users list their own notifications with a JWT on `GET /notifications`.
- Locally, services use `http://localhost:300x`. Behind API Gateway, SAM sets `*_SERVICE_URL` to the same API’s public paths.

Shared code lives in `packages/shared` (Zod schemas, JWT helpers, env validation, Postgres pool).

## Auth and authorisation

API Gateway (or localhost ports) only **routes**. Each microservice validates credentials itself.

```mermaid
sequenceDiagram
  participant Client
  participant Gateway as API_Gateway_or_localhost
  participant Auth as auth_service
  participant Orders as order_service
  participant Notify as notification_service
  participant DB as Postgres

  Client->>Gateway: POST /auth/login
  Gateway->>Auth: forward
  Auth->>DB: bcrypt check
  Auth-->>Client: JWT

  Client->>Gateway: POST /orders + Bearer JWT
  Gateway->>Orders: forward
  Orders->>Orders: requireAuth verifies JWT
  Orders->>DB: insert order for JWT.sub
  Orders->>Notify: POST /notify + X-Internal-Service-Secret
  Notify->>Notify: requireInternalSecret
  Notify->>DB: insert notification
  Orders-->>Client: order created

  Note over Client,Notify: Random caller without JWT cannot hit /orders. Without internal secret cannot hit POST /notify.
```

| Concern | Mechanism |
| --- | --- |
| Who is the user? | Login → JWT (`JWT_SECRET`) |
| Protected user APIs | `requireAuth()` + SQL `WHERE user_id = jwt.sub` |
| Internal-only notify | `requireInternalSecret()` + `X-Internal-Service-Secret` |
| Gateway role | Route only — does not validate JWT in this project |

## Prerequisites

- Node.js **20+**
- npm **9+** (workspaces)
- A reachable PostgreSQL instance

## Database setup

1. Create a database (for example `shopflow`) on your provider.
2. Run the bootstrap script once:

```bash
psql "$DATABASE_URL" -f sql/init.sql
```

3. Copy environment variables:

```bash
cp .env.example .env
# Edit DATABASE_URL, JWT_SECRET, and INTERNAL_SERVICE_SECRET
```

If `DATABASE_URL` is missing or the database is unreachable, each service exits on startup with a clear error message.

## Local development

```bash
npm install
npm run build
npm test
```

Run one service:

```bash
npm run dev:auth
npm run dev:catalog
npm run dev:cart
npm run dev:orders
npm run dev:notify
```

Run all five (requires [concurrently](https://www.npmjs.com/package/concurrently)):

```bash
npm run dev:all
```

### Local API examples

Register and log in:

```bash
curl -s -X POST http://localhost:3001/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"you@example.com","password":"password123","fullName":"Alex"}'

curl -s -X POST http://localhost:3001/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"you@example.com","password":"password123"}'
```

List seeded products:

```bash
curl -s http://localhost:3002/products
```

Add to cart (replace `TOKEN` and `PRODUCT_ID`):

```bash
curl -s -X POST http://localhost:3003/cart \
  -H "Authorization: Bearer TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"productId":"PRODUCT_ID","quantity":1}'
```

Place order and list notifications:

```bash
curl -s -X POST http://localhost:3004/orders -H "Authorization: Bearer TOKEN"
curl -s http://localhost:3005/notifications -H "Authorization: Bearer TOKEN"
```

## AWS deployment (SAM)

Infrastructure is in `infra/` using **AWS SAM**: one **HTTP API (API Gateway v2)** and **five Lambda functions** (`nodejs20.x`) wrapping each Express app with [`@codegenie/serverless-express`](https://www.npmjs.com/package/@codegenie/serverless-express).

Each Lambda sets `SERVICE_BASE_PATH` (for example `/catalog`) so incoming paths like `/catalog/products` are normalised to `/products` inside Express.

**Prerequisites:** [AWS SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html), AWS credentials, and the same `DATABASE_URL` (Lambda must reach your Postgres — use RDS, Neon with public access, or VPC configuration you add later).

From the `infra/` directory:

```bash
cd infra
sam build
sam deploy --guided
```

Guided deploy will prompt for:

- **DatabaseUrl** — your managed Postgres connection string (not committed)
- **JwtSecret** — shared signing secret (not committed)
- **InternalServiceSecret** — service-to-service secret for `POST /notify` (not committed)

After deploy, note the **HttpApiUrl** output.

### Gateway API examples

Replace `API_URL` with your deployed base URL (no trailing slash).

```bash
curl -s "$API_URL/catalog/products"
curl -s -X POST "$API_URL/auth/register" \
  -H 'Content-Type: application/json' \
  -d '{"email":"you@example.com","password":"password123"}'
curl -s -X POST "$API_URL/cart" \
  -H "Authorization: Bearer TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"productId":"PRODUCT_ID","quantity":1}'
curl -s -X POST "$API_URL/orders" -H "Authorization: Bearer TOKEN"
```

Each Lambda strips its gateway prefix via `SERVICE_BASE_PATH`, then serves the same Express routes as local development.

## Project layout

```
shopflow/
├── packages/shared/     # Zod, JWT, env, db pool
├── services/            # Five Express apps + lambda handlers
├── sql/init.sql         # One-off schema bootstrap
├── infra/               # template.yaml + SAM Makefile build
└── .github/workflows/   # install, build, and unit tests on CI
```

## Licence

MIT © Wajid Ali