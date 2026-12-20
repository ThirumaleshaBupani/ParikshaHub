# Architecture

## Payment confirmation

```mermaid
flowchart TD
  G[Gateway simulator] -->|Callback| P[Payment API]
  P -->|Check transaction status| G
  P --> D[(Payment database)]
  D --> O[Outbox worker]
  O -->|PAYMENT_SUCCESS| R[(Redis and BullMQ)]
  R --> C[Payment consumer]
  C -->|Confirm application| A[(Application database)]
```

The simulator keeps transaction and callback records in SQLite on the gateway volume. The payment service checks the transaction status through the gateway URL. The outbox worker publishes payment success events. The consumer updates the application asynchronously. To trace a payment, match the event identifier in the outbox log to the job identifier in the consumer log.

## Services and data

| Component | Default host port | Responsibility |
|---|---|---|
| Backend | 5000 | Applications, allocations, uploads and score operations |
| Payment service | 5001 | Payment state and callback handling |
| Gateway simulator | 5002 | Simulated transactions and callback scheduling |
| PostgreSQL | 5432 | Separate parikshahub and parikshahub_payments databases |
| Redis | 6379 | BullMQ queues |
| RustFS | 9000, 9001 | Object API and console |
| Admit card worker | Internal | Generate PDFs and store objects |
| Payment consumer and outbox worker | Internal | Transfer payment outcomes between services |

## Allocation and admit cards

Allocation routes require the x-admin-key header. The concurrency test sends five requests for two seats and three eligible candidates. It checks saved assignments and repeated execution. Each admit card refers to a seat allocation and a storage key. Recovery verification checks completed status, unique keys, a PDF signature and a checksum for each downloaded object.

## Startup dependencies

The PostgreSQL initialization SQL runs on an empty data directory. Once PostgreSQL is healthy, each Prisma job deploys its own migrations. The corresponding API waits for successful migration completion. The worker processes reuse API images with separate startup commands. Check worker logs independently because process startup does not confirm job completion.
