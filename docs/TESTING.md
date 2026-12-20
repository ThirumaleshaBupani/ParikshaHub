# Assessment verification

Run the [setup and suite](../README.md) from the project root. The preflight checks prerequisites. The suite records outcomes in [scenario-results.json](../scenario-results.json), which each run can replace.

## Recorded run

20 December 2026 at 08:14:16 UTC. Run ID `ph_test_d27a26e64b1d4ba69d5d218e36029281`.

| Scenario | Result | Elapsed ms | Coverage |
|---|---|---:|---|
| 01 Payment | PASS | 6,982 | Timeout, duplicate prevention and confirmation |
| 02 Concurrent seat allocation | PASS | 4,683 | Concurrent requests, capacity and repeated allocation |
| 04 Worker crash and restart | PASS | 75,010 | Intentional exit after upload, retry and PDF integrity |
| 07 Resumable uploads | PASS | 3,305 | Interruption between chunk requests and resumption |
| 10 Answer key revision | PASS | 2,457 | Versioned answer keys and revised scores |

The five rows sum to 92,437 ms. This excludes any time outside the individual scenarios. Scenario 07 does not simulate a broken connection halfway through a chunk.

## Isolation

Scenario 01 leaves development records. The runner uses a temporary PostgreSQL schema for the other four scenarios, a separate queue and a temporary source copy. The schema uses Prisma db push. The separate fresh-stack check below exercises actual migrations. Generated objects may remain in RustFS. Let recovery finish even when the dedicated crash worker returns code 86.

## Reproduce the fresh-stack check

Use a new Compose project name for empty volumes. The override needs Compose support for !reset and !override. This stack shares built images with the default stack and publishes its APIs on ports 5100–5102.

```powershell
$fresh = @('-p','parikshahub-fresh','-f','docker-compose.yml','-f','docker-compose.fresh.yml')
docker compose @fresh up -d --build
docker compose @fresh ps -a
docker compose @fresh logs backend-migrate payment-migrate
foreach ($port in 5100,5101,5102) {
  Invoke-RestMethod "http://127.0.0.1:$port/health"
}
docker compose @fresh exec -T backend node --import tsx scripts/test-concurrency.ts
```

The recorded fresh run applied five backend migrations and one payment migration. Both jobs exited successfully and the standalone concurrency test passed. The complete five-scenario run used the default local setup. The standalone test requires zero confirmed, unallocated candidates. If it stops at this guard, preserve the existing records and use the isolated runner.

To stop only the fresh project while retaining its volumes, run `docker compose @fresh down` in the same PowerShell session.

## Troubleshooting

- If a migration fails, read its logs and confirm both databases exist. Initialization SQL does not replay on an existing data directory.
- If payment confirmation stalls, compare the event and job IDs in the outbox and consumer logs.
- If the standalone storage test cannot find /tmp/sample-admit-card.pdf, run test-admit-card.ts before test-storage.ts inside the same backend container with an allocated candidate available.
