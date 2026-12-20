# ParikshaHub

ParikshaHub handles exam registration, payment confirmation, seat allocation, admit card generation, resumable answer sheet uploads and score recalculation. A simulated payment gateway lets reviewers exercise timeouts and duplicate callbacks locally.

**Assessment run · 20 December 2026** — All five implemented scenario tests passed. See the [coverage table](docs/solution.md) for the other thirteen and the boundaries of each test. See [test evidence and limits](docs/TESTING.md) and the [recorded results](scenario-results.json).

## Start the services

Use Docker Desktop with Linux containers and Docker Compose. Run the following PowerShell commands from the repository root. The host-based scenario runner also needs Node.js and npm. The recorded environment used Node 26 on Windows and Node 24 in containers.

### 1. Configure local credentials

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
```

Replace every placeholder. Use the same URL-safe password for POSTGRES_PASSWORD and both database URLs. Choose distinct local credentials for RustFS and the allocation admin key. Keep .env private. The host URLs use loopback while Compose supplies container service names.

### 2. Build and start

```powershell
docker compose up -d --build
docker compose ps -a
docker compose logs backend-migrate payment-migrate
```

On an empty PostgreSQL volume, initialization creates the application and payment databases. Both migration jobs should finish with exit code 0. The nine other services should stay up. The first startup can take longer while images download.

If an image is missing on a clean machine, run `docker compose build backend payment-service payment-gateway` and repeat startup. The one-command startup assumes a configured .env. The following manual seed step is for the default demo database. The runner seeds its own isolated schema independently.

```powershell
docker compose exec -T backend node prisma/seed.mjs
```

The seed verifies five centres, two shifts, 800 seats, 160 ground-floor seats and 80 scribe-capable seats. It does not create role logins. Allocation and upload requests use the x-admin-key header. Keep the stack local and use synthetic data.

### 3. Verify the APIs

```powershell
foreach ($port in 5000,5001,5002) {
  Invoke-RestMethod "http://127.0.0.1:$port/health"
}
docker compose logs --tail=15 outbox-worker payment-consumer admit-card-worker
```

Expect UP from the application, payment service and simulator. A health response alone does not exercise asynchronous processing.

## Run the assessment

Install the host dependencies and generate the Prisma clients once per checkout. Keep the default stack running.

```powershell
foreach ($service in 'backend','payment-service') {
  Push-Location $service
  try {
    npm ci
    if ($LASTEXITCODE) { throw "Dependency installation failed in $service" }
    npx prisma generate
    if ($LASTEXITCODE) { throw "Prisma generation failed in $service" }
  } finally { Pop-Location }
}
npm run scenarios:check
```

Confirm the payment consumer and outbox worker are running. Leave port 15007 free. Use disposable development data because scenario 01 writes persistent records. After a successful preflight, run the suite without interruption.

```powershell
npm run scenarios
Get-Content scenario-results.json
```

Check for five PASS rows and a successful process exit. The crash test deliberately terminates a dedicated worker. Allow up to 150 seconds for recovery. See [testing](docs/TESTING.md) for isolation and troubleshooting.

## Reviewer commands

Run from the project root after the host prerequisites above. The runner executes all five implemented cases, including the standalone payment test. The read load test replaces load-results.json. The scale example changes only the card worker replica count.

```powershell
npm run scenarios
node load-tests/read-load.mjs
docker compose up -d --no-deps --scale admit-card-worker=2 admit-card-worker
docker compose up -d --no-deps --scale admit-card-worker=1 admit-card-worker
```

**Deployment** — Local Docker Compose demonstration. No public deployment or role-based demo logins.

## Project Walkthrough

[Watch ParikshaHub Demo Video](https://drive.google.com/file/d/1ai0UgnJ5SbGCa-0embXlprTbF6i3KvVS/view?usp=sharing)

## Review guide

- [Solution and coverage](docs/solution.md) documents assumptions, decisions, AI assistance and limitations.
- [OpenAPI](docs/openapi.yaml) covers the three HTTP services.
- [Events and queues](docs/events.md) describes payloads, retries and recovery.
- [Operations](docs/operations.md) covers runbooks, measured latency and capacity estimates.
- [Testing](docs/TESTING.md) includes fresh-volume verification and recorded scenario timings.

- [Architecture](docs/ARCHITECTURE.md) traces payment confirmation and storage.
- [Design decisions](docs/DESIGN_DECISIONS.md) explains trade-offs and failure cases.
- [Load test](docs/LOAD_TEST.md) describes the read workload and its limits.

Use `docker compose stop` to pause the default stack. Use `docker compose start` to resume existing containers or `docker compose up -d` to apply configuration changes. Removing volumes destroys stored data.
