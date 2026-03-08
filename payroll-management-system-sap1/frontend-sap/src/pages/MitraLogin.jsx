import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMitraAuth } from '../contexts/mitraAuthContext';
import { Truck, User, Phone, Loader2, AlertCircle, ChevronDown, Clock, X } from 'lucide-react';

const STORAGE_KEY = 'mitra_saved_accounts';
const MAX_SAVED = 5;

const GLOBAL_CSS = `
  @import url('https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600;9..40,700&family=DM+Mono:wght@500&display=swap');
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'DM Sans', sans-serif; -webkit-font-smoothing: antialiased; }
  @keyframes fadeUp { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
  @keyframes fadeIn { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: translateY(0); } }
  @keyframes spin { to { transform: rotate(360deg); } }
  .ml-card { animation: fadeUp 0.3s ease; }
  .ml-input:focus { outline: 2px solid #2563EB; outline-offset: 0; border-color: transparent; }
  .ml-input { transition: border-color 0.15s; }
  .ml-input:hover:not(:focus) { border-color: #94A3B8; }
  .ml-btn { transition: background 0.15s, opacity 0.15s; }
  .ml-btn:hover:not(:disabled) { background: #1D4ED8 !important; }
  .ml-btn:active:not(:disabled) { opacity: 0.9; }
  .ml-select { appearance: none; -webkit-appearance: none; }
  .ml-account-item { transition: background 0.12s; cursor: pointer; }
  .ml-account-item:hover { background: #1E3A5F !important; }
  .ml-phone-item { transition: background 0.12s; cursor: pointer; }
  .ml-phone-item:hover { background: #1E3A5F !important; }
  .ml-remove-btn { transition: opacity 0.12s; }
  .ml-remove-btn:hover { opacity: 1 !important; }
  .ml-dropdown { animation: fadeIn 0.15s ease; }
`;

const projects = [
  { value: 'jne', label: 'JNE' },
  { value: 'mup', label: 'MUP' },
  { value: 'indomaret', label: 'Indomaret' },
  { value: 'unilever', label: 'Unilever' },
  { value: 'wings', label: 'Wings' },
  { value: 'primaku', label: 'Primaku' },
];

const getSavedAccounts = () => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
  } catch {
    return [];
  }
};

const saveAccount = (driverId, driverPhone, project, driverName) => {
  const accounts = getSavedAccounts().filter(a => !(a.driver_id === driverId && a.project === project));
  const updated = [
    { driver_id: driverId, driver_phone: driverPhone, project, driver_name: driverName, saved_at: Date.now() },
    ...accounts
  ].slice(0, MAX_SAVED);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
};

const removeAccount = (driverId, project) => {
  const updated = getSavedAccounts().filter(a => !(a.driver_id === driverId && a.project === project));
  localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
};

const getProjectLabel = (value) => projects.find(p => p.value === value)?.label || value;

