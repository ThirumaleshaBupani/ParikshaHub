import {
  Prisma
} from "@prisma/client";

import prisma from "../config/prisma";

import {
  calculateScore,
  type Answers
} from "./scoring.algorithm";

interface PublishKeyInput {
  examId: string;
  version: number;
  answers: Answers;
  changeReason: string;
}

// Validate and normalize answer key

function validateAnswerKey(
  answers: Answers,
  totalQuestions: number
): Answers {

  if (
    !answers ||
    typeof answers !== "object" ||
    Array.isArray(answers)
  ) {
    throw new Error("Invalid answer key");
  }

  if (Object.keys(answers).length !== totalQuestions) {
    throw new Error("Answer key size mismatch");
  }

  const normalized: Answers = {};

  for (let i = 1; i <= totalQuestions; i++) {

    const question = `Q${i}`;

    const answer = answers[question];

    if (
      typeof answer !== "string" ||
      !/^[A-D]$/i.test(answer.trim())
    ) {
      throw new Error(
        `Invalid answer for ${question}`
      );
    }

    normalized[question] =
      answer.trim().toUpperCase();
  }

  return normalized;
}

// Publish answer key and calculate scores

export async function publishAnswerKey(
  input: PublishKeyInput
) {

  if (
    !Number.isInteger(input.version) ||
    input.version < 1
  ) {
    throw new Error("Invalid answer key version");
  }

  for (let attempt = 1; attempt <= 3; attempt++) {

    try {

      return await prisma.$transaction(
        async (tx) => {

          const exam =
            await tx.examination.findUniqueOrThrow({
              where: {
                id: input.examId
              }
            });

          const answers = validateAnswerKey(
            input.answers,
            exam.totalQuestions
          );

          // Check whether version already exists

          const existingKey =
            await tx.answerKey.findUnique({
              where: {
                examId_version: {
                  examId: input.examId,
                  version: input.version
                }
              },

              include: {
                scores: true
              }
            });

          if (existingKey) {

            const existingAnswers =
              existingKey.answers as Answers;

            const sameAnswers = Object.keys(
              answers
            ).every((question) =>
              existingAnswers[question] ===
              answers[question]
            );

            if (!sameAnswers) {
              throw new Error(
                "Different answer key already exists for this version"
              );
            }

            return {
              duplicate: true,
              version: existingKey.version,
              answerKeyId: existingKey.id,
              totalCandidates: existingKey.scores.length,
              scores: existingKey.scores
            };
          }

          // Get latest published version

          const previousKey =
            await tx.answerKey.findFirst({
              where: {
                examId: input.examId
              },

              orderBy: {
                version: "desc"
              },

              include: {
                scores: true
              }
            });

          const nextVersion =
            (previousKey?.version ?? 0) + 1;

          if (input.version !== nextVersion) {
            throw new Error(
              `Expected answer key version ${nextVersion}`
            );
          }

          // Create new immutable answer key version

          const newKey = await tx.answerKey.create({
            data: {
              examId: input.examId,
              version: input.version,
              answers,
              changeReason: input.changeReason
            }
          });

          const responses =
            await tx.examResponse.findMany({
              where: {
                examId: input.examId
              },

              orderBy: {
                applicationId: "asc"
              }
            });

          // Store previous scores in a hashmap

          const previousScores =
            new Map<string, Prisma.Decimal>();

          for (const score of previousKey?.scores ?? []) {
            previousScores.set(
              score.applicationId,
              score.score
            );
          }

          const scoreRecords =
            responses.map((response) => {

              const result = calculateScore(
                response.answers as Answers,

                answers,

                exam.totalQuestions,

                exam.marksPerCorrect,

                exam.negativeMarks
              );

              const previousScore =
                previousScores.get(
                  response.applicationId
                ) ?? null;

              const scoreDifference =
                previousScore === null
                  ? new Prisma.Decimal(0)
                  : result.score.minus(previousScore);

              return {
                applicationId: response.applicationId,

                answerKeyId: newKey.id,

                correctAnswers: result.correctAnswers,

                incorrectAnswers:
                  result.incorrectAnswers,

                unanswered: result.unanswered,

                score: result.score,

                previousScore,

                scoreDifference
              };
            });

          if (scoreRecords.length > 0) {

            await tx.examScore.createMany({
              data: scoreRecords
            });
          }

          const scores = await tx.examScore.findMany({
            where: {
              answerKeyId: newKey.id
            },

            orderBy: {
              applicationId: "asc"
            }
          });

          return {
            duplicate: false,
            version: newKey.version,
            answerKeyId: newKey.id,
            totalCandidates: scores.length,
            scores
          };
        },

        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.Serializable,

          maxWait: 10000,
          timeout: 60000
        }
      );

    } catch (error) {

      const retryable =
        error instanceof
          Prisma.PrismaClientKnownRequestError &&
        (
          error.code === "P2034" ||
          error.code === "P2002"
        );

      if (!retryable || attempt === 3) {
        throw error;
      }

      await new Promise((resolve) =>
        setTimeout(resolve, attempt * 200)
      );
    }
  }

  throw new Error("Score calculation failed");
}

// Fetch score history

export async function getScoreHistory(
  examId: string,
  applicationId: string
) {

  return prisma.examScore.findMany({
    where: {
      applicationId,

      answerKey: {
        examId
      }
    },

    include: {
      answerKey: {
        select: {
          version: true,
          changeReason: true,
          createdAt: true
        }
      }
    },

    orderBy: {
      answerKey: {
        version: "asc"
      }
    }
  });
}