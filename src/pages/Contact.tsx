import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Phone, Mail, MapPin, CheckCircle, AlertCircle, Loader2, Clock } from 'lucide-react';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { useSiteSettings } from '../hooks/useSiteSettings';
import { usePageMeta } from '../hooks/usePageMeta';
import { isEmail } from '../lib/format';

const SUBJECT_OPTIONS = [
  'General Enquiry',
  'Course Information',
  'Free Assessment',
  'Enrolment Help',
  'GCSE Retakes',
  'Career Opportunity',
];

const Contact: React.FC = () => {
  usePageMeta({
    title: 'Contact Slasa Academy | Nottingham Tuition Centre',
    description: 'Call 0115 916 8231, email info@slasa.co.uk, WhatsApp or message us — we reply within one working day.',
    canonicalPath: '/contact',
  });
  const settings = useSiteSettings();
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    subject: SUBJECT_OPTIONS[0],
    message: '',
    consent: false,
    company: '', // honeypot
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (form.company.trim() !== '') {
      setSubmitted(true); // bot — silently accept
      return;
    }
    if (!isEmail(form.email)) {
      setError('Please enter a valid e-mail address.');
      return;
    }
    if (!form.consent) {
      setError('Please agree to be contacted.');
      return;
    }
    setSubmitting(true);
    try {
      await addDoc(collection(db, 'leads'), {
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        phone: form.phone.trim(),
        message: form.message.trim().slice(0, 2000),
        source: `Contact Form — ${form.subject}`,
        type: 'contact',
        status: 'new',
        createdAt: serverTimestamp(),
      });
      setSubmitted(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(`Could not send your message right now. Please call ${settings.phone} instead.`);
    } finally {
      setSubmitting(false);
    }
  };

  const contactCards = [
    { icon: Phone, label: 'Call Us', value: settings.phone, href: `tel:${settings.phone.replace(/\s/g, '')}`, hint: 'Mon–Sun, centre opening hours' },
    { icon: Phone, label: 'Mobile', value: settings.mobile, href: `tel:${settings.mobile.replace(/\s/g, '')}`, hint: 'Call or WhatsApp, Mon–Sun' },
    { icon: Mail, label: 'Email Us', value: settings.supportEmail, href: `mailto:${settings.supportEmail}`, hint: 'We reply within one working day' },
    { icon: MapPin, label: 'Visit Us', value: settings.address, href: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(settings.address), hint: 'Free on-street parking nearby' },
  ];

  return (
    <div className="pt-24 pb-20">
      {/* Hero */}
      <section className="bg-gradient-to-br from-primary via-brand-orange to-secondary text-white py-20 mb-12 relative overflow-hidden">
        <div className="absolute -top-24 -left-24 w-96 h-96 bg-brand-red rounded-full blur-[120px] opacity-20" aria-hidden />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center relative z-10">
          <motion.h1
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-4xl md:text-6xl font-bold mb-6 tracking-tight"
          >
            Get in <span className="text-secondary">Touch</span>
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="text-white/80 text-lg md:text-xl max-w-2xl mx-auto leading-relaxed"
          >
            Questions about courses, fees or assessments? We are one call away.
          </motion.p>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Contact cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-14">
          {contactCards.map((card, i) => (
            <motion.a
              key={card.label}
              href={card.href}
              target={card.label === 'Visit Us' ? '_blank' : undefined}
              rel={card.label === 'Visit Us' ? 'noopener noreferrer' : undefined}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.1 }}
              className="bg-white rounded-[2.5rem] border border-neutral-100 shadow-sm p-8 hover:shadow-lg hover:-translate-y-1 transition-all"
            >
              <div className="bg-primary/10 text-primary w-14 h-14 rounded-2xl flex items-center justify-center mb-6">
                <card.icon size={26} />
              </div>
              <h3 className="font-black text-sm text-neutral-400 uppercase tracking-widest mb-2">{card.label}</h3>
              <p className="font-black text-lg text-neutral-900 leading-snug">{card.value}</p>
              <p className="text-xs text-neutral-400 font-medium mt-2">{card.hint}</p>
            </motion.a>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
          {/* Form */}
          <div className="bg-white rounded-[2.5rem] border border-primary/10 shadow-lg p-8 md:p-10">
            {submitted ? (
              <div className="text-center py-10">
                <div className="bg-secondary/10 w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-8">
                  <CheckCircle className="text-secondary" size={40} />
                </div>
                <h2 className="text-2xl font-bold text-neutral-900 mb-4">Message Sent</h2>
                <p className="text-neutral-500 leading-relaxed mb-8">
                  Thank you {form.name.split(' ')[0] || ''}! We will get back to you within one working day. For anything
                  urgent, call {settings.phone}.
                </p>
                <button onClick={() => setSubmitted(false)} className="btn-outline">Send another message</button>
              </div>
            ) : (
              <>
                <h2 className="text-2xl font-bold text-primary mb-2">Send a Message</h2>
                <p className="text-neutral-500 text-sm mb-8">Straight to our admissions inbox — no bots, no spam.</p>

                {error && (
                  <div role="alert" className="mb-6 bg-brand-red/10 text-brand-red p-4 rounded-2xl flex items-center gap-2 text-sm font-bold">
                    <AlertCircle size={18} className="shrink-0" />
                    {error}
                  </div>
                )}

                <form onSubmit={submit} className="space-y-6">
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
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <label htmlFor="ct-name" className="text-sm font-bold text-primary/80">Full Name *</label>
                      <input
                        id="ct-name"
                        required
                        maxLength={100}
                        value={form.name}
                        onChange={(e) => setForm({ ...form, name: e.target.value })}
                        className="w-full px-5 py-4 rounded-2xl bg-primary/5 border border-primary/10 outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                        placeholder="Your name"
                      />
                    </div>
                    <div className="space-y-2">
                      <label htmlFor="ct-email" className="text-sm font-bold text-primary/80">Email *</label>
                      <input
                        id="ct-email"
                        required
                        type="email"
                        maxLength={150}
                        value={form.email}
                        onChange={(e) => setForm({ ...form, email: e.target.value })}
                        className="w-full px-5 py-4 rounded-2xl bg-primary/5 border border-primary/10 outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                        placeholder="you@example.com"
                      />
                    </div>
                    <div className="space-y-2">
                      <label htmlFor="ct-phone" className="text-sm font-bold text-primary/80">Phone (optional)</label>
                      <input
                        id="ct-phone"
                        type="tel"
                        maxLength={25}
                        value={form.phone}
                        onChange={(e) => setForm({ ...form, phone: e.target.value })}
                        className="w-full px-5 py-4 rounded-2xl bg-primary/5 border border-primary/10 outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                        placeholder="07xxx xxxxxx"
                      />
                    </div>
                    <div className="space-y-2">
                      <label htmlFor="ct-subject" className="text-sm font-bold text-primary/80">Subject</label>
                      <select
                        id="ct-subject"
                        value={form.subject}
                        onChange={(e) => setForm({ ...form, subject: e.target.value })}
                        className="w-full px-5 py-4 rounded-2xl bg-primary/5 border border-primary/10 outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                      >
                        {SUBJECT_OPTIONS.map((s) => <option key={s}>{s}</option>)}
                      </select>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label htmlFor="ct-message" className="text-sm font-bold text-primary/80">Message *</label>
                    <textarea
                      id="ct-message"
                      required
                      rows={5}
                      maxLength={2000}
                      value={form.message}
                      onChange={(e) => setForm({ ...form, message: e.target.value })}
                      className="w-full px-5 py-4 rounded-2xl bg-primary/5 border border-primary/10 outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                      placeholder="How can we help?"
                    />
                  </div>
                  <div className="flex items-start space-x-3">
                    <input
                      id="ct-consent"
                      required
                      type="checkbox"
                      checked={form.consent}
                      onChange={(e) => setForm({ ...form, consent: e.target.checked })}
                      className="w-5 h-5 mt-1 text-primary focus:ring-primary border-primary/20 rounded"
                    />
                    <label htmlFor="ct-consent" className="text-sm text-neutral-600 leading-relaxed">
                      I agree to be contacted about my enquiry (see our{' '}
                      <a href="/privacy" className="text-primary hover:underline font-bold">Privacy Policy</a>).
                    </label>
                  </div>
                  <button type="submit" disabled={submitting} className="btn-primary w-full py-5 text-lg disabled:opacity-50 flex items-center justify-center gap-2">
                    {submitting ? (
                      <>
                        <Loader2 size={20} className="animate-spin" />
                        Sending…
                      </>
                    ) : (
                      'Send Message'
                    )}
                  </button>
                </form>
              </>
            )}
          </div>

          {/* Map + hours */}
          <div className="space-y-6">
            <div className="bg-white rounded-[2.5rem] border border-neutral-100 shadow-sm overflow-hidden">
              <iframe
                title="Slasa Academy centre location map"
                src="https://www.google.com/maps?q=64-66+Northgate,+New+Basford,+Nottingham+NG7+7FY&output=embed"
                className="w-full h-64 md:h-80 border-0"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                allowFullScreen
              />
            </div>
            <div className="bg-white rounded-[2.5rem] border border-neutral-100 shadow-sm p-8">
              <div className="flex items-center gap-3 mb-6">
                <div className="bg-primary/10 text-primary p-3 rounded-2xl">
                  <Clock size={20} />
                </div>
                <h3 className="font-black text-neutral-900">Centre Hours</h3>
              </div>
              <p className="text-xs font-black text-primary uppercase tracking-widest mb-4">Face-to-Face Sessions</p>
              <div className="space-y-3 text-sm">
                {[
                  ['Monday – Friday', '9:00 AM – 8:00 PM'],
                  ['Saturday', '8:30 AM – 4:30 PM'],
                  ['Sunday', '12:00 PM – 4:00 PM'],
                ].map(([day, time]) => (
                  <div key={day} className="flex items-center justify-between border-b border-neutral-50 pb-3">
                    <span className="font-bold text-neutral-700">{day}</span>
                    <span className="text-neutral-500 font-medium">{time}</span>
                  </div>
                ))}
              </div>
              <p className="text-xs font-black text-primary uppercase tracking-widest mt-8 mb-4">Online Sessions</p>
              <div className="space-y-3 text-sm">
                {[
                  ['Saturday', '10:00 AM – 4:30 PM'],
                  ['Sunday', '12:00 PM – 4:00 PM'],
                ].map(([day, time]) => (
                  <div key={day} className="flex items-center justify-between border-b border-neutral-50 pb-3">
                    <span className="font-bold text-neutral-700">{day}</span>
                    <span className="text-neutral-500 font-medium">{time}</span>
                  </div>
                ))}
              </div>
              <p className="text-xs text-neutral-400 mt-6 leading-relaxed">
                Assessment sessions can be arranged outside these hours — just ask.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Contact;