const Field = ({ label, children }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
    <label style={{ fontSize: 12, fontWeight: 600, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
      {label}
    </label>
    {children}
  </div>
);

export default function MitraLogin() {
  const [driverId, setDriverId] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [project, setProject] = useState('jne');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [savedAccounts, setSavedAccounts] = useState([]);
  const [showAccountDropdown, setShowAccountDropdown] = useState(false);
  const [showPhoneDropdown, setShowPhoneDropdown] = useState(false);

  const accountDropdownRef = useRef(null);
  const phoneDropdownRef = useRef(null);

  const { login, isAuthenticated } = useMitraAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (isAuthenticated) navigate('/mitra', { replace: true });
  }, [isAuthenticated, navigate]);

  useEffect(() => {
    setSavedAccounts(getSavedAccounts());
  }, []);

  useEffect(() => {
    const handler = (e) => {
      if (accountDropdownRef.current && !accountDropdownRef.current.contains(e.target)) {
        setShowAccountDropdown(false);
      }
      if (phoneDropdownRef.current && !phoneDropdownRef.current.contains(e.target)) {
        setShowPhoneDropdown(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const matchingPhoneAccounts = savedAccounts.filter(
    a => a.driver_phone && (!driverId || a.driver_id === driverId) && (!project || a.project === project)
  );

  const handleSelectAccount = (account) => {
    setDriverId(account.driver_id);
    setProject(account.project);
    setDriverPhone(account.driver_phone || '');
    setShowAccountDropdown(false);
    setError('');
  };

  const handleSelectPhone = (account) => {
    setDriverPhone(account.driver_phone);
    setDriverId(account.driver_id);
    setProject(account.project);
    setShowPhoneDropdown(false);
    setError('');
  };

  const handleRemoveAccount = (e, account) => {
    e.stopPropagation();
    removeAccount(account.driver_id, account.project);
    setSavedAccounts(getSavedAccounts());
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const result = await login(driverId.trim(), driverPhone.trim(), project);
      if (result.success) {
        saveAccount(driverId.trim(), driverPhone.trim(), project, result.driver?.driver_name || driverId.trim());
        setSavedAccounts(getSavedAccounts());
        navigate('/mitra', { replace: true });
      } else {
        setError(result.message || 'Login gagal. Periksa ID dan nomor telepon Anda.');
      }
    } catch {
      setError('Terjadi kesalahan. Coba lagi.');
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (ts) => new Date(ts).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });

  const inputStyle = {
    width: '100%',
    padding: '11px 12px 11px 40px',
    border: '1px solid #334155',
    borderRadius: 10,
    fontSize: 14,
    color: '#F1F5F9',
    background: '#0F172A',
    fontFamily: 'inherit',
  };

  const iconStyle = {
    position: 'absolute',
    left: 12,
    top: '50%',
    transform: 'translateY(-50%)',
    pointerEvents: 'none',
    color: '#475569',
  };

  return (
    <>
      <style>{GLOBAL_CSS}</style>
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0F172A', padding: 16 }}>
        <div className="ml-card" style={{ width: '100%', maxWidth: 400 }}>

          <div style={{ textAlign: 'center', marginBottom: 28 }}>
            <div style={{ width: 52, height: 52, background: '#2563EB', borderRadius: 14, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
              <Truck size={24} color="#fff" />
            </div>
            <h1 style={{ fontSize: 22, fontWeight: 700, color: '#F8FAFC', marginBottom: 4 }}>Mitra Driver Portal</h1>
            <p style={{ fontSize: 13, color: '#64748B' }}>Masuk menggunakan Driver ID dan nomor telepon terdaftar</p>
          </div>

          {savedAccounts.length > 0 && (
            <div ref={accountDropdownRef} style={{ marginBottom: 16, position: 'relative' }}>
              <button
                type="button"
                onClick={() => setShowAccountDropdown(v => !v)}
                style={{ width: '100%', padding: '11px 14px', border: '1px solid #334155', borderRadius: 10, background: '#1E293B', color: '#94A3B8', fontSize: 13, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                  <Clock size={14} color="#475569" />
                  Akun tersimpan ({savedAccounts.length})
                </span>
                <ChevronDown size={14} style={{ transform: showAccountDropdown ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
              </button>

              {showAccountDropdown && (
                <div className="ml-dropdown" style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, right: 0, background: '#1E293B', border: '1px solid #334155', borderRadius: 10, overflow: 'hidden', zIndex: 50, boxShadow: '0 8px 24px rgba(0,0,0,0.4)' }}>
                  {savedAccounts.map((account, i) => (
                    <div
                      key={`${account.driver_id}-${account.project}`}
                      className="ml-account-item"
                      onClick={() => handleSelectAccount(account)}
                      style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '11px 14px', borderBottom: i < savedAccounts.length - 1 ? '1px solid #0F172A' : 'none', background: '#1E293B' }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                        <div style={{ width: 32, height: 32, borderRadius: 8, background: '#0F172A', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                          <User size={14} color="#2563EB" />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 600, color: '#F1F5F9', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {account.driver_name || account.driver_id}
                          </div>
                          <div style={{ fontSize: 11, color: '#475569', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span style={{ fontFamily: "'DM Mono', monospace" }}>{account.driver_id}</span>
                            <span>·</span>
                            <span style={{ padding: '1px 6px', background: '#0F172A', borderRadius: 4, color: '#64748B', fontWeight: 600 }}>{getProjectLabel(account.project)}</span>
                            {account.driver_phone && (
                              <>
                                <span>·</span>
                                <span style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                                  <Phone size={9} color="#475569" />
                                  {account.driver_phone}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                      <button
                        className="ml-remove-btn"
                        onClick={(e) => handleRemoveAccount(e, account)}
                        style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#475569', opacity: 0.5, padding: 4, display: 'flex', flexShrink: 0 }}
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
            <div style={{ marginBottom: 16, padding: '12px 14px', background: '#1E0A0A', border: '1px solid #7F1D1D', borderRadius: 10, display: 'flex', alignItems: 'flex-start', gap: 10 }}>
              <AlertCircle size={15} color="#F87171" style={{ flexShrink: 0, marginTop: 1 }} />
              <p style={{ fontSize: 13, color: '#FCA5A5', lineHeight: 1.5 }}>{error}</p>
            </div>
          )}

          <div style={{ background: '#1E293B', borderRadius: 16, border: '1px solid #334155', padding: '24px 20px', display: 'flex', flexDirection: 'column', gap: 18 }}>
            <Field label="Project">
              <div style={{ position: 'relative' }}>
                <select
                  value={project}
                  onChange={(e) => { setProject(e.target.value); setError(''); }}
                  className="ml-input ml-select"
                  style={{ ...inputStyle, paddingLeft: 12, paddingRight: 36, cursor: 'pointer' }}
                >
                  {projects.map((p) => (
                    <option key={p.value} value={p.value}>{p.label}</option>
                  ))}
                </select>
                <ChevronDown size={14} color="#475569" style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
              </div>
            </Field>

            <Field label="Driver ID">
              <div style={{ position: 'relative' }}>
                <User size={15} style={iconStyle} />
                <input
                  type="text"
                  value={driverId}
                  onChange={(e) => { setDriverId(e.target.value); setError(''); }}
                  placeholder="Masukkan Driver ID"
                  required
                  className="ml-input"
                  style={{ ...inputStyle, fontFamily: "'DM Mono', monospace" }}
                  autoComplete="off"
                />
              </div>
            </Field>

            <Field label="Nomor Telepon">
              <div ref={phoneDropdownRef} style={{ position: 'relative' }}>
                <Phone size={15} style={iconStyle} />
                <input
                  type="text"
                  inputMode="numeric"
                  value={driverPhone}
                  onChange={(e) => { setDriverPhone(e.target.value); setError(''); }}
                  onFocus={() => matchingPhoneAccounts.length > 0 && setShowPhoneDropdown(true)}
                  placeholder="Contoh: 8xxxxxxxxxx"
                  required
                  className="ml-input"
                  style={inputStyle}
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck="false"
                  data-form-type="other"
                />

                {showPhoneDropdown && matchingPhoneAccounts.length > 0 && (
                  <div className="ml-dropdown" style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, right: 0, background: '#1E293B', border: '1px solid #334155', borderRadius: 10, overflow: 'hidden', zIndex: 50, boxShadow: '0 8px 24px rgba(0,0,0,0.4)' }}>
                    {matchingPhoneAccounts.map((account, i) => (
                      <div
                        key={`${account.driver_id}-${account.project}`}
                        className="ml-phone-item"
                        onMouseDown={(e) => { e.preventDefault(); handleSelectPhone(account); }}
                        style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderBottom: i < matchingPhoneAccounts.length - 1 ? '1px solid #0F172A' : 'none', background: '#1E293B' }}
                      >
                        <div style={{ width: 28, height: 28, borderRadius: 7, background: '#0F172A', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                          <Phone size={12} color="#2563EB" />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 600, color: '#F1F5F9', fontFamily: "'DM Mono', monospace" }}>
                            {account.driver_phone}
                          </div>
                          <div style={{ fontSize: 11, color: '#475569' }}>
                            {account.driver_name || account.driver_id} · {getProjectLabel(account.project)} · {formatDate(account.saved_at)}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Field>

            <button
              onClick={handleSubmit}
              disabled={loading || !driverId.trim() || !driverPhone.trim()}
              className="ml-btn"
              style={{ width: '100%', padding: '12px', borderRadius: 10, border: 'none', background: loading || !driverId.trim() || !driverPhone.trim() ? '#1E3A6E' : '#2563EB', color: loading || !driverId.trim() || !driverPhone.trim() ? '#64748B' : '#fff', fontSize: 14, fontWeight: 700, cursor: loading || !driverId.trim() || !driverPhone.trim() ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 4 }}
            >
              {loading ? (
                <>
                  <Loader2 size={15} style={{ animation: 'spin 0.8s linear infinite' }} />
                  Masuk...
                </>
              ) : (
                <>
                  <Truck size={15} />
                  Masuk sebagai Driver
                </>
              )}
            </button>
          </div>

          <div style={{ marginTop: 16, padding: '12px 14px', background: '#0C1A2E', border: '1px solid #1E3A5F', borderRadius: 10 }}>
            <p style={{ fontSize: 12, color: '#475569', lineHeight: 1.6 }}>
              <span style={{ color: '#3B82F6', fontWeight: 600 }}>Pastikan</span> status Anda <span style={{ color: '#22C55E', fontWeight: 600 }}>ONLINE</span> di aplikasi Blitz sebelum melakukan assign order.
            </p>
          </div>

          <div style={{ marginTop: 20, textAlign: 'center' }}>
            <a href="/login-pms" style={{ fontSize: 13, color: '#475569', textDecoration: 'none', fontWeight: 500 }}>
              Login sebagai Admin →
            </a>
          </div>
        </div>
      </div>
    </>
  );
}