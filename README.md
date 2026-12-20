# ParikshaHub

ParikshaHub handles exam registration, payment confirmation, seat allocation, admit card generation, resumable answer sheet uploads and score recalculation. A simulated payment gateway lets reviewers exercise timeouts and duplicate callbacks locally.

**Assessment run · 20 December 2026** — All five scenarios passed. See [test evidence and limits](docs/TESTING.md) and the [recorded results](scenario-results.json).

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
docker compose build backend payment-service payment-gateway
docker compose up -d
docker compose ps -a
docker compose logs backend-migrate payment-migrate
```

On an empty PostgreSQL volume, initialization creates the application and payment databases. Both migration jobs should finish with exit code 0. The nine other services should stay up. The first startup can take longer while images download.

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

## Review guide

- [Architecture](docs/ARCHITECTURE.md) traces payment confirmation and storage.
- [Design decisions](docs/DESIGN_DECISIONS.md) explains trade-offs and failure cases.
- [Load test](docs/LOAD_TEST.md) describes the read workload and its limits.

Use `docker compose stop` to pause the default stack. Use `docker compose start` to resume existing containers or `docker compose up -d` to apply configuration changes. Removing volumes destroys stored data.
