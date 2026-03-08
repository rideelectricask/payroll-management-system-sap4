import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/authContext';
import { LogIn, User, Mail, Loader2, AlertCircle, Clock, X, ChevronDown } from 'lucide-react';

const STORAGE_KEY = 'pms_saved_accounts';
const MAX_SAVED = 5;

const GLOBAL_CSS = `
  @import url('https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600;9..40,700&display=swap');
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'DM Sans', sans-serif; -webkit-font-smoothing: antialiased; }
  @keyframes fadeUp { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
  @keyframes fadeIn { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: translateY(0); } }
  @keyframes spin { to { transform: rotate(360deg); } }
  .pl-card { animation: fadeUp 0.3s ease; }
  .pl-input { transition: border-color 0.15s; }
  .pl-input:focus { outline: 2px solid #2563EB; outline-offset: 0; border-color: transparent; }
  .pl-input:hover:not(:focus) { border-color: #94A3B8; }
  .pl-tab { transition: background 0.15s, color 0.15s; }
  .pl-btn { transition: background 0.15s, opacity 0.15s; }
  .pl-btn:hover:not(:disabled) { background: #1D4ED8 !important; }
  .pl-btn:active:not(:disabled) { opacity: 0.9; }
  .pl-account-item { transition: background 0.12s; cursor: pointer; }
  .pl-account-item:hover { background: #F1F5F9 !important; }
  .pl-remove-btn { transition: opacity 0.12s; }
  .pl-remove-btn:hover { opacity: 1 !important; }
  .pl-dropdown { animation: fadeIn 0.15s ease; }
`;

const getSavedAccounts = () => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
  } catch {
    return [];
  }
};

const saveAccount = (identifier, method, displayName) => {
  const accounts = getSavedAccounts().filter(a => !(a.identifier === identifier && a.method === method));
  const updated = [{ identifier, method, display_name: displayName, saved_at: Date.now() }, ...accounts].slice(0, MAX_SAVED);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
};

const removeAccount = (identifier, method) => {
  const updated = getSavedAccounts().filter(a => !(a.identifier === identifier && a.method === method));
  localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
};

