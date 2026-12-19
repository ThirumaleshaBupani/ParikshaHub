import { Prisma } from "@prisma/client";

export type Answers = Record<string, string>;

export function calculateScore(
  candidateAnswers: Answers,
  answerKey: Answers,
  totalQuestions: number,
  marksPerCorrect: Prisma.Decimal,
  negativeMarks: Prisma.Decimal
) {

  let correctAnswers = 0;
  let incorrectAnswers = 0;
  let unanswered = 0;

  for (let i = 1; i <= totalQuestions; i++) {

    const question = `Q${i}`;

    const correctAnswer = answerKey[question];

    const candidateAnswer =
      candidateAnswers[question];

    if (!correctAnswer) {
      throw new Error(
        `Missing answer key for ${question}`
      );
    }

    if (
      !candidateAnswer ||
      candidateAnswer.trim() === ""
    ) {
      unanswered++;
      continue;
    }

    if (
      candidateAnswer.trim().toUpperCase() ===
      correctAnswer.trim().toUpperCase()
    ) {
      correctAnswers++;
    } else {
      incorrectAnswers++;
    }
  }

  const positiveScore =
    marksPerCorrect.mul(correctAnswers);

  const penalty =
    negativeMarks.mul(incorrectAnswers);

  const score = positiveScore.minus(penalty);

  return {
    correctAnswers,
    incorrectAnswers,
    unanswered,
    score
  };
}