import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";

const APP = "http://127.0.0.1:5000";
const PAYMENT = "http://127.0.0.1:5001";
const GATEWAY = "http://127.0.0.1:5002";

const sleep = (ms) =>
  new Promise(resolve => setTimeout(resolve, ms));

async function post(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000)
  });

  return {
    status: response.status,
    data: await response.json()
  };
}

function queryDatabase(database, sql) {
  return execFileSync("docker", [
    "compose", "exec", "-T", "postgres",
    "psql", "-U", "pariksha",
    "-d", database,
    "-At", "-c", sql
  ], {
    encoding: "utf8"
  }).trim();
}

test("Scenario 1 - Payment timeout and duplicate prevention",
  async () => {

    // Register a new candidate
    const registration = await post(
      `${APP}/api/applications/register`,
      {
        fullName: "Test Candidate",
        email: `test-${randomUUID()}@example.com`,
        dateOfBirth: "2002-05-15",
        districtPref1: "Hyderabad",
        districtPref2: "Warangal",
        districtPref3: "Karimnagar",
        needsGroundFloor: false,
        needsScribe: false
      }
    );

    assert.equal(registration.status, 201);

    const applicationNo = registration.data.applicationNo;

    assert.match(applicationNo, /^PH-[0-9a-f-]{36}$/i);

    console.log("PASS: Candidate registered");

    // Initiate payment
    const payment = await post(
      `${PAYMENT}/api/payments/initiate`,
      { applicationNo }
    );

    assert.equal(payment.status, 201);

    const paymentId = payment.data.paymentId;

    assert.match(paymentId, /^[0-9a-f-]{36}$/i);

    console.log("PASS: Payment initiated");

    // Retry payment initiation
    const retry = await post(
      `${PAYMENT}/api/payments/initiate`,
      { applicationNo }
    );

    assert.equal(retry.status, 200);
    assert.equal(retry.data.paymentId, paymentId);

    console.log("PASS: Duplicate payment prevented");

    // Simulate gateway timeout
    const gatewayBody = {
      paymentId,
      idempotencyKey: `EXAM-FEE-${applicationNo}`,
      amount: 50000,
      simulateTimeout: true
    };

    const timeout = await post(
      `${GATEWAY}/charge`,
      gatewayBody
    );

    assert.equal(timeout.status, 504);

    console.log("PASS: Gateway timeout simulated");

    // Retry gateway charge
    const gatewayRetry = await post(
      `${GATEWAY}/charge`,
      gatewayBody
    );

    assert.equal(gatewayRetry.status, 200);
    assert.equal(
      gatewayRetry.data.transaction.status,
      "SUCCESS"
    );

    const transactionId =
      gatewayRetry.data.transaction.transactionId;

    console.log("PASS: Existing transaction reused");

    // Wait for automatic confirmation
    let applicationStatus = "";

    for (let i = 0; i < 30; i++) {
      applicationStatus = queryDatabase(
        "parikshahub",
        `SELECT status FROM applications
         WHERE "applicationNo" = '${applicationNo}'`
      );

      if (applicationStatus === "CONFIRMED") {
        break;
      }

      await sleep(1000);
    }

    assert.equal(applicationStatus, "CONFIRMED");

    console.log("PASS: Application automatically confirmed");

    // Send another success callback
    const duplicate = await post(
      `${PAYMENT}/api/payments/callback`,
      {
        paymentId,
        transactionId,
        gatewayEventId: `EVENT-${randomUUID()}`,
        status: "SUCCESS"
      }
    );

    assert.equal(duplicate.status, 200);

    assert.equal(
      duplicate.data.message,
      "Duplicate callback ignored"
    );

    console.log("PASS: Duplicate callback ignored");

    // Verify only one gateway transaction exists
    const gatewayTransactions = await fetch(
      `${GATEWAY}/transactions`
    );

    const transactionData = await gatewayTransactions.json();

    const matchingTransactions =
      transactionData.transactions.filter(
        item => item.paymentId === paymentId
      );

    assert.equal(matchingTransactions.length, 1);

    // Verify only one success event exists
    const eventCount = queryDatabase(
      "parikshahub_payments",
      `SELECT COUNT(*) FROM outbox_events
       WHERE "aggregateId" = '${paymentId}'
       AND "eventType" = 'PAYMENT_SUCCESS'`
    );

    assert.equal(eventCount, "1");

    console.log("PASS: Exactly one payment success event");

    console.log("SCENARIO 1 CORE TEST PASSED");
  }
);