const Field = ({ label, children }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
    <label style={{ fontSize: 12, fontWeight: 600, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
      {label}
    </label>
    {children}
  </div>
);

export default function PMSLogin() {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [loginMethod, setLoginMethod] = useState('username');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [savedAccounts, setSavedAccounts] = useState([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const dropdownRef = useRef(null);

  const { login, isAuthenticated, user } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (isAuthenticated) {
      const destination = user?.role === 'client' ? '/operations/orders-management' : '/pms';
      navigate(destination, { replace: true });
    }
  }, [isAuthenticated, user, navigate]);

  useEffect(() => {
    setSavedAccounts(getSavedAccounts());
  }, []);

  useEffect(() => {
    const handler = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleSelectAccount = (account) => {
    setLoginMethod(account.method);
    if (account.method === 'username') {
      setUsername(account.identifier);
      setEmail('');
    } else {
      setEmail(account.identifier);
      setUsername('');
    }
    setShowDropdown(false);
    setError('');
  };

  const handleRemoveAccount = (e, account) => {
    e.stopPropagation();
    removeAccount(account.identifier, account.method);
    setSavedAccounts(getSavedAccounts());
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const result = await login(
        loginMethod === 'username' ? username.trim() : null,
        loginMethod === 'email' ? email.trim() : null
      );
      if (result.success) {
        const identifier = loginMethod === 'username' ? username.trim() : email.trim();
        const displayName = result.user?.username || result.user?.email || identifier;
        saveAccount(identifier, loginMethod, displayName);
        const destination = result.user?.role === 'client' ? '/operations/orders-management' : '/pms';
        navigate(destination, { replace: true });
      } else {
        setError(result.message || 'Login gagal. Periksa kredensial Anda.');
      }
    } catch {
      setError('Terjadi kesalahan. Coba lagi.');
    } finally {
      setLoading(false);
    }
  };

  const currentValue = loginMethod === 'username' ? username : email;
  const isDisabled = loading || !currentValue.trim();

  const inputStyle = {
    width: '100%',
    padding: '11px 12px 11px 40px',
    border: '1px solid #E2E8F0',
    borderRadius: 10,
    fontSize: 14,
    color: '#1E293B',
    background: '#F8FAFC',
    fontFamily: 'inherit',
  };

  const iconStyle = {
    position: 'absolute',
    left: 12,
    top: '50%',
    transform: 'translateY(-50%)',
    pointerEvents: 'none',
    color: '#94A3B8',
  };

  const formatDate = (ts) => {
    const d = new Date(ts);
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  return (
    <>
      <style>{GLOBAL_CSS}</style>
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#F1F5F9', padding: 16 }}>
        <div className="pl-card" style={{ width: '100%', maxWidth: 400 }}>

          <div style={{ textAlign: 'center', marginBottom: 28 }}>
            <div style={{ width: 52, height: 52, background: '#2563EB', borderRadius: 14, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
              <LogIn size={22} color="#fff" />
            </div>
            <h1 style={{ fontSize: 22, fontWeight: 700, color: '#0F172A', marginBottom: 4 }}>Payroll Management System</h1>
            <p style={{ fontSize: 13, color: '#94A3B8' }}>Masuk menggunakan username atau email terdaftar</p>
          </div>

          {savedAccounts.length > 0 && (
            <div ref={dropdownRef} style={{ marginBottom: 16, position: 'relative' }}>
              <button
                type="button"
                onClick={() => setShowDropdown(v => !v)}
                style={{ width: '100%', padding: '11px 14px', border: '1px solid #E2E8F0', borderRadius: 10, background: '#FFFFFF', color: '#64748B', fontSize: 13, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                  <Clock size={14} color="#94A3B8" />
                  Akun tersimpan ({savedAccounts.length})
                </span>
                <ChevronDown size={14} color="#94A3B8" style={{ transform: showDropdown ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
              </button>

              {showDropdown && (
                <div className="pl-dropdown" style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, right: 0, background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: 10, overflow: 'hidden', zIndex: 50, boxShadow: '0 8px 24px rgba(0,0,0,0.1)' }}>
                  {savedAccounts.map((account, i) => (
                    <div
                      key={`${account.identifier}-${account.method}`}
                      className="pl-account-item"
                      onClick={() => handleSelectAccount(account)}
                      style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '11px 14px', borderBottom: i < savedAccounts.length - 1 ? '1px solid #F1F5F9' : 'none', background: '#FFFFFF' }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                        <div style={{ width: 32, height: 32, borderRadius: 8, background: '#EFF6FF', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                          {account.method === 'email' ? <Mail size={14} color="#2563EB" /> : <User size={14} color="#2563EB" />}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 600, color: '#1E293B', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {account.display_name}
                          </div>
                          <div style={{ fontSize: 11, color: '#94A3B8', display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ padding: '1px 6px', background: '#F1F5F9', borderRadius: 4, fontWeight: 600, color: '#64748B', textTransform: 'capitalize' }}>{account.method}</span>
                            <span>·</span>
                            <span>{formatDate(account.saved_at)}</span>
                          </div>
                        </div>
                      </div>
                      <button
                        className="pl-remove-btn"
                        onClick={(e) => handleRemoveAccount(e, account)}
                        style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94A3B8', opacity: 0.5, padding: 4, display: 'flex', flexShrink: 0 }}
                        title="Hapus akun tersimpan"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {error && (
            <div style={{ marginBottom: 16, padding: '12px 14px', background: '#FFF1F2', border: '1px solid #FECDD3', borderRadius: 10, display: 'flex', alignItems: 'flex-start', gap: 10 }}>
              <AlertCircle size={15} color="#F43F5E" style={{ flexShrink: 0, marginTop: 1 }} />
              <p style={{ fontSize: 13, color: '#BE123C', lineHeight: 1.5 }}>{error}</p>
            </div>
          )}

          <div style={{ background: '#FFFFFF', borderRadius: 16, border: '1px solid #E2E8F0', boxShadow: '0 1px 4px rgba(0,0,0,0.05)', padding: '24px 20px', display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, background: '#F1F5F9', borderRadius: 10, padding: 4 }}>
              {[
                { id: 'username', label: 'Username', icon: <User size={13} /> },
                { id: 'email', label: 'Email', icon: <Mail size={13} /> },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => { setLoginMethod(tab.id); setError(''); }}
                  className="pl-tab"
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '9px 8px', borderRadius: 7, border: 'none', fontSize: 13, fontWeight: 600, cursor: 'pointer', background: loginMethod === tab.id ? '#FFFFFF' : 'transparent', color: loginMethod === tab.id ? '#2563EB' : '#64748B', boxShadow: loginMethod === tab.id ? '0 1px 3px rgba(0,0,0,0.08)' : 'none' }}
                >
                  {tab.icon}{tab.label}
                </button>
              ))}
            </div>

            {loginMethod === 'username' ? (
              <Field label="Username">
                <div style={{ position: 'relative' }}>
                  <User size={15} style={iconStyle} />
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => { setUsername(e.target.value); setError(''); }}
                    placeholder="Masukkan username"
                    required
                    autoComplete="username"
                    className="pl-input"
                    style={inputStyle}
                  />
                </div>
              </Field>
            ) : (
              <Field label="Alamat Email">
                <div style={{ position: 'relative' }}>
                  <Mail size={15} style={iconStyle} />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => { setEmail(e.target.value); setError(''); }}
                    placeholder="nama@perusahaan.com"
                    required
                    autoComplete="email"
                    className="pl-input"
                    style={inputStyle}
                  />
                </div>
              </Field>
            )}

            <button
              onClick={handleSubmit}
              disabled={isDisabled}
              className="pl-btn"
              style={{ width: '100%', padding: '12px', borderRadius: 10, border: 'none', background: isDisabled ? '#BFDBFE' : '#2563EB', color: isDisabled ? '#93C5FD' : '#fff', fontSize: 14, fontWeight: 700, cursor: isDisabled ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 2 }}
            >
              {loading ? (
                <>
                  <Loader2 size={15} style={{ animation: 'spin 0.8s linear infinite' }} />
                  Masuk...
                </>
              ) : (
                <>
                  <LogIn size={15} />
                  Masuk ke Sistem
                </>
              )}
            </button>
          </div>

          <div style={{ marginTop: 20, textAlign: 'center' }}>
            <a href="/login-mitra" style={{ fontSize: 13, color: '#94A3B8', textDecoration: 'none', fontWeight: 500 }}>
              Login sebagai Driver →
            </a>
          </div>
        </div>
      </div>
    </>
  );
}