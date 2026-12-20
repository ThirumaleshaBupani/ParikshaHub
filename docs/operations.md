# Local operations and capacity plan

## What runs today

The demonstration runs on one Docker Compose host. PostgreSQL, Redis, RustFS and gateway SQLite have persistent volumes. Two migration jobs exit after deployment. Nine long-running containers remain. There is no public deployment, multi-host redundancy or measured recovery objective. Use synthetic local data only.

```powershell
docker compose ps -a
docker compose logs --tail=40 backend-migrate payment-migrate
docker compose logs --tail=40 outbox-worker payment-consumer admit-card-worker
docker compose exec -T backend node --import tsx scripts/check-admit-status.ts
```

Expect both migrations to exit 0. Check all three health endpoints from the [README](../README.md). A listening API does not establish that a job finished. Match the payment event ID to the consumer job and check card status against stored bytes.

## Measured performance

The [19 December run](../load-results.json) used Windows, Node 26.15.1 and eight reported CPU threads. Each row covers 100 fixed-concurrency GET requests without retries. Warmups were excluded. All 900 succeeded. Latencies are milliseconds for successful responses.

| GET | Concurrency | Success/s | p50 | p95 | p99 |
|---|---:|---:|---:|---:|---:|
| /health | 1 | 291.35 | 2.37 | 7.45 | 14.90 |
| /health | 5 | 291.49 | 14.43 | 35.66 | 38.31 |
| /health | 10 | 487.74 | 18.63 | 29.59 | 30.53 |
| /api/allocations/summary | 1 | 18.27 | 53.39 | 68.95 | 77.79 |
| /api/allocations/summary | 5 | 33.75 | 61.73 | 94.54 | 2193.60 |
| /api/allocations/summary | 10 | 59.69 | 136.67 | 290.88 | 314.04 |
| /api/allocations?page=1&limit=10 | 1 | 56.80 | 13.65 | 37.77 | 59.66 |
| /api/allocations?page=1&limit=10 | 5 | 274.04 | 16.82 | 30.12 | 32.27 |
| /api/allocations?page=1&limit=10 | 10 | 378.45 | 25.49 | 34.53 | 38.38 |

The allocation summary fetches eligible candidates and available seats before counting them. Its p95 grew from 68.95 ms at concurrency 1 to 290.88 ms at 10. It is the first query to profile. Compare aggregate SQL counts with the current implementation under identical fixtures. The test established neither a saturation point nor result lookup throughput. No result lookup endpoint was measured.

## Release planning, not observed throughput

| Demand | Average rate | Planning implication |
|---|---:|---|
| 900,000 card downloads in 48 h | 5.21/s | At a hypothetical 10× burst and 250 KiB per PDF, provision about 12.7 MiB/s before overhead. Verify authorization before issuing short-lived links. |
| 2,000,000 lookups in 1 h | 555.56/s | A 3× burst requires about 1,667/s. Build a versioned read model and load-test it with scoring offline before publishing. |
| 900,000 notifications in 30 min | 500/s | A 100/s SMS vendor can accept only 180,000 in that window. At least 720,000 need other capacity before accounting for drops. |
| 200,000 sheets over an assumed 8 h | 6.94/s | Bound parallel merges. At the 20 MiB file limit, memory pressure can arrive before bandwidth saturation. |

For a card backlog B, arrival rate A and measured per-replica completion rate R, estimate drain time as B / (replicas × R − A) seconds. If capacity is at or below arrivals, the backlog grows. For example, at an assumed 2 cards/s per replica with no new arrivals, 16 replicas need about 7.8 hours for 900,000 cards. Benchmark PDF CPU, PostgreSQL connection use and RustFS latency first. Three concurrent tasks per worker do not imply three completions per second.

## Response playbook

The thresholds below are proposed starting points. The prototype provides logs and database state, without automated paging.

| Signal | First action | Verification |
|---|---|---|
| Oldest unpublished PAYMENT_SUCCESS older than 60 s | Inspect Redis connectivity and outbox errors. Exclude initiation rows. Avoid new charges. | Match payment, outbox and consumer IDs and verify one confirmation. |
| Card processing exceeds 90 s or any exhausted row | Inspect lease age, worker logs and stored object. Let recovery reclaim a stale job. | Compare card ID, object key, checksum and final status. |
| Growing queue age for 5 min | Check worker CPU, storage latency and database connections. Scale only the bottleneck. | Track completed jobs/s and oldest waiting age. |
| Divergent key revisions or incomplete score coverage | Withhold any proposed publication. Reconcile exam, answer-key version and immutable score rows. | Require complete version coverage and an explicit revision reason. |
| Redis memory above 75% | Check retained payment jobs and enqueue errors. Plan archival with a replay window. | Confirm event publishing resumes without a second financial effect. |

To expand the card workers, run `docker compose up -d --no-deps --scale admit-card-worker=2 admit-card-worker`. Restore the count to 1 after the experiment. Use the isolated scenario runner for crash injection. Do not deliberately interrupt an unrelated worker.

For a future hosted release, snapshot both databases, back up object data and gateway state, and rehearse restoring into an isolated environment. Check outstanding payments against the simulator and reconcile card rows with object keys. Named volumes alone do not provide backups.

## Monthly planning estimate

Local demo hosting spend is assumed to be zero incremental cloud cost. The following illustrative 30-day pilot budget uses assumed rates in USD. It is not a vendor quotation or a cost model for statewide peak traffic.

| Resource | Assumption | USD/month |
|---|---|---:|
| API and worker capacity | 2 instances × $30 | 60 |
| PostgreSQL | 1 instance × $45 | 45 |
| Redis | 1 instance × $15 | 15 |
| Object storage | 100 GB × $0.025 | 2.50 |
| Egress | 250 GB × $0.08 | 20 |
| Backups and monitoring | Fixed allowance | 15 |
| **Total** | **Illustrative pilot** | **157.50** |

Add notification vendor fees, redundancy, extra release-day compute and longer scan retention separately. At an assumed 1 MiB per sheet, a single 200,000-sheet night exceeds the pilot storage allowance.
