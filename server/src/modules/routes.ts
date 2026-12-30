import { Router } from "express";
import userRoutes from "./user/user.routes";
import organizationRoutes from "./organization/organization.routes";
import branchRoutes from "./branch/branch.routes";
import roleRoutes from "./user/role/role.routes";
import permissionRoutes from "./user/permission/permission.routes";
import academicYearRoutes from "./academic/academic-year/academic-year.routes";
import academicTermRoutes from "./academic/academic-term/academic-term.routes";
import classroomRoutes from "./academic/classroom/classroom.routes";
import subjectRoutes from "./academic/subject/subject.routes";
import teacherAssignmentRoutes from "./academic/teacher-assignment/teacher-assignment.routes";
import guardianRoutes from "./student/guardian/guardian.routes";
import enrollmentRoutes from "./student/enrollment/enrollment.routes";
import homeroomTeacherRoutes from "./academic/homeroom-teacher/homeroom-teacher.routes";
import schedulePeriodRoutes from "./schedule/period/period.routes";
import timetableEntryRoutes from "./schedule/timetable/timetable.routes";
import studentAttendanceRoutes from "./attendance/student/student-attendance.routes";
import staffAttendanceRoutes from "./attendance/staff/staff-attendance.routes";
import assessmentRoutes from "./assessment/assessment/assessment.routes";
import reportCardRoutes from "./assessment/report-card/report-card.routes";
import feeCategoryRoutes from "./finance/fee/fee-category/fee-category.routes";
import feeStructureRoutes from "./finance/fee/fee-structure/fee-structure.routes";
import invoiceRoutes from "./finance/fee/invoice/invoice.routes";
import paymentRoutes from "./finance/payment/payment.routes";
import salaryStructureRoutes from "./finance/salary/salary-structure/salary-structure.routes";
import salaryPaymentRoutes from "./finance/salary/salary-payment/salary-payment.routes";
import revenueRoutes from "./finance/revenue/revenue.routes";
import expenseRoutes from "./finance/expense/expense.routes";
import financialReportRoutes from "./finance/report/financial-report.routes";
import announcementRoutes from "./notification/announcement/announcement.routes";
import dashboardRoutes from "./dashboard/dashboard.routes";
import communicationRoutes from "./notification/communication/communication.routes";

export const managementRoutes: [path: string, router: Router][] = [
  ["users", userRoutes],
  ["organizations", organizationRoutes],
  ["branches", branchRoutes],
  ["roles", roleRoutes],
  ["permissions", permissionRoutes],
  ["academic-years", academicYearRoutes],
  ["academic-terms", academicTermRoutes],
  ["classrooms", classroomRoutes],
  ["subjects", subjectRoutes],
  ["teacher-assignments", teacherAssignmentRoutes],
  ["guardians", guardianRoutes],
  ["enrollments", enrollmentRoutes],
  ["homeroom-teachers", homeroomTeacherRoutes],
  ["schedule-periods", schedulePeriodRoutes],
  ["timetable-entries", timetableEntryRoutes],
  ["student-attendance", studentAttendanceRoutes],
  ["staff-attendance", staffAttendanceRoutes],
  ["assessments", assessmentRoutes],
  ["report-cards", reportCardRoutes],
  ["fee-categories", feeCategoryRoutes],
  ["fee-structures", feeStructureRoutes],
  ["invoices", invoiceRoutes],
  ["payments", paymentRoutes],
  ["salary-structures", salaryStructureRoutes],
  ["salary-payments", salaryPaymentRoutes],
  ["revenues", revenueRoutes],
  ["expenses", expenseRoutes],
  ["financial-reports", financialReportRoutes],
  ["announcements", announcementRoutes],
  ["dashboard", dashboardRoutes],
  ["communication", communicationRoutes],
];
