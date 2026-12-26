import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  signInWithPopup,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
} from 'firebase/auth';
import { auth, db } from '../firebase';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { ShieldCheck, Mail, Lock, ArrowRight, Loader2, User, Sparkles, GraduationCap } from 'lucide-react';
import { motion } from 'motion/react';

/**
 * SECURITY CHANGES vs v1:
 *  - Removed the public "Quick Verify" demo-account seeder, which
 *    provisioned admin@example.com / password123 as super_admin on
 *    the LIVE database. Anyone could click it.
 *  - Removed the "Owner Auto-Admin" one-click button.
 *  - Self sign-up is limited to student/parent. Staff, teacher and
 *    admin accounts are provisioned by an existing super_admin
 *    (Users & Roles) or by the owner Google sign-in bootstrap.
 */
const Login = () => {
  const [activeTab, setActiveTab] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<'student' | 'parent'>('student');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  const friendlyError = (err: { code?: string; message?: string }): string => {
    switch (err.code) {
      case 'auth/email-already-in-use':
        return 'This email address is already registered. Try logging in instead.';
      case 'auth/weak-password':
        return 'Password should be at least 6 characters.';
      case 'auth/user-not-found':
      case 'auth/wrong-password':
      case 'auth/invalid-credential':
        return 'Invalid email or password.';
      case 'auth/invalid-email':
        return 'Please enter a valid email address.';
      case 'auth/too-many-requests':
        return 'Too many attempts. Please wait a moment and try again.';
      case 'auth/popup-closed-by-user':
        return 'Google sign-in was cancelled.';
      default:
        return err.message ?? 'Something went wrong. Please try again.';
    }
  };

  const ensureProfile = async (user: { uid: string; email: string | null; displayName: string | null }, fallbackRole: 'student' | 'parent' | 'super_admin') => {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        email: user.email ?? '',
        displayName: user.displayName || (user.email ?? 'Member').split('@')[0],
        role: fallbackRole,
        createdAt: serverTimestamp(),
      });
    }
    return snap.exists() ? (snap.data().role as string) : fallbackRole;
  };

  const handleGoogleLogin = async () => {
    setLoading(true);
    setError(null);
    try {
      const provider = new GoogleAuthProvider();
      const result = await signInWithPopup(auth, provider);
      const user = result.user;
      // The verified owner account bootstraps itself as super_admin
      // (mirrored in Firestore rules); everyone else joins as student.
      const isOwner = user.email === 'clicktaketechnologies@gmail.com' && user.emailVerified;
      await ensureProfile(user, isOwner ? 'super_admin' : 'student');
      navigate('/admin');
    } catch (err) {
      setError(friendlyError(err as { code?: string; message?: string }));
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      if (activeTab === 'signin') {
        await signInWithEmailAndPassword(auth, email.trim(), password);
        navigate('/admin');
      } else {
        if (password.length < 6) {
          setError('Password should be at least 6 characters.');
          return;
        }
        const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await ensureProfile(result.user, role);
        navigate('/admin');
      }
    } catch (err) {
      setError(friendlyError(err as { code?: string; message?: string }));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-neutral-50 px-4 py-28 relative overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-br from-primary/5 via-brand-orange/5 to-secondary/5 z-0"></div>

      <div className="max-w-5xl w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-center relative z-10">
        {/* Left Side: Promo Panel */}
        <div className="lg:col-span-5 text-left space-y-6 hidden lg:block pr-6">
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            className="inline-flex items-center space-x-2 bg-primary/10 text-primary px-4 py-2 rounded-full text-xs font-black uppercase tracking-wider"
          >
            <Sparkles size={14} />
            <span>Slasa Academy Portal</span>
          </motion.div>

          <motion.h2
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.1 }}
            className="text-4xl font-black text-primary tracking-tight leading-tight"
          >
            Empowering <span className="text-secondary">Students</span> and Educators Alike
          </motion.h2>

          <motion.p
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.2 }}
            className="text-neutral-500 font-medium leading-relaxed"
          >
            Access personalized lessons, submit homework online, receive expert tutor reviews, and track student visual galleries through our robust educational management platform.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.3 }}
            className="space-y-4 pt-4 border-t border-neutral-200"
          >
            <div className="flex items-start space-x-3">
              <div className="bg-white p-2.5 rounded-xl shadow-sm border border-neutral-100 mt-1">
                <GraduationCap className="text-secondary" size={18} />
              </div>
              <div>
                <h4 className="font-bold text-neutral-800 text-sm">Personalized Learning</h4>
                <p className="text-xs text-neutral-400">Lessons structured strictly by educational levels.</p>
              </div>
            </div>

            <div className="flex items-start space-x-3">
              <div className="bg-white p-2.5 rounded-xl shadow-sm border border-neutral-100 mt-1">
                <ShieldCheck className="text-primary" size={18} />
              </div>
              <div>
                <h4 className="font-bold text-neutral-800 text-sm">Role-Based Access</h4>
                <p className="text-xs text-neutral-400">Secure dashboards for Admins, Teachers, Students, and Parents.</p>
              </div>
            </div>
          </motion.div>
        </div>

        {/* Right Side: Auth Form */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="lg:col-span-7 bg-white rounded-[3rem] shadow-2xl border border-neutral-100 p-8 md:p-10"
        >
          <div className="flex border-b border-neutral-100 mb-8">
            <button
              onClick={() => { setActiveTab('signin'); setError(null); }}
              className={`flex-1 pb-4 text-sm font-black uppercase tracking-wider border-b-2 transition-all ${
                activeTab === 'signin' ? 'border-primary text-primary' : 'border-transparent text-neutral-400 hover:text-neutral-600'
              }`}
            >
              Sign In
            </button>
            <button
              onClick={() => { setActiveTab('signup'); setError(null); }}
              className={`flex-1 pb-4 text-sm font-black uppercase tracking-wider border-b-2 transition-all ${
                activeTab === 'signup' ? 'border-primary text-primary' : 'border-transparent text-neutral-400 hover:text-neutral-600'
              }`}
            >
              Sign Up
            </button>
          </div>

          <div className="text-center mb-8">
            <h1 className="text-2xl font-black text-primary tracking-tight mb-2">
              {activeTab === 'signin' ? 'Sign In to Your Account' : 'Create an Account'}
            </h1>
            <p className="text-sm text-neutral-500 font-medium">
              {activeTab === 'signin'
                ? 'Enter your details below to continue'
                : 'Join our academy community as a student or parent'}
            </p>
          </div>

          {error && (
            <div role="alert" className="bg-red-50 border border-red-100 text-red-600 p-4 rounded-2xl mb-6 text-sm font-bold flex items-start space-x-2">
              <span aria-hidden>!</span>
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleEmailAuth} className="space-y-5">
            {activeTab === 'signup' && (
              <div className="space-y-1.5">
                <label htmlFor="login-name" className="text-[10px] font-black uppercase tracking-widest text-neutral-400 ml-4">Full Name</label>
                <div className="relative">
                  <User className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" size={18} />
                  <input
                    id="login-name"
                    type="text"
                    required
                    maxLength={100}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full bg-neutral-100 border-none rounded-2xl pl-12 pr-4 py-3.5 text-sm focus:ring-2 focus:ring-primary/20 transition-all outline-none"
                    placeholder="Enter full name"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="login-email" className="text-[10px] font-black uppercase tracking-widest text-neutral-400 ml-4">Email Address</label>
              <div className="relative">
                <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" size={18} />
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-neutral-100 border-none rounded-2xl pl-12 pr-4 py-3.5 text-sm focus:ring-2 focus:ring-primary/20 transition-all outline-none"
                  placeholder="name@example.com"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="login-password" className="text-[10px] font-black uppercase tracking-widest text-neutral-400 ml-4">Password</label>
              <div className="relative">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" size={18} />
                <input
                  id="login-password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete={activeTab === 'signin' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-neutral-100 border-none rounded-2xl pl-12 pr-4 py-3.5 text-sm focus:ring-2 focus:ring-primary/20 transition-all outline-none"
                  placeholder="••••••••"
                />
              </div>
            </div>

            {activeTab === 'signup' && (
              <div className="space-y-2">
                <span className="text-[10px] font-black uppercase tracking-widest text-neutral-400 ml-4">I am a…</span>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { value: 'student', label: 'Student' },
                    { value: 'parent', label: 'Parent' },
                  ].map((r) => (
                    <button
                      key={r.value}
                      type="button"
                      onClick={() => setRole(r.value as 'student' | 'parent')}
                      className={`py-3 px-2 rounded-xl text-xs font-bold transition-all border ${
                        role === r.value
                          ? 'bg-primary text-white border-primary shadow-md shadow-primary/10'
                          : 'bg-neutral-50 text-neutral-600 border-neutral-100 hover:bg-neutral-100'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-neutral-400 leading-relaxed px-1">
                  Staff, teacher and admin accounts are provisioned internally by the academy —
                  please contact the office if you need one.
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full py-4 text-base shadow-xl shadow-secondary/20 flex items-center justify-center space-x-2 transition-transform active:scale-95"
            >
              {loading ? <Loader2 className="animate-spin" size={20} /> : (
                <>
                  <span>{activeTab === 'signin' ? 'Sign In' : 'Sign Up'}</span>
                  <ArrowRight size={20} />
                </>
              )}
            </button>
          </form>

          <div className="relative my-8">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-neutral-100"></div>
            </div>
            <div className="relative flex justify-center text-xs uppercase tracking-widest font-black text-neutral-400">
              <span className="bg-white px-4">Or sign in with</span>
            </div>
          </div>

          <button
            onClick={handleGoogleLogin}
            disabled={loading}
            className="w-full bg-white border border-neutral-200 rounded-2xl py-3.5 flex items-center justify-center space-x-3 hover:bg-neutral-50 transition-all shadow-sm"
          >
            <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" className="w-5 h-5" alt="" />
            <span className="font-bold text-sm text-neutral-700">Google Account</span>
          </button>

          <p className="mt-8 text-center text-xs text-neutral-400 leading-relaxed">
            Trouble signing in? Contact the academy office on 0115 916 8231 or email
            <a href="mailto:info@slasa.co.uk" className="text-primary font-bold hover:underline ml-1">info@slasa.co.uk</a>.
          </p>
        </motion.div>
      </div>
    </div>
  );
};

export default Login;
