import prisma from "../src/config/prisma";

import assert from "node:assert/strict";

import { randomUUID } from "node:crypto";

import { Prisma } from "@prisma/client";

import {
  publishAnswerKey,
  getScoreHistory
} from "../src/services/scoring.service";

import {
  calculateScore
} from "../src/services/scoring.algorithm";

const testId = randomUUID().slice(0, 8);

const examId = randomUUID();

const candidateIds = [
  randomUUID(),
  randomUUID(),
  randomUUID()
];

const originalKey = {
  Q1: "A",
  Q2: "B",
  Q3: "C",
  Q4: "D",
  Q5: "A"
};

const revisedKey = {
  Q1: "A",
  Q2: "C",
  Q3: "C",
  Q4: "D",
  Q5: "A"
};

async function setupTestData() {

  await prisma.$transaction(async (tx) => {

    await tx.examination.create({
      data: {
        id: examId,

        examCode: `EXAM-${testId}`,

        examName: "Score Recalculation Test",

        totalQuestions: 5,

        marksPerCorrect: 1,

        negativeMarks: 0
      }
    });

    const candidates = [
      {
        name: "Ravi",

        answers: {
          Q1: "A",
          Q2: "C",
          Q3: "C",
          Q4: "D",
          Q5: "A"
        }
      },

      {
        name: "Priya",

        answers: {
          Q1: "A",
          Q2: "B",
          Q3: "C",
          Q4: "D",
          Q5: "A"
        }
      },

      {
        name: "Arjun",

        answers: {
          Q1: "A",
          Q2: "D",
          Q3: "C",
          Q4: "D",
          Q5: ""
        }
      }
    ];

    for (let i = 0; i < candidates.length; i++) {

      const candidate = candidates[i]!;

      const applicationId = candidateIds[i]!;

      await tx.application.create({
        data: {
          id: applicationId,

          applicationNo: `SCORE-${testId}-${i}`,

          fullName: candidate.name,

          email:
            `score-${testId}-${i}@example.com`,

          dateOfBirth: new Date("2000-01-01"),

          districtPref1: "Hyderabad",

          districtPref2: "Warangal",

          districtPref3: "Karimnagar",

          needsGroundFloor: false,

          needsScribe: false,

          feeWaived: true,

          status: "CONFIRMED"
        }
      });

      await tx.examResponse.create({
        data: {
          examId,
          applicationId,
          answers: candidate.answers
        }
      });
    }
  });
}

async function cleanup() {

  await prisma.$transaction(async (tx) => {

    await tx.examScore.deleteMany({
      where: {
        answerKey: {
          examId
        }
      }
    });

    await tx.answerKey.deleteMany({
      where: {
        examId
      }
    });

    await tx.examResponse.deleteMany({
      where: {
        examId
      }
    });

    await tx.examination.deleteMany({
      where: {
        id: examId
      }
    });

    await tx.application.deleteMany({
      where: {
        id: {
          in: candidateIds
        }
      }
    });
  });
}

async function main() {

  console.log(
    "\nSCENARIO 10 SCORE RECALCULATION TEST\n"
  );

  await setupTestData();

  console.log("PASS: Examination created");

  console.log("PASS: Three candidates created");

  console.log("PASS: Candidate responses saved");

  try {

    // Publish original key

    const original = await publishAnswerKey({
      examId,
      version: 1,
      answers: originalKey,
      changeReason: "Initial answer key"
    });

    assert.equal(original.totalCandidates, 3);

    console.log("PASS: Original answer key published");

    console.log("\nORIGINAL SCORES");

    console.table(
      original.scores.map((score) => ({
        candidate:
          ["Ravi", "Priya", "Arjun"][
            candidateIds.indexOf(score.applicationId)
          ],

        score: score.score.toNumber()
      }))
    );

    const expectedOriginal = [4, 5, 3];

    for (let i = 0; i < 3; i++) {

      const record = original.scores.find(
        (s) => s.applicationId === candidateIds[i]
      );

      assert.ok(record);

      assert.equal(
        record.score.toNumber(),
        expectedOriginal[i]
      );
    }

    console.log("PASS: Original scores verified");

    // Publish revised key

    const revised = await publishAnswerKey({
      examId,
      version: 2,
      answers: revisedKey,
      changeReason: "Q2 corrected from B to C"
    });

    assert.equal(revised.totalCandidates, 3);

    console.log("PASS: Revised answer key published");

    console.log("\nREVISED SCORES");

    console.table(
      revised.scores.map((score) => ({
        candidate:
          ["Ravi", "Priya", "Arjun"][
            candidateIds.indexOf(score.applicationId)
          ],

        previous: score.previousScore?.toNumber(),

        revised: score.score.toNumber(),

        difference: score.scoreDifference.toNumber()
      }))
    );

    const expectedScores = [5, 4, 3];

    const expectedDifferences = [1, -1, 0];

    for (let i = 0; i < 3; i++) {

      const record = revised.scores.find(
        (s) => s.applicationId === candidateIds[i]
      );

      assert.ok(record);

      assert.equal(
        record.score.toNumber(),
        expectedScores[i]
      );

      assert.equal(
        record.previousScore?.toNumber(),
        expectedOriginal[i]
      );

      assert.equal(
        record.scoreDifference.toNumber(),
        expectedDifferences[i]
      );
    }

    console.log("PASS: Scores recalculated correctly");

    console.log("PASS: Positive difference verified");

    console.log("PASS: Negative difference verified");

    console.log("PASS: Unchanged score verified");

    // Verify score history

    const history = await getScoreHistory(
      examId,
      candidateIds[0]!
    );

    assert.equal(history.length, 2);

    assert.equal(history[0]!.score.toNumber(), 4);

    assert.equal(history[1]!.score.toNumber(), 5);

    console.log("PASS: Original score history preserved");

    // Duplicate submission test

    const duplicate = await publishAnswerKey({
      examId,
      version: 2,
      answers: revisedKey,
      changeReason: "Duplicate request"
    });

    assert.equal(duplicate.duplicate, true);

    console.log("PASS: Duplicate recalculation prevented");

    const scoreCount = await prisma.examScore.count({
      where: {
        answerKey: {
          examId
        }
      }
    });

    assert.equal(scoreCount, 6);

    console.log("PASS: No duplicate score records");

    // Reject conflicting revision

    await assert.rejects(
      publishAnswerKey({
        examId,
        version: 2,
        answers: originalKey,
        changeReason: "Conflicting revision"
      }),
      /already exists/
    );

    console.log("PASS: Conflicting revision rejected");

    // Negative marking test

    const penaltyTest = calculateScore(
      {
        Q1: "A",
        Q2: "C",
        Q3: ""
      },

      {
        Q1: "A",
        Q2: "B",
        Q3: "D"
      },

      3,

      new Prisma.Decimal(1),

      new Prisma.Decimal("0.25")
    );

    assert.equal(
      penaltyTest.score.toNumber(),
      0.75
    );

    assert.equal(penaltyTest.unanswered, 1);

    console.log("PASS: Negative marking verified");

    console.log("PASS: Unanswered questions verified");

  } finally {

    await cleanup();

    console.log("PASS: Temporary test data removed");
  }

  console.log(
    "\nSCENARIO 10 SCORE RECALCULATION TEST PASSED"
  );
}

main()
  .catch((error) => {
    console.error("TEST FAILED:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });