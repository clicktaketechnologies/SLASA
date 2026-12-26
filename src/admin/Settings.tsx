import React, { useState } from 'react';
import {
  Settings as SettingsIcon,
  Globe,
  Bell,
  Mail,
  Phone,
  Save,
  Loader2,
  CheckCircle,
  ScrollText,
  MessageSquare,
  Megaphone,
} from 'lucide-react';
import { collection, query, orderBy, doc, setDoc, getDocs, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { useSiteSettings } from '../hooks/useSiteSettings';
import { logAudit } from '../lib/audit';
import { fmtDateTime } from '../lib/format';
import {
  useLiveQuery,
  PageHeader,
  DataTableCard,
  EmptyState,
  Loading,
  ErrorPanel,
  Flash,
  useFlash,
  Field,
  inputCls,
  selectCls,
  areaCls,
  Toggle,
} from './ui';
import { SiteSettings, NotificationTemplate, AuditEntry } from '../types';

type Tab = 'site' | 'notifications' | 'audit';

const DEFAULT_TEMPLATES: Omit<NotificationTemplate, 'id'>[] = [
  {
    key: 'lead_auto_reply',
    channel: 'email',
    subject: 'Thank you for contacting Slasa Academy',
    body: 'Dear {{name}},\n\nThank you for your enquiry. Our team will call you within one working day to arrange your free assessment.\n\nWarm regards,\nSlasa Academy',
    active: true,
  },
  {
    key: 'assessment_reminder',
    channel: 'sms',
    subject: 'Assessment reminder',
    body: 'Reminder: {{childName}} has a free assessment at Slasa Academy on {{date}}. Reply to reschedule.',
    active: true,
  },
  {
    key: 'fee_reminder',
    channel: 'email',
    subject: 'Fees due — Slasa Academy',
    body: 'Dear {{parentName}},\n\nYour fee of {{amount}} for {{studentName}} is due on {{dueDate}}.\n\nThank you,\nSlasa Academy',
    active: true,
  },
  {
    key: 'weekly_progress',
    channel: 'email',
    subject: '{{studentName}} — weekly progress update',
    body: 'Dear {{parentName}},\n\nThis week {{studentName}} covered {{topics}}. Attendance: {{attendance}}.\n\n— Slasa Academy',
    active: false,
  },
];

const Settings: React.FC = () => {
  const [tab, setTab] = useState<Tab>('site');
  const site = useSiteSettings();
  const [form, setForm] = useState<SiteSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [flash, flashMsg] = useFlash();

  // Start editing from the live values (once loaded)
  const current: SiteSettings = form ?? site;
  React.useEffect(() => setForm(site), [site]);

  const templates = useLiveQuery<NotificationTemplate>(
    () => query(collection(db, 'notification_templates'), orderBy('key', 'asc')),
    []
  );

  const auditLog = useLiveQuery<AuditEntry>(
    () => query(collection(db, 'audit_log'), orderBy('at', 'desc')),
    []
  );

  const saveSite = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await setDoc(doc(db, 'settings', 'site_settings'), { ...current, updatedAt: serverTimestamp() });
      await logAudit('settings.updated', 'settings', 'site_settings', 'site settings saved');
      flashMsg('Site settings saved — Navbar, Footer and Home update instantly.');
    } catch (err) {
      flashMsg(`Save failed: ${(err as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  const seedTemplates = async () => {
    setSaving(true);
    try {
      for (const tpl of DEFAULT_TEMPLATES) {
        await setDoc(doc(db, 'notification_templates', tpl.key), tpl);
      }
      await logAudit('settings.templates_seeded', 'notification_templates', undefined, 'default templates created');
      flashMsg('Default templates created — edit them below.');
    } catch (err) {
      flashMsg(`Seed failed: ${(err as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  const saveTemplate = async (tpl: NotificationTemplate, updates: Partial<NotificationTemplate>) => {
    try {
      await setDoc(doc(db, 'notification_templates', tpl.key), { ...tpl, ...updates }, { merge: true });
      flashMsg(`Template “${tpl.key}” saved`);
    } catch (err) {
      flashMsg(`Save failed: ${(err as Error).message}`);
    }
  };

  const exportAudit = async () => {
    const snap = await getDocs(query(collection(db, 'audit_log'), orderBy('at', 'desc'), ));
    const rows = snap.docs.map((d) => {
      const v = d.data();
      return [v.actorEmail ?? '', v.action ?? '', v.entity ?? '', v.entityId ?? '', v.summary ?? '', v.at?.seconds ? new Date(v.at.seconds * 1000).toISOString() : ''];
    });
    const esc = (val: unknown) => {
      const s = String(val ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = [['Actor', 'Action', 'Entity', 'Entity ID', 'Summary', 'At'].join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `slasa-audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      <PageHeader title="System Settings" subtitle="Academy details, notification templates and the admin audit trail — persisted to Firestore." />

      <Flash message={flash} />

      <div className="bg-white border border-neutral-200 p-1.5 rounded-2xl flex items-center gap-1 w-fit">
        {([
          { key: 'site', label: 'Site Settings', icon: Globe },
          { key: 'notifications', label: 'Notifications', icon: Bell },
          { key: 'audit', label: 'Audit Log', icon: ScrollText },
        ] as const).map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all flex items-center gap-2 ${
              tab === t.key ? 'bg-primary text-white shadow-md' : 'text-neutral-400 hover:text-neutral-600'
            }`}
          >
            <t.icon size={14} />
            {t.label}
          </button>
        ))}
      </div>

      {/* ---------- SITE SETTINGS ---------- */}
      {tab === 'site' && (
        <form onSubmit={saveSite} className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-8">
            <div className="bg-white p-8 md:p-10 rounded-[3rem] border border-neutral-100 shadow-sm space-y-8">
              <div className="flex items-center space-x-3 text-primary">
                <Globe size={20} />
                <h3 className="font-black uppercase tracking-widest text-xs">Academy Information</h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <Field label="Academy Name">
                  <input value={current.academyName} onChange={(e) => setForm({ ...current, academyName: e.target.value })} className={inputCls} required maxLength={100} />
                </Field>
                <Field label="Support Email">
                  <input type="email" value={current.supportEmail} onChange={(e) => setForm({ ...current, supportEmail: e.target.value })} className={inputCls} required maxLength={150} />
                </Field>
                <Field label="Contact Phone (display)">
                  <input value={current.phone} onChange={(e) => setForm({ ...current, phone: e.target.value })} className={inputCls} required maxLength={30} />
                </Field>
                <Field label="WhatsApp (international, digits only)">
                  <input value={current.whatsapp} onChange={(e) => setForm({ ...current, whatsapp: e.target.value.replace(/[^\d]/g, '') })} className={inputCls} required maxLength={16} placeholder="447968046444" />
                </Field>
                <Field label="Address" className="md:col-span-2">
                  <input value={current.address} onChange={(e) => setForm({ ...current, address: e.target.value })} className={inputCls} required maxLength={200} />
                </Field>
              </div>
            </div>

            <div className="bg-white p-8 md:p-10 rounded-[3rem] border border-neutral-100 shadow-sm space-y-6">
              <div className="flex items-center space-x-3 text-secondary">
                <Megaphone size={20} />
                <h3 className="font-black uppercase tracking-widest text-xs">Homepage Announcement Banner</h3>
              </div>
              <div className="flex items-center space-x-4">
                <Toggle checked={current.announcement.enabled} onChange={(v) => setForm({ ...current, announcement: { ...current.announcement, enabled: v } })} label="Announcement enabled" />
                <span className="text-sm font-bold text-neutral-700">Show the announcement on the homepage</span>
              </div>
              <Field label="Title">
                <input value={current.announcement.title} onChange={(e) => setForm({ ...current, announcement: { ...current.announcement, title: e.target.value } })} className={inputCls} maxLength={150} />
              </Field>
              <Field label="Body">
                <textarea rows={3} value={current.announcement.body} onChange={(e) => setForm({ ...current, announcement: { ...current.announcement, body: e.target.value } })} className={areaCls} maxLength={400} />
              </Field>
            </div>

            <div className="bg-white p-8 md:p-10 rounded-[3rem] border border-neutral-100 shadow-sm space-y-8">
              <div className="flex items-center space-x-3 text-brand-orange">
                <MessageSquare size={20} />
                <h3 className="font-black uppercase tracking-widest text-xs">Social Profiles (leave blank to hide)</h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {(['facebook', 'twitter', 'instagram', 'linkedin'] as const).map((k) => (
                  <Field key={k} label={k[0].toUpperCase() + k.slice(1) + ' URL'}>
                    <input
                      type="url"
                      value={current.socials[k] ?? ''}
                      onChange={(e) => setForm({ ...current, socials: { ...current.socials, [k]: e.target.value } })}
                      className={inputCls}
                      placeholder={`https://${k}.com/…`}
                    />
                  </Field>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-8">
            <div className="bg-white p-8 rounded-[3rem] border border-neutral-100 shadow-sm space-y-6">
              <div className="flex items-center space-x-3 text-primary">
                <SettingsIcon size={20} />
                <h3 className="font-black uppercase tracking-widest text-xs">Default SEO</h3>
              </div>
              <Field label="Fallback page title suffix">
                <input value={current.seo.titleSuffix} onChange={(e) => setForm({ ...current, seo: { ...current.seo, titleSuffix: e.target.value } })} className={inputCls} maxLength={120} />
              </Field>
              <Field label="Fallback meta description">
                <textarea rows={4} value={current.seo.description} onChange={(e) => setForm({ ...current, seo: { ...current.seo, description: e.target.value } })} className={areaCls} maxLength={300} />
              </Field>
            </div>

            <div className="bg-neutral-900 text-white p-8 rounded-[3rem] shadow-xl">
              <h3 className="font-black uppercase tracking-widest text-xs text-primary mb-4">Where this shows up</h3>
              <ul className="space-y-3 text-sm text-neutral-300">
                <li>• Contact details → Navbar, Footer, Contact page, WhatsApp button</li>
                <li>• Announcement → homepage modal & top banner</li>
                <li>• Social links → Footer (blank = hidden)</li>
                <li>• SEO fallback → pages without their own meta</li>
              </ul>
              <button type="submit" disabled={saving} className="btn-primary w-full mt-8 py-4 text-sm flex items-center justify-center space-x-2">
                {saving ? <Loader2 className="animate-spin" size={18} /> : saving ? <CheckCircle size={18} /> : <Save size={18} />}
                <span>{saving ? 'Saving…' : 'Save All Settings'}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* ---------- NOTIFICATIONS ---------- */}
      {tab === 'notifications' && (
        <div className="space-y-6">
          <div className="bg-white border border-neutral-100 rounded-[2rem] p-6 flex items-center justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="bg-primary/5 p-3 rounded-2xl text-primary"><Bell size={20} /></div>
              <div>
                <p className="font-black text-neutral-800">Email / SMS templates</p>
                <p className="text-xs text-neutral-500 max-w-xl leading-relaxed">
                  Templates are stored in Firestore and ready for a sending engine. Automated delivery (lead auto-replies,
                  fee reminders) requires a Cloud Function or a service such as Firebase Extensions — documented in the
                  delivery report.
                </p>
              </div>
            </div>
            {templates.items.length === 0 && !templates.loading && (
              <button onClick={seedTemplates} disabled={saving} className="btn-primary px-5 py-2.5 text-sm shrink-0">
                Create defaults
              </button>
            )}
          </div>

          {templates.loading ? (
            <Loading />
          ) : templates.error ? (
            <ErrorPanel message={templates.error} />
          ) : templates.items.length === 0 ? (
            <DataTableCard><EmptyState message="No templates yet." hint="Click “Create defaults” for four ready-made templates." /></DataTableCard>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {templates.items.map((tpl) => (
                <div key={tpl.id} className="bg-white rounded-[2.5rem] border border-neutral-100 shadow-sm p-8">
                  <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center gap-3">
                      <div className={`p-3 rounded-2xl ${tpl.channel === 'email' ? 'bg-primary/5 text-primary' : 'bg-secondary/5 text-secondary'}`}>
                        {tpl.channel === 'email' ? <Mail size={18} /> : <Phone size={18} />}
                      </div>
                      <div>
                        <p className="font-black text-neutral-900 text-sm">{tpl.key}</p>
                        <p className="text-[10px] font-black text-neutral-400 uppercase tracking-widest">{tpl.channel}</p>
                      </div>
                    </div>
                    <div className="flex items-center space-x-3">
                      <Toggle checked={tpl.active !== false} onChange={(v) => saveTemplate(tpl, { active: v })} label={`Enable ${tpl.key}`} />
                    </div>
                  </div>
                  <Field label="Subject">
                    <input defaultValue={tpl.subject} onBlur={(e) => saveTemplate(tpl, { subject: e.target.value })} className={inputCls} maxLength={200} />
                  </Field>
                  <div className="mt-4">
                    <Field label="Body ({{variables}} supported)">
                      <textarea defaultValue={tpl.body} onBlur={(e) => saveTemplate(tpl, { body: e.target.value })} rows={6} className={areaCls} maxLength={3000} />
                    </Field>
                  </div>
                  <p className="text-[10px] text-neutral-400 font-bold uppercase tracking-widest mt-3">Saves when you leave a field</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ---------- AUDIT LOG ---------- */}
      {tab === 'audit' && (
        <DataTableCard>
          <div className="p-8 border-b border-neutral-100 flex items-center justify-between">
            <div>
              <h3 className="text-xl font-black text-neutral-900 tracking-tight">Admin Audit Trail</h3>
              <p className="text-xs text-neutral-400 font-bold mt-1">Every write performed from the admin panel is logged here.</p>
            </div>
            <button onClick={exportAudit} className="bg-white border border-neutral-200 px-4 py-2.5 rounded-xl text-sm font-bold text-neutral-600 hover:bg-neutral-50 transition-all">
              Export CSV
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="bg-neutral-50">
                  {['Actor', 'Action', 'Target', 'Summary', 'When'].map((h) => (
                    <th key={h} className="px-6 md:px-8 py-4 text-xs font-black text-neutral-400 uppercase tracking-widest">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {auditLog.loading ? (
                  <tr><td colSpan={5}><Loading /></td></tr>
                ) : auditLog.error ? (
                  <tr><td colSpan={5} className="p-8"><ErrorPanel message={auditLog.error} /></td></tr>
                ) : auditLog.items.length > 0 ? auditLog.items.slice(0, 100).map((entry) => (
                  <tr key={entry.id} className="hover:bg-neutral-50 transition-all">
                    <td className="px-6 md:px-8 py-4">
                      <p className="font-bold text-neutral-800 text-sm">{entry.actorName || entry.actorEmail}</p>
                      <p className="text-[10px] text-neutral-400 font-medium">{entry.actorEmail}</p>
                    </td>
                    <td className="px-6 md:px-8 py-4">
                      <span className="px-2.5 py-1 bg-primary/5 text-primary text-[10px] font-black rounded-lg">{entry.action}</span>
                    </td>
                    <td className="px-6 md:px-8 py-4 text-sm text-neutral-500 font-medium">
                      {entry.entity}{entry.entityId ? ` / ${String(entry.entityId).slice(0, 14)}` : ''}
                    </td>
                    <td className="px-6 md:px-8 py-4 text-sm text-neutral-600 max-w-[240px]">{entry.summary}</td>
                    <td className="px-6 md:px-8 py-4 text-xs text-neutral-400 font-bold">{fmtDateTime(entry.at)}</td>
                  </tr>
                )) : (
                  <tr>
                    <td colSpan={5}>
                      <EmptyState message="No audit entries yet." hint="Actions like status changes, saves and exports appear here automatically." />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </DataTableCard>
      )}
    </div>
  );
};

export default Settings;
