# Design decisions

| Decision | Benefit | Cost or limitation |
|---|---|---|
| Separate application and payment databases on one PostgreSQL instance | Independent migrations and ownership of payment state | A PostgreSQL outage affects both services |
| Outbox and asynchronous payment consumer | A worker can publish a stored payment event independently of the callback request | Confirmation may lag behind payment success. Consumers must tolerate retries |
| SQLite gateway simulator | Makes delayed callbacks and transaction reuse reproducible locally | A single local volume does not model a distributed payment provider |
| Background PDF generation | Keeps generation outside the API request path | Recovery must reconcile database records with stored PDFs |
| Dedicated test schema and queue | Concurrency and recovery fixtures can run without allocating unrelated candidates | The runner needs database schema creation permissions and writes test objects |
| One-shot migration containers | Startup reports migration failures separately from API failures | Each migration image must be built before it runs |

## Failure cases worth reviewing

- A gateway timeout leaves the result uncertain. Scenario 01 checks reuse of an existing transaction and duplicate callback handling.
- Concurrent allocation requests can contend for the same seat. Scenario 02 checks that excess demand remains unallocated and repeat execution preserves the allocation count.
- A worker can exit after uploading a PDF. Scenario 04 checks the retried attempt and compares the recovered bytes.
- An answer key revision can change scores. Scenario 10 exercises versioning and recalculation.

These are bounded integration tests. They do not establish exactly-once delivery under every failure mode or production capacity.
