# ParikshaHub scenario runner

Extract at the project root next to backend, tests and docker-compose.yml. The root package is private and adds no packages. Do not replace an existing root package.json. If one exists, copy just the scenario-runner folder and run node scenario-runner/run.mjs --check and node scenario-runner/run.mjs instead.

## Local prerequisites

Use the existing Node 26 installation, installed backend and payment-service dependencies, generated Prisma clients, working root .env and migrated local databases. Start docker compose up -d, the application API (5000), payment API (5001), payment gateway simulator (5002), payment outbox worker and backend payment consumer. Use the same settings as for the standalone payment test. Leave port 15007 free. The admit-card worker is started by the runner. Keep unrelated jobs idle during testing.

1. Run npm run scenarios:check from the root. This checks file layout, local addresses, listening ports, Docker access to the payments database and backend database connectivity. It cannot verify running consumers or actual test outcomes.
2. Run npm run scenarios and let the recovery worker run for up to 150 seconds. The intentional worker exit code 86 is expected only for the crash step.
3. Inspect scenario-results.json and the terminal. The JSON contains real outcomes, wall times in milliseconds and a run identifier. A nonzero exit means a test or setup/cleanup failed. A missing row means the test did not run.

## Test boundaries

01 runs the supplied tests/payment.test.mjs unchanged from the root. It registers a new candidate and leaves application, payment, gateway and event data in the local development environment. Use test data only.

02, 04, 07 and 10 use a new random PostgreSQL schema in the local parikshahub database. Prisma db push --skip-generate builds the empty schema without resetting public. The database account needs CREATE on the database. This is a schema test, not a migration replay. A temporary copy of src and scripts redirects test API requests to a loopback server on port 15007 and gives the worker a dedicated BullMQ queue. Unexpected file layouts fail the check. Original sources and assertions remain unchanged.

02 runs five concurrent requests for two seats. 04 creates a fresh fixture, interrupts the worker after upload, hashes the PDF before restarting, waits for recovery, checks the new attempt and verifies the recovered bytes. 07 tests interruption between requests, not a dropped socket in the middle of a chunk. 10 checks answer-key versioning and score changes.

The runner removes its temporary schema, queue and source copy on normal exit. Test PDFs and chunks remain in local RustFS under generated keys. A forced termination can leave test resources behind. Do not interrupt the worker recovery wait. Never commit .env. The runner uses the local PostgreSQL, Redis and RustFS configuration described in the exercise. It is not designed for production.
