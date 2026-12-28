import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, KeyRound, ShieldCheck } from 'lucide-react';
import { OmniLogo } from '@/components/ui/Logo';
import { Button, Input, StatusBanner } from '@/components/ui/Primitives';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';

const AuthShell: React.FC<{ title: string; subtitle: string; children: React.ReactNode }> = ({
  title,
  subtitle,
  children,
}) => (
  <div className="min-h-screen bg-canvas grid grid-cols-1 lg:grid-cols-12">
    <div className="hidden lg:flex lg:col-span-6 flex-col justify-between p-12 border-r border-line bg-surface lab-grid-bg relative overflow-hidden">
      <Link to="/" className="relative z-10">
        <OmniLogo size={30} />
      </Link>
      <div className="relative z-10 max-w-lg space-y-5">
        <div className="text-xs font-semibold uppercase tracking-wider text-signal">
          Enterprise Evaluation Workspace
        </div>
        <h2 className="font-display text-4xl font-bold leading-[1.1] tracking-tight text-ink">
          Interrogate multiple AI models. Audit every conclusion.
        </h2>
        <p className="text-sm text-ink-muted leading-relaxed">
          All provider API keys are Fernet-encrypted at rest. Sessions use revocable server-side tokens with
          full audit logging.
        </p>
        <div className="grid grid-cols-2 gap-3 pt-2">
          {[
            '8 Provider Adapters',
            'Deterministic Benchmarks',
            'Claim & Conflict Ledger',
            'Isolated Auth Sessions',
          ].map((item) => (
            <div key={item} className="flex items-center gap-2 text-xs text-ink-muted font-medium">
              <ShieldCheck className="w-4 h-4 text-verified shrink-0" />
              <span>{item}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="relative z-10 text-xs text-ink-subtle">
        OmniBrain Lab · Multi-Model Intelligence Platform
      </div>
    </div>

    <div className="lg:col-span-6 flex items-center justify-center p-6 sm:p-10">
      <div className="w-full max-w-md space-y-6">
        <div className="lg:hidden mb-4">
          <Link to="/">
            <OmniLogo size={26} />
          </Link>
        </div>
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink tracking-tight">{title}</h1>
          <p className="text-sm text-ink-muted mt-1">{subtitle}</p>
        </div>
        {children}
      </div>
    </div>
  </div>
);

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email, password);
      navigate('/dashboard');
    } catch (err: any) {
      setError(err.message || 'Sign in failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Sign in to your lab" subtitle="Access your evaluations, benchmarks, and encrypted provider vault.">
      {error && <StatusBanner tone="error">{error}</StatusBanner>}
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-ink-muted mb-1.5">Work Email</label>
          <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="researcher@company.com" />
        </div>
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-medium text-ink-muted">Password</label>
            <Link to="/forgot-password" className="text-xs text-signal hover:underline">Forgot password?</Link>
          </div>
          <Input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••••••" />
        </div>
        <Button type="submit" loading={loading} size="lg" className="w-full">
          Sign in <ArrowRight className="w-4 h-4" />
        </Button>
      </form>
      <p className="text-xs text-center text-ink-muted">
        No account yet?{' '}
        <Link to="/register" className="text-signal font-medium hover:underline">Create an evaluation workspace</Link>
      </p>
    </AuthShell>
  );
};

export const RegisterPage: React.FC = () => {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [orgName, setOrgName] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await register({
        full_name: fullName,
        email,
        password,
        organization_name: orgName || undefined,
        job_title: jobTitle || undefined,
      });
      navigate('/dashboard');
    } catch (err: any) {
      setError(err.message || 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Create your workspace" subtitle="Start benchmarking and comparing models with real API persistence.">
      {error && <StatusBanner tone="error">{error}</StatusBanner>}
      <form onSubmit={onSubmit} className="space-y-3.5">
        <div>
          <label className="block text-xs font-medium text-ink-muted mb-1">Full Name</label>
          <Input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Dr. Maya Lin" />
        </div>
        <div>
          <label className="block text-xs font-medium text-ink-muted mb-1">Work Email</label>
          <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="maya@company.com" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-ink-muted mb-1">Organization (optional)</label>
            <Input value={orgName} onChange={(e) => setOrgName(e.target.value)} placeholder="Helios AI Lab" />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-muted mb-1">Role / Title (optional)</label>
            <Input value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} placeholder="ML Architect" />
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-ink-muted mb-1">Password (min 8 chars)</label>
          <Input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Strong password" />
        </div>
        <Button type="submit" loading={loading} size="lg" className="w-full mt-2">
          Create Workspace <ArrowRight className="w-4 h-4" />
        </Button>
      </form>
      <p className="text-xs text-center text-ink-muted">
        Already registered?{' '}
        <Link to="/login" className="text-signal font-medium hover:underline">Sign in</Link>
      </p>
    </AuthShell>
  );
};

export const ForgotPasswordPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
        skipAuth: true,
      });
      setResult(res);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Reset your password" subtitle="Request a single-use password reset token.">
      {error && <StatusBanner tone="error">{error}</StatusBanner>}
      {result ? (
        <div className="space-y-4">
          <StatusBanner tone="info" title="Reset request processed">
            {result.message}
            {result.dev_reset_token && (
              <div className="mt-3 p-2.5 rounded bg-canvas border border-line font-mono text-[11px] break-all text-signal">
                Dev Reset Token (SMTP not configured): {result.dev_reset_token}
              </div>
            )}
          </StatusBanner>
          <Link to={result.dev_reset_token ? `/reset-password?token=${encodeURIComponent(result.dev_reset_token)}` : '/reset-password'}>
            <Button className="w-full">
              <KeyRound className="w-4 h-4" /> Continue to Password Reset
            </Button>
          </Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="researcher@company.com" />
          <Button type="submit" loading={loading} size="lg" className="w-full">Request Reset Token</Button>
        </form>
      )}
      <Link to="/login" className="block text-xs text-center text-ink-muted hover:text-ink">
        Back to sign in
      </Link>
    </AuthShell>
  );
};

export const ResetPasswordPage: React.FC = () => {
  const params = new URLSearchParams(window.location.search);
  const [token, setToken] = useState(params.get('token') || '');
  const [newPassword, setNewPassword] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await apiRequest('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, new_password: newPassword }),
        skipAuth: true,
      });
      setDone(true);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Set a new password" subtitle="Completing reset revokes all prior active sessions.">
      {error && <StatusBanner tone="error">{error}</StatusBanner>}
      {done ? (
        <div className="space-y-4">
          <StatusBanner tone="success" title="Password updated">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-verified" /> You can now sign in with your new password.
            </span>
          </StatusBanner>
          <Link to="/login"><Button className="w-full">Go to Sign in</Button></Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-ink-muted mb-1">Reset Token</label>
            <Input required value={token} onChange={(e) => setToken(e.target.value)} placeholder="Paste token" className="font-mono text-xs" />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-muted mb-1">New Password (min 8 chars)</label>
            <Input type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="New strong password" />
          </div>
          <Button type="submit" loading={loading} size="lg" className="w-full">Update Password</Button>
        </form>
      )}
    </AuthShell>
  );
};
