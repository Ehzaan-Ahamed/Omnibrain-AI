import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, Download, KeyRound, ShieldCheck, Trash2, User as UserIcon } from 'lucide-react';
import { Badge, Button, Input, PageLoader, StatusBanner, Surface } from '@/components/ui/Primitives';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { ProviderInfo } from '@/types/api';
import { downloadTextFile, formatDateTime, providerColor } from '@/lib/utils';

type TabKey = 'providers' | 'profile' | 'sessions' | 'audit' | 'privacy';

export const SettingsPage: React.FC = () => {
  const { user, refreshUser, logout } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState<TabKey>('providers');
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [audit, setAudit] = useState<any[]>([]);
  const [keyInputs, setKeyInputs] = useState<Record<string, string>>({});
  const [testingPid, setTestingPid] = useState<string | null>(null);
  const [savingPid, setSavingPid] = useState<string | null>(null);

  const [fullName, setFullName] = useState(user?.full_name || '');
  const [jobTitle, setJobTitle] = useState(user?.job_title || '');
  const [delEmail, setDelEmail] = useState('');
  const [delPass, setDelPass] = useState('');

  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const loadAll = async () => {
    const [pRes, sRes, aRes] = await Promise.all([
      apiRequest<{ providers: ProviderInfo[] }>('/providers'),
      apiRequest('/settings/sessions'),
      apiRequest('/settings/audit'),
    ]);
    setProviders(pRes.providers);
    setSessions(sRes.items);
    setAudit(aRes.items);
  };

  useEffect(() => {
    loadAll()
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const saveProviderKey = async (pid: string) => {
    const apiKey = (keyInputs[pid] || '').trim();
    if (!apiKey) return;
    setSavingPid(pid);
    setMsg('');
    setError('');
    try {
      await apiRequest(`/providers/${pid}/credential`, {
        method: 'PUT',
        body: JSON.stringify({ api_key: apiKey, is_enabled: true }),
      });
      setKeyInputs((prev) => ({ ...prev, [pid]: '' }));
      setMsg(`Encrypted API key saved for ${pid}.`);
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSavingPid(null);
    }
  };

  const deleteProviderKey = async (pid: string) => {
    await apiRequest(`/providers/${pid}/credential`, { method: 'DELETE' });
    setMsg(`Removed stored key for ${pid}.`);
    await loadAll();
  };

  const testProvider = async (pid: string) => {
    setTestingPid(pid);
    setMsg('');
    setError('');
    try {
      const res = await apiRequest(`/providers/${pid}/test`, { method: 'POST' });
      setMsg(`${pid} health check: ${res.status} — ${res.message}`);
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setTestingPid(null);
    }
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    await apiRequest('/settings/profile', {
      method: 'PUT',
      body: JSON.stringify({ full_name: fullName, job_title: jobTitle }),
    });
    await refreshUser();
    setMsg('Profile updated.');
  };

  const revokeSession = async (id: string) => {
    await apiRequest(`/settings/sessions/${id}`, { method: 'DELETE' });
    await loadAll();
  };

  const exportAllData = async () => {
    const data = await apiRequest('/settings/export');
    downloadTextFile('omnibrain-workspace-export.json', JSON.stringify(data, null, 2), 'application/json');
  };

  const deleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/settings/delete-account', {
        method: 'POST',
        body: JSON.stringify({ confirm_email: delEmail, password: delPass }),
      });
      await logout();
      navigate('/');
    } catch (err: any) {
      setError(err.message);
    }
  };

  if (loading) return <PageLoader label="Loading security & provider vault..." />;

  const nav: Array<{ id: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'providers', label: 'Provider API Vault', icon: KeyRound },
    { id: 'profile', label: 'Profile & Role', icon: UserIcon },
    { id: 'sessions', label: 'Active Sessions', icon: ShieldCheck },
    { id: 'audit', label: 'Security Audit Log', icon: Activity },
    { id: 'privacy', label: 'Privacy & Data', icon: Download },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <Surface className="lg:col-span-3 p-3 space-y-1">
        {nav.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors ${
                tab === item.id ? 'bg-signal/12 text-signal border border-signal/25' : 'text-ink-muted hover:bg-panel border border-transparent'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </Surface>

      <div className="lg:col-span-9 space-y-4">
        {msg && <StatusBanner tone="success">{msg}</StatusBanner>}
        {error && <StatusBanner tone="error">{error}</StatusBanner>}

        {tab === 'providers' && (
          <div className="space-y-3">
            <StatusBanner tone="info" title="Encrypted Credential Vault">
              API keys are Fernet-encrypted at rest in the database and never returned in API responses after saving.
              You can also configure keys globally via environment variables listed in{' '}
              <code className="px-1.5 py-0.5 rounded bg-elevated font-mono text-[11px] text-signal">.env.example</code>.
            </StatusBanner>
            {providers.map((p) => (
              <Surface key={p.provider_id} className="p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: providerColor(p.provider_id) }} />
                    <div>
                      <div className="font-display font-semibold text-sm text-ink">{p.name}</div>
                      <div className="text-[11px] font-mono text-ink-subtle">env: {p.env_var}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={!p.configured ? 'neutral' : p.health_status === 'healthy' ? 'verified' : p.health_status === 'error' ? 'conflict' : 'caution'}>
                      {p.configured ? `${p.credential_source} · ${p.health_status}` : 'unconfigured'}
                    </Badge>
                    {p.key_hint && <span className="text-[11px] font-mono text-ink-subtle">{p.key_hint}</span>}
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <Input
                    type="password"
                    value={keyInputs[p.provider_id] || ''}
                    onChange={(e) => setKeyInputs((prev) => ({ ...prev, [p.provider_id]: e.target.value }))}
                    placeholder={`Enter ${p.name} API key to save/rotate...`}
                    className="font-mono text-xs"
                  />
                  <div className="flex gap-2 shrink-0">
                    <Button size="sm" loading={savingPid === p.provider_id} onClick={() => saveProviderKey(p.provider_id)} disabled={!keyInputs[p.provider_id]?.trim()}>
                      Save Key
                    </Button>
                    <Button size="sm" variant="secondary" loading={testingPid === p.provider_id} onClick={() => testProvider(p.provider_id)} disabled={!p.configured}>
                      Test
                    </Button>
                    {p.credential_source === 'user' && (
                      <Button size="sm" variant="danger" onClick={() => deleteProviderKey(p.provider_id)} aria-label={`Delete ${p.name} key`}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
                {p.health_message && (
                  <div className="text-[11px] text-ink-subtle font-mono">{p.health_message}</div>
                )}
              </Surface>
            ))}
          </div>
        )}

        {tab === 'profile' && (
          <Surface className="p-6 max-w-xl">
            <h3 className="font-display font-semibold text-base text-ink mb-4">Profile &amp; Workspace Identity</h3>
            <form onSubmit={saveProfile} className="space-y-4">
              <div>
                <label className="block text-xs text-ink-muted mb-1">Email (read-only)</label>
                <Input disabled value={user?.email || ''} className="opacity-70" />
              </div>
              <div>
                <label className="block text-xs text-ink-muted mb-1">Full Name</label>
                <Input required value={fullName} onChange={(e) => setFullName(e.target.value)} />
              </div>
              <div>
                <label className="block text-xs text-ink-muted mb-1">Job Title</label>
                <Input value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} />
              </div>
              <div className="text-xs text-ink-subtle font-mono">
                Role: {user?.role} · Organization: {user?.organization_name || 'Personal'}
              </div>
              <Button type="submit">Save Profile</Button>
            </form>
          </Surface>
        )}

        {tab === 'sessions' && (
          <Surface className="divide-y divide-line">
            <div className="px-5 py-3.5 text-sm font-display font-semibold text-ink">Active Auth Sessions</div>
            {sessions.map((s) => (
              <div key={s.id} className="px-5 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-ink flex items-center gap-2">
                    <span className="truncate max-w-md">{s.user_agent || 'API / Unknown client'}</span>
                    {s.is_current && <Badge tone="signal">Current</Badge>}
                    {s.revoked && <Badge tone="conflict">Revoked</Badge>}
                  </div>
                  <div className="text-[11px] font-mono text-ink-subtle mt-0.5">
                    IP: {s.ip_address} · Last active: {formatDateTime(s.last_active_at)}
                  </div>
                </div>
                {!s.revoked && !s.is_current && (
                  <Button size="sm" variant="danger" onClick={() => revokeSession(s.id)}>Revoke</Button>
                )}
              </div>
            ))}
          </Surface>
        )}

        {tab === 'audit' && (
          <Surface className="overflow-x-auto">
            <div className="px-5 py-3.5 border-b border-line text-sm font-display font-semibold text-ink">
              Security Audit Events
            </div>
            <table className="w-full text-xs text-left font-mono">
              <thead className="bg-panel border-b border-line text-[10px] uppercase text-ink-subtle">
                <tr>
                  <th className="px-4 py-2.5">Time</th>
                  <th className="px-3 py-2.5">Action</th>
                  <th className="px-3 py-2.5">Resource</th>
                  <th className="px-3 py-2.5">IP</th>
                  <th className="px-3 py-2.5">Severity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {audit.map((ev) => (
                  <tr key={ev.id}>
                    <td className="px-4 py-2.5 text-ink-subtle">{formatDateTime(ev.created_at)}</td>
                    <td className="px-3 py-2.5 text-ink">{ev.action}</td>
                    <td className="px-3 py-2.5 text-ink-muted">{ev.resource_type} {ev.resource_id?.slice(0, 8)}</td>
                    <td className="px-3 py-2.5 text-ink-subtle">{ev.ip_address}</td>
                    <td className="px-3 py-2.5">
                      <Badge tone={ev.severity === 'warning' || ev.severity === 'critical' ? 'caution' : 'neutral'}>{ev.severity}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Surface>
        )}

        {tab === 'privacy' && (
          <div className="space-y-5 max-w-xl">
            <Surface className="p-5 space-y-3">
              <h3 className="font-display font-semibold text-sm text-ink">Export Workspace Data</h3>
              <p className="text-xs text-ink-muted">
                Download your comparisons, debates, research notebooks, and benchmark summaries as JSON.
                Encrypted API keys are intentionally excluded from exports.
              </p>
              <Button size="sm" variant="secondary" onClick={exportAllData}>
                <Download className="w-3.5 h-3.5" /> Download JSON Export
              </Button>
            </Surface>

            <Surface className="p-5 space-y-3 border-conflict/30">
              <h3 className="font-display font-semibold text-sm text-conflict">Delete Account</h3>
              <p className="text-xs text-ink-muted">
                Permanently removes your account, sessions, provider credentials, comparisons, benchmarks, and research projects.
              </p>
              <form onSubmit={deleteAccount} className="space-y-2.5">
                <Input required type="email" value={delEmail} onChange={(e) => setDelEmail(e.target.value)} placeholder={`Type ${user?.email} to confirm`} />
                <Input required type="password" value={delPass} onChange={(e) => setDelPass(e.target.value)} placeholder="Confirm password" />
                <Button type="submit" variant="danger" size="sm">Permanently Delete Account</Button>
              </form>
            </Surface>
          </div>
        )}
      </div>
    </div>
  );
};
