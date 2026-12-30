-- DropForeignKey
ALTER TABLE "StudentAttendanceSession" DROP CONSTRAINT "StudentAttendanceSession_homeroomTeacherId_fkey";

-- DropForeignKey
ALTER TABLE "TeacherAssignment" DROP CONSTRAINT "TeacherAssignment_teacherId_fkey";

-- DropIndex
DROP INDEX "StudentAttendanceSession_classroomId_sessionDate_key";

-- AlterTable
ALTER TABLE "AcademicTerm" ADD COLUMN     "closedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Assessment" ADD COLUMN     "slot" TEXT;

-- AlterTable
ALTER TABLE "Classroom" ADD COLUMN     "gradeLevel" TEXT,
ADD COLUMN     "section" TEXT;

-- AlterTable
ALTER TABLE "StudentAttendanceSession" ADD COLUMN     "teacherAssignmentId" TEXT,
ALTER COLUMN "homeroomTeacherId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "StudentEnrollment" ADD COLUMN     "leadTeacherId" TEXT;

-- AlterTable
ALTER TABLE "TeacherAssignment" ADD COLUMN     "room" TEXT,
ADD COLUMN     "schedule" TEXT,
ALTER COLUMN "teacherId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "GradeComment" (
    "id" TEXT NOT NULL,
    "enrollmentId" TEXT NOT NULL,
    "teacherAssignmentId" TEXT NOT NULL,
    "comment" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GradeComment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoginThrottle" (
    "key" TEXT NOT NULL,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LoginThrottle_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "TelegramLinkCode" (
    "codeHash" TEXT NOT NULL,
    "userId" TEXT,
    "guardianId" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TelegramLinkCode_pkey" PRIMARY KEY ("codeHash")
);

-- CreateIndex
CREATE UNIQUE INDEX "GradeComment_enrollmentId_teacherAssignmentId_key" ON "GradeComment"("enrollmentId", "teacherAssignmentId");

-- CreateIndex
CREATE UNIQUE INDEX "Assessment_teacherAssignmentId_slot_key" ON "Assessment"("teacherAssignmentId", "slot");

-- CreateIndex
CREATE UNIQUE INDEX "StudentAttendanceSession_teacherAssignmentId_sessionDate_key" ON "StudentAttendanceSession"("teacherAssignmentId", "sessionDate");

-- CreateIndex
CREATE INDEX "StudentEnrollment_classroomId_idx" ON "StudentEnrollment"("classroomId");

-- CreateIndex
CREATE INDEX "StudentEnrollment_leadTeacherId_idx" ON "StudentEnrollment"("leadTeacherId");

-- AddForeignKey
ALTER TABLE "TeacherAssignment" ADD CONSTRAINT "TeacherAssignment_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "UserProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentEnrollment" ADD CONSTRAINT "StudentEnrollment_leadTeacherId_fkey" FOREIGN KEY ("leadTeacherId") REFERENCES "UserProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentAttendanceSession" ADD CONSTRAINT "StudentAttendanceSession_homeroomTeacherId_fkey" FOREIGN KEY ("homeroomTeacherId") REFERENCES "HomeroomTeacher"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentAttendanceSession" ADD CONSTRAINT "StudentAttendanceSession_teacherAssignmentId_fkey" FOREIGN KEY ("teacherAssignmentId") REFERENCES "TeacherAssignment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GradeComment" ADD CONSTRAINT "GradeComment_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "StudentEnrollment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GradeComment" ADD CONSTRAINT "GradeComment_teacherAssignmentId_fkey" FOREIGN KEY ("teacherAssignmentId") REFERENCES "TeacherAssignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Still at most one whole-class register per class per day.
CREATE UNIQUE INDEX "StudentAttendanceSession_homeroom_day_key" ON "StudentAttendanceSession"("classroomId", "sessionDate") WHERE "teacherAssignmentId" IS NULL;
