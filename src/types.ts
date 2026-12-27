// ============================================================
// SLASA Academy — Domain Types
// Shared by public site, portals and admin panel
// ============================================================

export type Role =
  | 'super_admin'
  | 'admin'
  | 'staff'
  | 'teacher'
  | 'student'
  | 'parent';

export type LeadStatus =
  | 'new'
  | 'contacted'
  | 'booked'
  | 'enrolled'
  | 'lost'
  | 'archived';

export type AssessmentStatus =
  | 'requested'
  | 'scheduled'
  | 'completed'
  | 'converted'
  | 'cancelled';

export type StudentStatus = 'active' | 'paused' | 'waitlist' | 'alumni';

export type PaymentStatus = 'paid' | 'pending' | 'overdue';

export type SessionMode = 'centre' | 'online';

export type Attendance = 'present' | 'absent' | 'late' | 'excused';

export interface Course {
  id: string;
  title: string;
  slug: string;
  description: string;
  fullDescription: string;
  syllabus: string[];
  duration: string;
  fees: string;
  timings: string;
  icon: string;
  seoContent?: string;
  programFocus?: string;
  pricingStart?: string;
  // Extended (admin-managed) fields — optional so the static
  // fallback in constants.ts keeps working unchanged.
  category?: string; // KS1 | KS2 | KS3 | GCSE | 11+ | SATs | Urdu
  subjects?: string[];
  modes?: SessionMode[];
  monthlyFee?: number;
  hourlyFee?: number;
  sortOrder?: number;
  active?: boolean;
}

export interface Testimonial {
  id: string;
  name: string;
  role: string;
  content: string;
  rating: number;
  approved?: boolean;
  order?: number;
}

export interface Stat {
  label: string;
  value: string;
  suffix: string;
}

export interface TeamMember {
  name: string;
  role: string;
  bio: string;
  image: string;
}

// ---------- Admin domain ----------

export interface LeadNote {
  id: string;
  author: string;
  text: string;
  at: number; // epoch ms
}

export interface Lead {
  id: string;
  name: string;
  email: string;
  phone?: string;
  mobileNo?: string;
  courses?: string;
  type?: 'student' | 'teacher' | 'contact';
  status: LeadStatus;
  source?: string;
  assignedTo?: string; // staff uid or name
  childYear?: string;
  courseInterest?: string;
  notes?: LeadNote[];
  message?: string;
  createdAt?: { seconds: number; nanoseconds: number };
  updatedAt?: { seconds: number; nanoseconds: number };
}

export interface Assessment {
  id: string;
  parentName: string;
  email: string;
  phone: string;
  childName: string;
  childYearGroup: string;
  subjects: string[];
  mode: SessionMode | 'either';
  preferredTime: string;
  message?: string;
  status: AssessmentStatus;
  scheduledFor?: { seconds: number; nanoseconds: number } | null;
  assignedTo?: string;
  createdAt?: { seconds: number; nanoseconds: number };
}

export interface StudentRecord {
  id: string;
  name: string;
  dob?: string;
  yearGroup: string;
  parentName: string;
  parentEmail: string;
  parentPhone?: string;
  subjects: string[];
  tutorId?: string;
  tutorName?: string;
  courseId?: string;
  status: StudentStatus;
  notes?: LeadNote[];
  createdAt?: { seconds: number; nanoseconds: number };
}

export interface StaffMember {
  id: string;
  name: string;
  role: string; // job title e.g. "Lead Maths Tutor"
  bio: string;
  image: string;
  subjects?: string[];
  availability?: string;
  dbVerified?: boolean;
  active?: boolean;
  order?: number;
  userId?: string; // linked Firebase Auth uid (role: teacher)
}

export interface SessionRecord {
  id: string;
  title: string;
  studentIds: string[];
  studentNames: string[];
  tutorId: string;
  tutorName: string;
  subject: string;
  date: { seconds: number; nanoseconds: number };
  durationMins: number;
  mode: SessionMode;
  meetingLink?: string;
  attendance?: Record<string, Attendance>;
  status: 'scheduled' | 'completed' | 'cancelled';
  notes?: string;
}

export interface PaymentRecord {
  id: string;
  studentId: string;
  studentName: string;
  description: string;
  amount: number;
  dueDate: { seconds: number; nanoseconds: number };
  status: PaymentStatus;
  method?: string;
  paidAt?: { seconds: number; nanoseconds: number } | null;
  reference?: string;
}

export interface AuditEntry {
  id: string;
  actorId: string;
  actorEmail: string;
  actorName: string;
  action: string; // e.g. "lead.status_change"
  entity: string; // e.g. "leads"
  entityId?: string;
  summary?: string;
  at: { seconds: number; nanoseconds: number };
}

export interface NotificationTemplate {
  id: string;
  key: string; // e.g. "lead_auto_reply"
  channel: 'email' | 'sms';
  subject: string;
  body: string;
  active: boolean;
}

export interface SiteSettings {
  academyName: string;
  supportEmail: string;
  phone: string;
  mobile: string;
  whatsapp: string; // international format e.g. 447968046444
  address: string;
  announcement: {
    enabled: boolean;
    title: string;
    body: string;
  };
  socials: {
    facebook?: string;
    twitter?: string;
    instagram?: string;
    linkedin?: string;
  };
  seo: {
    titleSuffix: string;
    description: string;
  };
}

// ---------- Academic Management (v3.5) ----------

