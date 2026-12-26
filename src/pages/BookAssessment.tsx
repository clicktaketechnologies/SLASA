import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  CheckCircle,
  Loader2,
  AlertCircle,
  ClipboardList,
  PencilRuler,
  TrendingUp,
  Phone,
  ShieldCheck,
  Award,
  MapPin,
  Video,
  Clock,
  Sparkles,
} from 'lucide-react';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { isEmail, isPhone } from '../lib/format';
import { useSiteSettings } from '../hooks/useSiteSettings';
import { usePageMeta } from '../hooks/usePageMeta';

const YEAR_GROUPS = [
  'KS1 (Year 1-2)',
  'KS2 (Year 3-6)',
  'KS3 (Year 7-9)',
  'GCSE (Year 10-11)',
  '11+ Preparation',
  'SATs (Year 2 / 6)',
  'Adult / Other',
];

const SUBJECTS = ['Maths', 'English', 'Science', '11+ Verbal', '11+ Non-Verbal', 'SATs', 'Urdu'];

const PREFERRED_TIMES = [
  'Weekday afternoons (4-6pm)',
  'Weekday evenings (6-8pm)',
  'Saturday morning',
  'Saturday afternoon',
  'Sunday',
  'Flexible',
];

const BookAssessment: React.FC = () => {
  usePageMeta({
    title: 'Book a Free Assessment — Slasa Academy Nottingham',
    description:
      'Book a free, no-obligation assessment at Slasa Academy Nottingham. We identify your child\'s strengths and gaps in Maths, English, Science and 11+ — in centre or online.',
  });
  const settings = useSiteSettings();
  const [form, setForm] = useState({
    parentName: '',
    email: '',
    phone: '',
    childName: '',
    childYearGroup: YEAR_GROUPS[1],
    subjects: ['Maths'] as string[],
    mode: 'either' as 'centre' | 'online' | 'either',
    preferredTime: PREFERRED_TIMES[0],
    message: '',
    consent: false,
    company: '', // honeypot — bots fill this, humans never see it
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleSubject = (s: string) =>
    setForm((f) => ({
      ...f,
      subjects: f.subjects.includes(s) ? f.subjects.filter((x) => x !== s) : [...f.subjects, s],
    }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // Honeypot: silently drop bot submissions
    if (form.company.trim() !== '') {
      setSubmitted(true);
      return;
    }
    if (!isEmail(form.email)) {
      setError('Please enter a valid e-mail address.');
      return;
    }
    if (!isPhone(form.phone)) {
      setError('Please enter a valid UK phone number (e.g. 07xxx xxxxxx).');
      return;
    }
    if (form.subjects.length === 0) {
      setError('Please pick at least one subject.');
      return;
    }
    if (!form.consent) {
      setError('Please agree to be contacted about the assessment.');
      return;
    }

    setSubmitting(true);
    try {
      await addDoc(collection(db, 'assessments'), {
        parentName: form.parentName.trim(),
        email: form.email.trim().toLowerCase(),
        phone: form.phone.trim(),
        childName: form.childName.trim(),
        childYearGroup: form.childYearGroup,
        subjects: form.subjects,
        mode: form.mode,
        preferredTime: form.preferredTime,
        message: form.message.trim().slice(0, 2000),
        status: 'requested',
        createdAt: serverTimestamp(),
      });
      setSubmitted(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError('Could not submit right now — please call us on ' + settings.phone + ' and we will book you in.');
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="pt-32 pb-24 px-4">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="max-w-2xl mx-auto bg-white rounded-[3rem] shadow-xl border border-neutral-100 p-10 md:p-14 text-center"
        >
          <div className="bg-green-50 w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-8">
            <CheckCircle className="text-green-500" size={40} />
          </div>
          <h1 className="text-3xl md:text-4xl font-black text-neutral-900 tracking-tight mb-4">
            Assessment Requested
          </h1>
          <p className="text-neutral-500 text-lg leading-relaxed mb-4">
            Thank you, {form.parentName.split(' ')[0] || 'there'}! We have your booking request for{' '}
            <strong className="text-neutral-800">{form.childName || 'your child'}</strong>.
          </p>
          <p className="text-neutral-500 leading-relaxed mb-10">
            Our team will call you within one working day to confirm a time. The assessment takes about 40 minutes and
            there is nothing to pay and nothing to prepare.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link to="/courses" className="btn-secondary">Explore Our Courses</Link>
            <a href={`tel:${settings.phone.replace(/\s/g, '')}`} className="btn-outline">
              Questions? Call {settings.phone}
            </a>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="pt-24 pb-20">
      {/* Hero */}
      <section className="bg-gradient-to-br from-primary via-brand-orange to-secondary text-white py-20 mb-12 relative overflow-hidden">
        <div className="absolute -top-24 -left-24 w-96 h-96 bg-brand-red rounded-full blur-[120px] opacity-20" aria-hidden />
        <div className="absolute bottom-0 right-0 w-[500px] h-[500px] bg-brand-yellow rounded-full blur-[150px] opacity-20" aria-hidden />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center relative z-10">
          <motion.h1
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-4xl md:text-6xl font-bold mb-6 tracking-tight"
          >
            Book Your <span className="text-brand-yellow">Free Assessment</span>
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="text-white/85 text-lg md:text-xl max-w-2xl mx-auto leading-relaxed"
          >
            No obligation, no payment, no preparation. A qualified teacher identifies exactly where your child is — and
            where they could be.
          </motion.p>
          <div className="flex flex-wrap items-center justify-center gap-6 mt-8 text-sm font-bold">
            <span className="flex items-center gap-2"><ShieldCheck size={16} className="text-brand-yellow" /> Ofsted Registered</span>
            <span className="flex items-center gap-2"><Clock size={16} className="text-brand-yellow" /> Takes ~40 minutes</span>
            <span className="flex items-center gap-2"><Sparkles size={16} className="text-brand-yellow" /> Feedback the same day</span>
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* What happens */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-14">
          {[
            {
              icon: ClipboardList,
              step: 'Step 1',
              title: 'Tell us about your child',
              text: 'Fill in the short form below — year group, subjects and when suits you. Takes two minutes.',
            },
            {
              icon: PencilRuler,
              step: 'Step 2',
              title: 'The assessment session',
              text: 'A qualified teacher works through Maths and English tasks matched to your child\'s year group. Nothing scary, nothing to revise.',
            },
            {
              icon: TrendingUp,
              step: 'Step 3',
              title: 'Your feedback & plan',
              text: 'The same day you receive a written summary of strengths, gaps and a recommended weekly plan. Enrolling is entirely up to you.',
            },
          ].map((s, i) => (
            <motion.div
              key={s.title}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.1 }}
              className="bg-white rounded-[2.5rem] border border-neutral-100 shadow-sm p-8"
            >
              <div className="bg-primary/10 text-primary w-14 h-14 rounded-2xl flex items-center justify-center mb-6">
                <s.icon size={26} />
              </div>
              <p className="text-[10px] font-black uppercase tracking-widest text-secondary mb-2">{s.step}</p>
              <h3 className="font-black text-lg text-neutral-900 mb-3">{s.title}</h3>
              <p className="text-sm text-neutral-500 leading-relaxed">{s.text}</p>
            </motion.div>
          ))}
        </div>

        {/* Form */}
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-10 mb-16">
          <div className="lg:col-span-3">
            <div className="bg-white rounded-[2.5rem] border border-primary/10 shadow-lg p-8 md:p-12">
              <h2 className="text-2xl font-bold text-primary mb-2">Assessment Booking Form</h2>
              <p className="text-neutral-500 text-sm mb-8">We reply within one working day to arrange a time.</p>

              {error && (
                <div role="alert" className="mb-8 bg-brand-red/10 text-brand-red p-4 rounded-2xl flex items-center gap-2 text-sm font-bold">
                  <AlertCircle size={18} className="shrink-0" />
                  {error}
                </div>
              )}

              <form onSubmit={submit} className="space-y-8">
                {/* Honeypot */}
                <input
                  type="text"
                  name="company"
                  value={form.company}
                  onChange={(e) => setForm({ ...form, company: e.target.value })}
                  className="hidden"
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                />

                <div className="border-b border-primary/10 pb-6">
                  <h3 className="text-sm font-bold text-primary mb-4 uppercase tracking-widest">Your details</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <label htmlFor="ba-parent" className="text-sm font-bold text-primary/80">Parent / Guardian Name *</label>
                      <input
                        id="ba-parent"
                        required
                        maxLength={100}
                        value={form.parentName}
                        onChange={(e) => setForm({ ...form, parentName: e.target.value })}
                        className="w-full px-5 py-4 rounded-2xl bg-primary/5 border border-primary/10 outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                        placeholder="Your full name"
                      />
                    </div>
                    <div className="space-y-2">
                      <label htmlFor="ba-phone" className="text-sm font-bold text-primary/80">Mobile Number *</label>
                      <input
                        id="ba-phone"
                        required
                        type="tel"
                        maxLength={25}
                        value={form.phone}
                        onChange={(e) => setForm({ ...form, phone: e.target.value })}
                        className="w-full px-5 py-4 rounded-2xl bg-primary/5 border border-primary/10 outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                        placeholder="07xxx xxxxxx"
                      />
                    </div>
                    <div className="space-y-2 md:col-span-2">
                      <label htmlFor="ba-email" className="text-sm font-bold text-primary/80">Email Address *</label>
                      <input
                        id="ba-email"
                        required
                        type="email"
                        maxLength={150}
                        value={form.email}
                        onChange={(e) => setForm({ ...form, email: e.target.value })}
                        className="w-full px-5 py-4 rounded-2xl bg-primary/5 border border-primary/10 outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                        placeholder="you@example.com"
                      />
                    </div>
                  </div>
                </div>

                <div className="border-b border-primary/10 pb-6">
                  <h3 className="text-sm font-bold text-primary mb-4 uppercase tracking-widest">Your child</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <label htmlFor="ba-child" className="text-sm font-bold text-primary/80">Child's Name *</label>
                      <input
                        id="ba-child"
                        required
                        maxLength={100}
                        value={form.childName}
                        onChange={(e) => setForm({ ...form, childName: e.target.value })}
                        className="w-full px-5 py-4 rounded-2xl bg-primary/5 border border-primary/10 outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                        placeholder="Child's full name"
                      />
                    </div>
                    <div className="space-y-2">
                      <label htmlFor="ba-year" className="text-sm font-bold text-primary/80">Year Group *</label>
                      <select
                        id="ba-year"
                        value={form.childYearGroup}
                        onChange={(e) => setForm({ ...form, childYearGroup: e.target.value })}
                        className="w-full px-5 py-4 rounded-2xl bg-primary/5 border border-primary/10 outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                      >
                        {YEAR_GROUPS.map((y) => <option key={y}>{y}</option>)}
                      </select>
                    </div>
                  </div>

                  <div className="space-y-2 mt-6">
                    <span className="text-sm font-bold text-primary/80">Subjects to assess *</span>
                    <div className="flex flex-wrap gap-2">
                      {SUBJECTS.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => toggleSubject(s)}
                          aria-pressed={form.subjects.includes(s)}
                          className={`px-5 py-2.5 rounded-xl text-xs font-bold border transition-all ${
                            form.subjects.includes(s)
                              ? 'bg-primary text-white border-primary shadow-md shadow-primary/10'
                              : 'bg-primary/5 text-primary/70 border-primary/10 hover:bg-primary/10'
                          }`}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="border-b border-primary/10 pb-6">
                  <h3 className="text-sm font-bold text-primary mb-4 uppercase tracking-widest">When & where</h3>
                  <div className="space-y-6">
                    <div className="space-y-2">
                      <span className="text-sm font-bold text-primary/80">Preferred location *</span>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {([
                          { value: 'either', label: 'Either', icon: Sparkles },
                          { value: 'centre', label: 'At the centre', icon: MapPin },
                          { value: 'online', label: 'Online', icon: Video },
                        ] as const).map((m) => (
                          <button
                            key={m.value}
                            type="button"
                            onClick={() => setForm({ ...form, mode: m.value })}
                            aria-pressed={form.mode === m.value}
                            className={`px-4 py-3 rounded-2xl text-xs font-bold border-2 transition-all flex items-center justify-center gap-2 ${
                              form.mode === m.value
                                ? 'bg-primary text-white border-primary shadow-lg shadow-primary/10'
                                : 'bg-white text-primary/70 border-primary/10 hover:border-primary/30'
                            }`}
                          >
                            <m.icon size={14} />
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label htmlFor="ba-time" className="text-sm font-bold text-primary/80">Preferred time *</label>
                      <select
                        id="ba-time"
                        value={form.preferredTime}
                        onChange={(e) => setForm({ ...form, preferredTime: e.target.value })}
                        className="w-full px-5 py-4 rounded-2xl bg-primary/5 border border-primary/10 outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                      >
                        {PREFERRED_TIMES.map((t) => <option key={t}>{t}</option>)}
                      </select>
                    </div>

                    <div className="space-y-2">
                      <label htmlFor="ba-msg" className="text-sm font-bold text-primary/80">Anything we should know? (optional)</label>
                      <textarea
                        id="ba-msg"
                        rows={3}
                        maxLength={2000}
                        value={form.message}
                        onChange={(e) => setForm({ ...form, message: e.target.value })}
                        className="w-full px-5 py-4 rounded-2xl bg-primary/5 border border-primary/10 outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                        placeholder="e.g. Struggling with fractions; hoping to build confidence before SATs"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-start space-x-3">
                  <input
                    id="ba-consent"
                    required
                    type="checkbox"
                    checked={form.consent}
                    onChange={(e) => setForm({ ...form, consent: e.target.checked })}
                    className="w-5 h-5 mt-1 text-primary focus:ring-primary border-primary/20 rounded"
                  />
                  <label htmlFor="ba-consent" className="text-sm text-neutral-600 leading-relaxed">
                    I agree that Slasa Academy may contact me about this booking. We keep your details private and never
                    share them — see our <Link to="/privacy" className="text-primary hover:underline font-bold">Privacy Policy</Link>.
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="btn-primary w-full py-5 text-lg disabled:opacity-50 flex items-center justify-center gap-3"
                >
                  {submitting ? (
                    <>
                      <Loader2 size={20} className="animate-spin" />
                      Sending…
                    </>
                  ) : (
                    'Book My Free Assessment'
                  )}
                </button>
              </form>
            </div>
          </div>

          {/* Trust sidebar */}
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-neutral-900 text-white rounded-[2.5rem] p-8">
              <div className="flex items-center gap-3 mb-6">
                <ShieldCheck className="text-brand-yellow" size={22} />
                <h3 className="font-black uppercase tracking-widest text-xs">Why parents trust us</h3>
              </div>
              <ul className="space-y-5 text-sm">
                {[
                  { icon: ShieldCheck, text: 'Ofsted-registered provider (URN 2864735)' },
                  { icon: Award, text: 'Highfield-approved regulated qualifications' },
                  { icon: CheckCircle, text: 'DBS-checked, qualified teachers' },
                  { icon: MapPin, text: 'Basford centre with 24/7 monitoring' },
                  { icon: Video, text: 'Online assessments available UK-wide' },
                ].map((item, i) => (
                  <li key={i} className="flex items-start gap-3 text-neutral-200">
                    <item.icon size={16} className="text-brand-yellow shrink-0 mt-0.5" />
                    {item.text}
                  </li>
                ))}
              </ul>
            </div>

            <div className="bg-white rounded-[2.5rem] border border-neutral-100 shadow-sm p-8">
              <h3 className="font-black text-neutral-900 mb-3">Prefer to talk first?</h3>
              <p className="text-sm text-neutral-500 leading-relaxed mb-6">
                Call the office and we will book the assessment over the phone in five minutes.
              </p>
              <div className="space-y-3">
                <a href={`tel:${settings.phone.replace(/\s/g, '')}`} className="flex items-center gap-3 p-4 rounded-2xl bg-primary/5 border border-primary/10 font-bold text-primary text-sm hover:bg-primary/10 transition-all">
                  <Phone size={16} /> {settings.phone}
                </a>
                <a href={`mailto:${settings.supportEmail}`} className="flex items-center gap-3 p-4 rounded-2xl bg-secondary/5 border border-secondary/10 font-bold text-secondary text-sm hover:bg-secondary/10 transition-all">
                  <AlertCircle size={16} /> {settings.supportEmail}
                </a>
              </div>
            </div>

            <div className="bg-brand-yellow/10 rounded-[2.5rem] p-8 border border-brand-yellow/20">
              <p className="text-sm text-neutral-700 leading-relaxed">
                <strong>£0. No card needed.</strong> The assessment is completely free whether or not you decide to
                enrol — and you keep the written feedback either way.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default BookAssessment;
