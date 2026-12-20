# Events, queues and delivery rules

The runtime has two BullMQ queues and a durable SQLite callback schedule. A PostgreSQL outbox stores payment events. Only success events are forwarded to BullMQ. All example identifiers below are synthetic.

## Payment outbox

The payment service stores an event ID, aggregate ID (payment UUID), event type, deduplication key, version, request ID and JSON payload. Schema version defaults to 1. Both event types use a unique key formed from the event type, a hyphen and the payment UUID.

| Type | Producer | Payload fields | Destination |
|---|---|---|---|
| PAYMENT_INITIATED | Initiation transaction | paymentId, applicationNo, amount, currency, idempotencyKey | Outbox only. The worker filters this type out. |
| PAYMENT_SUCCESS | Verified callback transaction | paymentId, applicationNo, transactionId, amount, currency | payment-events |

Amounts in the queue and gateway are **paise**. The initiation response uses rupees. The initiation key is EXAM-FEE- followed by the normalized PH application number.

### payment-events

Job name PAYMENT_SUCCESS. The job ID equals eventId. The backend payment consumer accepts the following version 1 envelope.

```json
{
  "eventId": "12345678-1234-4123-8123-123456789012",
  "eventType": "PAYMENT_SUCCESS",
  "version": 1,
  "requestId": "d66df013-f198-489d-b878-0ca154bf0320",
  "payload": {
    "paymentId": "aaaaaaaa-1234-4123-8123-123456789012",
    "applicationNo": "PH-bbbbbbbb-1234-4123-8123-123456789012",
    "transactionId": "TXN-cccccccc-1234-4123-8123-123456789012",
    "amount": 50000,
    "currency": "INR"
  }
}
```

1. The publisher polls immediately and every three seconds. It takes up to 50 oldest unpublished success rows. Failed publication increments a database attempt counter. No maximum publication count is configured.
2. Enqueue precedes the published timestamp. A crash in that window can retry the same job ID. Completed and failed payment jobs are retained.
3. The consumer processes up to five jobs concurrently. Each job has five total attempts with exponential backoff starting at two seconds. Only a non-waived PENDING_PAYMENT application can transition to CONFIRMED. A confirmed non-waived replay is acknowledged. A missing or ineligible application fails.
4. Investigate exhausted jobs in BullMQ and match event ID to outbox ID. A published timestamp confirms enqueueing, not application confirmation. There is no separate dead-letter queue.

## admit-card-generation

The scheduling script and recovery scan enqueue generate-admit-card jobs. The job ID is admit- followed by the card UUID. The payload has no explicit version field.

```json
{"admitCardId":"dddddddd-1234-4123-8123-123456789012"}
```

The card worker has concurrency 3, a 30-second BullMQ lock, 15-second stalled checks and a maximum stalled count of 3. The queue configures five attempts with exponential backoff starting at two seconds and removes completed and failed jobs. The database separately tracks attempts, a lock token and a 60-second lease. Recovery runs at startup and every 15 seconds. Stale processing records with five or more attempts become FAILED. Inspect the card row and stored object before manual intervention. The scenario runner uses a dedicated queue for its crash injection.

## Gateway callback schedule

SQLite callback_jobs stores id, paymentId, transactionId, gatewayEventId, deliverAt (epoch ms), attempts and delivered. The first and duplicate jobs share one event ID. They are scheduled after two seconds and after two seconds plus DUPLICATE_DELAY_MS (default one hour). Startup recreates missing jobs for successful transactions. Delivery polls every second, up to 20 due jobs per poll, with a five-second HTTP timeout. Failures use exponential delays from two seconds capped at 60 seconds. Ten failed attempts stop automatic delivery.

```json
{
  "paymentId":"aaaaaaaa-1234-4123-8123-123456789012",
  "transactionId":"TXN-cccccccc-1234-4123-8123-123456789012",
  "gatewayEventId":"EVENT-TXN-cccccccc-1234-4123-8123-123456789012",
  "status":"SUCCESS"
}
```

The callback has no version field. The payment API queries gateway status and compares transaction ID, status, amount, payment ID and idempotency key before accepting it. This is simulator reconciliation. There is no signed callback interface.

## Department notifications and evolution

No department notification is emitted. There is no deployed verification endpoint. A future contract would include department, revision, event ID, timestamp and key ID. Each department would verify a signature over the timestamp and original payload with the registered public key, reject wrong recipients and stale requests, deduplicate event IDs and persist the revision before acknowledgement. Delivery retries would carry the same event ID with a fresh timestamp and signature. This is proposed behavior only.

For incompatible payment envelopes, deploy a consumer that accepts both versions before enabling a new producer. Keep the old reader until retries and retained jobs are accounted for. The current strict version check cannot do this automatically.
