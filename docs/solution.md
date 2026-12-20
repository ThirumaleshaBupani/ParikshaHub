# ParikshaHub | Engineering solution

The prototype follows one exam fee from an ambiguous gateway response to a confirmed application. It also exercises seat contention, worker recovery, interrupted uploads and answer key revisions. These are separate workflows. There is no end-to-end public result publication flow.

## Decisions under conflicting requirements

| Question | Working rule and rationale | Remaining decision |
|---|---|---|
| Should a timeout trigger another charge? | Reuse the same application fee identity. Check the gateway before accepting success. An unavailable or conflicting response cannot safely confirm payment. | Who reconciles a permanently disputed payment? |
| Should an earlier applicant get the last accessible seat? | Sort by both accommodations first, then one, then neither. Within each group use application time and application number. Try each candidate’s districts in order and avoid consuming special features unnecessarily. | This can override strict preference or time priority. The board must approve that policy. |
| What if no suitable seat remains? | Keep the candidate unallocated and return a reason. Never relax accessibility or create extra capacity. | The board must define escalation and alternate districts. An application has at most one seat until capacity is sufficient. |
| What survives a crash after PDF upload? | Recover the object at the allocation key, validate its PDF header and calculate its checksum before completing the database row. | Reissuing a card for a different photo needs a new version and revocation policy. |
| Should a corrected key replace old marks? | Preserve earlier scores and create a new key version. Repeating a version with different answers is rejected. | Dropped questions, multiple correct answers and normalization need explicit policies and tests. |
| Can an incomplete result go live on schedule? | Proposed policy is to block publication until coverage and key versions reconcile, record the delay and require explicit approval. | Publication and approval workflows are unimplemented. |

## Architecture and ownership

```mermaid
flowchart TD
  T[Scenario client] --> A[Application API]
  T --> P[Payment API]
  T --> G[Gateway simulator]
  G -->|Callback| P
  P -->|Verify status| G
  G --> L[(SQLite)]
  P --> B[(Payment DB)]
  B --> O[Outbox publisher]
  O --> Q[Redis payment-events]
  Q --> C[Payment consumer]
  C --> D[(Application DB)]
  A --> D
  A -->|Sheet chunks and PDF| S[(RustFS)]
  J[Card scheduler and recovery] --> R[Redis admit-card-generation]
  R --> W[Card worker]
  W --> D
  W --> S
  K[Scoring service in process] --> D
```

The payment database owns fees, callback records and outbox events. The application database owns registrations, seats, cards, upload metadata, exam responses and score history. Both databases share a PostgreSQL instance. The simulator owns transactions and delivery jobs. The test client calls the gateway explicitly after initiation. Its failure injection is independent of the payment API.

## Decision records

**1. Transactional outbox.** Writing to Redis inside the payment request would leave an uncertain boundary between a database commit and a broker write. The callback transaction instead records the state transition, callback and success event together. The publisher can retry. The consumer guards the state transition because delivery can repeat. See [event contracts](events.md).

**2. Serializable seat assignments.** A read of available seats can become stale before insertion. The allocator reads candidates and seats and inserts the plan within one serializable transaction. Unique application and seat columns enforce exclusivity. It retries P2034 or P2002 up to three total attempts. The greedy scan is easy to inspect but may miss a globally better assignment. Large runs can hit the 60-second transaction timeout.

**3. Redis and BullMQ.** Job IDs, retries and independent worker concurrency fit the local demonstration. Redis uses append-only persistence and no eviction. The trade-off is operational responsibility for queue age, retained jobs and memory. A broker outage can delay confirmation even after payment succeeds.

**4. Object storage.** PostgreSQL stores upload and card metadata. RustFS stores bytes. A confirmed application and file digest identify an upload. Chunk numbers start at one. The merge verifies chunk integrity, file length, PDF header, final digest and stored bytes. This handles retries but loads the complete PDF into memory. The current limit is 20 MiB.

**5. Immutable scoring inputs.** The scoring service expects sequential answer-key versions and compares a single trimmed, case-insensitive answer per question. Decimal arithmetic applies configured marks and penalties. Blank responses are counted separately. Test fixtures provide structured answers directly. No optical recognition pipeline connects uploaded PDFs to those responses.

## Scenario evidence

The [recorded run](../scenario-results.json) passed all five implemented tests on 20 December 2026. PASS refers to the stated fixture. Other rows have no passing evidence in this submission.

| ID | Outcome | Scope and gap |
|---|---|---|
| 01 | PASS | Simulated 504, retry, confirmation, manual duplicate and one success event. The test does not wait an hour. |
| 02 | PASS | Five requests compete for two seats among three candidates. No large-scale or exhaustive accessibility proof. |
| 03 | Unverified | Centre cancellation, moves, revocation and notifications. |
| 04 | PASS | Worker exits after upload. Restart verifies a retry, unchanged key and PDF digest for the recovery fixture. |
| 05 | Unverified | Photo-specific regeneration and priority. |
| 06 | Unverified | Concurrent card downloads during generation. |
| 07 | PASS | Resume between chunk requests, duplicate chunk and completion, verified final bytes. Cross-hub batch identity is untested. |
| 08 | Unverified | Human review of unreadable scans. |
| 09 | Unverified | Paid objections and exactly-once refunds. |
| 10 | PASS | Raw scores rise, fall or stay equal after revision. History and conflicts checked. No dropped-question or normalization test. |
| 11 | Unverified | Restarting bulk re-scoring. |
| 12 | Unverified | Scheduled publication and independent result read model. |
| 13 | Unverified | Notification fallback and channel deduplication. |
| 14 | Unverified | Corrected revisions and department delivery. |
| 15 | Unverified | Late attendance reconciliation. |
| 16 | Unverified | Corrupt-image queue isolation and alerts. |
| 17 | Unverified | Mixed event versions. The consumer accepts version 1 only. |
| 18 | Unverified | Merit list reconstruction from history. |

## Known limitations and review boundaries

- Allocation and file merging execute during HTTP requests. Scoring uses an internal service. These paths have no dedicated bulk workers.
- The gateway is the implemented external simulator. SMS, WhatsApp, department endpoints and an independent scanning-hub simulator are absent from the reviewed source.
- The allocation and upload APIs use a shared admin key. Per-candidate access, role logins, public QR validation and complete request-to-event tracing are absent. The internal application UUID needed for upload is distinct from the registration number.
- The runner requires host Node.js, Prisma clients and Docker access. It uses random schema names and a fixed test fixture. There is no general replay seed, randomized invariant suite or container-only runner. The read test does not measure result lookup capacity.
- This review covers the supplied backend, payment service, simulator, tests and configuration. No frontend workflow was verified.

## AI assistance and verification

AI assisted with implementation guidance, debugging, Docker configuration, test design and drafting the documentation. Checks included fresh-volume migrations, service health responses, worker logs, a concurrent allocation test, five scenario outcomes and review of the recorded load data. The API description was checked against Express route declarations and validated as OpenAPI. Those checks do not prove production readiness or every invariant.
