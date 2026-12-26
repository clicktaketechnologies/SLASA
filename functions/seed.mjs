// ============================================================
// SLASA Academy — Turso schema + demo seed
// ============================================================
// ensureSchema(db) — creates tables/indexes if missing
// seedIfEmpty(db) — first boot only: panel users + demo content
// ============================================================
import crypto from 'node:crypto';

const nowIso = () => new Date().toISOString();
const ts = (d) => ({ __type: 'date', iso: (d instanceof Date ? d : new Date(d)).toISOString() });

export const OWNER_EMAIL = 'clicktaketechnologies@gmail.com';
export const OWNER_PASSWORD = 'SlasaAdmin#2026';
export const PANEL_PASSWORD = 'SlasaPanel#2026';

export async function ensureSchema(db) {
  const ddl = [
    `CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      display_name TEXT DEFAULT '',
      role TEXT NOT NULL DEFAULT 'student',
      phone TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      last_login_at TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      ip TEXT DEFAULT '',
      user_agent TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS login_events (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      email TEXT,
      role TEXT,
      success INTEGER NOT NULL,
      reason TEXT DEFAULT '',
      ip TEXT DEFAULT '',
      user_agent TEXT DEFAULT '',
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS records (
      collection TEXT NOT NULL,
      id TEXT NOT NULL,
      data TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (collection, id)
    )`,
    'CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)',
    'CREATE INDEX IF NOT EXISTS idx_login_events_time ON login_events(created_at DESC)',
  ];
  for (const sql of ddl) await db.execute(sql);
}

// ---------------- seed helpers ----------------
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

