// ============================================================================
// Cadence Clinical · Podium Protocol — Unified Backend & Local Demo API Client
// ============================================================================

window.PP_API = (function () {
  const LOCAL_USERS_KEY = 'podium_protocol_users_v1';
  const LOCAL_SESSION_KEY = 'podium_protocol_session_v1';
  const LOCAL_INVITES_KEY = 'podium_protocol_invites_v1';
  const LOCAL_PROTOCOLS_KEY = 'podium_protocol_workspace_v1';

  let mode = 'detecting';
  let peerSsoToken = '';
  let envStatus = { resendConfigured: false, aiConfigured: false };

  function decorateSuiteUrl(rawUrl) {
    if (!peerSsoToken || !rawUrl) return rawUrl;
    try {
      const u = new URL(rawUrl);
      if (/\.netlify\.app$/i.test(u.hostname) && !u.searchParams.has('sso')) {
        u.searchParams.set('sso', peerSsoToken);
        return u.toString();
      }
    } catch (e) {}
    return rawUrl;
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('click', (e) => {
      if (!peerSsoToken || !e.target || !e.target.closest) return;
      const a = e.target.closest('a[href]');
      if (!a) return;
      const href = a.getAttribute('href') || '';
      if (/^https:\/\/(podium-[a-z0-9-]+|sitepulse-ssu)\.netlify\.app/i.test(href)) {
        a.href = decorateSuiteUrl(href);
      }
    }, true);
  }

  function getDefaultUsers() {
    return [
      {
        id: 'usr-pp-admin',
        email: 'admin@cadenceclinical.demo',
        password: 'admin123',
        firstName: 'Alex',
        lastName: 'Morgan',
        role: 'admin',
        organization: 'Cadence Clinical',
        active: true,
        allowedProtocolIds: null,
        createdAt: new Date().toISOString()
      },
      {
        id: 'usr-pp-lead',
        email: 's.chen@apexbiotherapeutics.com',
        password: 'lead123',
        firstName: 'Sarah',
        lastName: 'Chen',
        role: 'protocol_lead',
        organization: 'Apex BioTherapeutics',
        active: true,
        allowedProtocolIds: ['proto-onc-301'],
        createdAt: new Date().toISOString()
      },
      {
        id: 'usr-pp-viewer',
        email: 'viewer@cadenceclinical.demo',
        password: 'view123',
        firstName: 'Dr. Elena',
        lastName: 'Vance',
        role: 'read_only',
        organization: 'Apex BioTherapeutics',
        active: true,
        allowedProtocolIds: ['proto-onc-301'],
        createdAt: new Date().toISOString()
      }
    ];
  }

  function loadLocal(key, fallbackFn) {
    try {
      const raw = localStorage.getItem(key);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* ignore */ }
    const val = fallbackFn();
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* ignore */ }
    return val;
  }

  function saveLocal(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* ignore */ }
  }

  function sanitizeUser(u) {
    return {
      id: u.id,
      email: u.email,
      firstName: u.firstName,
      lastName: u.lastName,
      role: u.role,
      organization: u.organization || '',
      active: u.active !== false,
      allowedProtocolIds: u.role === 'admin' ? null : (Array.isArray(u.allowedProtocolIds) ? u.allowedProtocolIds : null),
      invitePending: Boolean(u.invitePending),
      lastLoginAt: u.lastLoginAt || null
    };
  }

  function canAccess(user, protoId, protoCode) {
    if (!user || (!protoId && !protoCode)) return false;
    if (user.role === 'admin' || user.allowedProtocolIds === null) return true;
    const up = (user.allowedProtocolIds || []).map((x) => String(x || '').toUpperCase());
    const idUp = String(protoId || '').toUpperCase();
    const codeUp = String(protoCode || '').toUpperCase();
    return up.includes(idUp) || (codeUp && up.includes(codeUp));
  }

  // Busy indicator tracker
  const _busy = new Map();
  let _seq = 0;
  const _listeners = new Set();
  function emitBusy() {
    const vals = Array.from(_busy.values());
    _listeners.forEach((fn) => { try { fn({ active: vals.length > 0, label: vals[vals.length - 1] || '' }); } catch (e) {} });
  }
  function beginBusy(label) { const id = ++_seq; _busy.set(id, label || 'Working...'); emitBusy(); return id; }
  function updateBusy(id, label) { if (_busy.has(id)) { _busy.set(id, label); emitBusy(); } }
  function endBusy(id) { if (_busy.delete(id)) emitBusy(); }
  function onBusyChange(fn) { _listeners.add(fn); return () => _listeners.delete(fn); }

  async function apiFetch(path, opts) {
    const o = opts || {};
    const bId = o.silent ? null : beginBusy(o.busyLabel || 'Working...');
    try {
      const resp = await fetch(path, {
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...(o.headers || {}) },
        method: o.method || 'GET',
        body: o.body
      });
      const text = await resp.text();
      let data = {};
      try { data = text ? JSON.parse(text) : {}; } catch (e) { data = { error: text.slice(0, 200) }; }
      if (!resp.ok) throw new Error(data.error || `Request failed (${resp.status})`);
      return data;
    } finally {
      if (bId !== null) endBusy(bId);
    }
  }

  async function init() {
    if (window.location.protocol !== 'file:') {
      try {
        const resp = await fetch('/api/auth/me', { credentials: 'same-origin' });
        if (resp.ok && (resp.headers.get('content-type') || '').includes('application/json')) {
          const data = await resp.json();
          mode = 'netlify';
          if (data.peerSsoToken) peerSsoToken = data.peerSsoToken;
          envStatus = data.envStatus || envStatus;
          return { mode: 'netlify', user: data.user || null, needsSetup: Boolean(data.needsSetup), envStatus };
        }
      } catch (e) { /* fallback local */ }
    }
    mode = 'local';
    const users = loadLocal(LOCAL_USERS_KEY, getDefaultUsers);
    const savedId = localStorage.getItem(LOCAL_SESSION_KEY);
    const found = savedId ? users.find((u) => u.id === savedId && u.active) : null;
    return { mode: 'local', user: found ? sanitizeUser(found) : null, needsSetup: users.length === 0, envStatus };
  }

  function getMode() { return mode; }

  async function setupAdmin(payload) {
    if (mode === 'netlify') {
      const res = await apiFetch('/api/auth/setup', { method: 'POST', body: JSON.stringify(payload), busyLabel: 'Creating Admin account...' });
      return res.user;
    }
    const users = loadLocal(LOCAL_USERS_KEY, getDefaultUsers);
    const u = { id: 'usr-' + Date.now(), ...payload, role: 'admin', active: true, allowedProtocolIds: null };
    users.push(u);
    saveLocal(LOCAL_USERS_KEY, users);
    localStorage.setItem(LOCAL_SESSION_KEY, u.id);
    return sanitizeUser(u);
  }

  async function login(email, password) {
    if (mode === 'netlify') {
      const res = await apiFetch('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }), busyLabel: 'Signing in...' });
      if (res.peerSsoToken) peerSsoToken = res.peerSsoToken;
      return res.user;
    }
    const users = loadLocal(LOCAL_USERS_KEY, getDefaultUsers);
    const found = users.find((u) => u.email.toLowerCase() === String(email || '').trim().toLowerCase() && u.password === password);
    if (!found) throw new Error('Invalid email or password.');
    if (!found.active) throw new Error('Account deactivated.');
    found.lastLoginAt = new Date().toISOString();
    saveLocal(LOCAL_USERS_KEY, users);
    localStorage.setItem(LOCAL_SESSION_KEY, found.id);
    return sanitizeUser(found);
  }

  async function logout() {
    if (mode === 'netlify') {
      await apiFetch('/api/auth/logout', { method: 'POST', body: '{}' });
      return;
    }
    localStorage.removeItem(LOCAL_SESSION_KEY);
  }

  const CADENCE_ADMIN_URL = 'https://cadenceclinical-admin.netlify.app';

  async function exchangeHandoff(token) {
    if (mode === 'netlify') {
      const res = await apiFetch('/api/auth/exchange-handoff', { method: 'POST', body: JSON.stringify({ token }), busyLabel: 'Signing in...' });
      return res.user;
    }
    throw new Error('Local mode');
  }

  async function exchangeSso(ssoToken) {
    if (mode === 'netlify') {
      const res = await apiFetch('/api/auth/sso-exchange', { method: 'POST', body: JSON.stringify({ ssoToken }), busyLabel: 'Signing in via Cadence SSO...' });
      if (res.peerSsoToken) peerSsoToken = res.peerSsoToken;
      return res.user;
    }
    throw new Error('Local mode');
  }

  async function sendSupportMessage(payload) {
    const resp = await fetch(`${CADENCE_ADMIN_URL}/api/public/message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, sourceApp: 'Podium Protocol' })
    });
    if (!resp.ok) throw new Error('Could not send message right now.');
    return resp.json();
  }

  async function validateInvite(token) {
    return apiFetch(`/api/auth/invite?token=${encodeURIComponent(token)}`, { method: 'GET' });
  }

  async function acceptInvite(token, password) {
    const res = await apiFetch('/api/auth/accept-invite', { method: 'POST', body: JSON.stringify({ token, password }) });
    return res.user;
  }

  // Protocols persistence
  async function loadProtocols(currentUser) {
    const samples = window.PP_SAMPLES ? window.PP_SAMPLES.getSampleProtocols() : [];
    if (mode === 'netlify') {
      const res = await apiFetch('/api/protocols', { method: 'GET', busyLabel: 'Loading protocols...' });
      const current = Array.isArray(res.protocols) ? res.protocols : [];
      const crdSample = samples.find((p) => p.code === 'CRD-405');
      if (crdSample && !current.some((p) => String(p.code || '').toUpperCase() === 'CRD-405')) {
        try {
          await apiFetch('/api/protocols?insertOnly=1', { method: 'POST', body: JSON.stringify({ protocols: [crdSample] }), silent: true });
          const refreshed = await apiFetch('/api/protocols', { method: 'GET', silent: true });
          if (Array.isArray(refreshed.protocols)) return refreshed.protocols;
        } catch (e) {}
      }
      return current;
    }
    let all = loadLocal(LOCAL_PROTOCOLS_KEY, () => samples);
    if (!all.some((p) => p.code === 'CRD-405')) {
      const crd = samples.find((p) => p.code === 'CRD-405');
      if (crd) { all.push(crd); saveLocal(LOCAL_PROTOCOLS_KEY, all); }
    }
    if (!currentUser) return all;
    return all.filter((p) => canAccess(currentUser, p.id, p.code));
  }

  async function seedProtocols(protocols) {
    if (mode === 'netlify') {
      return apiFetch('/api/protocols', { method: 'POST', body: JSON.stringify({ protocols }), busyLabel: 'Initializing sample protocols...' });
    }
    saveLocal(LOCAL_PROTOCOLS_KEY, protocols);
    return { ok: true };
  }

  async function saveProtocol(proto) {
    if (mode === 'netlify') {
      return apiFetch(`/api/protocols/${encodeURIComponent(proto.id)}`, {
        method: 'PUT',
        body: JSON.stringify(proto),
        busyLabel: 'Saving protocol blueprint...'
      });
    }
    const all = loadLocal(LOCAL_PROTOCOLS_KEY, () => window.PP_SAMPLES ? window.PP_SAMPLES.getSampleProtocols() : []);
    const idx = all.findIndex((x) => x.id === proto.id);
    if (idx >= 0) all[idx] = proto; else all.push(proto);
    saveLocal(LOCAL_PROTOCOLS_KEY, all);
    return { ok: true };
  }

  async function nudgeDecisionOwner(protocolId, payload) {
    if (mode === 'netlify') {
      return apiFetch(`/api/protocols/${encodeURIComponent(protocolId)}/nudge`, {
        method: 'POST',
        body: JSON.stringify(payload),
        busyLabel: 'Sending deadline reminder...'
      });
    }
    return { ok: true, localDemo: true, delivery: { sent: false, skippedReason: 'Local Demo Mode (live email sends on Netlify via Resend)' } };
  }

  // Step 1: Study Design Engine (Live ClinicalTrials.gov API v2 + Claude Opus 5.5 SSE)
  async function runDesignEngine({ indication, intervention, phase, proposedConcept, onStatus, onTrials }) {
    const busyId = beginBusy('Querying ClinicalTrials.gov & Claude Opus 5.5 Design Engine...');
    try {
      if (mode === 'netlify') {
        const resp = await fetch('/api/design/research', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ indication, intervention, phase, proposedConcept })
        });
        if (!resp.ok) {
          const t = await resp.text();
          throw new Error(t.slice(0, 180) || 'Design Engine request failed.');
        }
        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buf = '';
        let finalEvt = null;
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const parts = buf.split('\n\n');
          buf = parts.pop() || '';
          for (const part of parts) {
            const line = part.trim();
            if (!line.startsWith('data:')) continue;
            try {
              const evt = JSON.parse(line.slice(5).trim());
              if (evt.type === 'status' && evt.message) {
                updateBusy(busyId, evt.message);
                if (onStatus) onStatus(evt.message);
              } else if (evt.type === 'trials' && onTrials) {
                onTrials(evt.trials || []);
              } else if (evt.type === 'result') {
                finalEvt = evt;
              }
            } catch (e) { /* partial */ }
          }
        }
        return finalEvt || { aiPowered: false, trials: [], analysis: null };
      }

      // Direct browser ClinicalTrials.gov v2 fallback when running locally via file:// or offline server!
      if (onStatus) onStatus('Querying live ClinicalTrials.gov v2 API directly...');
      const qs = new URLSearchParams({ 'query.cond': indication, pageSize: '12' });
      if (intervention) qs.set('query.intr', intervention);
      const ctResp = await fetch(`https://clinicaltrials.gov/api/v2/studies?${qs.toString()}`);
      const ctJson = await ctResp.json();
      const trials = (ctJson.studies || []).map((st) => {
        const ps = st.protocolSection || {};
        const idm = ps.identificationModule || {};
        const sm = ps.statusModule || {};
        const dm = ps.designModule || {};
        const om = ps.outcomesModule || {};
        return {
          nctId: idm.nctId || '',
          title: idm.briefTitle || '',
          sponsor: ps.sponsorCollaboratorsModule?.leadSponsor?.name || 'Sponsor',
          phases: (dm.phases || []).join(', ') || phase,
          status: sm.overallStatus || '',
          enrollmentN: dm.enrollmentInfo?.count || null,
          startDate: sm.startDateStruct?.date || '',
          completionDate: sm.primaryCompletionDateStruct?.date || '',
          durationMonths: null,
          interventions: (ps.armsInterventionsModule?.interventions || []).map((i) => i.name).slice(0, 4),
          armsSummary: (ps.armsInterventionsModule?.armGroups || []).map((a) => a.label).join(' vs. '),
          primaryEndpoints: (om.primaryOutcomes || []).map((o) => `${o.measure} (${o.timeFrame || ''})`).slice(0, 3),
          secondaryMeasures: (om.secondaryOutcomes || []).map((o) => o.measure).slice(0, 5),
          countriesCount: 0,
          sitesCount: (ps.contactsLocationsModule?.locations || []).length
        };
      });
      return {
        aiPowered: false,
        trials,
        analysis: null,
        reason: 'Fetched live ClinicalTrials.gov precedent trials! Deploy to Netlify to activate Claude Opus 5.5 Regulatory Approval & Pressure-Check synthesis.'
      };
    } finally {
      endBusy(busyId);
    }
  }

  // Steps 2, 3, 4: SSE AI Protocol Engine
  async function runAiProtocolMode(modeType, protocolId, payload, onStatus) {
    if (mode !== 'netlify') {
      return {
        aiPowered: false,
        reason: 'Local preview mode — deploy to Netlify to run live Claude Opus 5.5 analysis.'
      };
    }
    const busyId = beginBusy('Claude Opus 5.5 is analyzing protocol...');
    try {
      const resp = await fetch('/api/ai/protocol', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: modeType, protocolId, payload })
      });
      if (!resp.ok) {
        const txt = await resp.text();
        return { aiPowered: false, reason: txt.slice(0, 180) };
      }
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let out = null;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const parts = buf.split('\n\n');
        buf = parts.pop() || '';
        for (const p of parts) {
          const line = p.trim();
          if (!line.startsWith('data:')) continue;
          try {
            const evt = JSON.parse(line.slice(5).trim());
            if (evt.type === 'status' && evt.message) {
              updateBusy(busyId, evt.message);
              if (onStatus) onStatus(evt.message);
            } else if (evt.type === 'result') {
              out = { aiPowered: true, result: evt.result };
            } else if (evt.type === 'fallback') {
              out = { aiPowered: false, reason: evt.reason };
            }
          } catch (e) {}
        }
      }
      return out || { aiPowered: false, reason: 'Stream ended early.' };
    } finally {
      endBusy(busyId);
    }
  }

  async function askProtocolCoPilot({ protocolId, question, history, protocolContext, onDelta, onDone, onError }) {
    if (mode !== 'netlify') {
      if (onDelta) onDelta('### Local Preview Mode\nDeploy **Podium Protocol** to Netlify so **Claude Opus 5.5** streams live answers grounded in your precedent trials, open decisions, SoA, and QC findings!');
      if (onDone) onDone();
      return;
    }
    const busyId = beginBusy('Claude Opus 5.5 Co-Pilot is thinking...');
    try {
      const resp = await fetch('/api/ai/protocol', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'ask', protocolId, payload: { question, history, protocolContext } })
      });
      if (!resp.ok) throw new Error('Co-Pilot request failed.');
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const parts = buf.split('\n\n');
        buf = parts.pop() || '';
        for (const p of parts) {
          const line = p.trim();
          if (!line.startsWith('data:')) continue;
          const evt = JSON.parse(line.slice(5).trim());
          if (evt.type === 'delta' && evt.text && onDelta) onDelta(evt.text);
          else if (evt.type === 'done' && onDone) onDone();
          else if (evt.type === 'error' && onError) onError(evt.error);
        }
      }
    } finally {
      endBusy(busyId);
    }
  }

  async function listUsers() {
    if (mode === 'netlify') return apiFetch('/api/admin/users', { method: 'GET' });
    return { users: loadLocal(LOCAL_USERS_KEY, getDefaultUsers).map(sanitizeUser), envStatus };
  }

  async function createUser(payload) {
    if (mode === 'netlify') return apiFetch('/api/admin/users', { method: 'POST', body: JSON.stringify(payload) });
    const users = loadLocal(LOCAL_USERS_KEY, getDefaultUsers);
    const u = { id: 'usr-' + Date.now(), ...payload, active: true, password: payload.password || 'temp12345' };
    users.push(u);
    saveLocal(LOCAL_USERS_KEY, users);
    return { user: sanitizeUser(u), inviteUrl: window.location.href.split('?')[0] + '?invite=local_demo', inviteDelivery: { sent: false, skippedReason: 'Local Demo Mode' } };
  }

  async function updateUser(id, patch) {
    if (mode === 'netlify') return apiFetch(`/api/admin/users/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) });
    const users = loadLocal(LOCAL_USERS_KEY, getDefaultUsers);
    const u = users.find((x) => x.id === id);
    if (u) Object.assign(u, patch);
    saveLocal(LOCAL_USERS_KEY, users);
    return { ok: true };
  }

  async function deleteUser(id) {
    if (mode === 'netlify') return apiFetch(`/api/admin/users/${encodeURIComponent(id)}`, { method: 'DELETE' });
    saveLocal(LOCAL_USERS_KEY, loadLocal(LOCAL_USERS_KEY, getDefaultUsers).filter((x) => x.id !== id));
    return { ok: true };
  }

  return {
    init,
    getMode,
    getPeerSsoToken: () => peerSsoToken,
    onBusyChange,
    beginBusy,
    endBusy,
    setupAdmin,
    login,
    logout,
    decorateSuiteUrl,
    exchangeHandoff,
    exchangeSso,
    sendSupportMessage,
    validateInvite,
    acceptInvite,
    loadProtocols,
    seedProtocols,
    saveProtocol,
    nudgeDecisionOwner,
    runDesignEngine,
    runAiProtocolMode,
    askProtocolCoPilot,
    listUsers,
    createUser,
    updateUser,
    deleteUser
  };
})();