/** Key stages used across homework, quizzes and materials. */
export type KeyStage = 'KS1' | 'KS2' | 'KS3' | 'GCSE' | 'A Level';

export const KEY_STAGES: KeyStage[] = ['KS1', 'KS2', 'KS3', 'GCSE', 'A Level'];

export const KEY_STAGE_LABELS: Record<KeyStage, string> = {
  KS1: 'KS1 (Y1-2)',
  KS2: 'KS2 (Y3-6)',
  KS3: 'KS3 (Y7-9)',
  GCSE: 'GCSE (Y10-11)',
  'A Level': 'A Level (Y12-13)',
};

export type HomeworkStatus = 'pending' | 'submitted' | 'checked' | 'late';

/** Firestore: homework/{id} — created by admin/tutors. */
export interface Homework {
  id: string;
  title: string;
  description: string;
  subject: string;
  keyStage: KeyStage;
  /** Optional attachment (worksheet, slides…) — external URL. */
  attachmentUrl?: string;
  dueDate: { seconds: number; nanoseconds: number };
  /** 'all' = every active student; otherwise explicit student ids. */
  audience: 'all' | 'selected';
  studentIds?: string[];
  createdBy: string;
  createdByName: string;
  createdAt: { seconds: number; nanoseconds: number };
}

/** Firestore: homework_submissions/{id} — one per student per homework. */
export interface HomeworkSubmission {
  id: string;
  homeworkId: string;
  homeworkTitle?: string;
  studentId: string;
  studentName: string;
  notes?: string;
  fileUrl?: string;
  status: HomeworkStatus;
  submittedAt?: { seconds: number; nanoseconds: number } | null;
  marks?: number | null;
  maxMarks?: number;
  feedback?: string;
  checkedBy?: string;
  checkedByName?: string;
  checkedAt?: { seconds: number; nanoseconds: number } | null;
}

export type QuestionDifficulty = 'easy' | 'medium' | 'hard';

/** Firestore: question_bank/{id} — MCQ question bank item. */
export interface QuestionBankItem {
  id: string;
  subject: string;
  topic: string;
  difficulty: QuestionDifficulty;
  question: string;
  options: string[]; // exactly 4
  correctIndex: number; // 0-3
  explanation: string;
  keyStage?: KeyStage;
  createdBy?: string;
  createdByName?: string;
  createdAt?: { seconds: number; nanoseconds: number };
}

/** Firestore: quiz_attempts/{id} — one per completed quiz run. */
export interface QuizAttempt {
  id: string;
  studentId: string;
  studentName: string;
  subject: string;
  questionIds: string[];
  answers: number[]; // selected option index per question (-1 = skipped)
  score: number;
  total: number;
  durationSec: number;
  weakTopics: string[];
  startedAt: { seconds: number; nanoseconds: number };
  completedAt: { seconds: number; nanoseconds: number };
}

export type MaterialType = 'pdf' | 'video' | 'link';

/** Firestore: study_materials/{id} — PDFs, video embeds, links. */
export interface StudyMaterial {
  id: string;
  title: string;
  description?: string;
  subject: string;
  keyStage: KeyStage;
  type: MaterialType;
  url: string;
  uploadedBy: string;
  uploadedByName: string;
  createdAt: { seconds: number; nanoseconds: number };
}

/** Firestore: doubt_threads/{id} — student question / tutor answer. */
export interface DoubtThread {
  id: string;
  studentId: string;
  studentName: string;
  subject: string;
  question: string;
  answer?: string;
  answeredBy?: string;
  answeredByName?: string;
  answeredAt?: { seconds: number; nanoseconds: number } | null;
  createdAt: { seconds: number; nanoseconds: number };
}

// ---------- AMS integration (v3.5) ----------

export type AmsSyncStatus = 'live' | 'cached' | 'offline';

/** Normalised AMS student record (see src/services/amsApi.ts). */
export interface AmsStudent {
  id: string;
  name: string;
  email: string;
  phone: string;
  yearGroup: string;
  keyStage: string;
  status: string;
  guardianName: string;
  guardianPhone: string;
}

export interface AmsEnrollment {
  id: string;
  studentId: string;
  courseTitle: string;
  batch: string;
  subject: string;
  progressPct: number;
  startDate: string | null;
  endDate: string | null;
}

export interface AmsAttendanceSummary {
  studentId: string;
  present: number;
  absent: number;
  late: number;
  excused: number;
  totalSessions: number;
  ratePct: number;
}

export interface AmsInvoice {
  id: string;
  studentId: string;
  studentName: string;
  description: string;
  amount: number;
  currency: string;
  status: 'paid' | 'pending' | 'overdue' | string;
  dueDate: string | null;
  paidDate: string | null;
}

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  academyName: 'Slasa Academy',
  supportEmail: 'info@slasa.co.uk',
  phone: '0115 916 8231',
  mobile: '0796 804 6444',
  whatsapp: '447968046444',
  address: 'SLASA Ltd, 64-66 Northgate, New Basford, Nottingham NG7 7FY',
  announcement: {
    enabled: true,
    title: 'Academic Year 2026 — Enrollment Now Open!',
    body: "Secure your child's place for the upcoming term. Limited spaces available for KS1–GCSE and 11+ preparation.",
  },
  socials: {},
  seo: {
    titleSuffix: 'Slasa Academy | Premium Tuition Nottingham',
    description:
      'Ofsted-registered tuition in Nottingham for KS1–GCSE, 11+, SATs and Urdu. Book a free assessment today.',
  },
};