async function put(db, collection, id, data) {
  const now = nowIso();
  await db.execute({
    sql: `INSERT INTO records (collection, id, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(collection, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
    args: [collection, id, JSON.stringify(data), now, now],
  });
}

export async function seedIfEmpty(db) {
  const r = await db.execute('SELECT COUNT(*) AS n FROM users');
  const rec = await db.execute('SELECT COUNT(*) AS n FROM records');
  if (r.rows[0].n > 0 || rec.rows[0].n > 0) return false; // already seeded / has data

  console.log('[seed] empty database detected — seeding panel users + demo data…');
  const day = 86400000;
  const now = Date.now();

  // ---------- panel logins (all roles, stored in DB) ----------
  const users = [
    { id: crypto.randomUUID(), email: OWNER_EMAIL, name: 'Slasa Owner', role: 'super_admin', password: OWNER_PASSWORD },
    { id: crypto.randomUUID(), email: 'admin@slasa.co.uk', name: 'Slasa Admin', role: 'admin', password: PANEL_PASSWORD },
    { id: crypto.randomUUID(), email: 'staff@slasa.co.uk', name: 'Ayesha Rahman', role: 'staff', password: PANEL_PASSWORD },
    { id: crypto.randomUUID(), email: 'teacher@slasa.co.uk', name: 'Dr. Jane Smith', role: 'teacher', password: PANEL_PASSWORD },
    { id: crypto.randomUUID(), email: 'student@slasa.co.uk', name: 'Alex Johnson', role: 'student', password: PANEL_PASSWORD },
    { id: crypto.randomUUID(), email: 'parent@slasa.co.uk', name: 'Robert Johnson', role: 'parent', password: PANEL_PASSWORD },
  ];
  const uids = {};
  for (const u of users) {
    uids[u.role] = u.id;
    await db.execute({
      sql: 'INSERT INTO users (id, email, password_hash, display_name, role, phone, status, created_at, updated_at, last_login_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      args: [u.id, u.email, hashPassword(u.password), u.name, u.role, '', 'active', nowIso(), nowIso(), null],
    });
    await db.execute({
      sql: 'INSERT INTO login_events (id, user_id, email, role, success, reason, ip, user_agent, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      args: [crypto.randomUUID(), u.id, u.email, u.role, 1, 'seed', 'seed', 'seed', ts(new Date(now - 7 * day)).iso],
    });
  }

  // ---------- courses ----------
  const courses = [
    { slug: 'ks1', title: 'KS1 Tuition', category: 'KS1', description: 'Foundation building for Year 1 and 2 students in English and Maths.', hourlyFee: 15, monthlyFee: 120 },
    { slug: 'ks2', title: 'KS2 Tuition', category: 'KS2', description: 'Preparing students for SATs and secondary school transition.', hourlyFee: 15, monthlyFee: 120 },
    { slug: 'ks3', title: 'KS3 Tuition', category: 'KS3', description: 'Bridging the gap between primary and GCSE levels.', hourlyFee: 15, monthlyFee: 120 },
    { slug: 'gcse', title: 'GCSE Coaching', category: 'GCSE', description: 'Intensive preparation for GCSE exams across all major boards.', hourlyFee: 15, monthlyFee: 120 },
    { slug: 'alevel', title: 'A Level Tuition', category: 'A Level', description: 'One-to-one A Level tuition with subject specialists.', hourlyFee: 45, monthlyFee: 200 },
    { slug: '11plus', title: '11+ Preparation', category: '11+', description: 'Specialized training for grammar school entrance exams.', hourlyFee: 20, monthlyFee: 160 },
    { slug: 'sats', title: 'SATs Tuition', category: 'SATs', description: 'Specialized preparation for Year 2 and Year 6 SATs exams.', hourlyFee: 15, monthlyFee: 120 },
    { slug: 'urdu', title: 'Urdu Language', category: 'Urdu', description: 'Learn to read, write, and speak Urdu fluently.', hourlyFee: 12, monthlyFee: 48 },
  ];
  for (const [i, c] of courses.entries()) {
    await put(db, 'courses', c.slug, {
      ...c,
      duration: 'Ongoing',
      timings: 'Mon-Fri: 4pm - 7pm',
      modes: ['centre', 'online'],
      sortOrder: i * 10,
      active: true,
      syllabus: ['Topic one', 'Topic two', 'Topic three'],
      fullDescription: `${c.description} Taught by qualified, DBS-checked teachers in small groups at our Basford centre or online.`,
      createdAt: ts(new Date(now - 90 * day)),
    });
  }

  // ---------- leads ----------
  const leads = [
    { name: 'Sophia Turner', email: 'sophia.turner@example.com', phone: '07700900111', status: 'new', source: 'Contact Form — Free Assessment', childYear: 'KS2 (Y3-6)', courseInterest: 'Maths' },
    { name: 'Daniel Okafor', email: 'd.okafor@example.com', phone: '07700900222', status: 'new', source: 'Student Registration', childYear: 'GCSE (Y10-11)', courseInterest: 'Science' },
    { name: 'Priya Sharma', email: 'priya.sharma@example.com', phone: '07700900333', status: 'contacted', source: 'Contact Form — Course Information', childYear: 'KS3 (Y7-9)', courseInterest: 'Maths' },
    { name: 'James Wilson', email: 'j.wilson@example.com', phone: '07700900444', status: 'booked', source: 'Contact Form — Free Assessment', childYear: '11+ Prep', courseInterest: '11+' },
    { name: 'Fatima Ali', email: 'fatima.ali@example.com', phone: '07700900555', status: 'enrolled', source: 'Free Assessment', childYear: 'KS2 (Y3-6)', courseInterest: 'English' },
    { name: 'Mark Hughes', email: 'mark.hughes@example.com', phone: '07700900666', status: 'contacted', source: 'Teacher Job Application', courseInterest: 'Science' },
  ];
  for (const [i, l] of leads.entries()) {
    await put(db, 'leads', `lead-${i + 1}`, {
      ...l,
      type: l.source.includes('Teacher') ? 'teacher' : 'contact',
      notes: i === 3 ? [{ id: 'n1', author: 'Ayesha Rahman', text: 'Parent prefers Saturday morning — booked for 10am.', at: now - day }] : [],
      createdAt: ts(new Date(now - (leads.length - i) * day * 2)),
      updatedAt: ts(new Date(now - day)),
    });
  }

  // ---------- assessments ----------
  const assessments = [
    { parentName: 'Helen Marsh', email: 'helen.marsh@example.com', phone: '07700900777', childName: 'Ella Marsh', childYearGroup: 'KS2 (Y3-6)', subjects: ['Maths', 'English'], mode: 'either', preferredTime: 'Saturday morning', status: 'requested' },
    { parentName: 'James Wilson', email: 'j.wilson@example.com', phone: '07700900444', childName: 'Ben Wilson', childYearGroup: '11+ Prep', subjects: ['11+ Verbal', '11+ Non-Verbal'], mode: 'centre', preferredTime: 'Weekday evenings (6-8pm)', status: 'scheduled', scheduledFor: ts(new Date(now + 2 * day + 5 * 3600 * 1000)) },
    { parentName: 'Ayesha Khan', email: 'a.khan@example.com', phone: '07700900888', childName: 'Hassan Khan', childYearGroup: 'GCSE (Y10-11)', subjects: ['Science'], mode: 'online', preferredTime: 'Flexible', status: 'completed' },
    { parentName: 'Laura Bennett', email: 'l.bennett@example.com', phone: '07700900999', childName: 'Freya Bennett', childYearGroup: 'KS1 (Y1-2)', subjects: ['Maths'], mode: 'centre', preferredTime: 'Weekday afternoons (4-6pm)', status: 'converted' },
  ];
  for (const [i, a] of assessments.entries()) {
    await put(db, 'assessments', `asmt-${i + 1}`, { ...a, message: '', createdAt: ts(new Date(now - (i + 1) * day * 3)) });
  }

  // ---------- students ----------
  const students = [
    { name: 'Ella Marsh', yearGroup: 'KS2 (Y3-6)', parentName: 'Helen Marsh', parentEmail: 'helen.marsh@example.com', parentPhone: '07700900777', subjects: ['Maths', 'English'], status: 'active' },
    { name: 'Hassan Khan', yearGroup: 'GCSE (Y10-11)', parentName: 'Ayesha Khan', parentEmail: 'a.khan@example.com', parentPhone: '07700900888', subjects: ['Science'], status: 'active' },
    { name: 'Freya Bennett', yearGroup: 'KS1 (Y1-2)', parentName: 'Laura Bennett', parentEmail: 'l.bennett@example.com', parentPhone: '07700900999', subjects: ['Maths'], status: 'active' },
    { name: 'Adam Saeed', yearGroup: 'GCSE (Y10-11)', parentName: 'Nadia Saeed', parentEmail: 'nadia.saeed@example.com', parentPhone: '07700901111', subjects: ['Maths'], status: 'active' },
    { name: 'Sara Khaliq', yearGroup: '11+ Prep', parentName: 'Imran Khaliq', parentEmail: 'i.khaliq@example.com', parentPhone: '07700901222', subjects: ['11+ Verbal', '11+ Non-Verbal', 'Maths'], status: 'active' },
    { name: 'Zain Mahmood', yearGroup: 'KS2 (Y3-6)', parentName: 'Rukhsana Mahmood', parentEmail: 'r.mahmood@example.com', parentPhone: '07700901333', subjects: ['English'], status: 'paused' },
    { name: 'Dylan Rowe', yearGroup: 'KS3 (Y7-9)', parentName: 'Gary Rowe', parentEmail: 'g.rowe@example.com', parentPhone: '07700901444', subjects: ['Maths', 'Science'], status: 'waitlist' },
    { name: 'Omar Farooq', yearGroup: 'GCSE (Y10-11)', parentName: 'Sadia Farooq', parentEmail: 's.farooq@example.com', parentPhone: '07700901555', subjects: ['English', 'Science'], status: 'alumni' },
  ];
  const studentIds = {};
  for (const [i, s] of students.entries()) {
    const id = `stu-${i + 1}`;
    studentIds[s.name] = id;
    await put(db, 'students', id, {
      ...s,
      notes: [{ id: 'n1', author: 'Slasa Admin', text: 'Enjoys problem-solving; needs confidence with fractions.', at: now - day * 5 }],
      createdAt: ts(new Date(now - (i + 2) * day * 7)),
    });
  }

  // ---------- staff ----------
  const staff = [
    { name: 'Dr. Sarah Ahmed', role: 'Head of Academy', bio: 'PhD in Education, 15+ years teaching across Nottingham schools. Leads our curriculum and teacher training.', subjects: ['Maths', 'Science'], availability: 'Mon–Thu 4–8pm', order: 0 },
    { name: 'Mr. David Wilson', role: 'Lead Maths Tutor', bio: 'MMath, ex-head of department. Specialist in GCSE and A-level Maths with a 95% pass-rate track record.', subjects: ['Maths'], availability: 'Tue–Sat', order: 10 },
    { name: 'Ms. Fatima Khan', role: 'Urdu Language Head', bio: 'Native Urdu speaker and qualified language teacher. Runs our Urdu programme for all ages.', subjects: ['Urdu'], availability: 'Weekends & evenings', order: 20 },
    { name: 'Mr. James Osei', role: '11+ & SATs Specialist', bio: 'Primary specialist with a decade of 11+ and SATs preparation experience across grammar school catchments.', subjects: ['11+ Verbal', '11+ Non-Verbal', 'SATs'], availability: 'Mon–Fri 4–7pm', order: 30 },
    { name: 'Mrs. Emma Clarke', role: 'English Tutor', bio: 'MA English Literature. Focuses on comprehension, writing and GCSE English language and literature.', subjects: ['English'], availability: 'Wed–Sat', order: 40 },
  ];
  for (const [i, s] of staff.entries()) {
    await put(db, 'staff', `staff-${i + 1}`, { ...s, image: '', dbVerified: true, active: true, createdAt: ts(new Date(now - 120 * day)) });
  }

  // ---------- sessions ----------
  const teacherUid = uids.teacher;
  const at = (days, hour = 16, minute = 30) => {
    const d = new Date(now + days * day);
    d.setHours(hour, minute, 0, 0);
    return ts(d);
  };
  const sessions = [
    { title: 'KS2 Maths — Marsh & Bennett', students: ['Ella Marsh', 'Freya Bennett'], subject: 'Maths', days: 1, mode: 'centre', duration: 60 },
    { title: 'GCSE Science — Hassan Khan', students: ['Hassan Khan'], subject: 'Science', days: 2, mode: 'online', duration: 90 },
    { title: '11+ Group — Sara Khaliq', students: ['Sara Khaliq'], subject: '11+ Verbal', days: 3, mode: 'centre', duration: 60 },
    { title: 'KS2 English — Zain Mahmood', students: ['Zain Mahmood'], subject: 'English', days: 5, mode: 'online', duration: 60 },
    { title: 'GCSE Maths — Adam Saeed', students: ['Adam Saeed'], subject: 'Maths', days: -2, mode: 'centre', duration: 60, completed: true },
    { title: 'SATs Booster Group', students: ['Ella Marsh', 'Freya Bennett'], subject: 'SATs', days: -5, mode: 'centre', duration: 60, completed: true },
  ];
  for (const [i, s] of sessions.entries()) {
    await put(db, 'sessions', `ses-${i + 1}`, {
      title: s.title,
      studentIds: s.students.map((n) => studentIds[n] ?? ''),
      studentNames: s.students,
      tutorId: teacherUid,
      tutorName: 'Dr. Jane Smith',
      subject: s.subject,
      date: at(s.days, 16, 30),
      durationMins: s.duration,
      mode: s.mode,
      meetingLink: s.mode === 'online' ? 'https://meet.google.com/demo-slasa' : '',
      status: s.completed ? 'completed' : 'scheduled',
      attendance: s.completed ? Object.fromEntries(s.students.map((n) => [studentIds[n], 'present'])) : {},
      createdAt: ts(new Date(now - 30 * day)),
    });
  }

  // ---------- payments ----------
  const payments = [
    { student: 'Ella Marsh', description: 'January — KS2 Maths & English (2 hrs/wk)', amount: 155, status: 'paid', due: -20, paid: -18, method: 'bank_transfer' },
    { student: 'Hassan Khan', description: 'January — GCSE Science (2 hrs/wk)', amount: 200, status: 'paid', due: -15, paid: -14, method: 'card' },
    { student: 'Freya Bennett', description: 'January — KS1 Maths (1 hr/wk)', amount: 85, status: 'pending', due: 3, paid: null, method: 'childcare_voucher' },
    { student: 'Adam Saeed', description: 'January — GCSE Maths (1 hr/wk)', amount: 100, status: 'pending', due: 7, paid: null, method: 'bank_transfer' },
    { student: 'Sara Khaliq', description: '11+ Intensive — February', amount: 160, status: 'overdue', due: -8, paid: null, method: 'card' },
    { student: 'Zain Mahmood', description: 'December — KS2 English', amount: 85, status: 'paid', due: -40, paid: -38, method: 'cash' },
  ];
  for (const [i, p] of payments.entries()) {
    await put(db, 'payments', `pay-${i + 1}`, {
      studentId: studentIds[p.student] ?? '',
      studentName: p.student,
      description: p.description,
      amount: p.amount,
      dueDate: ts(new Date(now + p.due * day)),
      status: p.status,
      method: p.method,
      reference: `INV-2026-${String(i + 1).padStart(3, '0')}`,
      paidAt: p.paid != null ? ts(new Date(now + p.paid * day)) : null,
      createdAt: ts(new Date(now - 25 * day)),
    });
  }

  // ---------- testimonials ----------
  const testimonials = [
    { name: 'Sarah Johnson', role: 'Parent', content: 'The tutors here are exceptional. My son\u2019s confidence in Maths has skyrocketed since he started his KS2 sessions.', rating: 5, order: 0 },
    { name: 'Ahmed Khan', role: 'GCSE Student', content: 'I was struggling with Science, but the GCSE coaching here helped me achieve an A*. Highly recommended!', rating: 5, order: 10 },
    { name: 'Emma Thompson', role: 'Parent', content: 'The 11+ preparation is very structured. The mock exams really helped my daughter get used to the pressure.', rating: 5, order: 20 },
    { name: 'Nadia Saeed', role: 'Parent', content: 'Adam went from a Grade 4 to a Grade 8 in GCSE Maths in six months. The weekly reports kept us involved the whole way.', rating: 5, order: 30 },
  ];
  for (const [i, t] of testimonials.entries()) {
    await put(db, 'testimonials', `t-${i + 1}`, { ...t, approved: true, createdAt: ts(new Date(now - 60 * day)) });
  }

  // ---------- FAQs ----------
  const faqs = [
    { question: 'What age groups do you provide tuition for?', answer: 'We provide comprehensive tuition for students from Key Stage 1 (Year 1) all the way up to GCSE (Year 11), including specialized preparation for 11+ entrance exams and Urdu language for all ages.', order: 0 },
    { question: 'How large are your class sizes?', answer: 'We believe in personalized attention. Our classes are kept small, typically between 4 to 8 students, ensuring every child gets the support they need while benefiting from group interaction.', order: 10 },
    { question: 'Are all your tutors DBS checked?', answer: 'Yes. Every tutor is DBS-checked, reference-checked and qualified in the subjects they teach. Our centre is Ofsted registered (URN 2864735).', order: 20 },
    { question: 'Do you offer a free assessment?', answer: 'Yes — every child starts with a free, no-obligation assessment with a qualified teacher. You receive written feedback and a recommended plan the same day. Book it on our Free Assessment page.', order: 30 },
    { question: 'Can my child attend sessions online?', answer: 'Absolutely. All programmes are available at our Basford centre or live online. Online sessions use secure video links with the same tutors and materials.', order: 40 },
  ];
  for (const [i, f] of faqs.entries()) {
    await put(db, 'faqs', `faq-${i + 1}`, { ...f, active: true, createdAt: ts(new Date(now - 100 * day)) });
  }

  // ---------- settings + pages + templates + news + feedbacks ----------
  await put(db, 'settings', 'site_settings', {
    academyName: 'Slasa Academy',
    supportEmail: 'info@slasa.co.uk',
    phone: '0115 916 8231',
    whatsapp: '447968046444',
    address: '64a-66b Northgate New, Basford, Nottingham NG7 7FY',
    announcement: {
      enabled: true,
      title: 'Academic Year 2026 — Enrollment Now Open!',
      body: 'Secure your child\u2019s place for the upcoming term. Limited spaces available for KS1–GCSE and 11+ preparation.',
    },
    socials: {},
    seo: {
      titleSuffix: 'Slasa Academy | Premium Tuition Nottingham',
      description: 'Ofsted-registered tuition in Nottingham for KS1–GCSE, 11+, SATs and Urdu. Book a free assessment today.',
    },
    updatedAt: ts(new Date(now - 3 * day)),
  });

  await put(db, 'pages', 'term-dates-2026', {
    slug: 'term-dates-2026',
    title: 'Term Dates 2026',
    content:
      '# Term Dates — Academic Year 2026\n\n## Spring Term\n- **Starts:** Monday 5 January 2026\n- **Half term:** 16–20 February 2026\n- **Ends:** Friday 27 March 2026\n\n## Summer Term\n- **Starts:** Monday 13 April 2026\n- **Half term:** 25–29 May 2026\n- **Ends:** Friday 17 July 2026\n\nBookings for new students open two weeks before each term. Existing families keep their slots automatically.',
    seo: { title: 'Term Dates 2026 | Slasa Academy', description: 'Slasa Academy term dates for the 2026 academic year in Nottingham.', keywords: 'term dates, nottingham tuition' },
    lastUpdated: ts(new Date(now - 10 * day)),
  });

  const templates = [
    { key: 'lead_auto_reply', channel: 'email', subject: 'Thank you for contacting Slasa Academy', body: 'Dear {{name}},\n\nThank you for your enquiry. Our team will call you within one working day.\n\nWarm regards,\nSlasa Academy', active: true },
    { key: 'assessment_reminder', channel: 'sms', subject: 'Assessment reminder', body: 'Reminder: {{childName}} has a free assessment at Slasa Academy on {{date}}.', active: true },
    { key: 'fee_reminder', channel: 'email', subject: 'Fees due — Slasa Academy', body: 'Dear {{parentName}},\n\nYour fee of {{amount}} for {{studentName}} is due on {{dueDate}}.', active: true },
  ];
  for (const t of templates) await put(db, 'notification_templates', t.key, { ...t, createdAt: ts(new Date(now - 45 * day)) });

  await put(db, 'news', 'news-1', {
    date: '2026-01-05',
    title: 'Spring Term Enrollment Now Open',
    category: 'Academic',
    author: 'Slasa Academy',
    content: 'Places are filling fast for our spring term programmes, including our new Saturday 11+ intensive group. Book a free assessment to reserve your slot.',
    image: 'https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&q=80&w=800',
  });
  await put(db, 'news', 'news-2', {
    date: '2025-12-12',
    title: 'GCSE Results: Our Best Year Yet',
    category: 'Results',
    author: 'Dr. Sarah Ahmed',
    content: '90% of our GCSE students achieved their target grade or above this summer, with 14 students achieving Grade 8-9 in Maths. Congratulations to all our hardworking students!',
    image: 'https://images.unsplash.com/photo-1434030216411-0b793f4b4173?auto=format&fit=crop&q=80&w=800',
  });

  await put(db, 'feedbacks', 'fb-1', {
    parentName: 'Reena Chauhan',
    studentName: 'Arjun Chauhan',
    contactNo: '07700901666',
    email: 'r.chauhan@example.com',
    comments: 'The free assessment was so thorough and the feedback report arrived the same evening. We knew exactly what Arjun needed. Six weeks in and his teacher has already noticed.',
    approved: true,
    createdAt: ts(new Date(now - 9 * day)),
  });
  await put(db, 'feedbacks', 'fb-2', {
    parentName: 'Tom Whitfield',
    studentName: 'Grace Whitfield',
    contactNo: '07700901777',
    email: 't.whitfield@example.com',
    comments: 'Friendly tutors, small groups and proper progress updates every week. Worth every penny.',
    approved: false,
    createdAt: ts(new Date(now - 2 * day)),
  });

  // ---------- version-control registry ----------
  const CONTENT_COLLECTIONS = ['settings', 'courses', 'pages', 'staff', 'testimonials', 'faqs', 'news', 'notification_templates'];
  const COUNT_ONLY = ['leads', 'assessments', 'students', 'sessions', 'payments', 'feedbacks', 'users', 'newsletter_subscribers'];

  async function captureSeedSnapshot(id, trigger, version, schemaVersion, daysAgo, transform) {
    const data = {};
    const stats = {};
    for (const name of CONTENT_COLLECTIONS) {
      const rows = await db.execute({ sql: 'SELECT id, data FROM records WHERE collection = ?', args: [name] });
      const docs = rows.rows.map((row) => ({ id: row.id, ...JSON.parse(row.data) }));
      stats[name] = docs.length;
      data[name] = docs;
    }
    for (const name of COUNT_ONLY) {
      if (name === 'users') {
        const r = await db.execute('SELECT COUNT(*) AS n FROM users');
        stats[name] = r.rows[0].n;
      } else {
        const r = await db.execute({ sql: 'SELECT COUNT(*) AS n FROM records WHERE collection = ?', args: [name] });
        stats[name] = r.rows[0].n;
      }
    }
    if (transform) transform(data);
    const size = Buffer.byteLength(JSON.stringify(data));
    await put(db, 'system_snapshots', id, {
      version,
      schema_version: schemaVersion,
      trigger,
      created_by: { uid: uids.super_admin, name: 'Slasa Admin' },
      created_at: ts(new Date(now - daysAgo * day)),
      size_bytes: size,
      chunk_count: 1,
      collection_stats: stats,
      checksum: 'seed0000',
      data,
    });
    return { id, size };
  }

  const snapV200 = await captureSeedSnapshot('snap-v200-seed', 'pre_release', 'v2.0.0', 2, 14, (data) => {
    const settings = data.settings?.find((d) => d.id === 'site_settings');
    if (settings) {
      settings.announcement = {
        enabled: true,
        title: 'Academic Year 2025 — Enrollment Now Open!',
        body: 'Limited spaces available for KS1–GCSE and 11+ preparation for the 2025 academic year.',
      };
    }
  });
  const snapV210 = await captureSeedSnapshot('snap-v210-seed', 'pre_release', 'v2.1.0', 3, 1, null);
  const snapV220 = await captureSeedSnapshot('snap-v220-seed', 'pre_release', 'v2.2.0', 3, 0, null);

  const actor = { uid: uids.super_admin, name: 'Slasa Admin' };
  const releases = [
    {
      id: 'rel-v1-0-0',
      version: 'v1.0.0', schema_version: 1, release_title: 'Initial Public Launch', release_type: 'major',
      new_features: [
        'Public marketing site: courses, pricing, about, gallery and staff pages',
        'Contact and registration forms writing to the database',
        'Authentication portal (student / parent / teacher / admin)',
      ],
      bug_fixes: ['Fixed footer certification link pointing to a non-existent route'],
      breaking_changes: [],
      feature_flags: { adminPanel: false, assessments: false, payments: false, versionControl: false },
      snapshot_ref: null, snapshot_size: null,
      git_tag: 'v1.0.0', is_active: false, status: 'archived',
      deployed_by: { uid: 'legacy', name: 'clicktaketechnologies' },
      deployed_at: ts(new Date(now - 130 * day)),
    },
    {
      id: 'rel-v2-0-0',
      version: 'v2.0.0', schema_version: 2, release_title: 'Admin Panel & Security Hardening', release_type: 'major',
      new_features: [
        'Full admin panel: leads pipeline, assessments, students, tutors, schedule, payments, CMS, users & roles, settings',
        'Free assessment booking funnel (/book-assessment)',
        'Dynamic CMS pages rendered at /p/:slug',
        'Live site settings driving contact details, announcement and SEO defaults',
        'Per-route SEO metadata, sitemap and robots.txt',
      ],
      bug_fixes: [
        'Closed privilege-escalation hole: public sign-up can no longer grant admin roles',
        'Removed the public demo-account seeder and "Quick Verify" backdoor on the login page',
        'Fixed news collection permissions that forced fabricated fallback articles',
        'Stopped PII (e-mails, auth provider data) leaking to the browser console',
      ],
      breaking_changes: [],
      feature_flags: { adminPanel: true, assessments: true, payments: true, versionControl: false },
      snapshot_ref: snapV200.id, snapshot_size: snapV200.size,
      git_tag: 'v2.0.0+build.2026-12-17', is_active: false, status: 'archived',
      deployed_by: actor,
      deployed_at: ts(new Date(now - 14 * day)),
    },
    {
      id: 'rel-v2-1-0',
      version: 'v2.1.0', schema_version: 3, release_title: 'Version Control & Release Management', release_type: 'minor',
      new_features: [
        'Versions & Releases page with release timeline, changelog accordion and compare/diff view',
        'Automated pre-release, pre-migration and manual data snapshots with JSON download',
        'Read-only time-travel preview of any previous version with a persistent banner',
        'Safe rollback with automatic safety backup of the current state',
        'Atomic expand-and-contract schema migrations (MigrationManager)',
        "Smart client sync: What's New dialog + cache refresh on new deployments",
      ],
      bug_fixes: [
        'Old records without newer optional fields now render with safe defaults instead of blank UI',
        'Snapshot and registry data stored outside ephemeral build output — redeployments can no longer wipe it',
      ],
      breaking_changes: [],
      feature_flags: { adminPanel: true, assessments: true, payments: true, versionControl: true },
      snapshot_ref: snapV210.id, snapshot_size: snapV210.size,
      git_tag: 'v2.1.0+build.2026-12-18', is_active: false, status: 'archived',
      deployed_by: actor,
      deployed_at: ts(new Date(now - day)),
    },
    {
      id: 'rel-v2-2-0',
      version: 'v2.2.0', schema_version: 3, release_title: 'New Website Content, Branding & Pricing', release_type: 'minor',
      new_features: [
        'Rebranded as an English, Maths and Science Tuition Centre — KS1 to A Level',
        'New A Level one-to-one tuition programme from £50/week',
        'New SLASA Programme section with real student success photos in English, Maths and Science',
        'Bigger logo with "Est. 2007" across the navbar, footer and About page',
        'Free assessment call-to-action now on every page (top bar, navbar, hero and footer)',
        'Simple weekly pricing: group lessons from £30/week, one-to-one from £40/week',
      ],
      bug_fixes: [
        'Corrected the postcode to NG7 7FY across the whole site',
        'Removed the "40k+ students taught" claim',
        'Pricing terms clarified: free initial assessment, one month notice to cancel, £25 registration fee',
        'Admin flash notifications no longer vanish instantly when two actions complete close together (publish + snapshot)',
      ],
      breaking_changes: [],
      feature_flags: { adminPanel: true, assessments: true, payments: true, versionControl: true },
      snapshot_ref: snapV220.id, snapshot_size: snapV220.size,
      git_tag: 'v2.2.0+build.2026-12-25', is_active: true, status: 'deployed',
      deployed_by: actor,
      deployed_at: ts(new Date(now)),
    },
  ];
  for (const r of releases) {
    const { id, ...rest } = r;
    await put(db, 'system_releases', id, rest);
  }

  await put(db, 'system_config', 'app_state', {
    app_version: 'v2.2.0',
    schema_version: 3,
    latest_release_id: 'rel-v2-2-0',
    last_snapshot_id: snapV220.id,
    migration_status: 'idle',
    migration_error: null,
    lock_owner: null,
    lock_expires_at: null,
    updated_at: ts(new Date()),
  });

  const migrationLog = [
    {
      id: 'mig-migrateV1ToV2-seed',
      migration_id: 'migrateV1ToV2', from_schema: 1, to_schema: 2, status: 'completed',
      started_at: ts(new Date(now - 14 * day)), finished_at: ts(new Date(now - 14 * day + 4000)),
      duration_ms: 4000, actor, docs_touched: 38,
      notes: 'Admin panel baseline defaults (visibility flags, sort orders, empty note arrays).',
      error: null,
    },
    {
      id: 'mig-migrateV2ToV3-seed',
      migration_id: 'migrateV2ToV3', from_schema: 2, to_schema: 3, status: 'completed',
      started_at: ts(new Date(now - 2000)), finished_at: ts(new Date(now - 1900)),
      duration_ms: 100, actor, docs_touched: 2,
      notes: 'Version control registry bootstrap (app_state + release auto-registration).',
      error: null,
    },
  ];
  for (const m of migrationLog) {
    const { id, ...rest } = m;
    await put(db, 'system_migrations', id, rest);
  }

  console.log('[seed] done — panel logins + demo content + version registry seeded.');
  return true;
}
