import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../firebase';

/**
 * Client-side audit trail. Fire-and-forget: failures are swallowed
 * so an audit hiccup never blocks the admin action itself.
 * Tamper-proof logging would require Cloud Functions (see report).
 */
export async function logAudit(
  action: string,
  entity: string,
  entityId?: string,
  summary?: string
): Promise<void> {
  try {
    const user = auth.currentUser;
    if (!user) return;
    await addDoc(collection(db, 'audit_log'), {
      actorId: user.uid,
      actorEmail: user.email ?? '',
      actorName: user.displayName ?? (user.email ?? '').split('@')[0],
      action,
      entity,
      entityId: entityId ?? null,
      summary: summary ?? '',
      at: serverTimestamp(),
    });
  } catch {
    /* non-blocking */
  }
}
