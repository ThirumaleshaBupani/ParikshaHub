-- CreateTable
CREATE TABLE "examinations" (
    "id" TEXT NOT NULL,
    "examCode" TEXT NOT NULL,
    "examName" TEXT NOT NULL,
    "totalQuestions" INTEGER NOT NULL,
    "marksPerCorrect" DECIMAL(10,2) NOT NULL DEFAULT 1,
    "negativeMarks" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "examinations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "answer_keys" (
    "id" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "answers" JSONB NOT NULL,
    "changeReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "answer_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exam_responses" (
    "id" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "answers" JSONB NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "exam_responses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exam_scores" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "answerKeyId" TEXT NOT NULL,
    "correctAnswers" INTEGER NOT NULL,
    "incorrectAnswers" INTEGER NOT NULL,
    "unanswered" INTEGER NOT NULL,
    "score" DECIMAL(10,2) NOT NULL,
    "previousScore" DECIMAL(10,2),
    "scoreDifference" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "calculatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "exam_scores_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "examinations_examCode_key" ON "examinations"("examCode");

-- CreateIndex
CREATE UNIQUE INDEX "answer_keys_examId_version_key" ON "answer_keys"("examId", "version");

-- CreateIndex
CREATE INDEX "exam_responses_applicationId_idx" ON "exam_responses"("applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "exam_responses_examId_applicationId_key" ON "exam_responses"("examId", "applicationId");

-- CreateIndex
CREATE INDEX "exam_scores_answerKeyId_idx" ON "exam_scores"("answerKeyId");

-- CreateIndex
CREATE UNIQUE INDEX "exam_scores_applicationId_answerKeyId_key" ON "exam_scores"("applicationId", "answerKeyId");

-- AddForeignKey
ALTER TABLE "answer_keys" ADD CONSTRAINT "answer_keys_examId_fkey" FOREIGN KEY ("examId") REFERENCES "examinations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exam_responses" ADD CONSTRAINT "exam_responses_examId_fkey" FOREIGN KEY ("examId") REFERENCES "examinations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exam_responses" ADD CONSTRAINT "exam_responses_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exam_scores" ADD CONSTRAINT "exam_scores_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exam_scores" ADD CONSTRAINT "exam_scores_answerKeyId_fkey" FOREIGN KEY ("answerKeyId") REFERENCES "answer_keys"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
