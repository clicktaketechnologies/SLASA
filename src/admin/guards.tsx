import React from 'react';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Role } from '../types';
import { Loading } from './ui';

/**
 * Route-level RBAC guard for admin pages. Renders an access-denied
 * panel (inside the admin shell) when the signed-in role is not
 * permitted. The real enforcement lives in Firestore rules — this
 * keeps honest users out of screens they cannot write to anyway.
 */
export const GuardedPage: React.FC<{
  roles: Role[];
  component: React.ComponentType;
}> = ({ roles, component: Page }) => {
  const { role, loading } = useAuth();

  if (loading) return <Loading />;
  if (!role || !roles.includes(role)) {
    return (
      <div className="max-w-xl">
        <div className="bg-white p-10 rounded-[3rem] border border-neutral-100 shadow-sm text-center">
          <div className="bg-orange-50 text-orange-600 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-6">
            <ShieldAlert size={30} />
          </div>
          <h2 className="text-xl font-black text-neutral-900 mb-2">Access Restricted</h2>
          <p className="text-sm text-neutral-500 leading-relaxed">
            Your role{role ? ` (${role.replace('_', ' ')})` : ''} doesn't have permission for this area.
            Contact a super admin if you believe this is a mistake.
          </p>
        </div>
      </div>
    );
  }
  return <Page />;
};
