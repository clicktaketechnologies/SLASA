import React, { useMemo, useState } from 'react';
import {
  TrendingUp,
  Search,
  Mail,
  Phone,
  Calendar,
  StickyNote,
  UserPlus,
  Trash2,
} from 'lucide-react';
import { collection, query, orderBy, doc, updateDoc, deleteDoc, serverTimestamp, arrayUnion, where } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { logAudit } from '../lib/audit';
import { exportCsv, fmtDate } from '../lib/format';
import {
  useLiveQuery,
  PageHeader,
  DataTableCard,
  TableHead,
  StatusBadge,
  Modal,
  EmptyState,
  Loading,
  ErrorPanel,
  ExportButton,
  Flash,
  useFlash,
  Field,
  inputCls,
} from './ui';
import { Lead, LeadStatus, LeadNote } from '../types';

const STATUSES: LeadStatus[] = ['new', 'contacted', 'booked', 'enrolled', 'lost', 'archived'];

const Leads: React.FC = () => {
  const { isSuperAdmin, user } = useAuth();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | LeadStatus>('all');
  const [notesLead, setNotesLead] = useState<Lead | null>(null);
  const [noteText, setNoteText] = useState('');
  const [saving, setSaving] = useState(false);
  const [flash, flashMsg] = useFlash();
  const [searchParams] = useSearchParams();

  const leads = useLiveQuery<Lead>(
    () => query(collection(db, 'leads'), orderBy('createdAt', 'desc')),
    []
  );

  const staff = useLiveQuery<{ id: string; displayName: string; email: string; role: string }>(
    () => query(collection(db, 'users'), where('role', 'in', ['super_admin', 'admin', 'staff'])),
    []
  );

  // Auto-focus the search box when arriving from a deep link
  React.useEffect(() => {
    if (searchParams.get('focus') === 'search') document.getElementById('lead-search')?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.items.filter((l) => {
      if (filter !== 'all' && l.status !== filter) return false;
      if (!q) return true;
      return [l.name, l.email, l.phone, l.source, l.courseInterest]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [leads.items, search, filter]);

  const handleStatusChange = async (id: string, name: string, newStatus: LeadStatus) => {
    try {
      await updateDoc(doc(db, 'leads', id), { status: newStatus, updatedAt: serverTimestamp() });
      await logAudit('lead.status_change', 'leads', id, `moved ${name} to ${newStatus}`);
      flashMsg(`${name} moved to ${newStatus}`);
    } catch (err) {
      flashMsg(`Update failed: ${(err as Error).message}`);
    }
  };

  const handleAssign = async (id: string, name: string, assignee: string) => {
    try {
      const staffMember = staff.items.find((s) => s.id === assignee);
      await updateDoc(doc(db, 'leads', id), {
        assignedTo: staffMember ? `${staffMember.displayName || staffMember.email}` : assignee,
        updatedAt: serverTimestamp(),
      });
      await logAudit('lead.assigned', 'leads', id, `assigned ${name}`);
      flashMsg(`${name} assigned`);
    } catch (err) {
      flashMsg(`Assign failed: ${(err as Error).message}`);
    }
  };

  const addNote = async () => {
    if (!notesLead || !noteText.trim()) return;
    setSaving(true);
    try {
      const note: LeadNote = {
        id: `${Date.now()}`,
        author: user?.displayName || user?.email || 'Staff',
        text: noteText.trim().slice(0, 1000),
        at: Date.now(),
      };
      await updateDoc(doc(db, 'leads', notesLead.id), { notes: arrayUnion(note), updatedAt: serverTimestamp() });
      await logAudit('lead.note_added', 'leads', notesLead.id, `note on ${notesLead.name}`);
      setNoteText('');
      setNotesLead({ ...notesLead, notes: [...(notesLead.notes ?? []), note] });
      flashMsg('Note added');
    } catch (err) {
      flashMsg(`Note failed: ${(err as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (lead: Lead) => {
    if (!window.confirm(`Permanently delete the lead "${lead.name}"? This cannot be undone.`)) return;
    try {
      await deleteDoc(doc(db, 'leads', lead.id));
      await logAudit('lead.deleted', 'leads', lead.id, `deleted ${lead.name}`);
      flashMsg('Lead deleted');
    } catch (err) {
      flashMsg(`Delete failed: ${(err as Error).message}`);
    }
  };

  const exportLeads = () => {
    exportCsv(
      `slasa-leads-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Name', 'Email', 'Phone', 'Status', 'Source', 'Type', 'Assigned To', 'Course Interest', 'Created'],
      filtered.map((l) => [
        l.name,
        l.email,
        l.phone ?? l.mobileNo ?? '',
        l.status,
        l.source ?? '',
        l.type ?? '',
        l.assignedTo ?? '',
        l.courseInterest ?? l.courses ?? '',
        l.createdAt ? new Date(l.createdAt.seconds * 1000).toISOString() : '',
      ])
    );
    logAudit('lead.exported', 'leads', undefined, `exported ${filtered.length} leads`);
  };

  return (
    <div className="space-y-8">
      <PageHeader title="Lead Management" subtitle="Track and convert prospective students — enquiries, registrations and contact-form messages.">
        <ExportButton onClick={exportLeads} />
      </PageHeader>

      <Flash message={flash} />

      <div className="bg-white border border-neutral-200 p-1.5 rounded-2xl flex items-center flex-wrap gap-1 w-fit">
        {(['all', ...STATUSES] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${
              filter === f ? 'bg-primary text-white shadow-md' : 'text-neutral-400 hover:text-neutral-600'
            }`}
          >
            {f}
          </button>
        ))}
        <span className="px-4 text-xs font-bold text-neutral-300">
          {filtered.length}/{leads.items.length}
        </span>
      </div>

      <DataTableCard>
        <div className="p-8 border-b border-neutral-100">
          <div className="relative w-full max-w-md">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" size={18} />
            <input
              id="lead-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, email, phone or source…"
              className="w-full bg-neutral-100 border-none rounded-2xl pl-12 pr-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 transition-all"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <TableHead cols={['Student Info', 'Contact', 'Status', 'Assigned', 'Created', 'Actions']} alignRight />
            <tbody className="divide-y divide-neutral-100">
              {leads.loading ? (
                <tr><td colSpan={6}><Loading /></td></tr>
              ) : leads.error ? (
                <tr><td colSpan={6} className="p-8"><ErrorPanel message={leads.error} /></td></tr>
              ) : filtered.length > 0 ? filtered.map((lead) => (
                <tr key={lead.id} className="hover:bg-neutral-50 transition-all">
                  <td className="px-6 md:px-8 py-6">
                    <div className="flex items-center space-x-4">
                      <div className="w-12 h-12 rounded-2xl bg-primary/10 flex items-center justify-center font-black text-primary text-lg">
                        {(lead.name || '?').charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <p className="font-bold text-neutral-900">{lead.name}</p>
                        <p className="text-[10px] font-black text-neutral-400 uppercase tracking-widest">
                          {lead.type === 'teacher' ? 'Job Application' : lead.source || 'Website Form'}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 md:px-8 py-6">
                    <div className="space-y-1">
                      <div className="flex items-center space-x-2 text-neutral-500 text-sm font-medium">
                        <Mail size={14} className="text-neutral-300" />
                        <a href={`mailto:${lead.email}`} className="hover:text-primary hover:underline truncate max-w-[180px]">{lead.email}</a>
                      </div>
                      <div className="flex items-center space-x-2 text-neutral-500 text-sm font-medium">
                        <Phone size={14} className="text-neutral-300" />
                        <a href={`tel:${lead.phone || lead.mobileNo || ''}`} className="hover:text-primary">{lead.phone || lead.mobileNo || 'N/A'}</a>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 md:px-8 py-6">
                    <select
                      value={lead.status}
                      onChange={(e) => handleStatusChange(lead.id, lead.name, e.target.value as LeadStatus)}
                      className="px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest border-none focus:ring-2 focus:ring-primary/20 cursor-pointer bg-neutral-50"
                      aria-label={`Status for ${lead.name}`}
                    >
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                    <div className="mt-2"><StatusBadge status={lead.status} /></div>
                  </td>
                  <td className="px-6 md:px-8 py-6">
                    <select
                      value={lead.assignedTo ?? ''}
                      onChange={(e) => handleAssign(lead.id, lead.name, e.target.value)}
                      className="px-3 py-2 rounded-xl text-xs font-bold border-none bg-neutral-50 cursor-pointer max-w-[140px]"
                      aria-label={`Assignee for ${lead.name}`}
                    >
                      <option value="">Unassigned</option>
                      {staff.items.map((s) => (
                        <option key={s.id} value={s.id}>{s.displayName || s.email}</option>
                      ))}
                    </select>
                  </td>
                  <td className="px-6 md:px-8 py-6">
                    <div className="flex items-center space-x-2 text-neutral-400 text-sm font-medium">
                      <Calendar size={14} />
                      <span>{fmtDate(lead.createdAt)}</span>
                    </div>
                    {(lead.notes?.length ?? 0) > 0 && (
                      <p className="text-[10px] font-bold text-primary mt-1">{lead.notes!.length} note(s)</p>
                    )}
                  </td>
                  <td className="px-6 md:px-8 py-6">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        onClick={() => setNotesLead(lead)}
                        className="p-2 text-neutral-400 hover:text-primary hover:bg-primary/5 rounded-lg transition-all"
                        title="Internal notes"
                        aria-label={`Notes for ${lead.name}`}
                      >
                        <StickyNote size={18} />
                      </button>
                      <a
                        href={`mailto:${lead.email}?subject=Slasa Academy — your enquiry`}
                        className="p-2 text-neutral-400 hover:text-primary hover:bg-primary/5 rounded-lg transition-all inline-flex"
                        title="Email lead"
                        aria-label={`Email ${lead.name}`}
                      >
                        <Mail size={18} />
                      </a>
                      {isSuperAdmin && (
                        <button
                          onClick={() => handleDelete(lead)}
                          className="p-2 text-neutral-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all"
                          title="Delete lead (super admin)"
                          aria-label={`Delete ${lead.name}`}
                        >
                          <Trash2 size={18} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )) : (
                <tr>
                  <td colSpan={6}>
                    <EmptyState
                      message="No leads match your filters."
                      hint="Leads arrive from the registration form, contact form and free-assessment funnel."
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </DataTableCard>

      {/* Notes modal */}
      <Modal
        open={!!notesLead}
        onClose={() => setNotesLead(null)}
        title={notesLead ? `Notes — ${notesLead.name}` : ''}
        subtitle="Internal only. Parents never see these."
      >
        {notesLead && (
          <div className="space-y-6">
            <div className="space-y-4 max-h-72 overflow-y-auto pr-2">
              {(notesLead.notes ?? []).length === 0 && (
                <p className="text-sm text-neutral-400">No notes yet for this lead.</p>
              )}
              {(notesLead.notes ?? [])
                .slice()
                .sort((a, b) => b.at - a.at)
                .map((note) => (
                  <div key={note.id} className="bg-neutral-50 rounded-2xl p-4 border border-neutral-100">
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-xs font-black text-primary">{note.author}</p>
                      <p className="text-[10px] font-bold text-neutral-400 uppercase">{new Date(note.at).toLocaleString('en-GB')}</p>
                    </div>
                    <p className="text-sm text-neutral-700 leading-relaxed">{note.text}</p>
                  </div>
                ))}
            </div>
            <Field label="Add a note">
              <textarea
                rows={3}
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                maxLength={1000}
                className={inputCls}
                placeholder="e.g. Called back — parent wants a Tuesday slot for KS2 Maths…"
              />
            </Field>
            <div className="flex justify-end gap-3">
              <button onClick={() => setNotesLead(null)} className="px-6 py-3 text-sm font-bold text-neutral-500 hover:bg-neutral-100 rounded-2xl transition-all">
                Close
              </button>
              <button
                onClick={addNote}
                disabled={saving || !noteText.trim()}
                className="btn-primary px-8 py-3 text-sm"
              >
                {saving ? 'Saving…' : 'Add Note'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default Leads;
