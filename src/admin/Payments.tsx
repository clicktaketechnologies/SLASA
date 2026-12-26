import React, { useMemo, useState } from 'react';
import { Wallet, Search, Pencil, Trash2, Plus, CheckCircle, Receipt } from 'lucide-react';
import { collection, query, orderBy, doc, setDoc, updateDoc, deleteDoc, serverTimestamp, Timestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { logAudit } from '../lib/audit';
import { exportCsv, fmtDate, fmtMoney, isOverdue } from '../lib/format';
import {
  useLiveQuery,
  PageHeader,
  DataTableCard,
  TableHead,
  StatCard,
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
  selectCls,
  areaCls,
} from './ui';
import { PaymentRecord, PaymentStatus } from '../types';

interface FormState {
  studentId: string;
  studentName: string;
  description: string;
  amount: string;
  dueDate: string;
  status: PaymentStatus;
  method: string;
  reference: string;
}

const Payments: React.FC = () => {
  const { isAdmin } = useAuth();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | PaymentStatus>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PaymentRecord | null>(null);
  const [form, setForm] = useState<FormState>({
    studentId: '',
    studentName: '',
    description: '',
    amount: '',
    dueDate: '',
    status: 'pending',
    method: '',
    reference: '',
  });
  const [saving, setSaving] = useState(false);
  const [flash, flashMsg] = useFlash();

  const payments = useLiveQuery<PaymentRecord>(
    () => query(collection(db, 'payments'), orderBy('dueDate', 'desc')),
    []
  );

  const students = useLiveQuery<{ id: string; name: string }>(
    () => query(collection(db, 'students'), orderBy('name', 'asc')),
    []
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.items.filter((p) => {
      const effStatus: PaymentStatus = isOverdue(p) ? 'overdue' : p.status;
      if (filter !== 'all' && effStatus !== filter) return false;
      if (!q) return true;
      return [p.studentName, p.description, p.reference].filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
    });
  }, [payments.items, search, filter]);

  const totals = useMemo(() => {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const collected = payments.items
      .filter((p) => p.status === 'paid' && (p.paidAt?.seconds ?? 0) * 1000 >= monthStart)
      .reduce((s, p) => s + (p.amount || 0), 0);
    const outstanding = payments.items.filter((p) => p.status !== 'paid').reduce((s, p) => s + (p.amount || 0), 0);
    const overdueCount = payments.items.filter((p) => isOverdue(p)).length;
    return { collected, outstanding, overdueCount };
  }, [payments.items]);

  const effStatus = (p: PaymentRecord): PaymentStatus => (isOverdue(p) ? 'overdue' : p.status);

  const openCreate = () => {
    setEditing(null);
    const d = new Date();
    d.setDate(d.getDate() + 14);
    setForm({
      studentId: '',
      studentName: '',
      description: '',
      amount: '',
      dueDate: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
      status: 'pending',
      method: 'bank_transfer',
      reference: '',
    });
    setModalOpen(true);
  };

  const openEdit = (p: PaymentRecord) => {
    setEditing(p);
    const d = p.dueDate?.seconds ? new Date(p.dueDate.seconds * 1000) : new Date();
    setForm({
      studentId: p.studentId,
      studentName: p.studentName,
      description: p.description,
      amount: String(p.amount ?? ''),
      dueDate: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
      status: p.status,
      method: p.method ?? '',
      reference: p.reference ?? '',
    });
    setModalOpen(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(form.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      flashMsg('Enter a valid amount.');
      return;
    }
    setSaving(true);
    try {
      const data = {
        studentId: form.studentId,
        studentName: form.studentName,
        description: form.description.trim() || 'Tuition fees',
        amount,
        dueDate: Timestamp.fromDate(new Date(form.dueDate)),
        status: form.status,
        method: form.method,
        reference: form.reference.trim(),
        paidAt: form.status === 'paid' ? (editing?.paidAt ?? Timestamp.now()) : null,
      };
      if (editing) {
        await setDoc(doc(db, 'payments', editing.id), data, { merge: true });
        await logAudit('payment.updated', 'payments', editing.id, `${form.studentName}: ${fmtMoney(amount)} (${form.status})`);
      } else {
        await setDoc(doc(db, 'payments', `pay-${Date.now().toString(36)}`), { ...data, createdAt: serverTimestamp() });
        await logAudit('payment.created', 'payments', undefined, `${form.studentName}: ${fmtMoney(amount)} (${form.status})`);
      }
      flashMsg('Payment record saved');
      setModalOpen(false);
    } catch (err) {
      flashMsg(`Save failed: ${(err as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  const markPaid = async (p: PaymentRecord) => {
    try {
      await updateDoc(doc(db, 'payments', p.id), { status: 'paid', paidAt: Timestamp.now() });
      await logAudit('payment.marked_paid', 'payments', p.id, `${p.studentName}: ${fmtMoney(p.amount)}`);
      flashMsg(`${p.studentName}'s fee marked paid`);
    } catch (err) {
      flashMsg(`Update failed: ${(err as Error).message}`);
    }
  };

  const remove = async (p: PaymentRecord) => {
    if (!window.confirm(`Delete the ${fmtMoney(p.amount)} record for ${p.studentName}?`)) return;
    try {
      await deleteDoc(doc(db, 'payments', p.id));
      await logAudit('payment.deleted', 'payments', p.id, `deleted ${p.studentName} ${fmtMoney(p.amount)}`);
      flashMsg('Record deleted');
    } catch (err) {
      flashMsg(`Delete failed: ${(err as Error).message}`);
    }
  };

  const exportPayments = () =>
    exportCsv(
      `slasa-payments-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Student', 'Description', 'Amount (GBP)', 'Status', 'Due Date', 'Paid At', 'Method', 'Reference'],
      filtered.map((p) => [
        p.studentName,
        p.description,
        p.amount?.toFixed(2) ?? '',
        effStatus(p),
        p.dueDate ? new Date(p.dueDate.seconds * 1000).toISOString().slice(0, 10) : '',
        p.paidAt ? new Date(p.paidAt.seconds * 1000).toISOString().slice(0, 10) : '',
        p.method ?? '',
        p.reference ?? '',
      ])
    );

  return (
    <div className="space-y-8">
      <PageHeader title="Payments & Billing" subtitle="Fee records per student with paid / pending / overdue tracking.">
        <ExportButton onClick={exportPayments} />
        {isAdmin && (
          <button onClick={openCreate} className="btn-primary px-6 py-2.5 text-sm font-bold shadow-lg shadow-secondary/20 flex items-center space-x-2">
            <Plus size={16} />
            <span>Add Fee Record</span>
          </button>
        )}
      </PageHeader>

      <Flash message={flash} />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
        <StatCard title="Collected This Month" value={fmtMoney(totals.collected)} icon={Wallet} tone="green" hint="payments marked paid" />
        <StatCard title="Outstanding" value={fmtMoney(totals.outstanding)} icon={Receipt} tone="orange" hint="pending + overdue" />
        <StatCard title="Overdue Records" value={totals.overdueCount} icon={CheckCircle} tone="red" hint="pending past due date" />
      </div>

      <div className="bg-white border border-neutral-200 p-1.5 rounded-2xl flex items-center flex-wrap gap-1 w-fit">
        {(['all', 'paid', 'pending', 'overdue'] as const).map((f) => (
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
        <span className="px-4 text-xs font-bold text-neutral-300">{filtered.length}/{payments.items.length}</span>
      </div>

      <DataTableCard>
        <div className="p-8 border-b border-neutral-100">
          <div className="relative w-full max-w-md">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" size={18} />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by student or description…"
              className="w-full bg-neutral-100 border-none rounded-2xl pl-12 pr-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 transition-all"
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <TableHead cols={['Student', 'Description', 'Amount', 'Status', 'Due', 'Actions']} alignRight />
            <tbody className="divide-y divide-neutral-100">
              {payments.loading ? (
                <tr><td colSpan={6}><Loading /></td></tr>
              ) : payments.error ? (
                <tr><td colSpan={6} className="p-8"><ErrorPanel message={payments.error} /></td></tr>
              ) : filtered.length > 0 ? filtered.map((p) => (
                <tr key={p.id} className="hover:bg-neutral-50 transition-all">
                  <td className="px-6 md:px-8 py-6">
                    <p className="font-bold text-neutral-900">{p.studentName}</p>
                    <p className="text-[10px] font-black text-neutral-400 uppercase tracking-widest">{p.reference || p.method || '—'}</p>
                  </td>
                  <td className="px-6 md:px-8 py-6 text-sm text-neutral-500 font-medium max-w-[220px]">{p.description}</td>
                  <td className="px-6 md:px-8 py-6 text-lg font-black text-neutral-900">{fmtMoney(p.amount)}</td>
                  <td className="px-6 md:px-8 py-6"><StatusBadge status={effStatus(p)} /></td>
                  <td className="px-6 md:px-8 py-6 text-sm text-neutral-400 font-medium">
                    {fmtDate(p.dueDate)}
                    {p.paidAt && <p className="text-[10px] text-green-500 font-black uppercase mt-1">paid {fmtDate(p.paidAt)}</p>}
                  </td>
                  <td className="px-6 md:px-8 py-6">
                    <div className="flex items-center justify-end gap-2">
                      {p.status !== 'paid' && isAdmin && (
                        <button
                          onClick={() => markPaid(p)}
                          className="px-3 py-2 rounded-xl bg-green-50 text-green-600 text-[10px] font-black uppercase tracking-widest hover:bg-green-100 transition-all inline-flex items-center gap-1"
                        >
                          <CheckCircle size={12} /> Mark Paid
                        </button>
                      )}
                      <button
                        onClick={() => openEdit(p)}
                        disabled={!isAdmin}
                        className="p-2 text-neutral-400 hover:text-primary hover:bg-primary/5 rounded-lg transition-all disabled:opacity-30"
                        aria-label="Edit payment"
                      >
                        <Pencil size={18} />
                      </button>
                      <button
                        onClick={() => remove(p)}
                        disabled={!isAdmin}
                        className="p-2 text-neutral-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all disabled:opacity-30"
                        aria-label="Delete payment"
                      >
                        <Trash2 size={18} />
                      </button>
                    </div>
                  </td>
                </tr>
              )) : (
                <tr>
                  <td colSpan={6}>
                    <EmptyState message="No fee records yet." hint="Create one per student per month — the dashboard revenue tiles read from here." />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </DataTableCard>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Fee Record' : 'Add Fee Record'}
        subtitle="Recurring monthly fees, one-off payments or adjustments."
      >
        <form onSubmit={save} className="space-y-6">
          <Field label="Student">
            <select
              required
              value={form.studentId}
              onChange={(e) => {
                const s = students.items.find((x) => x.id === e.target.value);
                setForm({ ...form, studentId: e.target.value, studentName: s?.name ?? form.studentName });
              }}
              className={selectCls}
            >
              <option value="">Select a student…</option>
              {students.items.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
              {editing && students.items.length === 0 && <option value={form.studentId}>{form.studentName}</option>}
            </select>
          </Field>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Field label="Amount (£)">
              <input required type="number" min="1" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className={inputCls} placeholder="e.g. 155" />
            </Field>
            <Field label="Due date">
              <input required type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Status">
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as PaymentStatus })} className={selectCls}>
                <option value="pending">Pending</option>
                <option value="paid">Paid</option>
                <option value="overdue">Overdue</option>
              </select>
            </Field>
            <Field label="Method">
              <select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })} className={selectCls}>
                <option value="bank_transfer">Bank transfer</option>
                <option value="cash">Cash</option>
                <option value="card">Card</option>
                <option value="childcare_voucher">Childcare voucher / Tax-Free</option>
                <option value="">Other / unknown</option>
              </select>
            </Field>
          </div>
          <Field label="Description">
            <input maxLength={300} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputCls} placeholder="e.g. February — KS2 Maths & English (2 hrs/wk)" />
          </Field>
          <Field label="Reference (optional)">
            <input maxLength={120} value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} className={inputCls} placeholder="Invoice / receipt number" />
          </Field>
          <div className="flex justify-end gap-3 pt-2 border-t border-neutral-100">
            <button type="button" onClick={() => setModalOpen(false)} className="px-6 py-3 text-sm font-bold text-neutral-500 hover:bg-neutral-100 rounded-2xl transition-all">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary px-8 py-3 text-sm">
              {saving ? 'Saving…' : 'Save Record'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default Payments;
