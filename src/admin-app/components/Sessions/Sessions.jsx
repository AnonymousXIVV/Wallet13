import React, { useState, useEffect, useCallback, useRef } from 'react';
import './Sessions.css';
import {
  listSessions, listVisitors, getAdminStatus,
  trackSession, untrackSession, getTrackedSessions,
} from '../../adminApi';

const ROLE_LABEL = {
  super_admin: 'Super Admin', office_manager: 'Office Manager',
  team_leader: 'Team Leader', agent: 'Agent', client: 'Client',
};
const ROLE_CLASS = {
  super_admin: 'sess-role-sa', office_manager: 'sess-role-om',
  team_leader: 'sess-role-tl', agent: 'sess-role-ag', client: 'sess-role-cl',
};

function fmtDuration(seconds) {
  if (!seconds || seconds <= 0) return '—';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0)  return `${h}h ${m}m`;
  if (m > 0)  return `${m}m ${s}s`;
  return `${s}s`;
}

function fmtTime(ts) {
  if (!ts) return '—';
  return new Date(ts * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
function fmtDateTime(ts) {
  if (!ts) return '—';
  return new Date(ts * 1000).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function parseUA(ua) {
  if (!ua) return '—';
  let browser = 'Browser', os = '';
  if (/Chrome\//.test(ua) && !/Chromium|Edg\/|OPR\//.test(ua)) browser = 'Chrome';
  else if (/Firefox\//.test(ua))  browser = 'Firefox';
  else if (/Safari\//.test(ua) && !/Chrome/.test(ua)) browser = 'Safari';
  else if (/Edg\//.test(ua))      browser = 'Edge';
  else if (/OPR\//.test(ua))      browser = 'Opera';
  if (/Windows/.test(ua))    os = 'Windows';
  else if (/Mac OS X/.test(ua)) os = 'macOS';
  else if (/Linux/.test(ua)) os = 'Linux';
  else if (/Android/.test(ua)) os = 'Android';
  else if (/iPhone|iPad/.test(ua)) os = 'iOS';
  return os ? `${browser} / ${os}` : browser;
}

function FlagCell({ code, country, city }) {
  if (!code) return <span className="sess-city">{country || '—'}</span>;
  const cc = code.toLowerCase();
  return (
    <span className="sess-flag-wrap">
      <img
        className="sess-flag"
        src={`https://flagcdn.com/24x18/${cc}.png`}
        alt={country}
        title={country}
        onError={e => { e.currentTarget.style.display = 'none'; }}
      />
      <span className="sess-city">{city || country || code}</span>
    </span>
  );
}

function LiveDuration({ loginAt, logoutAt }) {
  const [now, setNow] = useState(Math.floor(Date.now() / 1000));
  useEffect(() => {
    if (logoutAt) return;
    const id = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(id);
  }, [logoutAt]);
  const end = logoutAt || now;
  return <span className="sess-duration">{fmtDuration(end - loginAt)}</span>;
}

function TrackModal({ session, isTracking, onConfirm, onClose }) {
  const name = session?.display_name || 'this user';
  return (
    <div className="sess-modal-overlay" onClick={onClose}>
      <div className="sess-modal" onClick={e => e.stopPropagation()}>
        <div className="sess-modal-header">
          <span className="sess-modal-title">
            {isTracking ? '🔕 Stop Tracking' : '🔔 Track Online Status'}
          </span>
          <button className="sess-modal-close" onClick={onClose}>✕</button>
        </div>
        <div className="sess-modal-body">
          {isTracking
            ? <>You will <strong>no longer receive</strong> notifications when <strong>{name}</strong> comes online.</>
            : <>You will receive a notification each time <strong>{name}</strong> comes online. You can turn this off at any time.</>
          }
        </div>
        <div className="sess-modal-footer">
          <button className="sess-modal-btn sess-modal-btn-secondary" onClick={onClose}>Cancel</button>
          <button className="sess-modal-btn sess-modal-btn-primary" onClick={onConfirm}>
            {isTracking ? 'Stop Tracking' : 'Start Tracking'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function Sessions({ token }) {
  const [tab, setTab]               = useState('staff');
  const [staffRole, setStaffRole]   = useState('');
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [search, setSearch]         = useState('');
  const [page, setPage]             = useState(1);
  const [sessions, setSessions]     = useState([]);
  const [total, setTotal]           = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [visitors, setVisitors]     = useState([]);
  const [visitorTotal, setVisitorTotal] = useState(0);
  const [visitorPage, setVisitorPage]   = useState(1);
  const [visitorTotalPages, setVisitorTotalPages] = useState(1);
  const [status, setStatus]         = useState(null);
  const [loading, setLoading]       = useState(false);
  const [tracked, setTracked]       = useState({});   // "type:id" -> track row id
  const [trackModal, setTrackModal] = useState(null); // session object or null
  const refreshRef = useRef(null);

  const loadStatus = useCallback(async () => {
    try {
      const s = await getAdminStatus(token);
      setStatus(s);
    } catch (_) {}
  }, [token]);

  const loadTracked = useCallback(async () => {
    try {
      const data = await getTrackedSessions(token);
      const map = {};
      (data.tracked || []).forEach(t => {
        map[`${t.user_type}:${t.tracked_user_id}`] = t.id;
      });
      setTracked(map);
    } catch (_) {}
  }, [token]);

  const loadSessions = useCallback(async () => {
    if (loading) return;
    setLoading(true);
    try {
      const params = {
        type: tab === 'staff' ? 'admin' : 'client',
        ...(staffRole ? { role: staffRole } : {}),
        ...(onlineOnly ? { online: '1' } : {}),
        page,
      };
      const data = await listSessions(token, params);
      setSessions(data.sessions || []);
      setTotal(data.total || 0);
      setTotalPages(data.total_pages || 1);
    } catch (_) {}
    setLoading(false);
  }, [tab, staffRole, onlineOnly, page, token]);

  const loadVisitors = useCallback(async () => {
    try {
      const data = await listVisitors(token, { page: visitorPage });
      setVisitors(data.visitors || []);
      setVisitorTotal(data.total || 0);
      setVisitorTotalPages(data.total_pages || 1);
    } catch (_) {}
  }, [token, visitorPage]);

  // Initial load + polling
  useEffect(() => {
    loadStatus();
    loadTracked();
    const id = setInterval(() => { loadStatus(); loadTracked(); }, 15000);
    return () => clearInterval(id);
  }, [loadStatus, loadTracked]);

  useEffect(() => {
    setPage(1);
  }, [tab, staffRole, onlineOnly]);

  useEffect(() => {
    if (tab !== 'visitors') {
      loadSessions();
      refreshRef.current = setInterval(loadSessions, 20000);
    } else {
      loadVisitors();
    }
    return () => clearInterval(refreshRef.current);
  }, [tab, loadSessions, loadVisitors]);

  useEffect(() => {
    if (tab !== 'visitors') loadSessions();
  }, [page]);

  useEffect(() => {
    if (tab === 'visitors') loadVisitors();
  }, [visitorPage]);

  const handleTrackToggle = (sess) => setTrackModal(sess);

  const confirmTrack = async () => {
    if (!trackModal) return;
    const ut = trackModal.user_type;
    const uid = ut === 'admin' ? trackModal.admin_id : trackModal.user_id;
    const key = `${ut}:${uid}`;
    if (tracked[key]) {
      await untrackSession(token, tracked[key]);
    } else {
      await trackSession(token, ut, uid);
    }
    setTrackModal(null);
    loadTracked();
  };

  // Filter sessions by search locally
  const filteredSessions = sessions.filter(s => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      (s.display_name || '').toLowerCase().includes(q) ||
      (s.display_email || '').toLowerCase().includes(q) ||
      (s.country || '').toLowerCase().includes(q) ||
      (s.city || '').toLowerCase().includes(q) ||
      (s.ip || '').includes(q)
    );
  });

  const filteredVisitors = visitors.filter(v => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      (v.ip || '').includes(q) ||
      (v.country || '').toLowerCase().includes(q) ||
      (v.city || '').toLowerCase().includes(q) ||
      (v.path || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="sess-page">
      {/* Stats row */}
      <div className="sess-stats">
        <div className="sess-stat-card green">
          <div className="sess-stat-num">{status?.online_total ?? '—'}</div>
          <div className="sess-stat-lbl">Total Online</div>
        </div>
        <div className="sess-stat-card">
          <div className="sess-stat-num">{status?.online_staff ?? '—'}</div>
          <div className="sess-stat-lbl">Staff Online</div>
        </div>
        <div className="sess-stat-card blue">
          <div className="sess-stat-num">{status?.online_clients ?? '—'}</div>
          <div className="sess-stat-lbl">Clients Online</div>
        </div>
        <div className="sess-stat-card">
          <div className="sess-stat-num">{status?.visitor_today ?? '—'}</div>
          <div className="sess-stat-lbl">Visitors Today</div>
        </div>
        <div className="sess-stat-card">
          <div className="sess-stat-num" style={{ color: status?.db_ms < 50 ? '#2ecc71' : status?.db_ms < 200 ? '#F0B90B' : '#e74c3c' }}>
            {status ? `${status.db_ms}ms` : '—'}
          </div>
          <div className="sess-stat-lbl">DB Response</div>
        </div>
      </div>

      {/* Main tabs */}
      <div className="sess-tabs">
        <button className={`sess-tab ${tab === 'staff' ? 'active' : ''}`}    onClick={() => setTab('staff')}>👔 Staff</button>
        <button className={`sess-tab ${tab === 'clients' ? 'active' : ''}`}  onClick={() => setTab('clients')}>👥 Clients</button>
        <button className={`sess-tab ${tab === 'visitors' ? 'active' : ''}`} onClick={() => setTab('visitors')}>🌐 Visitors</button>
      </div>

      {tab !== 'visitors' && (
        <>
          {/* Sub-filters */}
          <div className="sess-sub-filters">
            {tab === 'staff' && (
              <>
                <span style={{ fontSize: 11, color: '#848E9C', marginRight: 2 }}>Role:</span>
                {['', 'super_admin', 'office_manager', 'team_leader', 'agent'].map(r => (
                  <button
                    key={r}
                    className={`sess-filter-btn ${staffRole === r ? 'active' : ''}`}
                    onClick={() => { setStaffRole(r); setPage(1); }}
                  >
                    {r === '' ? 'All' : ROLE_LABEL[r] || r}
                  </button>
                ))}
              </>
            )}
            <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#848E9C', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={onlineOnly}
                  onChange={e => { setOnlineOnly(e.target.checked); setPage(1); }}
                  style={{ accentColor: '#2ecc71' }}
                />
                Online only
              </label>
            </div>
          </div>

          {/* Search */}
          <div className="sess-search">
            <span className="sess-search-icon">🔍</span>
            <input
              className="sess-search-input"
              type="text"
              placeholder="Search by name, email, country, IP…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>

          {/* Sessions table */}
          <div className="sess-table-wrap">
            <table className="sess-table">
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Name</th>
                  {tab === 'staff' && <th>Role</th>}
                  <th>Location</th>
                  <th>IP</th>
                  <th>Login Time</th>
                  <th>Duration</th>
                  <th>Last Seen</th>
                  <th>Logout</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredSessions.length === 0 && (
                  <tr>
                    <td colSpan={tab === 'staff' ? 10 : 9} className="sess-empty">
                      {loading ? 'Loading…' : 'No sessions found'}
                    </td>
                  </tr>
                )}
                {filteredSessions.map(s => {
                  const ut  = s.user_type;
                  const uid = ut === 'admin' ? s.admin_id : s.user_id;
                  const key = `${ut}:${uid}`;
                  const isTracking = !!tracked[key];
                  const initials = (s.display_name || '?').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
                  return (
                    <tr key={s.id}>
                      <td>
                        <span className={`sess-online-dot ${s.is_online ? 'online' : ''}`} title={s.is_online ? 'Online' : 'Offline'} />
                        <span style={{ fontSize: 11, color: s.is_online ? '#2ecc71' : '#848E9C' }}>
                          {s.is_online ? 'Online' : 'Offline'}
                        </span>
                      </td>
                      <td>
                        <div className="sess-name-cell">
                          <div className="sess-avatar">{initials}</div>
                          <div>
                            <div className="sess-name">{s.display_name || '—'}</div>
                            <div className="sess-email">{s.display_email || ''}</div>
                          </div>
                        </div>
                      </td>
                      {tab === 'staff' && (
                        <td>
                          <span className={`sess-role-badge ${ROLE_CLASS[s.role] || 'sess-role-ag'}`}>
                            {ROLE_LABEL[s.role] || s.role}
                          </span>
                        </td>
                      )}
                      <td>
                        <FlagCell code={s.country_code} country={s.country} city={s.city} />
                      </td>
                      <td><span className="sess-city">{s.ip || '—'}</span></td>
                      <td><span className="sess-time">{fmtDateTime(s.logged_in_at)}</span></td>
                      <td><LiveDuration loginAt={s.logged_in_at} logoutAt={s.logged_out_at} /></td>
                      <td><span className="sess-time">{fmtTime(s.last_seen_at)}</span></td>
                      <td><span className="sess-time">{s.logged_out_at ? fmtTime(s.logged_out_at) : (s.is_online ? '—' : 'Session expired')}</span></td>
                      <td>
                        <button
                          className={`sess-track-btn ${isTracking ? 'tracking' : ''}`}
                          onClick={() => handleTrackToggle(s)}
                          title={isTracking ? 'Stop tracking online status' : 'Get notified when this user comes online'}
                        >
                          {isTracking ? '🔔 Tracking' : '🔕 Track'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="sess-pagination">
              <span>{total} sessions total</span>
              <button className="sess-page-btn" disabled={page === 1} onClick={() => setPage(1)}>«</button>
              <button className="sess-page-btn" disabled={page === 1} onClick={() => setPage(p => p - 1)}>‹</button>
              <span>Page {page} / {totalPages}</span>
              <button className="sess-page-btn" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>›</button>
              <button className="sess-page-btn" disabled={page >= totalPages} onClick={() => setPage(totalPages)}>»</button>
            </div>
          )}
        </>
      )}

      {/* Visitors tab */}
      {tab === 'visitors' && (
        <>
          <div className="sess-search">
            <span className="sess-search-icon">🔍</span>
            <input
              className="sess-search-input"
              type="text"
              placeholder="Search by IP, country, path…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          <div className="sess-table-wrap">
            <table className="sess-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Location</th>
                  <th>IP</th>
                  <th>Page</th>
                  <th>Referrer</th>
                  <th>Browser / OS</th>
                </tr>
              </thead>
              <tbody>
                {filteredVisitors.length === 0 && (
                  <tr><td colSpan={6} className="sess-empty">No visitors recorded yet</td></tr>
                )}
                {filteredVisitors.map(v => (
                  <tr key={v.id}>
                    <td><span className="sess-time">{fmtDateTime(v.visited_at)}</span></td>
                    <td><FlagCell code={v.country_code} country={v.country} city={v.city} /></td>
                    <td><span className="sess-city">{v.ip || '—'}</span></td>
                    <td><span className="sess-path" title={v.path}>{v.path || '/'}</span></td>
                    <td><span className="sess-ref" title={v.referrer}>{v.referrer || '—'}</span></td>
                    <td><span className="sess-ua" title={v.user_agent}>{parseUA(v.user_agent)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {visitorTotalPages > 1 && (
            <div className="sess-pagination">
              <span>{visitorTotal} visitors total</span>
              <button className="sess-page-btn" disabled={visitorPage === 1} onClick={() => setVisitorPage(1)}>«</button>
              <button className="sess-page-btn" disabled={visitorPage === 1} onClick={() => setVisitorPage(p => p - 1)}>‹</button>
              <span>Page {visitorPage} / {visitorTotalPages}</span>
              <button className="sess-page-btn" disabled={visitorPage >= visitorTotalPages} onClick={() => setVisitorPage(p => p + 1)}>›</button>
              <button className="sess-page-btn" disabled={visitorPage >= visitorTotalPages} onClick={() => setVisitorPage(visitorTotalPages)}>»</button>
            </div>
          )}
        </>
      )}

      {/* Track confirmation modal */}
      {trackModal && (
        <TrackModal
          session={trackModal}
          isTracking={!!tracked[`${trackModal.user_type}:${trackModal.user_type === 'admin' ? trackModal.admin_id : trackModal.user_id}`]}
          onConfirm={confirmTrack}
          onClose={() => setTrackModal(null)}
        />
      )}
    </div>
  );
}
