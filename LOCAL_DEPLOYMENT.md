# CareCart local deployment

CareCart is a responsive OTC demo storefront built with React, Express, tRPC, Drizzle, and PostgreSQL. It intentionally does not process payments, dispense prescriptions, or provide medical advice. Product copy, prices, stock, and images are demo catalog data and must be reviewed before any real commerce use.

## Docker Compose

Copy `docker.env.template` to `.env` and change the local PostgreSQL password. Then start the database and application:

```bash
cp docker.env.template .env
docker compose up --build -d
```

The storefront will be available at `http://localhost:3000`. The Compose file creates a named volume called `carecart-postgres`, waits for PostgreSQL health checks, and passes the app a PostgreSQL connection string.

## Schema and seed workflow

For direct local migration and seeding, set `DATABASE_URL` to the PostgreSQL instance and run:

```bash
pnpm install
pnpm db:generate
pnpm drizzle-kit migrate
pnpm seed
```

The seed script is idempotent. It inserts five categories and five generic OTC products, including hosted image paths, pricing, stock, dosage/form details, ingredients, and warnings.

## Application behavior

Catalog reads are public. The cart persists in the browser with local storage. Checkout sends only product IDs and quantities to the server; the server re-reads current prices and stock, validates safety confirmation, computes shipping and totals, creates the order and line items in a transaction, and decrements stock. Payment is simulated. Signed-in users can view demo order history; unauthenticated visitors receive a sign-in prompt and can still browse or use guest demo checkout.

The hosted preview environment may expose a managed database provider with a different SQL dialect. The included Docker/PostgreSQL path is the authoritative self-hosted deployment path. When the live catalog database is unavailable, the storefront displays a visible notice and uses the reviewed demo catalog so the UI remains explorable.
