// ============================================================================
// Cadence Clinical · Podium Protocol — Main 5-Stage Application Controller
// ============================================================================

(function () {
  'use strict';

  const ACTIVATE_PROD_URL = 'https://sitepulse-ssu.netlify.app';
  const SOURCE_PROD_URL = 'https://podium-source.netlify.app';

  const OWNER_ROLES = [
    'Medical Monitor',
    'Biostatistics',
    'Clinical Operations',
    'Regulatory',
    'Safety / PV',
    'CMC / Pharmacy'
  ];

  const SSU_GATE_CATALOG = [
    {
      key: 'centralImaging',
      label: 'Central Imaging / BICR Charter & Phantom Qualification',
      category: 'Vendor / Imaging',
      ssuTask: 'BICR Imaging Manual Receipt & Site CT/MRI Phantom Qualification Complete'
    },
    {
      key: 'coldChainMinus80',
      label: 'Ultra-Low (-80°C) Cold-Chain IP Storage & Temp Excursion Calibration',
      category: 'Pharmacy / IP',
      ssuTask: '-80°C Freezer Calibration Certificate & Temperature Logger Qualification'
    },
    {
      key: 'unblindedPharmacist',
      label: 'Dedicated Unblinded Pharmacist & Blinding Plan Sign-Off',
      category: 'Pharmacy / IP',
      ssuTask: 'Unblinded Pharmacist Delegation & Unblinded Monitor Plan Executed'
    },
    {
      key: 'specialtyBiopsyLab',
      label: 'Central Pathology / Biomarker Tissue & Slide Kit Readiness',
      category: 'Central Lab',
      ssuTask: 'Central Biomarker Lab Kit Delivery & Pathology Slide Shipping Validation'
    },
    {
      key: 'ecoaProDevices',
      label: 'Patient eCOA / ePRO Provisioning & Site Tablet Training',
      category: 'Clinical Systems',
      ssuTask: 'ePRO / eCOA Site Device Provisioning & Coordinator System Certification'
    },
    {
      key: 'companionDiagnostic',
      label: 'Investigational Assay / Companion Diagnostic (CDx) Gate',
      category: 'Regulatory / Diagnostics',
      ssuTask: 'Investigational Assay / CDx IRB/EC Approval & Lab Portal Activation'
    }
  ];

  const state = {
    mode: 'local',
    user: null,
    envStatus: { resendConfigured: false, aiConfigured: false },
    protocols: [],
    activeProtocolId: null,
    activeView: 'design',
    decisionOwnerFilter: 'All',
    decisionStatusFilter: 'all',
    parsedDocxFiles: [],
    copilotMessages: [],
    designStreamStatus: '',
    synopsisExternalCleanMode: true,
    synopsisEditing: false
  };

  // --------------------------------------------------------------------------
  // Helpers
  // --------------------------------------------------------------------------
  function esc(val) {
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function canEdit() {
    return state.user && (state.user.role === 'admin' || state.user.role === 'protocol_lead' || state.user.role === 'reviewer');
  }

  function isAdmin() {
    return state.user && state.user.role === 'admin';
  }

  function getActiveProtocol() {
    return state.protocols.find((p) => p.id === state.activeProtocolId) || state.protocols[0] || null;
  }

  function daysUntil(dateStr) {
    if (!dateStr) return null;
    const target = new Date(dateStr + 'T12:00:00');
    if (isNaN(target.getTime())) return null;
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0);
    return Math.round((target.getTime() - today.getTime()) / 86400000);
  }

  function showToast(msg, type) {
    const box = document.getElementById('toast-container');
    if (!box) return;
    const el = document.createElement('div');
    el.className = 'toast-item' + (type ? ' ' + type : '');
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 4200);
  }

  function openModal(html) {
    const bd = document.getElementById('modal-backdrop');
    const dlg = document.getElementById('modal-dialog');
    if (!bd || !dlg) return;
    dlg.innerHTML = html;
    bd.classList.remove('hidden');
  }

  function closeModal() {
    const bd = document.getElementById('modal-backdrop');
    if (bd) bd.classList.add('hidden');
  }

  function toBase64UrlUtf8(obj) {
    const json = JSON.stringify(obj);
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  async function persistActiveProtocol(toastMsg) {
    const proto = getActiveProtocol();
    if (!proto) return;
    proto.updatedAt = new Date().toISOString();
    await window.PP_API.saveProtocol(proto);
    renderSidebarBadges();
    renderTopbar();
    if (toastMsg) showToast(toastMsg);
  }

  // --------------------------------------------------------------------------
  // Busy Indicator Binding
  // --------------------------------------------------------------------------
  window.PP_API.onBusyChange(({ active, label }) => {
    const bar = document.getElementById('global-busy-bar');
    const pill = document.getElementById('global-busy-pill');
    const lbl = document.getElementById('global-busy-label');
    if (bar) bar.classList.toggle('hidden', !active);
    if (pill) pill.classList.toggle('hidden', !active);
    if (lbl && label) lbl.textContent = label;
  });

  // --------------------------------------------------------------------------
  // Initialization & Auth Gate
  // --------------------------------------------------------------------------
  async function boot() {
    document.getElementById('modal-backdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'modal-backdrop') closeModal();
    });

    const params = new URLSearchParams(window.location.search);
    const ssoToken = params.get('sso');
    const handoffToken = params.get('handoff');
    const inviteToken = params.get('invite');

    const initRes = await window.PP_API.init();
    state.mode = initRes.mode;
    state.envStatus = initRes.envStatus || state.envStatus;

    if (ssoToken && state.mode === 'netlify') {
      try {
        const u = await window.PP_API.exchangeSso(ssoToken);
        window.history.replaceState({}, '', window.location.pathname);
        await enterWorkspace(u);
        return;
      } catch (e) {
        showToast(e.message || 'SSO link expired — please sign in below.', 'warn');
      }
    }

    if (handoffToken && state.mode === 'netlify') {
      try {
        const u = await window.PP_API.exchangeHandoff(handoffToken);
        window.history.replaceState({}, '', window.location.pathname);
        await enterWorkspace(u);
        return;
      } catch (e) {
        showToast('Sign-in link expired — please sign in below.', 'warn');
      }
    }

    if (inviteToken && state.mode === 'netlify') {
      try {
        const inv = await window.PP_API.validateInvite(inviteToken);
        renderInviteCard(inviteToken, inv.user);
        return;
      } catch (e) {
        showToast(e.message || 'Invite link is invalid or expired.', 'error');
      }
    }

    if (initRes.user) {
      await enterWorkspace(initRes.user);
    } else if (initRes.needsSetup) {
      renderSetupAdminCard();
    } else {
      renderLoginCard();
    }
  }

  function renderLoginCard() {
    const card = document.getElementById('auth-card-inner');
    if (!card) return;
    const isLocal = state.mode === 'local';
    card.innerHTML = `
      <h2>Sign In to Podium Protocol</h2>
      <p class="auth-card-sub">Access your assigned protocol blueprints, decision queues, and QC workspaces.</p>
      <form id="login-form" class="form-grid" style="grid-template-columns:1fr;">
        <div class="form-group">
          <label class="form-label">Work Email</label>
          <input id="login-email" type="email" class="form-input" required placeholder="name@company.com" autocomplete="username" />
        </div>
        <div class="form-group">
          <label class="form-label">Password</label>
          <input id="login-password" type="password" class="form-input" required placeholder="••••••••" autocomplete="current-password" />
        </div>
        <button type="submit" class="btn btn-primary" style="width:100%;padding:11px;">Sign In to Workspace &rarr;</button>
      </form>
      ${isLocal ? `
        <div class="demo-quick-box">
          <div class="form-label">Instant Demo Preview Accounts:</div>
          <div class="demo-quick-btns">
            <button type="button" class="btn btn-secondary btn-sm" data-demo-email="admin@cadenceclinical.demo" data-demo-pw="admin123">Admin (All Protocols)</button>
            <button type="button" class="btn btn-secondary btn-sm" data-demo-email="s.chen@apexbiotherapeutics.com" data-demo-pw="lead123">Protocol Lead (ONC-301)</button>
            <button type="button" class="btn btn-secondary btn-sm" data-demo-email="viewer@cadenceclinical.demo" data-demo-pw="view123">Read-Only Reviewer</button>
          </div>
        </div>
      ` : ''}
    `;

    card.querySelector('#login-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = card.querySelector('#login-email').value.trim();
      const pw = card.querySelector('#login-password').value;
      try {
        const user = await window.PP_API.login(email, pw);
        await enterWorkspace(user);
      } catch (err) {
        showToast(err.message || 'Sign-in failed.', 'error');
      }
    });

    card.querySelectorAll('[data-demo-email]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          const user = await window.PP_API.login(btn.dataset.demoEmail, btn.dataset.demoPw);
          await enterWorkspace(user);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  function renderSetupAdminCard() {
    const card = document.getElementById('auth-card-inner');
    if (!card) return;
    card.innerHTML = `
      <h2>Initialize Podium Protocol</h2>
      <p class="auth-card-sub">Create your primary Cadence Clinical Administrator account to initialize the workspace.</p>
      <form id="setup-form" class="form-grid">
        <div class="form-group">
          <label class="form-label">First Name</label>
          <input id="su-first" class="form-input" required placeholder="David" />
        </div>
        <div class="form-group">
          <label class="form-label">Last Name</label>
          <input id="su-last" class="form-input" required placeholder="Nader" />
        </div>
        <div class="form-group full">
          <label class="form-label">Organization</label>
          <input id="su-org" class="form-input" value="Cadence Clinical" />
        </div>
        <div class="form-group full">
          <label class="form-label">Admin Email</label>
          <input id="su-email" type="email" class="form-input" required placeholder="david@cadenceclinical.com" />
        </div>
        <div class="form-group full">
          <label class="form-label">Password (min 8 chars)</label>
          <input id="su-pw" type="password" minlength="8" class="form-input" required placeholder="Create strong password" />
        </div>
        <div class="form-group full">
          <button type="submit" class="btn btn-primary" style="width:100%;padding:11px;">Create Admin &amp; Launch Podium Protocol &rarr;</button>
        </div>
      </form>
    `;

    card.querySelector('#setup-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const user = await window.PP_API.setupAdmin({
          firstName: card.querySelector('#su-first').value.trim(),
          lastName: card.querySelector('#su-last').value.trim(),
          organization: card.querySelector('#su-org').value.trim(),
          email: card.querySelector('#su-email').value.trim(),
          password: card.querySelector('#su-pw').value
        });
        await enterWorkspace(user);
      } catch (err) {
        showToast(err.message || 'Setup failed.', 'error');
      }
    });
  }

  function renderInviteCard(token, invitedUser) {
    const card = document.getElementById('auth-card-inner');
    if (!card) return;
    card.innerHTML = `
      <h2>Welcome, ${esc(invitedUser.firstName)}!</h2>
      <p class="auth-card-sub">Set your password to join <strong>Podium Protocol</strong> (${esc(invitedUser.email)}).</p>
      <form id="accept-invite-form" class="form-grid" style="grid-template-columns:1fr;">
        <div class="form-group">
          <label class="form-label">Choose Password (min 8 chars)</label>
          <input id="inv-pw1" type="password" minlength="8" class="form-input" required />
        </div>
        <div class="form-group">
          <label class="form-label">Confirm Password</label>
          <input id="inv-pw2" type="password" minlength="8" class="form-input" required />
        </div>
        <button type="submit" class="btn btn-primary" style="width:100%;padding:11px;">Activate Account &amp; Sign In &rarr;</button>
      </form>
    `;
    card.querySelector('#accept-invite-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const p1 = card.querySelector('#inv-pw1').value;
      const p2 = card.querySelector('#inv-pw2').value;
      if (p1 !== p2) {
        showToast('Passwords do not match.', 'error');
        return;
      }
      try {
        const u = await window.PP_API.acceptInvite(token, p1);
        window.history.replaceState({}, '', window.location.pathname);
        await enterWorkspace(u);
      } catch (err) {
        showToast(err.message || 'Could not activate invite.', 'error');
      }
    });
  }

  // --------------------------------------------------------------------------
  // Enter Main Workspace
  // --------------------------------------------------------------------------
  async function enterWorkspace(user) {
    state.user = user;
    document.getElementById('auth-gate')?.classList.add('hidden');
    document.getElementById('app-shell')?.classList.remove('hidden');

    const modeBadge = document.getElementById('env-mode-badge');
    if (modeBadge) modeBadge.textContent = state.mode === 'netlify' ? 'CLOUD LIVE' : 'LOCAL DEMO';

    // Load protocols (seed sample protocols on first cloud boot for admin)
    let list = await window.PP_API.loadProtocols(user);
    if (list.length === 0 && user.role === 'admin' && window.PP_SAMPLES) {
      const samples = window.PP_SAMPLES.getSampleProtocols();
      await window.PP_API.seedProtocols(samples);
      list = await window.PP_API.loadProtocols(user);
    }
    state.protocols = list;
    state.activeProtocolId = list[0]?.id || null;

    // Bind User chip & Admin visibility
    const initials = ((user.firstName || 'U')[0] + (user.lastName || '')[0]).toUpperCase();
    document.getElementById('user-avatar').textContent = initials;
    document.getElementById('user-name').textContent = `${user.firstName || ''} ${user.lastName || ''}`.trim();
    document.getElementById('user-role').textContent = formatRole(user.role);
    document.getElementById('nav-admin-btn')?.classList.toggle('hidden', !isAdmin());
    document.getElementById('btn-new-protocol')?.classList.toggle('hidden', !canEdit());

    bindShellEvents();
    renderProtocolSelector();
    renderSidebarBadges();
    renderTopbar();
    renderActiveView();
  }

  function formatRole(r) {
    if (r === 'admin') return 'Administrator';
    if (r === 'protocol_lead') return 'Protocol Lead';
    if (r === 'reviewer') return 'Functional Reviewer';
    return 'Read-Only Viewer';
  }

  let _shellBound = false;
  function bindShellEvents() {
    if (_shellBound) return;
    _shellBound = true;

    document.querySelectorAll('.sidebar-nav .nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const view = btn.dataset.view;
        if (!view) return;
        switchView(view);
      });
    });

    document.getElementById('protocol-selector')?.addEventListener('change', (e) => {
      state.activeProtocolId = e.target.value;
      state.parsedDocxFiles = [];
      state.copilotMessages = [];
      renderProtocolSelector();
      renderSidebarBadges();
      renderTopbar();
      renderActiveView();
    });

    document.getElementById('btn-new-protocol')?.addEventListener('click', openNewProtocolModal);
    document.getElementById('nav-support-btn')?.addEventListener('click', openSupportModal);

    document.getElementById('btn-logout')?.addEventListener('click', async () => {
      await window.PP_API.logout();
      state.user = null;
      document.getElementById('app-shell')?.classList.add('hidden');
      document.getElementById('auth-gate')?.classList.remove('hidden');
      renderLoginCard();
    });
  }

  function switchView(view) {
    state.activeView = view;
    document.querySelectorAll('.sidebar-nav .nav-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.view === view);
    });
    renderActiveView();
  }

  function renderProtocolSelector() {
    const sel = document.getElementById('protocol-selector');
    const meta = document.getElementById('sidebar-proto-meta');
    if (!sel) return;
    if (!state.protocols.length) {
      sel.innerHTML = `<option value="">No Assigned Protocols</option>`;
      if (meta) meta.textContent = 'Ask an Administrator to grant protocol access.';
      return;
    }
    sel.innerHTML = state.protocols
      .map((p) => `<option value="${esc(p.id)}" ${p.id === state.activeProtocolId ? 'selected' : ''}>${esc(p.code)} · ${esc(p.studyName || p.indication)}</option>`)
      .join('');
    const p = getActiveProtocol();
    if (meta && p) {
      meta.innerHTML = `${esc(p.phase)} &middot; ${esc(p.sponsor)}<br/>${esc(p.version || 'Draft')}`;
    }
  }

  function renderSidebarBadges() {
    const p = getActiveProtocol();
    const decBadge = document.getElementById('badge-open-decisions');
    const qcBadge = document.getElementById('badge-open-qc');
    if (!p) return;

    const openDec = (p.decisions || []).filter((d) => d.status !== 'resolved').length;
    if (decBadge) {
      decBadge.textContent = String(openDec);
      decBadge.className = 'nav-count-pill' + (openDec === 0 ? ' clear' : '');
    }

    const openQc = ((p.qcChecks && p.qcChecks.checks) || []).filter((c) => !c.resolved && c.severity !== 'pass').length;
    if (qcBadge) {
      qcBadge.textContent = String(openQc);
      qcBadge.className = 'nav-count-pill' + (openQc === 0 ? ' clear' : ' warn');
    }
  }

  function renderTopbar() {
    const top = document.getElementById('protocol-topbar');
    const p = getActiveProtocol();
    if (!top) return;
    if (!p) {
      top.innerHTML = `<div class="topbar-grid"><h2 class="topbar-proto-title">No Active Protocol Assigned</h2></div>`;
      return;
    }

    const dLeft = daysUntil(p.targetLockDate);
    const lockText = dLeft === null ? 'Not Set' : (dLeft < 0 ? `${Math.abs(dLeft)}d Overdue` : `${dLeft} Days Left`);
    const lockUrgent = dLeft !== null && dLeft <= 5 && p.status !== 'Locked Blueprint';

    const decs = p.decisions || [];
    const resolvedCount = decs.filter((d) => d.status === 'resolved').length;
    const decPct = decs.length ? Math.round((resolvedCount / decs.length) * 100) : 100;

    const checks = (p.qcChecks && p.qcChecks.checks) || [];
    const passedChecks = checks.filter((c) => c.resolved || c.severity === 'pass').length;
    const qcPct = checks.length ? Math.round((passedChecks / checks.length) * 100) : (p.qcChecks?.qcReadinessPct || 100);

    top.innerHTML = `
      <div class="topbar-grid">
        <div class="topbar-title-block">
          <div class="topbar-eyebrow">
            <span class="proto-code-pill">${esc(p.code)}</span>
            <span class="proto-status-pill">${esc(p.status || 'In Adjudication')}</span>
            <span style="font-size:12px;color:var(--text-muted);font-weight:600;">${esc(p.phase)} &middot; ${esc(p.therapeuticArea)} &middot; Sponsor: ${esc(p.sponsor)}</span>
          </div>
          <h2 class="topbar-proto-title">${esc(p.studyName ? p.studyName + ' — ' : '')}${esc(p.title)}</h2>
        </div>

        <div class="topbar-metrics">
          <div class="lock-metric-chip ${lockUrgent ? 'urgent' : ''}">
            <div class="lm-label">Countdown to Lock</div>
            <div class="lm-val">${esc(lockText)} <span style="font-size:11px;font-weight:600;color:var(--text-muted);">(${esc(p.targetLockDate || 'TBD')})</span></div>
          </div>
          <div class="lock-metric-chip ${decPct === 100 ? 'good' : ''}">
            <div class="lm-label">Decisions Ruled</div>
            <div class="lm-val">${resolvedCount}/${decs.length} (${decPct}%)</div>
          </div>
          <div class="lock-metric-chip ${qcPct === 100 ? 'good' : ''}">
            <div class="lm-label">SoA &amp; Body QC</div>
            <div class="lm-val">${qcPct}% Ready</div>
          </div>
          <button id="topbar-synopsis-btn" class="btn btn-secondary btn-sm" title="Generate or export Draft Protocol Synopsis at any point for Vendor RFPs &amp; Site Feasibility">📋 Output Synopsis</button>
          <button id="topbar-push-btn" class="btn btn-cobalt btn-sm">🚀 Handoff Blueprint &rarr;</button>
        </div>
      </div>
    `;

    top.querySelector('#topbar-synopsis-btn')?.addEventListener('click', () => switchView('synopsis'));
    top.querySelector('#topbar-push-btn')?.addEventListener('click', () => switchView('blueprint'));
  }

  // --------------------------------------------------------------------------
  // View Router
  // --------------------------------------------------------------------------
  function renderActiveView() {
    const container = document.getElementById('view-container');
    if (!container) return;
    if (state.activeView === 'admin') {
      renderAdminView(container);
      return;
    }
    const p = getActiveProtocol();
    if (!p) {
      container.innerHTML = `<div class="card"><h3>No Protocol Available</h3><p>Create a new protocol or request access from your Cadence Clinical administrator.</p></div>`;
      return;
    }

    switch (state.activeView) {
      case 'design': renderDesignView(container, p); break;
      case 'synopsis': renderSynopsisView(container, p); break;
      case 'decisions': renderDecisionsView(container, p); break;
      case 'stress': renderStressView(container, p); break;
      case 'qc': renderQcView(container, p); break;
      case 'blueprint': renderBlueprintView(container, p); break;
      case 'copilot': renderCopilotView(container, p); break;
      case 'audit': renderAuditView(container, p); break;
      default: renderDesignView(container, p);
    }
  }

  // ==========================================================================
  // STEP 1: STUDY DESIGN ENGINE & PRECEDENT PRESSURE-CHECK
  // ==========================================================================
  function renderDesignView(container, p) {
    const de = p.designEngine || {};
    const bm = de.benchmarks || {};
    const approvals = de.approvalPrecedent || [];
    const pressures = de.pressureCheck || [];
    const trials = de.precedentTrials || [];

    container.innerHTML = `
      <div class="section-hero">
        <div>
          <h1>1. Study Design Engine &amp; Precedent Pressure-Check</h1>
          <p>Research live comparable protocols on ClinicalTrials.gov, evaluate historical FDA/EMA approval outcomes, benchmark endpoints &amp; study duration, and pressure-test your proposed study design before writing a word.</p>
        </div>
        <div class="hero-actions">
          ${canEdit() && bm.typicalPrimaryEndpoint ? `<button id="btn-apply-benchmarks" class="btn btn-secondary">✓ Adopt Benchmarks into Blueprint</button>` : ''}
          <button id="btn-next-synopsis" class="btn btn-navy">Next: Draft Protocol Synopsis &rarr;</button>
        </div>
      </div>

      <!-- Search & Concept Pressure-Check Form -->
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">🔬 Run Live Precedent Research &amp; Study Design Pressure-Check</h3>
            <p class="card-subtitle">Queries live ClinicalTrials.gov API v2 + Claude Opus 5.5 regulatory outcome intelligence.</p>
          </div>
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label">Indication / Patient Population</label>
            <input id="de-indication" class="form-input" value="${esc(p.indication)}" ${canEdit() ? '' : 'disabled'} />
          </div>
          <div class="form-group">
            <label class="form-label">Intervention / Drug Class / Mechanism</label>
            <input id="de-intervention" class="form-input" value="${esc(p.intervention)}" ${canEdit() ? '' : 'disabled'} />
          </div>
          <div class="form-group">
            <label class="form-label">Trial Phase</label>
            <select id="de-phase" class="form-select" ${canEdit() ? '' : 'disabled'}>
              ${['Phase I', 'Phase I/II', 'Phase II', 'Phase IIb', 'Phase III'].map((ph) => `<option value="${ph}" ${p.phase === ph ? 'selected' : ''}>${ph}</option>`).join('')}
            </select>
          </div>
          <div class="form-group full">
            <label class="form-label">Proposed Study Concept &amp; Key Assumptions to Pressure-Check</label>
            <textarea id="de-concept" class="form-textarea" placeholder="Describe proposed randomization, N, comparator, primary endpoint, key tissue/biomarker gates, and treatment duration..." ${canEdit() ? '' : 'disabled'}>${esc(de.proposedConcept || '')}</textarea>
          </div>
        </div>
        <div style="margin-top:14px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
          <div id="de-live-status" style="font-size:12.5px;font-weight:600;color:var(--teal-700);">${esc(state.designStreamStatus)}</div>
          ${canEdit() ? `<button id="btn-run-design-engine" class="btn btn-primary">🔬 Run Precedent &amp; Approval Pressure-Check</button>` : ''}
        </div>
      </div>

      <!-- Executive Synthesis & Benchmarks -->
      ${de.executiveSummary ? `
        <div class="card card-dark">
          <div style="font-size:11px;font-weight:800;letter-spacing:0.12em;color:var(--mint-300);margin-bottom:6px;">CLAUDE OPUS 5.5 PRECEDENT &amp; REGULATORY SYNTHESIS</div>
          <div style="font-size:14.5px;line-height:1.65;font-weight:500;">${esc(de.executiveSummary)}</div>
        </div>
      ` : ''}

      ${bm.typicalPrimaryEndpoint ? `
        <div class="card">
          <h3 class="card-title">Indication Design Benchmarks (Endpoints, What Else Was Measured &amp; Duration)</h3>
          <div class="benchmark-grid">
            <div class="benchmark-tile">
              <div class="bt-label">Standard Primary Endpoint</div>
              <div class="bt-val">${esc(bm.typicalPrimaryEndpoint)}</div>
            </div>
            <div class="benchmark-tile">
              <div class="bt-label">Sample Size Norm</div>
              <div class="bt-val">${esc(bm.medianSampleSizeRange || '')}</div>
            </div>
            <div class="benchmark-tile">
              <div class="bt-label">Study Duration</div>
              <div class="bt-val">${esc(bm.typicalTreatmentAndTotalDuration || '')}</div>
            </div>
            <div class="benchmark-tile">
              <div class="bt-label">Comparator / Control Standard</div>
              <div class="bt-val">${esc(bm.standardControlArm || '')}</div>
            </div>
            <div class="benchmark-tile" style="grid-column: 1 / -1;">
              <div class="bt-label">What Else Was Measured (Key Secondary, PRO &amp; Biomarker Endpoints)</div>
              <div class="bt-val">
                <ul style="margin:6px 0 0;padding-left:18px;">
                  ${(bm.secondaryAndExploratoryMeasures || []).map((m) => `<li>${esc(m)}</li>`).join('')}
                </ul>
              </div>
            </div>
          </div>
        </div>
      ` : ''}

      <!-- Study Design Pressure-Check Findings + Approval Precedent -->
      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">⚡ Study Design Pressure-Check</h3>
              <p class="card-subtitle">Risks spotted in your proposed concept before protocol drafting.</p>
            </div>
          </div>
          ${pressures.length ? pressures.map((pc, idx) => `
            <div class="pressure-card ${esc(pc.severity)}">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px;">
                <div>
                  <span class="badge badge-${pc.severity === 'critical' ? 'critical' : (pc.severity === 'warning' ? 'warning' : 'info')}">${esc(String(pc.severity || 'info').toUpperCase())}</span>
                  <strong style="margin-left:6px;font-size:13px;">${esc(pc.dimension)}</strong>
                </div>
                ${canEdit() ? `<button class="btn btn-secondary btn-sm" data-promote-pc="${idx}">+ Force Decision</button>` : ''}
              </div>
              <div style="font-size:13px;margin-bottom:5px;"><strong>Risk:</strong> ${esc(pc.finding)}</div>
              <div style="font-size:12.5px;color:var(--teal-700);font-weight:600;"><strong>Recommendation:</strong> ${esc(pc.recommendation)}</div>
            </div>
          `).join('') : `<p style="color:var(--text-muted);">Run the Design Engine above to pressure-check your concept.</p>`}
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">🏛️ Precedent Programs &amp; Regulatory Approval Outcomes</h3>
              <p class="card-subtitle">Were comparable drugs approved or rejected, and why?</p>
            </div>
          </div>
          <div style="display:flex;flex-direction:column;gap:10px;">
            ${approvals.length ? approvals.map((ap) => {
              const outLower = String(ap.regulatoryOutcome || '').toLowerCase();
              const badgeCls = /approv|positive/.test(outLower) ? 'badge-pass' : (/miss|fail|crl|neg/.test(outLower) ? 'badge-critical' : 'badge-warning');
              return `
                <div class="precedent-outcome-card">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                    <strong style="font-size:13.5px;">${esc(ap.programOrDrug)}</strong>
                    <span class="badge ${badgeCls}">${esc(ap.regulatoryOutcome)}</span>
                  </div>
                  <div style="font-size:12px;color:var(--text-secondary);">
                    <strong>Primary Endpoint:</strong> ${esc(ap.primaryEndpointUsed)} &middot; <strong>Scale:</strong> ${esc(ap.durationAndSize)}
                  </div>
                  <div style="font-size:12.5px;background:var(--bg-subtle);padding:8px 10px;border-radius:8px;">
                    <strong>Key Design Lesson:</strong> ${esc(ap.keyLesson)}
                  </div>
                </div>
              `;
            }).join('') : `<p style="color:var(--text-muted);">Precedent regulatory approval outcomes appear here.</p>`}
          </div>
        </div>
      </div>

      <!-- Live ClinicalTrials.gov Precedent Table -->
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">🌐 Comparable Protocols from ClinicalTrials.gov (${trials.length})</h3>
            <p class="card-subtitle">Live structured extraction of NCT trials, primary &amp; secondary endpoints, enrollment N, duration, and site footprint.</p>
          </div>
        </div>
        ${trials.length ? `
          <div class="table-scroll">
            <table class="data-table">
              <thead>
                <tr>
                  <th>NCT ID &amp; Status</th>
                  <th>Study Title &amp; Sponsor</th>
                  <th>N &amp; Duration</th>
                  <th>Primary Endpoint(s)</th>
                  <th>What Else Was Measured</th>
                  <th>Sites</th>
                </tr>
              </thead>
              <tbody>
                ${trials.map((t) => `
                  <tr>
                    <td>
                      <a href="https://clinicaltrials.gov/study/${encodeURIComponent(t.nctId)}" target="_blank" rel="noopener" style="font-weight:800;color:var(--cobalt-600);text-decoration:none;">${esc(t.nctId)} &nearr;</a>
                      <div style="font-size:11px;color:var(--text-muted);margin-top:3px;">${esc(t.phases)}<br/>${esc(t.status)}</div>
                    </td>
                    <td style="min-width:220px;">
                      <div style="font-weight:700;">${esc(t.title)}</div>
                      <div style="font-size:11.5px;color:var(--text-muted);margin-top:2px;">Sponsor: ${esc(t.sponsor)}</div>
                      ${t.armsSummary ? `<div style="font-size:11px;color:var(--teal-700);margin-top:3px;">Arms: ${esc(t.armsSummary)}</div>` : ''}
                    </td>
                    <td style="white-space:nowrap;">
                      <strong>N = ${t.enrollmentN != null ? esc(t.enrollmentN) : '—'}</strong>
                      <div style="font-size:11.5px;color:var(--text-muted);">${t.durationMonths ? esc(t.durationMonths) + ' mos' : esc(t.startDate || '')}</div>
                    </td>
                    <td style="min-width:200px;">
                      ${(t.primaryEndpoints || []).map((ep) => `<div style="margin-bottom:4px;">&bull; ${esc(ep)}</div>`).join('')}
                    </td>
                    <td style="min-width:200px;font-size:12px;color:var(--text-secondary);">
                      ${(t.secondaryMeasures || []).slice(0, 4).map((sm) => `<div>&bull; ${esc(sm)}</div>`).join('')}
                    </td>
                    <td style="white-space:nowrap;">
                      ${t.sitesCount ? `<strong>${esc(t.sitesCount)}</strong> sites` : '—'}
                      ${t.countriesCount ? `<div style="font-size:11px;color:var(--text-muted);">${esc(t.countriesCount)} countries</div>` : ''}
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : `<p style="color:var(--text-muted);">Click "Run Precedent &amp; Approval Pressure-Check" to pull live ClinicalTrials.gov trials.</p>`}
      </div>
    `;

    container.querySelector('#btn-next-synopsis')?.addEventListener('click', () => switchView('synopsis'));

    container.querySelector('#btn-run-design-engine')?.addEventListener('click', async () => {
      const indication = container.querySelector('#de-indication').value.trim();
      const intervention = container.querySelector('#de-intervention').value.trim();
      const phase = container.querySelector('#de-phase').value;
      const proposedConcept = container.querySelector('#de-concept').value.trim();
      if (!indication) {
        showToast('Please enter an indication to research.', 'warn');
        return;
      }
      p.indication = indication;
      p.intervention = intervention;
      p.phase = phase;
      p.designEngine = p.designEngine || {};
      p.designEngine.proposedConcept = proposedConcept;

      const statusEl = container.querySelector('#de-live-status');
      try {
        const res = await window.PP_API.runDesignEngine({
          indication,
          intervention,
          phase,
          proposedConcept,
          onStatus: (msg) => {
            state.designStreamStatus = msg;
            if (statusEl) statusEl.textContent = msg;
          },
          onTrials: (liveTrials) => {
            p.designEngine.precedentTrials = liveTrials;
          }
        });
        state.designStreamStatus = '';
        if (res.trials && res.trials.length) {
          p.designEngine.precedentTrials = res.trials;
        }
        if (res.analysis) {
          p.designEngine.executiveSummary = res.analysis.executiveSummary || p.designEngine.executiveSummary;
          p.designEngine.benchmarks = res.analysis.benchmarks || p.designEngine.benchmarks;
          p.designEngine.approvalPrecedent = res.analysis.approvalPrecedent || p.designEngine.approvalPrecedent;
          p.designEngine.pressureCheck = res.analysis.pressureCheck || p.designEngine.pressureCheck;
        }
        await persistActiveProtocol(res.aiPowered
          ? 'Precedent trials & Claude Opus 5.5 Design Pressure-Check updated!'
          : (res.reason || 'Fetched live ClinicalTrials.gov trials!'));
        renderDesignView(container, p);
      } catch (err) {
        state.designStreamStatus = '';
        showToast(err.message || 'Design Engine query failed.', 'error');
      }
    });

    container.querySelector('#btn-apply-benchmarks')?.addEventListener('click', async () => {
      if (bm.typicalPrimaryEndpoint) p.primaryEndpoint = bm.typicalPrimaryEndpoint;
      if (Array.isArray(bm.secondaryAndExploratoryMeasures) && bm.secondaryAndExploratoryMeasures.length) {
        p.secondaryEndpoints = bm.secondaryAndExploratoryMeasures.slice();
      }
      if (bm.standardControlArm) p.controlArm = bm.standardControlArm;
      await persistActiveProtocol('Benchmarks adopted into canonical Protocol Blueprint!');
      renderDesignView(container, p);
    });

    container.querySelectorAll('[data-promote-pc]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const pc = pressures[Number(btn.dataset.promotePc)];
        if (!pc) return;
        p.decisions = p.decisions || [];
        p.decisions.unshift({
          id: 'dec-pc-' + Date.now().toString(36),
          title: `${pc.dimension}: ${pc.finding.slice(0, 76)}`,
          section: 'Study Design Pressure-Check',
          category: pc.dimension || 'Endpoints',
          priority: pc.severity === 'critical' ? 'critical' : 'high',
          ownerRole: /stat|endpoint/i.test(pc.dimension) ? 'Biostatistics' : 'Medical Monitor',
          ownerName: '',
          ownerEmail: '',
          dueDate: p.targetLockDate || new Date().toISOString().slice(0, 10),
          status: 'open',
          conflictSummary: pc.finding,
          sourceComments: [`Design Engine Pressure-Check: "${pc.finding}"`],
          optionA: pc.recommendation,
          optionB: 'Retain original concept assumption and document rationale for Regulatory',
          aiRecommendation: pc.recommendation,
          recommendedChoice: 'optionA',
          ruling: null
        });
        await persistActiveProtocol('Added to Forced-Decision Queue!');
        switchView('decisions');
      });
    });
  }

  // ==========================================================================
  // STEP 2: PROTOCOL SYNOPSIS (DRAFT FOR VENDOR RFPs & SITE FEASIBILITY)
  // ==========================================================================
  function ensureSynopsisModel(p) {
    if (!p.synopsis || !p.synopsis.rationale) {
      const sampleMatch = window.PP_SAMPLES
        ? window.PP_SAMPLES.getSampleProtocols().find((sp) => sp.id === p.id)
        : null;
      if (sampleMatch && sampleMatch.synopsis) {
        p.synopsis = JSON.parse(JSON.stringify(sampleMatch.synopsis));
      } else {
        const ops = p.operationalRequirements || {};
        const autoVendorNotes = [];
        if (ops.centralImaging) autoVendorNotes.push('Central Imaging / BICR Vendor: Standardized tumor/imaging charter and site scanner qualification required.');
        if (ops.coldChainMinus80) autoVendorNotes.push('Pharmacy & IP Depot: Requires -80°C ultra-low freezer storage and calibrated temperature excursion monitoring.');
        if (ops.unblindedPharmacist) autoVendorNotes.push('Site Pharmacy Blinding: Dedicated unblinded pharmacist and unblinded monitor workflow required.');
        if (ops.specialtyBiopsyLab) autoVendorNotes.push('Central Pathology & Biomarker Lab: Pre-assembled tissue/biospecimen collection kits and courier logistics.');
        if (ops.ecoaProDevices) autoVendorNotes.push('eCOA / ePRO System: Patient device/BYOD provisioning and site coordinator training prior to FPI.');
        if (ops.companionDiagnostic) autoVendorNotes.push('Companion / Investigational Diagnostic: Central assay turnaround time must fit screening window.');
        if (!autoVendorNotes.length) autoVendorNotes.push('Standard safety central laboratory, IRT randomization, and EDC vendor setup.');

        p.synopsis = {
          rationale: (p.designEngine && p.designEngine.executiveSummary) || `Clinical evaluation of ${p.intervention || 'investigational therapy'} to address unmet medical need in ${p.indication || 'the target population'}.`,
          studyDesignSummary: `Multicenter, ${p.phase || 'Phase II'} clinical study in patients with ${p.indication || 'target indication'}, comparing ${p.intervention || 'investigational product'} against ${p.controlArm || 'control'} across approximately ${p.targetSites || 35} sites in ${(p.plannedCountries || []).length || 4} countries.`,
          primaryObjective: `To evaluate the clinical efficacy of ${p.intervention || 'study treatment'} in ${p.indication || 'patients'} as measured by ${p.primaryEndpoint || 'the primary endpoint'}.`,
          secondaryObjectives: (p.secondaryEndpoints && p.secondaryEndpoints.length)
            ? p.secondaryEndpoints.map((ep) => `To evaluate ${ep}.`)
            : ['To characterize safety, tolerability, pharmacokinetics, and key secondary efficacy measures.'],
          populationSummary: `Adult patients with confirmed ${p.indication || 'disease'} meeting all protocol eligibility criteria.`,
          dosingAndArms: `Experimental Arm: ${p.intervention || 'Investigational regimen'}. Control / Comparator Arm: ${p.controlArm || 'Placebo / Standard of Care'}.`,
          statisticalSummary: `Planned enrollment of approximately N = ${p.sampleSizeN || 180} patients across ${p.targetSites || 35} clinical sites.`,
          vendorAndFeasibilityNotes: autoVendorNotes
        };
      }
    }
    return p.synopsis;
  }

  function cleanCriterionText(line, stripInternalTags) {
    const raw = String(line || '');
    if (!stripInternalTags) return raw;
    return raw.replace(/\[CONTESTED\]\s*/gi, '').replace(/\[NOTE:[^\]]*\]/gi, '').trim();
  }

  function buildSynopsisExportHtml(p, cleanExternal) {
    const syn = ensureSynopsisModel(p);
    const soa = p.soa || { visits: [], rows: [], footnotes: {} };
    const elig = p.eligibility || { inclusion: [], exclusion: [] };
    const openDecs = (p.decisions || []).filter((d) => d.status !== 'resolved');
    const totalBlood = (soa.visits || []).reduce((s, v) => s + (Number(v.bloodMl) || 0), 0);
    const totalHours = (soa.visits || []).reduce((s, v) => s + (Number(v.patientHours) || 0), 0);
    const watermark = p.status === 'Locked Blueprint'
      ? 'LOCKED PROTOCOL SYNOPSIS — APPROVED FOR START-UP EXECUTION'
      : (cleanExternal
          ? 'CONFIDENTIAL DRAFT PROTOCOL SYNOPSIS — FOR VENDOR RFP & SITE FEASIBILITY USE'
          : `INTERNAL WORKING SYNOPSIS (${openDecs.length} Open Decision(s) Pending Lock)`);

    return `<!DOCTYPE html>
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta charset="utf-8" />
        <title>${esc(p.code)} — Protocol Synopsis</title>
        <style>
          body { font-family: Calibri, 'Segoe UI', Arial, sans-serif; color: #0F1B2D; line-height: 1.45; margin: 28px; font-size: 10.5pt; }
          .banner { background: #0F1B2D; color: #FFFFFF; padding: 10pt 14pt; border-bottom: 3pt solid #17937B; margin-bottom: 14pt; }
          .banner-kicker { color: #7FE7D0; font-size: 8.5pt; font-weight: bold; letter-spacing: 1px; text-transform: uppercase; }
          .banner-title { font-size: 16pt; font-weight: bold; margin: 4pt 0 2pt; }
          h2 { color: #17937B; font-size: 12.5pt; border-bottom: 1pt solid #CBD5E1; padding-bottom: 3pt; margin-top: 16pt; margin-bottom: 7pt; text-transform: uppercase; }
          table { border-collapse: collapse; width: 100%; margin: 8pt 0 12pt; font-size: 9.5pt; }
          th { background: #0F1B2D; color: #FFFFFF; padding: 6pt 8pt; border: 1pt solid #CBD5E1; text-align: left; }
          .meta-th { background: #F1F5F9; color: #0F1B2D; width: 20%; font-weight: bold; }
          td { padding: 6pt 8pt; border: 1pt solid #CBD5E1; vertical-align: top; }
          .scope-box { background: #F0FDF9; border: 1pt solid #17937B; padding: 9pt 12pt; margin-top: 10pt; }
          @media print { body { margin: 12mm; } }
        </style>
      </head>
      <body>
        <div class="banner">
          <div class="banner-kicker">${esc(watermark)}</div>
          <div class="banner-title">${esc(p.code)}${p.studyName ? ' (' + esc(p.studyName) + ')' : ''} — Protocol Synopsis</div>
          <div style="font-size:9.5pt;color:#CBD5E1;">${esc(p.title)}</div>
        </div>

        <table>
          <tr><th class="meta-th">Sponsor</th><td>${esc(p.sponsor)}</td><th class="meta-th">Protocol Code / Version</th><td>${esc(p.code)} &middot; ${esc(p.version || 'Draft')}</td></tr>
          <tr><th class="meta-th">Development Phase</th><td>${esc(p.phase)}</td><th class="meta-th">Therapeutic Area</th><td>${esc(p.therapeuticArea)} — ${esc(p.indication)}</td></tr>
          <tr><th class="meta-th">Planned Sample Size</th><td>N = ${esc(p.sampleSizeN)}</td><th class="meta-th">Target Sites &amp; Countries</th><td>${esc(p.targetSites)} sites across ${(p.plannedCountries || []).length} countries (${esc((p.plannedCountries || []).join(', '))})</td></tr>
          <tr><th class="meta-th">Investigational Product</th><td>${esc(p.intervention)}</td><th class="meta-th">Comparator / Control</th><td>${esc(p.controlArm)}</td></tr>
          <tr><th class="meta-th">Treatment Duration</th><td>${esc(p.treatmentDurationWeeks || 'Per protocol')} weeks</td><th class="meta-th">Cumulative Visit Burden</th><td>~${totalHours.toFixed(1)} clinic hrs &middot; ~${totalBlood} mL total blood volume</td></tr>
        </table>

        <h2>1. Study Rationale &amp; Overall Study Design</h2>
        <p><strong>Clinical Rationale:</strong> ${esc(syn.rationale)}</p>
        <p><strong>Study Design &amp; Stratification:</strong> ${esc(syn.studyDesignSummary)}</p>
        <p><strong>Treatment Arms &amp; Dosing Regimen:</strong> ${esc(syn.dosingAndArms)}</p>
        <p><strong>Statistical &amp; Sample Size Basis:</strong> ${esc(syn.statisticalSummary)}</p>

        <h2>2. Study Objectives &amp; Endpoints</h2>
        <table>
          <thead><tr><th style="width:16%;">Tier</th><th style="width:42%;">Objectives</th><th style="width:42%;">Endpoints</th></tr></thead>
          <tbody>
            <tr>
              <td><strong>Primary</strong></td>
              <td>${esc(syn.primaryObjective)}</td>
              <td><strong>${esc(p.primaryEndpoint)}</strong></td>
            </tr>
            <tr>
              <td><strong>Secondary &amp; Exploratory</strong></td>
              <td><ul style="margin:0;padding-left:16px;">${(syn.secondaryObjectives || []).map((o) => `<li>${esc(o)}</li>`).join('')}</ul></td>
              <td><ul style="margin:0;padding-left:16px;">${(p.secondaryEndpoints || []).map((e) => `<li>${esc(e)}</li>`).join('')}</ul></td>
            </tr>
          </tbody>
        </table>

        <h2>3. Patient Population &amp; Key Eligibility Criteria</h2>
        <p><strong>Target Population:</strong> ${esc(syn.populationSummary)}</p>
        <table>
          <thead><tr><th style="width:50%;">Inclusion Criteria</th><th style="width:50%;">Exclusion Criteria</th></tr></thead>
          <tbody>
            <tr>
              <td><ul style="margin:0;padding-left:16px;">${(elig.inclusion || []).map((i) => `<li>${esc(cleanCriterionText(i, cleanExternal))}</li>`).join('')}</ul></td>
              <td><ul style="margin:0;padding-left:16px;">${(elig.exclusion || []).map((x) => `<li>${esc(cleanCriterionText(x, cleanExternal))}</li>`).join('')}</ul></td>
            </tr>
          </tbody>
        </table>

        <h2>4. Schedule of Assessments (SoA) &amp; Site Visit Burden</h2>
        <table>
          <thead>
            <tr>
              <th>Procedure / Assessment</th>
              <th>Category</th>
              ${(soa.visits || []).map((v) => `<th style="text-align:center;">${esc(v.label)}<br/><span style="font-weight:normal;font-size:8pt;">${esc(v.window)} (${esc(v.patientHours)}h / ${esc(v.bloodMl)}mL)</span></th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${(soa.rows || []).map((r) => `
              <tr>
                <td><strong>${esc(r.proc)}</strong>${r.footnote ? ` <sup>[${esc(r.footnote)}]</sup>` : ''}</td>
                <td>${esc(r.category)}</td>
                ${(soa.visits || []).map((_, idx) => `<td style="text-align:center;font-weight:bold;">${esc((r.cells && r.cells[idx]) || '')}</td>`).join('')}
              </tr>
            `).join('')}
          </tbody>
        </table>
        ${Object.keys(soa.footnotes || {}).sort().map((k) => `<p style="font-size:8.5pt;margin:2pt 0;"><strong>${esc(k)}.</strong> ${esc(cleanCriterionText(soa.footnotes[k], cleanExternal))}</p>`).join('')}

        <h2>5. Clinical Operations Vendor RFP &amp; Site Feasibility Highlights</h2>
        <div class="scope-box">
          <ul style="margin:0;padding-left:18px;">
            ${(syn.vendorAndFeasibilityNotes || []).map((n) => `<li>${esc(n)}</li>`).join('')}
          </ul>
        </div>

        ${!cleanExternal && openDecs.length ? `
          <h2>6. Open Provisional Items Pending Protocol Lock (${openDecs.length})</h2>
          <ul>
            ${openDecs.map((d) => `<li><strong>${esc(d.section)} — ${esc(d.title)}</strong> (Owner: ${esc(d.ownerRole)}, Due: ${esc(d.dueDate || 'TBD')})</li>`).join('')}
          </ul>
        ` : ''}
      </body>
      </html>`;
  }

  function renderSynopsisView(container, p) {
    const syn = ensureSynopsisModel(p);
    const soa = p.soa || { visits: [], rows: [], footnotes: {} };
    const elig = p.eligibility || { inclusion: [], exclusion: [] };
    const openDecs = (p.decisions || []).filter((d) => d.status !== 'resolved');
    const cleanMode = state.synopsisExternalCleanMode;
    const totalBlood = (soa.visits || []).reduce((s, v) => s + (Number(v.bloodMl) || 0), 0);
    const totalHours = (soa.visits || []).reduce((s, v) => s + (Number(v.patientHours) || 0), 0);

    container.innerHTML = `
      <div class="section-hero">
        <div>
          <h1>2. Draft Protocol Synopsis (Vendor RFP &amp; Site Feasibility Pack)</h1>
          <p>Output an abbreviated, operational Protocol Synopsis <strong>at any stage</strong> — giving Clinical Operations Objectives &amp; Endpoints, Patient Population / Eligibility, and the Schedule of Assessments to kick off Vendor RFPs and Site Feasibility weeks before final lock.</p>
        </div>
        <div class="hero-actions">
          ${canEdit() ? `<button id="btn-ai-synopsis" class="btn btn-primary">✨ Refresh Synopsis with Claude Opus 5.5</button>` : ''}
          <button id="btn-export-syn-word" class="btn btn-secondary">📄 Export Word (.doc)</button>
          <button id="btn-print-syn-pdf" class="btn btn-secondary">🖨️ Print / Save PDF</button>
          <button id="btn-copy-syn-brief" class="btn btn-secondary">📋 Copy RFP Brief</button>
          <button id="btn-syn-next-decisions" class="btn btn-navy">Next: Decision Queue &rarr;</button>
        </div>
      </div>

      <!-- Controls Bar: Clean External Vendor/Site Mode vs Internal Mode + Inline Editor Toggle -->
      <div class="filter-bar">
        <div class="pill-tabs">
          <button class="pill-tab ${cleanMode ? 'active' : ''}" id="btn-syn-mode-clean">🌐 Clean External View (For Vendors &amp; Sites)</button>
          <button class="pill-tab ${!cleanMode ? 'active' : ''}" id="btn-syn-mode-internal">🔬 Internal Draft View (${openDecs.length} Open Decisions Marked)</button>
        </div>
        ${canEdit() ? `
          <button id="btn-toggle-syn-edit" class="btn ${state.synopsisEditing ? 'btn-primary' : 'btn-secondary'} btn-sm">
            ${state.synopsisEditing ? '✓ Done Editing Synopsis' : '✎ Edit Synopsis Narrative'}
          </button>
        ` : ''}
      </div>

      ${state.synopsisEditing && canEdit() ? `
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">✎ Edit Protocol Synopsis Narrative &amp; Vendor Scoping</h3>
              <p class="card-subtitle">Eligibility Criteria and Schedule of Assessments sync automatically from your live workspace.</p>
            </div>
            <button id="btn-save-syn-edits" class="btn btn-primary btn-sm">Save Synopsis Changes</button>
          </div>
          <div class="form-grid">
            <div class="form-group full">
              <label class="form-label">Clinical Rationale</label>
              <textarea id="syn-ed-rationale" class="form-textarea">${esc(syn.rationale)}</textarea>
            </div>
            <div class="form-group full">
              <label class="form-label">Overall Study Design &amp; Stratification</label>
              <textarea id="syn-ed-design" class="form-textarea">${esc(syn.studyDesignSummary)}</textarea>
            </div>
            <div class="form-group">
              <label class="form-label">Primary Objective</label>
              <textarea id="syn-ed-pri-obj" class="form-textarea">${esc(syn.primaryObjective)}</textarea>
            </div>
            <div class="form-group">
              <label class="form-label">Primary Endpoint</label>
              <textarea id="syn-ed-pri-ep" class="form-textarea">${esc(p.primaryEndpoint)}</textarea>
            </div>
            <div class="form-group">
              <label class="form-label">Secondary Objectives (one per line)</label>
              <textarea id="syn-ed-sec-obj" class="form-textarea">${esc((syn.secondaryObjectives || []).join('\n'))}</textarea>
            </div>
            <div class="form-group">
              <label class="form-label">Secondary &amp; Exploratory Endpoints (one per line)</label>
              <textarea id="syn-ed-sec-ep" class="form-textarea">${esc((p.secondaryEndpoints || []).join('\n'))}</textarea>
            </div>
            <div class="form-group">
              <label class="form-label">Target Patient Population Summary</label>
              <textarea id="syn-ed-pop" class="form-textarea">${esc(syn.populationSummary)}</textarea>
            </div>
            <div class="form-group">
              <label class="form-label">Treatment Arms &amp; Dosing Regimen</label>
              <textarea id="syn-ed-arms" class="form-textarea">${esc(syn.dosingAndArms)}</textarea>
            </div>
            <div class="form-group full">
              <label class="form-label">Statistical &amp; Sample Size Summary</label>
              <input id="syn-ed-stats" class="form-input" value="${esc(syn.statisticalSummary)}" />
            </div>
            <div class="form-group full">
              <label class="form-label">Vendor RFP &amp; Site Feasibility Highlights (one bullet per line)</label>
              <textarea id="syn-ed-vendor" class="form-textarea">${esc((syn.vendorAndFeasibilityNotes || []).join('\n'))}</textarea>
            </div>
          </div>
        </div>
      ` : ''}

      <!-- Live Executive Protocol Synopsis Sheet -->
      <div class="synopsis-doc-sheet">
        <div class="synopsis-watermark-bar">
          <div>
            <div style="font-size:11px;font-weight:800;letter-spacing:0.12em;color:var(--mint-300);text-transform:uppercase;">
              ${p.status === 'Locked Blueprint'
                ? 'LOCKED PROTOCOL SYNOPSIS · READY FOR ACTIVATION'
                : (cleanMode
                    ? 'CONFIDENTIAL DRAFT SYNOPSIS · FOR VENDOR RFP & SITE FEASIBILITY'
                    : `INTERNAL PROVISIONAL SYNOPSIS · ${openDecs.length} OPEN DECISION(S) PENDING LOCK`)}
            </div>
            <div style="font-size:19px;font-weight:800;margin-top:2px;">${esc(p.code)}${p.studyName ? ' · ' + esc(p.studyName) : ''} — Protocol Synopsis</div>
          </div>
          <div style="text-align:right;font-size:12px;color:rgba(255,255,255,0.8);">
            <div><strong>Sponsor:</strong> ${esc(p.sponsor)}</div>
            <div><strong>Target Lock:</strong> ${esc(p.targetLockDate || 'TBD')}</div>
          </div>
        </div>

        <div class="synopsis-sheet-body">
          <!-- Header Identification Grid -->
          <table class="synopsis-meta-table">
            <tr>
              <th>Study Title</th>
              <td colspan="3"><strong>${esc(p.title)}</strong></td>
            </tr>
            <tr>
              <th>Phase &amp; Indication</th>
              <td>${esc(p.phase)} &middot; ${esc(p.indication)}</td>
              <th>Planned Sample Size</th>
              <td><strong>N = ${esc(p.sampleSizeN)}</strong> (${esc(p.targetSites)} planned sites / ${(p.plannedCountries || []).length} countries)</td>
            </tr>
            <tr>
              <th>Investigational Drug</th>
              <td>${esc(p.intervention)}</td>
              <th>Comparator / Control</th>
              <td>${esc(p.controlArm)}</td>
            </tr>
            <tr>
              <th>Planned Footprint</th>
              <td>${esc((p.plannedCountries || []).join(', '))}</td>
              <th>Site Visit Burden</th>
              <td><strong>~${totalHours.toFixed(1)} clinic hrs</strong> &middot; <strong>~${totalBlood} mL</strong> cumulative blood</td>
            </tr>
          </table>

          <!-- 1. Study Rationale & Design -->
          <div class="synopsis-sec-block" style="margin-top:6px;padding-top:0;border-top:none;">
            <h3 class="synopsis-sec-heading"><span>1. Study Rationale, Design &amp; Treatment Regimen</span></h3>
            <p style="margin:0 0 8px;"><strong>Clinical Rationale:</strong> ${esc(syn.rationale)}</p>
            <p style="margin:0 0 8px;"><strong>Study Design:</strong> ${esc(syn.studyDesignSummary)}</p>
            <p style="margin:0 0 8px;"><strong>Arms &amp; Dosing:</strong> ${esc(syn.dosingAndArms)}</p>
            <p style="margin:0;"><strong>Statistical Basis:</strong> ${esc(syn.statisticalSummary)}</p>
          </div>

          <!-- 2. Objectives & Endpoints -->
          <div class="synopsis-sec-block">
            <h3 class="synopsis-sec-heading"><span>2. Study Objectives &amp; Endpoints</span></h3>
            <div class="table-scroll">
              <table class="data-table">
                <thead>
                  <tr>
                    <th style="width:15%;">Level</th>
                    <th style="width:42.5%;">Objectives</th>
                    <th style="width:42.5%;">Endpoints</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td><span class="badge badge-pass">PRIMARY</span></td>
                    <td>${esc(syn.primaryObjective)}</td>
                    <td><strong>${esc(p.primaryEndpoint)}</strong></td>
                  </tr>
                  <tr>
                    <td><span class="badge badge-info">SECONDARY</span></td>
                    <td>
                      <ul style="margin:0;padding-left:18px;">
                        ${(syn.secondaryObjectives || []).map((o) => `<li style="margin-bottom:4px;">${esc(o)}</li>`).join('')}
                      </ul>
                    </td>
                    <td>
                      <ul style="margin:0;padding-left:18px;">
                        ${(p.secondaryEndpoints || []).map((e) => `<li style="margin-bottom:4px;">${esc(e)}</li>`).join('')}
                      </ul>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <!-- 3. Patient Population & Eligibility Criteria -->
          <div class="synopsis-sec-block">
            <h3 class="synopsis-sec-heading">
              <span>3. Patient Population &amp; Key Eligibility Criteria</span>
              <button class="btn btn-secondary btn-sm" id="btn-syn-jump-elig">Edit I/E in Step 4 &rarr;</button>
            </h3>
            <p style="margin:0 0 12px;"><strong>Target Patient Population:</strong> ${esc(syn.populationSummary)}</p>
            <div class="grid-2">
              <div style="background:var(--bg-subtle);border:1px solid var(--border-light);border-radius:10px;padding:12px 15px;">
                <div style="font-weight:800;font-size:12px;color:var(--teal-700);text-transform:uppercase;margin-bottom:6px;">Inclusion Criteria (${(elig.inclusion || []).length})</div>
                <ul style="margin:0;padding-left:18px;font-size:12.5px;">
                  ${(elig.inclusion || []).map((inc) => `<li style="margin-bottom:5px;">${esc(cleanCriterionText(inc, cleanMode))}</li>`).join('')}
                </ul>
              </div>
              <div style="background:var(--bg-subtle);border:1px solid var(--border-light);border-radius:10px;padding:12px 15px;">
                <div style="font-weight:800;font-size:12px;color:var(--danger-600);text-transform:uppercase;margin-bottom:6px;">Exclusion Criteria (${(elig.exclusion || []).length})</div>
                <ul style="margin:0;padding-left:18px;font-size:12.5px;">
                  ${(elig.exclusion || []).map((exc) => `<li style="margin-bottom:5px;">${esc(cleanCriterionText(exc, cleanMode))}</li>`).join('')}
                </ul>
              </div>
            </div>
          </div>

          <!-- 4. Schedule of Assessments (SoA) -->
          <div class="synopsis-sec-block">
            <h3 class="synopsis-sec-heading">
              <span>4. Schedule of Assessments (SoA)</span>
              <button class="btn btn-secondary btn-sm" id="btn-syn-jump-soa">Edit SoA Matrix in Step 4 &rarr;</button>
            </h3>
            <div class="table-scroll">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Assessment / Procedure</th>
                    <th>Category</th>
                    ${(soa.visits || []).map((v) => `
                      <th style="text-align:center;">
                        <div>${esc(v.label)}</div>
                        <div style="font-size:10px;font-weight:500;color:var(--mint-300);">${esc(v.window)}</div>
                        <div style="font-size:10px;color:rgba(255,255,255,0.72);">${esc(v.patientHours)}h &middot; ${esc(v.bloodMl)}mL</div>
                      </th>
                    `).join('')}
                  </tr>
                </thead>
                <tbody>
                  ${(soa.rows || []).map((r) => `
                    <tr>
                      <td style="font-weight:600;">${esc(r.proc)}${r.footnote ? `<span class="fn-sup">${esc(r.footnote)}</span>` : ''}</td>
                      <td style="font-size:11.5px;color:var(--text-muted);">${esc(r.category)}</td>
                      ${(soa.visits || []).map((_, idx) => `<td style="text-align:center;font-weight:800;color:var(--teal-700);">${esc((r.cells && r.cells[idx]) || '—')}</td>`).join('')}
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
            <div style="margin-top:8px;font-size:12px;color:var(--text-secondary);">
              ${Object.keys(soa.footnotes || {}).sort().map((k) => `<div><strong>${esc(k)}.</strong> ${esc(cleanCriterionText(soa.footnotes[k], cleanMode))}</div>`).join('')}
            </div>
          </div>

          <!-- 5. Vendor Scoping & Site Feasibility Highlights -->
          <div class="synopsis-sec-block">
            <h3 class="synopsis-sec-heading"><span>5. Vendor Scoping &amp; Site Feasibility Operational Highlights</span></h3>
            <div class="vendor-scope-box">
              <ul style="margin:0;padding-left:18px;font-size:13px;">
                ${(syn.vendorAndFeasibilityNotes || []).map((n) => `<li style="margin-bottom:5px;">${esc(n)}</li>`).join('')}
              </ul>
            </div>
          </div>

          ${!cleanMode && openDecs.length ? `
            <div class="synopsis-sec-block">
              <h3 class="synopsis-sec-heading"><span style="color:var(--warn-600);">6. Open Provisional Items Pending Final Adjudication (${openDecs.length})</span></h3>
              ${openDecs.map((d) => `
                <div style="padding:8px 12px;background:var(--warn-bg);border:1px solid #FDE68A;border-radius:8px;margin-bottom:6px;font-size:12.5px;">
                  <strong>${esc(d.section)} — ${esc(d.title)}</strong> &middot; Owner: ${esc(d.ownerRole)} (Due ${esc(d.dueDate || 'TBD')})
                </div>
              `).join('')}
            </div>
          ` : ''}
        </div>
      </div>
    `;

    container.querySelector('#btn-syn-next-decisions')?.addEventListener('click', () => switchView('decisions'));
    container.querySelector('#btn-syn-jump-elig')?.addEventListener('click', () => switchView('stress'));
    container.querySelector('#btn-syn-jump-soa')?.addEventListener('click', () => switchView('stress'));

    container.querySelector('#btn-syn-mode-clean')?.addEventListener('click', () => {
      state.synopsisExternalCleanMode = true;
      renderSynopsisView(container, p);
    });
    container.querySelector('#btn-syn-mode-internal')?.addEventListener('click', () => {
      state.synopsisExternalCleanMode = false;
      renderSynopsisView(container, p);
    });

    container.querySelector('#btn-toggle-syn-edit')?.addEventListener('click', () => {
      state.synopsisEditing = !state.synopsisEditing;
      renderSynopsisView(container, p);
    });

    container.querySelector('#btn-save-syn-edits')?.addEventListener('click', async () => {
      syn.rationale = container.querySelector('#syn-ed-rationale').value.trim();
      syn.studyDesignSummary = container.querySelector('#syn-ed-design').value.trim();
      syn.primaryObjective = container.querySelector('#syn-ed-pri-obj').value.trim();
      p.primaryEndpoint = container.querySelector('#syn-ed-pri-ep').value.trim();
      syn.secondaryObjectives = container.querySelector('#syn-ed-sec-obj').value.split('\n').map((s) => s.trim()).filter(Boolean);
      p.secondaryEndpoints = container.querySelector('#syn-ed-sec-ep').value.split('\n').map((s) => s.trim()).filter(Boolean);
      syn.populationSummary = container.querySelector('#syn-ed-pop').value.trim();
      syn.dosingAndArms = container.querySelector('#syn-ed-arms').value.trim();
      syn.statisticalSummary = container.querySelector('#syn-ed-stats').value.trim();
      syn.vendorAndFeasibilityNotes = container.querySelector('#syn-ed-vendor').value.split('\n').map((s) => s.trim()).filter(Boolean);
      state.synopsisEditing = false;
      await persistActiveProtocol('Protocol Synopsis updated & saved!');
      renderSynopsisView(container, p);
    });

    container.querySelector('#btn-ai-synopsis')?.addEventListener('click', async () => {
      const res = await window.PP_API.runAiProtocolMode('generate_synopsis', p.id, {
        code: p.code,
        studyName: p.studyName,
        title: p.title,
        phase: p.phase,
        indication: p.indication,
        intervention: p.intervention,
        controlArm: p.controlArm,
        sampleSizeN: p.sampleSizeN,
        targetSites: p.targetSites,
        plannedCountries: p.plannedCountries,
        primaryEndpoint: p.primaryEndpoint,
        secondaryEndpoints: p.secondaryEndpoints,
        operationalRequirements: p.operationalRequirements,
        eligibility: p.eligibility,
        soa: p.soa,
        decisions: p.decisions
      });
      if (res.aiPowered && res.result) {
        p.synopsis = { ...syn, ...res.result };
        await persistActiveProtocol('Claude Opus 5.5 refreshed the Protocol Synopsis!');
        renderSynopsisView(container, p);
      } else {
        await persistActiveProtocol('Synopsis synchronized with current protocol blueprint!');
        showToast(res.reason || 'Synopsis synchronized locally.', 'warn');
        renderSynopsisView(container, p);
      }
    });

    container.querySelector('#btn-export-syn-word')?.addEventListener('click', () => {
      const htmlDoc = buildSynopsisExportHtml(p, state.synopsisExternalCleanMode);
      const blob = new Blob(['\ufeff', htmlDoc], { type: 'application/msword' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const suffix = state.synopsisExternalCleanMode ? 'Feasibility_Vendor_Synopsis' : 'Internal_Draft_Synopsis';
      a.download = `${p.code}_${suffix}.doc`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`Exported ${p.code}_${suffix}.doc!`);
    });

    container.querySelector('#btn-print-syn-pdf')?.addEventListener('click', () => {
      const htmlDoc = buildSynopsisExportHtml(p, state.synopsisExternalCleanMode);
      const w = window.open('', '_blank');
      if (!w) {
        showToast('Allow pop-ups to open the PDF print view (or use Export Word .doc).', 'warn');
        return;
      }
      w.document.open();
      w.document.write(htmlDoc);
      w.document.close();
      setTimeout(() => { w.focus(); w.print(); }, 300);
    });

    container.querySelector('#btn-copy-syn-brief')?.addEventListener('click', async () => {
      const brief = [
        `${p.code} (${p.studyName || ''}) — DRAFT PROTOCOL SYNOPSIS FOR VENDOR RFP & SITE FEASIBILITY`,
        `Title: ${p.title}`,
        `Sponsor: ${p.sponsor} | Phase: ${p.phase} | Indication: ${p.indication}`,
        `Scale: N = ${p.sampleSizeN} | ~${p.targetSites} sites | Countries: ${(p.plannedCountries || []).join(', ')}`,
        ``,
        `1. DESIGN & ARMS: ${syn.studyDesignSummary} ${syn.dosingAndArms}`,
        `2. PRIMARY OBJECTIVE & ENDPOINT: ${syn.primaryObjective} -> ${p.primaryEndpoint}`,
        `3. SECONDARY ENDPOINTS: ${(p.secondaryEndpoints || []).join('; ')}`,
        `4. PATIENT POPULATION: ${syn.populationSummary}`,
        `5. VENDOR & FEASIBILITY HIGHLIGHTS:`,
        ...(syn.vendorAndFeasibilityNotes || []).map((n) => `   - ${n}`)
      ].join('\n');
      try { await navigator.clipboard.writeText(brief); } catch (e) {}
      showToast('Copied Vendor RFP & Site Feasibility Synopsis Brief to clipboard!');
    });
  }

  // ==========================================================================
  // STEP 3: FORCED-DECISION & COMMENT ADJUDICATION QUEUE
  // ==========================================================================
  function renderDecisionsView(container, p) {
    const allDecs = p.decisions || [];
    const filtered = allDecs.filter((d) => {
      if (state.decisionOwnerFilter !== 'All' && d.ownerRole !== state.decisionOwnerFilter) return false;
      if (state.decisionStatusFilter === 'open' && d.status === 'resolved') return false;
      if (state.decisionStatusFilter === 'resolved' && d.status !== 'resolved') return false;
      return true;
    });

    const totalCommentsExtracted = state.parsedDocxFiles.reduce((acc, f) => acc + f.comments.length + f.tbdItems.length, 0);

    container.innerHTML = `
      <div class="section-hero">
        <div>
          <h1>3. Forced-Decision &amp; Comment Adjudication Queue</h1>
          <p>Turn messy Word margin comments, conflicting redlines, and <code>[TBD]</code>s into assigned decision cards with one owner, a hard deadline tied to Protocol Lock, and an AI-backed recommendation.</p>
        </div>
        <div class="hero-actions">
          ${canEdit() ? `<button id="btn-add-decision" class="btn btn-primary">+ New Forced Decision</button>` : ''}
          <button id="btn-next-stress" class="btn btn-navy">Next: Stress Test &amp; SoA &rarr;</button>
        </div>
      </div>

      <!-- Native Browser .DOCX Comment & Redline Ingestion -->
      ${canEdit() ? `
        <div class="card">
          <div class="docx-dropzone" id="docx-dropzone">
            <input id="docx-file-input" type="file" accept=".docx" multiple class="hidden" />
            <div style="font-size:22px;margin-bottom:4px;">📄</div>
            <div style="font-size:14.5px;font-weight:800;color:var(--navy-900);">Drop Reviewed Protocol Drafts (<code>.docx</code>) Here — or Click to Browse</div>
            <div style="font-size:12.5px;color:var(--text-secondary);margin-top:3px;">
              Upload 1 or multiple reviewer Word files at once. Automatically extracts <code>&lt;w:comment&gt;</code> margin bubbles, tracked redlines, and inline <code>[TBD]</code>s right in your browser.
            </div>
          </div>

          ${state.parsedDocxFiles.length ? `
            <div style="margin-top:14px;padding:12px 15px;background:var(--mint-100);border:1px solid rgba(23,147,123,0.3);border-radius:10px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
              <div>
                <strong>Parsed ${state.parsedDocxFiles.length} Word file(s):</strong>
                ${state.parsedDocxFiles.map((f) => `${esc(f.fileName)} (${f.comments.length} comments, ${f.redlines.length} redlines, ${f.tbdItems.length} TBDs)`).join(' · ')}
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button id="btn-ai-cluster-docx" class="btn btn-primary btn-sm">✨ AI Cluster &amp; Recommend (${totalCommentsExtracted} items)</button>
                <button id="btn-raw-import-docx" class="btn btn-secondary btn-sm">+ Import Directly</button>
              </div>
            </div>
          ` : ''}
        </div>
      ` : ''}

      <!-- Owner & Status Filter Bar -->
      <div class="filter-bar">
        <div class="pill-tabs">
          ${['All', ...OWNER_ROLES].map((role) => {
            const cnt = role === 'All'
              ? allDecs.filter((d) => d.status !== 'resolved').length
              : allDecs.filter((d) => d.ownerRole === role && d.status !== 'resolved').length;
            return `<button class="pill-tab ${state.decisionOwnerFilter === role ? 'active' : ''}" data-owner-filter="${esc(role)}">${esc(role)} (${cnt})</button>`;
          }).join('')}
        </div>

        <div class="pill-tabs">
          ${[
            { id: 'all', label: `All (${allDecs.length})` },
            { id: 'open', label: `Open (${allDecs.filter((d) => d.status !== 'resolved').length})` },
            { id: 'resolved', label: `Adjudicated (${allDecs.filter((d) => d.status === 'resolved').length})` }
          ].map((st) => `<button class="pill-tab ${state.decisionStatusFilter === st.id ? 'active' : ''}" data-status-filter="${st.id}">${st.label}</button>`).join('')}
        </div>
      </div>

      <!-- Decision Cards List -->
      <div id="decision-cards-list">
        ${filtered.length ? filtered.map((d) => renderSingleDecisionCard(d, p)).join('') : `
          <div class="card" style="text-align:center;color:var(--text-muted);padding:32px;">
            No decision items match the selected filter.
          </div>
        `}
      </div>
    `;

    container.querySelector('#btn-next-stress')?.addEventListener('click', () => switchView('stress'));
    container.querySelector('#btn-add-decision')?.addEventListener('click', () => openNewDecisionModal(p));

    // Filter tabs
    container.querySelectorAll('[data-owner-filter]').forEach((b) => {
      b.addEventListener('click', () => {
        state.decisionOwnerFilter = b.dataset.ownerFilter;
        renderDecisionsView(container, p);
      });
    });
    container.querySelectorAll('[data-status-filter]').forEach((b) => {
      b.addEventListener('click', () => {
        state.decisionStatusFilter = b.dataset.statusFilter;
        renderDecisionsView(container, p);
      });
    });

    // DOCX Upload
    const dropzone = container.querySelector('#docx-dropzone');
    const fileInput = container.querySelector('#docx-file-input');
    if (dropzone && fileInput) {
      dropzone.addEventListener('click', () => fileInput.click());
      dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
      dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
      dropzone.addEventListener('drop', async (e) => {
        e.preventDefault();
        dropzone.classList.remove('dragover');
        await handleDocxFiles(e.dataTransfer.files, container, p);
      });
      fileInput.addEventListener('change', async () => {
        await handleDocxFiles(fileInput.files, container, p);
      });
    }

    container.querySelector('#btn-raw-import-docx')?.addEventListener('click', async () => {
      const built = window.PP_DOCX.buildLocalDecisionsFromParsedFiles(state.parsedDocxFiles, p.targetLockDate);
      if (!built.length) {
        showToast('No margin comments or [TBD] placeholders found in uploaded file(s).', 'warn');
        return;
      }
      p.decisions = [...built, ...(p.decisions || [])];
      state.parsedDocxFiles = [];
      await persistActiveProtocol(`Imported ${built.length} decision card(s) from Word!`);
      renderDecisionsView(container, p);
    });

    container.querySelector('#btn-ai-cluster-docx')?.addEventListener('click', async () => {
      const res = await window.PP_API.runAiProtocolMode('adjudicate_comments', p.id, {
        protocolTitle: p.title,
        indication: p.indication,
        phase: p.phase,
        parsedFiles: state.parsedDocxFiles.map((f) => ({
          fileName: f.fileName,
          comments: f.comments,
          redlines: f.redlines.slice(0, 30),
          tbdItems: f.tbdItems
        }))
      });

      if (res.aiPowered && res.result && Array.isArray(res.result.decisions)) {
        const aiCards = res.result.decisions.map((d, i) => ({
          id: 'dec-ai-' + Date.now().toString(36) + '-' + i,
          title: d.title || 'Protocol Decision',
          section: d.section || 'Protocol Draft',
          category: d.category || 'Protocol Design',
          priority: d.priority || 'high',
          ownerRole: d.ownerRole || 'Medical Monitor',
          ownerName: '',
          ownerEmail: '',
          dueDate: p.targetLockDate,
          status: 'open',
          conflictSummary: d.conflictSummary || '',
          sourceComments: Array.isArray(d.sourceComments) ? d.sourceComments : [],
          optionA: d.optionA || 'Approve Option A',
          optionB: d.optionB || 'Approve Option B',
          aiRecommendation: d.aiRecommendation || '',
          recommendedChoice: d.recommendedChoice || 'optionA',
          ruling: null
        }));
        p.decisions = [...aiCards, ...(p.decisions || [])];
        state.parsedDocxFiles = [];
        await persistActiveProtocol(`Claude Opus 5.5 clustered reviewer comments into ${aiCards.length} Forced Decisions!`);
      } else {
        const built = window.PP_DOCX.buildLocalDecisionsFromParsedFiles(state.parsedDocxFiles, p.targetLockDate);
        p.decisions = [...built, ...(p.decisions || [])];
        state.parsedDocxFiles = [];
        await persistActiveProtocol(built.length ? `Imported ${built.length} decision card(s) (${res.reason || 'local parser'})` : (res.reason || 'Completed'));
      }
      renderDecisionsView(container, p);
    });

    // Bind per-card actions
    bindDecisionCardEvents(container, p);
  }

  async function handleDocxFiles(fileList, container, p) {
    if (!fileList || !fileList.length) return;
    const busy = window.PP_API.beginBusy('Parsing Word (.docx) margin comments, redlines & tables...');
    try {
      const parsed = [];
      for (let i = 0; i < fileList.length; i++) {
        const pf = await window.PP_DOCX.parseDocxFile(fileList[i]);
        parsed.push(pf);
      }
      state.parsedDocxFiles = parsed;
      const totalC = parsed.reduce((s, x) => s + x.comments.length, 0);
      const totalT = parsed.reduce((s, x) => s + x.tbdItems.length, 0);
      showToast(`Extracted ${totalC} margin comments & ${totalT} [TBD] items from ${parsed.length} file(s)!`);
      renderDecisionsView(container, p);
    } catch (err) {
      showToast(err.message || 'Unable to parse .docx file.', 'error');
    } finally {
      window.PP_API.endBusy(busy);
    }
  }

  function renderSingleDecisionCard(d, p) {
    const isResolved = d.status === 'resolved';
    const dLeft = daysUntil(d.dueDate);
    const dueLabel = dLeft === null ? 'No date' : (dLeft < 0 ? `${Math.abs(dLeft)}d overdue` : (dLeft === 0 ? 'Due Today' : `Due in ${dLeft}d`));

    return `
      <div class="decision-card ${isResolved ? 'resolved' : esc(d.priority || 'high')}" data-dec-id="${esc(d.id)}">
        <div class="dec-top-row">
          <div style="flex:1;min-width:240px;">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <span class="badge ${isResolved ? 'badge-resolved' : 'badge-' + esc(d.priority || 'high')}">${isResolved ? '✓ ADJUDICATED' : esc(String(d.priority || 'high').toUpperCase())}</span>
              <span class="badge badge-info">${esc(d.category || 'Protocol')}</span>
              <span style="font-size:12px;color:var(--text-muted);font-weight:600;">${esc(d.section || '')}</span>
            </div>
            <h3 class="dec-title">${esc(d.title)}</h3>
          </div>

          <div class="dec-owner-box">
            <select class="form-select" data-owner-select="${esc(d.id)}" style="width:auto;padding:5px 8px;font-size:12px;font-weight:700;" ${canEdit() && !isResolved ? '' : 'disabled'}>
              ${OWNER_ROLES.map((r) => `<option value="${esc(r)}" ${d.ownerRole === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}
            </select>
            <input type="date" class="form-input" data-due-input="${esc(d.id)}" value="${esc(d.dueDate || '')}" style="width:138px;padding:5px 8px;font-size:12px;" ${canEdit() && !isResolved ? '' : 'disabled'} />
            ${!isResolved ? `<span style="font-size:11.5px;font-weight:700;color:${dLeft !== null && dLeft <= 2 ? 'var(--danger-600)' : 'var(--text-secondary)'};">${esc(dueLabel)}</span>` : ''}
            ${canEdit() && !isResolved ? `<button class="btn btn-secondary btn-sm" data-nudge-btn="${esc(d.id)}" title="Send Deadline Reminder to Owner">✉ Nudge</button>` : ''}
          </div>
        </div>

        <div style="font-size:13px;color:var(--text-primary);margin-top:6px;">
          <strong>Core Conflict:</strong> ${esc(d.conflictSummary)}
        </div>

        ${(d.sourceComments && d.sourceComments.length) ? `
          <div class="dec-quotes">
            <div style="font-weight:700;font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:var(--text-muted);margin-bottom:4px;">Source Reviewer Margin Comments</div>
            ${d.sourceComments.map((q) => `<div style="margin-bottom:3px;">&ldquo;${esc(q)}&rdquo;</div>`).join('')}
          </div>
        ` : ''}

        <div class="dec-options-grid">
          <div class="dec-option-box ${d.recommendedChoice === 'optionA' ? 'recommended' : ''}">
            <div style="font-size:11.5px;font-weight:800;color:var(--teal-700);margin-bottom:4px;">
              OPTION A ${d.recommendedChoice === 'optionA' ? '&middot; ★ AI RECOMMENDED' : ''}
            </div>
            <div style="font-size:13px;">${esc(d.optionA)}</div>
          </div>
          <div class="dec-option-box ${d.recommendedChoice === 'optionB' ? 'recommended' : ''}">
            <div style="font-size:11.5px;font-weight:800;color:var(--text-secondary);margin-bottom:4px;">
              OPTION B ${d.recommendedChoice === 'optionB' ? '&middot; ★ AI RECOMMENDED' : ''}
            </div>
            <div style="font-size:13px;">${esc(d.optionB)}</div>
          </div>
        </div>

        ${d.aiRecommendation ? `
          <div class="dec-ai-rec">
            <strong style="color:var(--teal-700);">✨ Claude Opus 5.5 Recommendation:</strong> ${esc(d.aiRecommendation)}
          </div>
        ` : ''}

        ${isResolved && d.ruling ? `
          <div class="dec-ruling-banner">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
              <div>
                <strong>✓ Locked Ruling (${esc(d.ruling.chosen === 'optionA' ? 'Option A' : (d.ruling.chosen === 'optionB' ? 'Option B' : 'Custom Ruling'))}):</strong>
                ${esc(d.ruling.finalText)}
                <div style="font-size:12px;color:var(--text-secondary);margin-top:3px;">
                  <strong>Rationale:</strong> ${esc(d.ruling.rationale || 'Documented')} &middot; <strong>Signed off by:</strong> ${esc(d.ruling.decidedBy)} on ${esc(d.ruling.decidedAt)}
                </div>
              </div>
              ${canEdit() ? `<button class="btn btn-secondary btn-sm" data-reopen-dec="${esc(d.id)}">Reopen</button>` : ''}
            </div>
          </div>
        ` : (canEdit() ? `
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding-top:4px;">
            <input class="form-input" data-rationale-input="${esc(d.id)}" placeholder="Brief rationale for Audit Log (optional)..." style="flex:1;min-width:220px;padding:7px 11px;font-size:12.5px;" />
            <button class="btn btn-primary btn-sm" data-rule-choice="optionA" data-dec="${esc(d.id)}">✓ Rule Option A</button>
            <button class="btn btn-secondary btn-sm" data-rule-choice="optionB" data-dec="${esc(d.id)}">✓ Rule Option B</button>
            <button class="btn btn-secondary btn-sm" data-custom-rule="${esc(d.id)}">✎ Custom Ruling</button>
          </div>
        ` : '')}
      </div>
    `;
  }

  function bindDecisionCardEvents(container, p) {
    container.querySelectorAll('[data-owner-select]').forEach((sel) => {
      sel.addEventListener('change', async () => {
        const d = (p.decisions || []).find((x) => x.id === sel.dataset.ownerSelect);
        if (d) {
          d.ownerRole = sel.value;
          await persistActiveProtocol(`Assigned to ${d.ownerRole}`);
          renderDecisionsView(container, p);
        }
      });
    });

    container.querySelectorAll('[data-due-input]').forEach((inp) => {
      inp.addEventListener('change', async () => {
        const d = (p.decisions || []).find((x) => x.id === inp.dataset.dueInput);
        if (d) {
          d.dueDate = inp.value;
          await persistActiveProtocol('Decision deadline updated.');
          renderDecisionsView(container, p);
        }
      });
    });

    container.querySelectorAll('[data-nudge-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = (p.decisions || []).find((x) => x.id === btn.dataset.nudgeBtn);
        if (!d) return;
        openNudgeModal(p, d);
      });
    });

    container.querySelectorAll('[data-rule-choice]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.dec;
        const choice = btn.dataset.ruleChoice;
        const d = (p.decisions || []).find((x) => x.id === id);
        if (!d) return;
        const ratInput = container.querySelector(`[data-rationale-input="${id}"]`);
        const rationale = (ratInput && ratInput.value.trim()) || 'Approved per cross-functional protocol adjudication.';
        d.status = 'resolved';
        d.ruling = {
          chosen: choice,
          finalText: choice === 'optionA' ? d.optionA : d.optionB,
          rationale,
          decidedBy: `${state.user.firstName} ${state.user.lastName} (${d.ownerRole})`,
          decidedAt: new Date().toISOString().slice(0, 10)
        };
        await persistActiveProtocol(`Decision adjudicated (${choice === 'optionA' ? 'Option A' : 'Option B'}) & logged!`);
        renderDecisionsView(container, p);
      });
    });

    container.querySelectorAll('[data-custom-rule]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = (p.decisions || []).find((x) => x.id === btn.dataset.customRule);
        if (d) openCustomRulingModal(p, d, container);
      });
    });

    container.querySelectorAll('[data-reopen-dec]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const d = (p.decisions || []).find((x) => x.id === btn.dataset.reopenDec);
        if (d) {
          d.status = 'open';
          d.ruling = null;
          await persistActiveProtocol('Decision reopened.');
          renderDecisionsView(container, p);
        }
      });
    });
  }

  function openNudgeModal(p, d) {
    openModal(`
      <h3 style="margin:0 0 6px;">✉ Send Decision Deadline Nudge</h3>
      <p style="margin:0 0 16px;color:var(--text-secondary);font-size:13px;">Remind the assigned functional owner to rule before Protocol Lock (${esc(p.targetLockDate)}).</p>
      <form id="nudge-form" class="form-grid" style="grid-template-columns:1fr;">
        <div class="form-group">
          <label class="form-label">Decision Owner Name (${esc(d.ownerRole)})</label>
          <input id="nd-name" class="form-input" value="${esc(d.ownerName || d.ownerRole)}" required />
        </div>
        <div class="form-group">
          <label class="form-label">Recipient Email</label>
          <input id="nd-email" type="email" class="form-input" value="${esc(d.ownerEmail || '')}" placeholder="owner@sponsor.com" required />
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:8px;">
          <button type="button" class="btn btn-secondary" id="nd-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary">Send Reminder Now</button>
        </div>
      </form>
    `);
    document.getElementById('nd-cancel')?.addEventListener('click', closeModal);
    document.getElementById('nudge-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      d.ownerName = document.getElementById('nd-name').value.trim();
      d.ownerEmail = document.getElementById('nd-email').value.trim();
      await persistActiveProtocol();
      const res = await window.PP_API.nudgeDecisionOwner(p.id, {
        toEmail: d.ownerEmail,
        ownerName: d.ownerName,
        protocolCode: p.code,
        decisionTitle: d.title,
        dueDate: d.dueDate,
        aiRecommendation: d.aiRecommendation
      });
      closeModal();
      if (res.delivery && res.delivery.sent) {
        showToast(`Reminder email sent to ${d.ownerEmail}!`);
      } else {
        showToast(`Owner saved (${d.ownerEmail}). Live email triggers automatically when RESEND_API_KEY is configured.`);
      }
    });
  }

  function openCustomRulingModal(p, d, container) {
    openModal(`
      <h3 style="margin:0 0 6px;">✎ Record Custom Adjudication Ruling</h3>
      <p style="margin:0 0 14px;color:var(--text-secondary);font-size:13px;">${esc(d.title)}</p>
      <form id="custom-rule-form" class="form-grid" style="grid-template-columns:1fr;">
        <div class="form-group">
          <label class="form-label">Final Locked Protocol Wording / Decision</label>
          <textarea id="cr-text" class="form-textarea" required>${esc(d.optionA)}</textarea>
        </div>
        <div class="form-group">
          <label class="form-label">Scientific / Operational Rationale</label>
          <input id="cr-rat" class="form-input" required placeholder="Agreed in cross-functional review..." />
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;">
          <button type="button" class="btn btn-secondary" id="cr-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary">✓ Lock Ruling</button>
        </div>
      </form>
    `);
    document.getElementById('cr-cancel')?.addEventListener('click', closeModal);
    document.getElementById('custom-rule-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      d.status = 'resolved';
      d.ruling = {
        chosen: 'custom',
        finalText: document.getElementById('cr-text').value.trim(),
        rationale: document.getElementById('cr-rat').value.trim(),
        decidedBy: `${state.user.firstName} ${state.user.lastName} (${d.ownerRole})`,
        decidedAt: new Date().toISOString().slice(0, 10)
      };
      closeModal();
      await persistActiveProtocol('Custom ruling locked to Decision Audit Log!');
      renderDecisionsView(container, p);
    });
  }

  function openNewDecisionModal(p) {
    openModal(`
      <h3 style="margin:0 0 14px;">+ Add Forced Protocol Decision</h3>
      <form id="new-dec-form" class="form-grid">
        <div class="form-group full">
          <label class="form-label">Decision Question / Issue</label>
          <input id="ndc-title" class="form-input" required placeholder="e.g., Washout window for prior biologics (4 weeks vs 8 weeks)" />
        </div>
        <div class="form-group">
          <label class="form-label">Protocol Section</label>
          <input id="ndc-sec" class="form-input" placeholder="e.g., Section 5.2 Exclusion #3" />
        </div>
        <div class="form-group">
          <label class="form-label">Assigned Functional Owner</label>
          <select id="ndc-owner" class="form-select">
            ${OWNER_ROLES.map((r) => `<option value="${esc(r)}">${esc(r)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Priority</label>
          <select id="ndc-prio" class="form-select">
            <option value="critical">Critical (Blocks Lock)</option>
            <option value="high" selected>High</option>
            <option value="medium">Medium</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Hard Deadline</label>
          <input id="ndc-due" type="date" class="form-input" value="${esc(p.targetLockDate || '')}" />
        </div>
        <div class="form-group full">
          <label class="form-label">Conflict / Context Summary</label>
          <textarea id="ndc-conf" class="form-textarea" placeholder="Summarize competing viewpoints..."></textarea>
        </div>
        <div class="form-group">
          <label class="form-label">Option A</label>
          <textarea id="ndc-a" class="form-textarea" required></textarea>
        </div>
        <div class="form-group">
          <label class="form-label">Option B</label>
          <textarea id="ndc-b" class="form-textarea" required></textarea>
        </div>
        <div class="form-group full" style="display:flex;justify-content:flex-end;gap:8px;">
          <button type="button" class="btn btn-secondary" id="ndc-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary">Create Decision Card</button>
        </div>
      </form>
    `);
    document.getElementById('ndc-cancel')?.addEventListener('click', closeModal);
    document.getElementById('new-dec-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      p.decisions = p.decisions || [];
      p.decisions.unshift({
        id: 'dec-man-' + Date.now().toString(36),
        title: document.getElementById('ndc-title').value.trim(),
        section: document.getElementById('ndc-sec').value.trim() || 'Protocol Draft',
        category: 'Protocol Design',
        priority: document.getElementById('ndc-prio').value,
        ownerRole: document.getElementById('ndc-owner').value,
        ownerName: '',
        ownerEmail: '',
        dueDate: document.getElementById('ndc-due').value,
        status: 'open',
        conflictSummary: document.getElementById('ndc-conf').value.trim(),
        sourceComments: [],
        optionA: document.getElementById('ndc-a').value.trim(),
        optionB: document.getElementById('ndc-b').value.trim(),
        aiRecommendation: '',
        recommendedChoice: 'optionA',
        ruling: null
      });
      closeModal();
      await persistActiveProtocol('Forced-Decision Card added!');
      renderActiveView();
    });
  }

  // ==========================================================================
  // STEP 3: OPERATIONAL STRESS TEST & INTERACTIVE SOA MATRIX
  // ==========================================================================
  function renderStressView(container, p) {
    const st = p.stressTest || { amendmentRiskScore: 0, riskRating: 'Not Run', findings: [] };
    const elig = p.eligibility || { inclusion: [], exclusion: [] };
    const soa = p.soa || { visits: [], rows: [], footnotes: {} };
    const totalBlood = (soa.visits || []).reduce((s, v) => s + (Number(v.bloodMl) || 0), 0);
    const totalHours = (soa.visits || []).reduce((s, v) => s + (Number(v.patientHours) || 0), 0);
    const definedFnKeys = new Set(Object.keys(soa.footnotes || {}));

    container.innerHTML = `
      <div class="section-hero">
        <div>
          <h1>4. Amendment-Proofing Stress Test &amp; Schedule of Activities (SoA)</h1>
          <p>Catch screen-failure traps, coordinator bottlenecks, cumulative blood volume spikes, and orphaned SoA footnotes before final lock.</p>
        </div>
        <div class="hero-actions">
          ${canEdit() ? `<button id="btn-run-stress-ai" class="btn btn-primary">⚡ Run AI Amendment Stress Test</button>` : ''}
          <button id="btn-next-qc" class="btn btn-navy">Next: Final QC &amp; Format &rarr;</button>
        </div>
      </div>

      <!-- Amendment Risk Summary -->
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">🛡️ Protocol Amendment Risk Score: <span style="color:${st.amendmentRiskScore >= 60 ? 'var(--danger-600)' : 'var(--teal-700)'};">${esc(st.amendmentRiskScore || 0)}/100</span> &middot; ${esc(st.riskRating || '')}</h3>
            <p class="card-subtitle">${esc(st.executiveTakeaway || 'Run AI Stress Test to audit I/E criteria and SoA burden.')}</p>
          </div>
          <div style="display:flex;gap:12px;">
            <div class="lock-metric-chip">
              <div class="lm-label">Total Blood Drawn</div>
              <div class="lm-val">${totalBlood} mL</div>
            </div>
            <div class="lock-metric-chip">
              <div class="lm-label">Est. Chair/Clinic Time</div>
              <div class="lm-val">${totalHours.toFixed(1)} hrs</div>
            </div>
          </div>
        </div>

        ${(st.findings || []).map((f, idx) => `
          <div class="pressure-card ${esc(f.severity)}">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px;">
              <div>
                <span class="badge badge-${f.severity === 'critical' ? 'critical' : 'warning'}">${esc(f.type)}</span>
                <strong style="margin-left:6px;">${esc(f.targetRef)}</strong>
              </div>
              ${canEdit() ? `<button class="btn btn-secondary btn-sm" data-stress-to-dec="${idx}">⚖️ Force Decision</button>` : ''}
            </div>
            <div style="font-size:13px;"><strong>Issue:</strong> ${esc(f.issue)}</div>
            <div style="font-size:12px;color:var(--text-secondary);margin-top:2px;"><strong>Projected Impact:</strong> ${esc(f.impactEstimate)}</div>
            <div style="font-size:12.5px;color:var(--teal-700);font-weight:600;margin-top:3px;"><strong>Mitigation:</strong> ${esc(f.mitigation)}</div>
          </div>
        `).join('')}
      </div>

      <!-- Interactive Schedule of Activities (SoA) Matrix -->
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">📅 Interactive Schedule of Activities (SoA) &amp; Patient Burden Matrix</h3>
            <p class="card-subtitle">Click any visit cell to toggle assessment cadence (<code>—</code> &rarr; <code>X</code> &rarr; <code>Q6W</code>). Red footnote tags indicate missing definitions!</p>
          </div>
          ${canEdit() ? `
            <div style="display:flex;gap:8px;">
              <button id="btn-add-soa-row" class="btn btn-secondary btn-sm">+ Add Assessment</button>
              <button id="btn-add-footnote" class="btn btn-secondary btn-sm">+ Add/Edit Footnote</button>
            </div>
          ` : ''}
        </div>

        <div class="table-scroll">
          <table class="data-table">
            <thead>
              <tr>
                <th>Procedure / Assessment</th>
                <th>Category</th>
                ${(soa.visits || []).map((v) => `
                  <th style="text-align:center;">
                    <div>${esc(v.label)}</div>
                    <div style="font-size:10.5px;font-weight:500;color:var(--mint-300);">${esc(v.window)}</div>
                    <div style="font-size:10px;font-weight:600;color:rgba(255,255,255,0.72);">${esc(v.patientHours)}h &middot; ${esc(v.bloodMl)}mL</div>
                  </th>
                `).join('')}
              </tr>
            </thead>
            <tbody>
              ${(soa.rows || []).map((row, rIdx) => {
                const fn = String(row.footnote || '').trim();
                const isOrphan = fn && !definedFnKeys.has(fn);
                return `
                  <tr>
                    <td style="font-weight:600;">
                      ${esc(row.proc)}
                      ${fn ? `<span class="fn-sup ${isOrphan ? 'orphan' : ''}" title="${isOrphan ? 'Orphaned footnote! Missing in legend below.' : esc(soa.footnotes[fn])}">${esc(fn)}${isOrphan ? ' !' : ''}</span>` : ''}
                    </td>
                    <td><span style="font-size:11.5px;color:var(--text-muted);">${esc(row.category)}</span></td>
                    ${(soa.visits || []).map((_, cIdx) => {
                      const val = (row.cells && row.cells[cIdx]) || '';
                      return `
                        <td style="text-align:center;">
                          <button class="soa-cell-btn ${val ? 'marked' : ''}" data-soa-r="${rIdx}" data-soa-c="${cIdx}" ${canEdit() ? '' : 'disabled'}>${esc(val || '—')}</button>
                        </td>
                      `;
                    }).join('')}
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>

        <div style="margin-top:14px;background:var(--bg-subtle);padding:12px 15px;border-radius:10px;border:1px solid var(--border-light);">
          <div style="font-size:11.5px;font-weight:800;text-transform:uppercase;color:var(--text-muted);margin-bottom:6px;">Schedule of Activities Footnotes</div>
          ${Object.keys(soa.footnotes || {}).sort().map((k) => `
            <div style="font-size:12.5px;margin-bottom:4px;"><strong>${esc(k)}.</strong> ${esc(soa.footnotes[k])}</div>
          `).join('') || '<div style="font-size:12.5px;color:var(--text-muted);">No footnotes defined.</div>'}
        </div>
      </div>

      <!-- Inclusion & Exclusion Criteria -->
      <div class="grid-2">
        <div class="card">
          <h3 class="card-title" style="margin-bottom:10px;">Inclusion Criteria (${elig.inclusion.length})</h3>
          <textarea id="elig-inc-box" class="form-textarea" style="min-height:170px;font-size:12.5px;" ${canEdit() ? '' : 'disabled'}>${esc((elig.inclusion || []).join('\n'))}</textarea>
        </div>
        <div class="card">
          <h3 class="card-title" style="margin-bottom:10px;">Exclusion Criteria (${elig.exclusion.length})</h3>
          <textarea id="elig-exc-box" class="form-textarea" style="min-height:170px;font-size:12.5px;" ${canEdit() ? '' : 'disabled'}>${esc((elig.exclusion || []).join('\n'))}</textarea>
        </div>
      </div>
      ${canEdit() ? `<div style="display:flex;justify-content:flex-end;margin-bottom:18px;"><button id="btn-save-elig" class="btn btn-secondary">Save Eligibility Criteria</button></div>` : ''}
    `;

    container.querySelector('#btn-next-qc')?.addEventListener('click', () => switchView('qc'));

    container.querySelectorAll('[data-soa-r]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const r = Number(btn.dataset.soaR);
        const c = Number(btn.dataset.soaC);
        const cur = p.soa.rows[r].cells[c] || '';
        const next = cur === '' ? 'X' : (cur === 'X' ? 'Q6W' : '');
        p.soa.rows[r].cells[c] = next;
        await persistActiveProtocol();
        renderStressView(container, p);
      });
    });

    container.querySelector('#btn-save-elig')?.addEventListener('click', async () => {
      p.eligibility.inclusion = container.querySelector('#elig-inc-box').value.split('\n').map((s) => s.trim()).filter(Boolean);
      p.eligibility.exclusion = container.querySelector('#elig-exc-box').value.split('\n').map((s) => s.trim()).filter(Boolean);
      await persistActiveProtocol('Inclusion & Exclusion criteria saved!');
      renderStressView(container, p);
    });

    container.querySelector('#btn-add-soa-row')?.addEventListener('click', () => {
      openModal(`
        <h3 style="margin:0 0 12px;">+ Add SoA Procedure Row</h3>
        <form id="soa-row-form" class="form-grid" style="grid-template-columns:1fr;">
          <div class="form-group">
            <label class="form-label">Procedure / Assessment Name</label>
            <input id="sr-proc" class="form-input" required placeholder="e.g., ctDNA Liquid Biopsy (Plasma)" />
          </div>
          <div class="form-group">
            <label class="form-label">Category</label>
            <input id="sr-cat" class="form-input" value="Biomarker" />
          </div>
          <div class="form-group">
            <label class="form-label">Footnote Key (optional, e.g., e)</label>
            <input id="sr-fn" class="form-input" maxlength="2" />
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px;">
            <button type="button" class="btn btn-secondary" id="sr-cancel">Cancel</button>
            <button type="submit" class="btn btn-primary">Add Row</button>
          </div>
        </form>
      `);
      document.getElementById('sr-cancel')?.addEventListener('click', closeModal);
      document.getElementById('soa-row-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        p.soa.rows.push({
          proc: document.getElementById('sr-proc').value.trim(),
          category: document.getElementById('sr-cat').value.trim() || 'Clinical',
          cells: (p.soa.visits || []).map((_, i) => (i === 0 ? 'X' : '')),
          footnote: document.getElementById('sr-fn').value.trim()
        });
        closeModal();
        await persistActiveProtocol('SoA row added!');
        renderStressView(container, p);
      });
    });

    container.querySelector('#btn-add-footnote')?.addEventListener('click', () => {
      openModal(`
        <h3 style="margin:0 0 12px;">Add or Update SoA Footnote</h3>
        <form id="soa-fn-form" class="form-grid" style="grid-template-columns:1fr;">
          <div class="form-group">
            <label class="form-label">Footnote Letter (a, b, c, d, e...)</label>
            <input id="sf-key" class="form-input" required maxlength="2" placeholder="e" />
          </div>
          <div class="form-group">
            <label class="form-label">Footnote Definition</label>
            <textarea id="sf-val" class="form-textarea" required placeholder="Specify exact timing, fasting state, or lab rule..."></textarea>
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px;">
            <button type="button" class="btn btn-secondary" id="sf-cancel">Cancel</button>
            <button type="submit" class="btn btn-primary">Save Footnote</button>
          </div>
        </form>
      `);
      document.getElementById('sf-cancel')?.addEventListener('click', closeModal);
      document.getElementById('soa-fn-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const k = document.getElementById('sf-key').value.trim().toLowerCase();
        p.soa.footnotes = p.soa.footnotes || {};
        p.soa.footnotes[k] = document.getElementById('sf-val').value.trim();
        closeModal();
        await persistActiveProtocol(`Footnote "${k}" saved!`);
        renderStressView(container, p);
      });
    });

    container.querySelector('#btn-run-stress-ai')?.addEventListener('click', async () => {
      const res = await window.PP_API.runAiProtocolMode('stress_test', p.id, {
        indication: p.indication,
        phase: p.phase,
        eligibility: p.eligibility,
        soa: p.soa
      });
      if (res.aiPowered && res.result) {
        p.stressTest = res.result;
        await persistActiveProtocol('Claude Opus 5.5 Stress Test completed!');
        renderStressView(container, p);
      } else {
        showToast(res.reason || 'Showing baseline Stress Test findings.', 'warn');
      }
    });

    container.querySelectorAll('[data-stress-to-dec]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const f = (st.findings || [])[Number(btn.dataset.stressToDec)];
        if (!f) return;
        p.decisions.unshift({
          id: 'dec-st-' + Date.now().toString(36),
          title: `${f.targetRef}: ${f.type}`,
          section: f.targetRef,
          category: 'Eligibility',
          priority: f.severity === 'critical' ? 'critical' : 'high',
          ownerRole: /soa|burden/i.test(f.type) ? 'Clinical Operations' : 'Medical Monitor',
          ownerName: '',
          ownerEmail: '',
          dueDate: p.targetLockDate,
          status: 'open',
          conflictSummary: `${f.issue} (${f.impactEstimate})`,
          sourceComments: [`Amendment Stress-Test Flag: ${f.issue}`],
          optionA: f.mitigation,
          optionB: 'Retain current wording and accept screen-failure / operational burden',
          aiRecommendation: f.mitigation,
          recommendedChoice: 'optionA',
          ruling: null
        });
        await persistActiveProtocol('Promoted to Forced-Decision Queue!');
        switchView('decisions');
      });
    });
  }

  // ==========================================================================
  // STEP 4: FINAL CROSS-CHECK, SOA RECONCILIATION & FORMATTING QC
  // ==========================================================================
  function runDeterministicQcChecks(p) {
    const existing = (p.qcChecks && p.qcChecks.checks) ? p.qcChecks.checks.slice() : [];
    const soa = p.soa || { rows: [], footnotes: {} };
    const fnMap = soa.footnotes || {};

    // Check orphaned SoA footnotes deterministically
    (soa.rows || []).forEach((r) => {
      const fn = String(r.footnote || '').trim();
      if (fn && !fnMap[fn]) {
        const already = existing.some((c) => c.locationA && c.locationA.includes(r.proc) && c.category === 'Footnote Integrity');
        if (!already) {
          existing.unshift({
            id: 'qc-fn-' + Date.now().toString(36),
            severity: 'error',
            category: 'Footnote Integrity',
            locationA: `SoA Row "${r.proc}" (references Footnote "${fn}")`,
            locationB: 'SoA Footnotes Legend',
            discrepancy: `Procedure "${r.proc}" references Footnote "${fn}", which is missing from the SoA Footnotes legend.`,
            suggestedFix: `Add Footnote "${fn}" definition in Step 4 SoA or remove superscript "${fn}".`,
            resolved: false
          });
        }
      } else if (fn && fnMap[fn]) {
        // Auto-resolve if user fixed the orphaned footnote!
        existing.forEach((c) => {
          if (c.category === 'Footnote Integrity' && c.discrepancy && c.discrepancy.includes(`"${fn}"`)) {
            c.resolved = true;
          }
        });
      }
    });

    p.qcChecks = p.qcChecks || {};
    p.qcChecks.checks = existing;
  }

  function renderQcView(container, p) {
    runDeterministicQcChecks(p);
    const checks = (p.qcChecks && p.qcChecks.checks) || [];
    const resolvedCnt = checks.filter((c) => c.resolved || c.severity === 'pass').length;
    const pct = checks.length ? Math.round((resolvedCnt / checks.length) * 100) : 100;
    const openDecs = (p.decisions || []).filter((d) => d.status !== 'resolved').length;

    container.innerHTML = `
      <div class="section-hero">
        <div>
          <h1>5. Final Cross-Check, SoA Reconciliation &amp; Formatting QC</h1>
          <p>Cross-check your Schedule of Activities (SoA) against protocol body text, Synopsis, Statistical sample size, visit windows, SoA footnotes, and ICH M11 formatting — then export a clean Word document.</p>
        </div>
        <div class="hero-actions">
          ${canEdit() ? `<button id="btn-run-qc-ai" class="btn btn-primary">🔍 Run AI SoA-vs-Body Cross-Check</button>` : ''}
          <button id="btn-export-word" class="btn btn-secondary">📄 Export Formatted Protocol &amp; QC Report (.doc)</button>
          <button id="btn-next-blueprint" class="btn btn-cobalt">Next: Publish Blueprint &rarr;</button>
        </div>
      </div>

      <!-- Readiness Banner -->
      <div class="card ${pct === 100 && openDecs === 0 ? 'card-dark' : ''}">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;">
          <div>
            <h3 class="card-title">Protocol Lock Readiness: ${pct}% QC Harmonized &middot; ${openDecs === 0 ? 'All Decisions Ruled ✓' : `${openDecs} Open Decision(s) Remaining`}</h3>
            <p class="card-subtitle">${esc(p.qcChecks?.summary || 'Resolve cross-document mismatches below prior to locking the protocol blueprint.')}</p>
          </div>
          ${canEdit() ? `
            <button id="btn-lock-protocol" class="btn ${p.status === 'Locked Blueprint' ? 'btn-secondary' : 'btn-primary'}" ${openDecs > 0 || pct < 100 ? 'title="Resolve open decisions & QC errors for clean lock"' : ''}>
              ${p.status === 'Locked Blueprint' ? '🔒 Protocol Locked (Click to Unlock)' : '🔒 Mark Protocol Locked Blueprint'}
            </button>
          ` : ''}
        </div>
      </div>

      <!-- Cross-Document Discrepancy Table -->
      <div class="card">
        <h3 class="card-title" style="margin-bottom:12px;">Cross-Document Consistency &amp; Formatting Audit (${checks.length} Checks)</h3>
        <div class="table-scroll">
          <table class="data-table">
            <thead>
              <tr>
                <th>Status / Severity</th>
                <th>QC Category</th>
                <th>Location A vs. Location B</th>
                <th>Discrepancy &amp; Harmonization Fix</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              ${checks.map((c) => {
                const isDone = c.resolved || c.severity === 'pass';
                return `
                  <tr style="${isDone ? 'opacity:0.75;background:#FAFFFD;' : ''}">
                    <td style="white-space:nowrap;">
                      <span class="badge ${isDone ? 'badge-pass' : (c.severity === 'error' ? 'badge-critical' : 'badge-warning')}">
                        ${isDone ? '✓ HARMONIZED' : esc(String(c.severity).toUpperCase())}
                      </span>
                    </td>
                    <td style="font-weight:700;">${esc(c.category)}</td>
                    <td style="min-width:210px;font-size:12px;">
                      <div><strong>A:</strong> ${esc(c.locationA)}</div>
                      <div style="margin-top:3px;"><strong>B:</strong> ${esc(c.locationB)}</div>
                    </td>
                    <td style="min-width:280px;">
                      <div>${esc(c.discrepancy)}</div>
                      <div style="font-size:12px;color:var(--teal-700);font-weight:600;margin-top:4px;">Fix: ${esc(c.suggestedFix)}</div>
                    </td>
                    <td style="white-space:nowrap;">
                      ${c.severity !== 'pass' && canEdit() ? `
                        <button class="btn ${c.resolved ? 'btn-secondary' : 'btn-primary'} btn-sm" data-toggle-qc="${esc(c.id)}">
                          ${c.resolved ? 'Undo' : '✓ Mark Harmonized'}
                        </button>
                      ` : '—'}
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    container.querySelector('#btn-next-blueprint')?.addEventListener('click', () => switchView('blueprint'));
    container.querySelector('#btn-export-word')?.addEventListener('click', () => exportWordProtocolBlueprint(p));

    container.querySelector('#btn-lock-protocol')?.addEventListener('click', async () => {
      p.status = p.status === 'Locked Blueprint' ? 'Pre-Lock QC' : 'Locked Blueprint';
      await persistActiveProtocol(p.status === 'Locked Blueprint' ? 'Protocol promoted to Locked Blueprint!' : 'Protocol unlocked for edits.');
      renderQcView(container, p);
    });

    container.querySelectorAll('[data-toggle-qc]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const item = checks.find((x) => x.id === btn.dataset.toggleQc);
        if (item) {
          item.resolved = !item.resolved;
          await persistActiveProtocol(item.resolved ? 'QC item marked harmonized!' : 'QC item reopened.');
          renderQcView(container, p);
        }
      });
    });

    container.querySelector('#btn-run-qc-ai')?.addEventListener('click', async () => {
      const res = await window.PP_API.runAiProtocolMode('qc_crosscheck', p.id, {
        code: p.code,
        title: p.title,
        sampleSizeN: p.sampleSizeN,
        primaryEndpoint: p.primaryEndpoint,
        secondaryEndpoints: p.secondaryEndpoints,
        eligibility: p.eligibility,
        soa: p.soa,
        decisions: p.decisions,
        parsedDocxSections: state.parsedDocxFiles.map((f) => ({ fileName: f.fileName, sections: f.sections }))
      });
      if (res.aiPowered && res.result && Array.isArray(res.result.checks)) {
        p.qcChecks = {
          qcReadinessPct: res.result.qcReadinessPct || 85,
          summary: res.result.summary || 'Claude Opus 5.5 cross-document QC completed.',
          checks: res.result.checks.map((c, idx) => ({ ...c, id: c.id || ('qc-ai-' + idx), resolved: c.severity === 'pass' }))
        };
        await persistActiveProtocol('Claude Opus 5.5 SoA-vs-Body Cross-Check completed!');
        renderQcView(container, p);
      } else {
        await persistActiveProtocol('Local footnote & consistency checks verified!');
        showToast(res.reason || 'Deterministic QC checks verified.', 'warn');
        renderQcView(container, p);
      }
    });
  }

  function exportWordProtocolBlueprint(p) {
    const soa = p.soa || { visits: [], rows: [], footnotes: {} };
    const htmlDoc = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
      <head><meta charset="utf-8"><title>${esc(p.code)} Protocol Blueprint</title>
      <style>
        body { font-family: Calibri, Arial, sans-serif; color: #0F1B2D; line-height: 1.45; }
        h1 { color: #0F1B2D; font-size: 20pt; border-bottom: 2px solid #17937B; padding-bottom: 6px; }
        h2 { color: #17937B; font-size: 14pt; margin-top: 18pt; }
        table { border-collapse: collapse; width: 100%; margin: 10pt 0; font-size: 10pt; }
        th { background: #0F1B2D; color: #FFFFFF; padding: 6pt; border: 1px solid #CBD5E1; text-align: left; }
        td { padding: 6pt; border: 1px solid #CBD5E1; vertical-align: top; }
      </style></head>
      <body>
        <p style="font-size:10pt;color:#17937B;font-weight:bold;">CADENCE CLINICAL &middot; PODIUM PROTOCOL ICH M11 STRUCTURED BLUEPRINT</p>
        <h1>${esc(p.code)} (${esc(p.studyName || '')}): ${esc(p.title)}</h1>
        <table>
          <tr><th>Sponsor</th><td>${esc(p.sponsor)}</td><th>Phase</th><td>${esc(p.phase)}</td></tr>
          <tr><th>Indication</th><td>${esc(p.indication)}</td><th>Sample Size (N)</th><td>${esc(p.sampleSizeN)}</td></tr>
          <tr><th>Intervention</th><td>${esc(p.intervention)}</td><th>Comparator</th><td>${esc(p.controlArm)}</td></tr>
          <tr><th>Target Sites / Countries</th><td>${esc(p.targetSites)} sites / ${(p.plannedCountries || []).length} countries</td><th>Status</th><td>${esc(p.status)}</td></tr>
        </table>

        <h2>1. Objectives &amp; Endpoints</h2>
        <p><strong>Primary Endpoint:</strong> ${esc(p.primaryEndpoint)}</p>
        <p><strong>Secondary &amp; Exploratory Endpoints:</strong></p>
        <ul>${(p.secondaryEndpoints || []).map((e) => `<li>${esc(e)}</li>`).join('')}</ul>

        <h2>2. Schedule of Activities (SoA)</h2>
        <table>
          <thead>
            <tr>
              <th>Assessment</th>
              ${(soa.visits || []).map((v) => `<th>${esc(v.label)}<br/><small>${esc(v.window)}</small></th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${(soa.rows || []).map((r) => `
              <tr>
                <td><strong>${esc(r.proc)}</strong>${r.footnote ? ` <sup>[${esc(r.footnote)}]</sup>` : ''}</td>
                ${(soa.visits || []).map((_, idx) => `<td style="text-align:center;">${esc((r.cells && r.cells[idx]) || '')}</td>`).join('')}
              </tr>
            `).join('')}
          </tbody>
        </table>
        ${Object.keys(soa.footnotes || {}).sort().map((k) => `<p style="font-size:9.5pt;margin:2pt 0;"><strong>${esc(k)}.</strong> ${esc(soa.footnotes[k])}</p>`).join('')}

        <h2>3. Inclusion &amp; Exclusion Criteria</h2>
        <p><strong>Inclusion Criteria:</strong></p>
        <ul>${((p.eligibility && p.eligibility.inclusion) || []).map((i) => `<li>${esc(i)}</li>`).join('')}</ul>
        <p><strong>Exclusion Criteria:</strong></p>
        <ul>${((p.eligibility && p.eligibility.exclusion) || []).map((i) => `<li>${esc(i)}</li>`).join('')}</ul>

        <h2>4. Adjudicated Governance Decisions Audit</h2>
        <table>
          <thead><tr><th>Decision Item</th><th>Owner</th><th>Status</th><th>Ruling &amp; Rationale</th></tr></thead>
          <tbody>
            ${(p.decisions || []).map((d) => `
              <tr>
                <td>${esc(d.title)}</td>
                <td>${esc(d.ownerRole)}</td>
                <td>${esc(d.status.toUpperCase())}</td>
                <td>${d.ruling ? `${esc(d.ruling.finalText)} (${esc(d.ruling.decidedBy)})` : 'Pending adjudication'}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </body></html>
    `;
    const blob = new Blob(['\ufeff', htmlDoc], { type: 'application/msword' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${p.code}_Protocol_Blueprint_and_QC.doc`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${p.code}_Protocol_Blueprint_and_QC.doc!`);
  }

  // ==========================================================================
  // STEP 5: CANONICAL BLUEPRINT & 1-CLICK HANDOFF TO PODIUM ACTIVATE
  // ==========================================================================
  function buildCanonicalBlueprintPacket(p) {
    const ops = p.operationalRequirements || {};
    const customGates = SSU_GATE_CATALOG
      .filter((g) => Boolean(ops[g.key]))
      .map((g) => ({ key: g.key, category: g.category, name: g.ssuTask }));

    return {
      schema: 'cadence.podium.blueprint.v1',
      exportedAt: new Date().toISOString(),
      sourceApp: 'Podium Protocol',
      code: p.code,
      studyName: p.studyName || p.code,
      title: p.title,
      phase: p.phase,
      therapeuticArea: p.therapeuticArea || 'Oncology',
      indication: p.indication,
      sponsor: p.sponsor,
      cro: p.cro || '',
      targetSites: Number(p.targetSites) || 40,
      plannedCountries: p.plannedCountries || ['United States'],
      targetLpiDate: p.targetLpiDate || '',
      sampleSizeN: Number(p.sampleSizeN) || 200,
      primaryEndpoint: p.primaryEndpoint,
      soa: p.soa,
      eligibility: p.eligibility,
      operationalRequirements: ops,
      ssuCustomChecklistItems: customGates
    };
  }

  function renderBlueprintView(container, p) {
    const ops = p.operationalRequirements || {};
    const packet = buildCanonicalBlueprintPacket(p);

    container.innerHTML = `
      <div class="section-hero">
        <div>
          <h1>6. Canonical Study Blueprint &amp; Handoff to Podium Source / Activate</h1>
          <p>File your finalized protocol into <strong>Podium Source</strong> (your TransCelerate DDF / CDISC USDM Study Repository alongside the Investigator's Brochure) — or push directly into <strong>Podium Activate</strong>.</p>
        </div>
        <div class="hero-actions">
          <button id="btn-copy-bp-json" class="btn btn-secondary">📋 Copy Blueprint JSON</button>
          <button id="btn-download-bp-json" class="btn btn-secondary">⬇ Download .json</button>
          <button id="btn-file-source" class="btn btn-primary">🗄️ File to Podium Source (USDM Hub) &rarr;</button>
          <button id="btn-push-activate" class="btn btn-cobalt">🚀 Push to Podium Activate &rarr;</button>
        </div>
      </div>

      <!-- Editable Canonical Study Parameters -->
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Canonical Study Blueprint Metadata</h3>
            <p class="card-subtitle">Shared backbone fields consumed by Podium Activate (Study Start-Up) and downstream study plans.</p>
          </div>
          ${canEdit() ? `<button id="btn-save-bp-meta" class="btn btn-primary btn-sm">Save Blueprint Metadata</button>` : ''}
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label">Protocol Code</label>
            <input id="bp-code" class="form-input" value="${esc(p.code)}" ${canEdit() ? '' : 'disabled'} />
          </div>
          <div class="form-group">
            <label class="form-label">Study Branded Name</label>
            <input id="bp-name" class="form-input" value="${esc(p.studyName || '')}" ${canEdit() ? '' : 'disabled'} />
          </div>
          <div class="form-group">
            <label class="form-label">Phase</label>
            <input id="bp-phase" class="form-input" value="${esc(p.phase)}" ${canEdit() ? '' : 'disabled'} />
          </div>
          <div class="form-group">
            <label class="form-label">Therapeutic Area</label>
            <input id="bp-ta" class="form-input" value="${esc(p.therapeuticArea || '')}" ${canEdit() ? '' : 'disabled'} />
          </div>
          <div class="form-group">
            <label class="form-label">Sponsor</label>
            <input id="bp-sponsor" class="form-input" value="${esc(p.sponsor)}" ${canEdit() ? '' : 'disabled'} />
          </div>
          <div class="form-group">
            <label class="form-label">CRO Partner</label>
            <input id="bp-cro" class="form-input" value="${esc(p.cro || '')}" ${canEdit() ? '' : 'disabled'} />
          </div>
          <div class="form-group">
            <label class="form-label">Target Sample Size (N)</label>
            <input id="bp-n" type="number" class="form-input" value="${esc(p.sampleSizeN || 100)}" ${canEdit() ? '' : 'disabled'} />
          </div>
          <div class="form-group">
            <label class="form-label">Target Sites</label>
            <input id="bp-sites" type="number" class="form-input" value="${esc(p.targetSites || 30)}" ${canEdit() ? '' : 'disabled'} />
          </div>
          <div class="form-group">
            <label class="form-label">Target Protocol Lock Date</label>
            <input id="bp-lock" type="date" class="form-input" value="${esc(p.targetLockDate || '')}" ${canEdit() ? '' : 'disabled'} />
          </div>
          <div class="form-group">
            <label class="form-label">Target LPI Date</label>
            <input id="bp-lpi" type="date" class="form-input" value="${esc(p.targetLpiDate || '')}" ${canEdit() ? '' : 'disabled'} />
          </div>
          <div class="form-group full">
            <label class="form-label">Planned Countries (comma-separated)</label>
            <input id="bp-countries" class="form-input" value="${esc((p.plannedCountries || []).join(', '))}" ${canEdit() ? '' : 'disabled'} />
          </div>
        </div>
      </div>

      <!-- Auto-Detected Protocol-Driven SSU Gates -->
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">🔗 Protocol-Driven SSU Readiness Gates (${packet.ssuCustomChecklistItems.length} Active)</h3>
            <p class="card-subtitle">Checked protocol requirements automatically generate custom site activation gates inside <strong>Podium Activate</strong>!</p>
          </div>
        </div>
        <div class="ssu-gate-grid">
          ${SSU_GATE_CATALOG.map((g) => {
            const on = Boolean(ops[g.key]);
            return `
              <label class="ssu-gate-card ${on ? 'active' : ''}" style="cursor:${canEdit() ? 'pointer' : 'default'};">
                <input type="checkbox" data-ops-gate="${esc(g.key)}" ${on ? 'checked' : ''} ${canEdit() ? '' : 'disabled'} style="margin-top:3px;" />
                <div>
                  <div style="font-weight:700;font-size:13px;">${esc(g.label)}</div>
                  <div style="font-size:11.5px;color:var(--teal-700);margin-top:3px;">&rarr; Creates SSU Gate: <em>${esc(g.ssuTask)}</em></div>
                </div>
              </label>
            `;
          }).join('')}
        </div>
      </div>
    `;

    container.querySelector('#btn-save-bp-meta')?.addEventListener('click', async () => {
      p.code = container.querySelector('#bp-code').value.trim() || p.code;
      p.studyName = container.querySelector('#bp-name').value.trim();
      p.phase = container.querySelector('#bp-phase').value.trim();
      p.therapeuticArea = container.querySelector('#bp-ta').value.trim();
      p.sponsor = container.querySelector('#bp-sponsor').value.trim();
      p.cro = container.querySelector('#bp-cro').value.trim();
      p.sampleSizeN = Number(container.querySelector('#bp-n').value) || p.sampleSizeN;
      p.targetSites = Number(container.querySelector('#bp-sites').value) || p.targetSites;
      p.targetLockDate = container.querySelector('#bp-lock').value;
      p.targetLpiDate = container.querySelector('#bp-lpi').value;
      p.plannedCountries = container.querySelector('#bp-countries').value.split(',').map((s) => s.trim()).filter(Boolean);
      renderProtocolSelector();
      await persistActiveProtocol('Canonical Blueprint metadata saved!');
      renderBlueprintView(container, p);
    });

    container.querySelectorAll('[data-ops-gate]').forEach((cb) => {
      cb.addEventListener('change', async () => {
        p.operationalRequirements = p.operationalRequirements || {};
        p.operationalRequirements[cb.dataset.opsGate] = cb.checked;
        await persistActiveProtocol('Updated protocol SSU gate requirements!');
        renderBlueprintView(container, p);
      });
    });

    container.querySelector('#btn-copy-bp-json')?.addEventListener('click', async () => {
      const json = JSON.stringify(buildCanonicalBlueprintPacket(p), null, 2);
      try { await navigator.clipboard.writeText(json); } catch (e) {}
      showToast('Canonical Blueprint JSON copied to clipboard!');
    });

    container.querySelector('#btn-download-bp-json')?.addEventListener('click', () => {
      const json = JSON.stringify(buildCanonicalBlueprintPacket(p), null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${p.code}_Podium_Blueprint.json`;
      a.click();
      URL.revokeObjectURL(url);
    });

    container.querySelector('#btn-file-source')?.addEventListener('click', async () => {
      const bp = buildCanonicalBlueprintPacket(p);
      try { await navigator.clipboard.writeText(JSON.stringify(bp, null, 2)); } catch (e) {}
      const encoded = toBase64UrlUtf8(bp);
      window.open(window.PP_API.decorateSuiteUrl(`${SOURCE_PROD_URL}/?ingestBlueprint=${encodeURIComponent(encoded)}`), '_blank', 'noopener');
      showToast('Filing locked Protocol Blueprint into Podium Source (USDM Hub) via SSO!');
    });

    container.querySelector('#btn-push-activate')?.addEventListener('click', async () => {
      const bp = buildCanonicalBlueprintPacket(p);
      try { await navigator.clipboard.writeText(JSON.stringify(bp, null, 2)); } catch (e) {}
      const encoded = toBase64UrlUtf8(bp);
      const targetUrl = window.PP_API.decorateSuiteUrl(`${ACTIVATE_PROD_URL}/?blueprint=${encodeURIComponent(encoded)}`);
      window.open(targetUrl, '_blank', 'noopener');
      showToast('Opening Podium Activate via SSO with your Study Blueprint pre-loaded!');
    });
  }

  // ==========================================================================
  // AI CO-PILOT VIEW
  // ==========================================================================
  function renderCopilotView(container, p) {
    container.innerHTML = `
      <div class="section-hero">
        <div>
          <h1>✨ Podium Protocol AI Co-Pilot (Claude Opus 5.5)</h1>
          <p>Grounded in <strong>${esc(p.code)}</strong>'s precedent trials, open decisions, I/E criteria, SoA matrix, and QC checks.</p>
        </div>
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
        <button class="btn btn-secondary btn-sm" data-quick-ask="Draft clean ICH M11 Synopsis wording reflecting our recommended decision rulings.">Draft ICH M11 Synopsis</button>
        <button class="btn btn-secondary btn-sm" data-quick-ask="Which open decisions pose the biggest risk to our Target Protocol Lock Date and how should we resolve them today?">Prioritize Lock Blockers</button>
        <button class="btn btn-secondary btn-sm" data-quick-ask="Propose wording for Inclusion & Exclusion criteria that lowers screen-failure risk without compromising patient safety.">Optimize Eligibility Wording</button>
      </div>

      <div class="copilot-box">
        <div id="copilot-msgs" class="copilot-messages">
          ${state.copilotMessages.length ? state.copilotMessages.map((m) => `
            <div class="chat-bubble ${esc(m.role)}">${esc(m.content).replace(/\n/g, '<br/>')}</div>
          `).join('') : `
            <div class="chat-bubble assistant">
              Hello! I have full context on <strong>${esc(p.code)} (${esc(p.studyName || p.indication)})</strong> — including ${(p.decisions || []).filter((d) => d.status !== 'resolved').length} open decisions, your Schedule of Activities, and precedent trials. How can I help finalize your protocol?
            </div>
          `}
        </div>
        <form id="copilot-form" class="copilot-input-bar">
          <input id="copilot-input" class="form-input" placeholder="Ask Claude Opus 5.5 to draft protocol wording, justify sample size, or resolve reviewer comments..." required />
          <button type="submit" class="btn btn-primary">Ask Claude &rarr;</button>
        </form>
      </div>
    `;

    const sendQuestion = async (q) => {
      state.copilotMessages.push({ role: 'user', content: q });
      const assistantMsg = { role: 'assistant', content: '' };
      state.copilotMessages.push(assistantMsg);
      renderCopilotView(container, p);

      await window.PP_API.askProtocolCoPilot({
        protocolId: p.id,
        question: q,
        history: state.copilotMessages.slice(0, -2),
        protocolContext: {
          code: p.code,
          title: p.title,
          phase: p.phase,
          indication: p.indication,
          primaryEndpoint: p.primaryEndpoint,
          decisions: p.decisions,
          eligibility: p.eligibility,
          soa: p.soa,
          qcChecks: p.qcChecks
        },
        onDelta: (txt) => {
          assistantMsg.content += txt;
          const box = container.querySelector('#copilot-msgs');
          if (box && box.lastElementChild) {
            box.lastElementChild.innerHTML = esc(assistantMsg.content).replace(/\n/g, '<br/>');
            box.scrollTop = box.scrollHeight;
          }
        },
        onError: (err) => showToast(err, 'error')
      });
    };

    container.querySelector('#copilot-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = container.querySelector('#copilot-input');
      const q = inp.value.trim();
      if (!q) return;
      inp.value = '';
      sendQuestion(q);
    });

    container.querySelectorAll('[data-quick-ask]').forEach((b) => {
      b.addEventListener('click', () => sendQuestion(b.dataset.quickAsk));
    });
  }

  // ==========================================================================
  // DECISION AUDIT LOG VIEW
  // ==========================================================================
  function renderAuditView(container, p) {
    const ruled = (p.decisions || []).filter((d) => d.status === 'resolved' && d.ruling);
    container.innerHTML = `
      <div class="section-hero">
        <div>
          <h1>📜 Protocol Governance &amp; Decision Audit Log</h1>
          <p>Immutable inspection-ready record of how cross-functional protocol comments and design tradeoffs were adjudicated prior to lock.</p>
        </div>
      </div>

      <div class="card">
        ${ruled.length ? `
          <div class="table-scroll">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Section &amp; Decision</th>
                  <th>Functional Owner</th>
                  <th>Final Locked Ruling</th>
                  <th>Rationale &amp; Sign-Off</th>
                </tr>
              </thead>
              <tbody>
                ${ruled.map((d) => `
                  <tr>
                    <td style="white-space:nowrap;font-weight:700;">${esc(d.ruling.decidedAt)}</td>
                    <td><strong>${esc(d.title)}</strong><div style="font-size:11.5px;color:var(--text-muted);">${esc(d.section)}</div></td>
                    <td><span class="badge badge-owner">${esc(d.ownerRole)}</span></td>
                    <td>${esc(d.ruling.finalText)}</td>
                    <td style="font-size:12px;">${esc(d.ruling.rationale)}<br/><strong>By:</strong> ${esc(d.ruling.decidedBy)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : `<p style="color:var(--text-muted);">No adjudicated decisions recorded yet. Rule on items in Step 3 (Decision Queue) to populate this audit trail.</p>`}
      </div>
    `;
  }

  // ==========================================================================
  // NEW PROTOCOL MODAL
  // ==========================================================================
  function openSupportModal() {
    const u = state.user || {};
    openModal(`
      <h3 style="margin:0 0 6px;">💬 Message Cadence Clinical</h3>
      <p style="margin:0 0 14px;color:var(--text-secondary);font-size:13px;">Questions, seat requests, or workflow help — your message goes straight to the Cadence Clinical team inbox.</p>
      <form id="pp-support-form" class="form-grid" style="grid-template-columns:1fr;">
        <div class="form-group">
          <label class="form-label">Subject</label>
          <input id="pps-subj" class="form-input" required placeholder="e.g., Question on SoA export or adding team seats" />
        </div>
        <div class="form-group">
          <label class="form-label">Message</label>
          <textarea id="pps-body" class="form-textarea" required placeholder="How can we help?"></textarea>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;">
          <button type="button" class="btn btn-secondary" id="pps-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary">Send Message &rarr;</button>
        </div>
      </form>
    `);
    document.getElementById('pps-cancel')?.addEventListener('click', closeModal);
    document.getElementById('pp-support-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await window.PP_API.sendSupportMessage({
          email: u.email || 'user@cadenceclinical.com',
          name: `${u.firstName || ''} ${u.lastName || ''}`.trim() || 'User',
          organization: u.organization || '',
          subject: document.getElementById('pps-subj').value.trim(),
          body: document.getElementById('pps-body').value.trim()
        });
        closeModal();
        showToast('Message sent to Cadence Clinical! We will reply by email shortly.');
      } catch (err) {
        showToast(err.message || 'Could not send message.', 'error');
      }
    });
  }

  function openNewProtocolModal() {
    openModal(`
      <h3 style="margin:0 0 6px;">+ Create New Protocol Workspace</h3>
      <p style="margin:0 0 16px;color:var(--text-secondary);font-size:13px;">Start at Step 1 (Study Design Engine) to research precedent trials &amp; pressure-test your concept.</p>
      <form id="new-proto-form" class="form-grid">
        <div class="form-group">
          <label class="form-label">Protocol Code</label>
          <input id="np-code" class="form-input" required placeholder="e.g., CNS-202" />
        </div>
        <div class="form-group">
          <label class="form-label">Study Name</label>
          <input id="np-name" class="form-input" placeholder="e.g., HORIZON-ALS" />
        </div>
        <div class="form-group">
          <label class="form-label">Phase</label>
          <select id="np-phase" class="form-select">
            <option>Phase I</option><option>Phase II</option><option selected>Phase IIb</option><option>Phase III</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Therapeutic Area</label>
          <input id="np-ta" class="form-input" value="Neurology" />
        </div>
        <div class="form-group full">
          <label class="form-label">Indication</label>
          <input id="np-ind" class="form-input" required placeholder="e.g., Amyotrophic Lateral Sclerosis (ALS)" />
        </div>
        <div class="form-group full">
          <label class="form-label">Intervention / Mechanism</label>
          <input id="np-intr" class="form-input" required placeholder="e.g., Antisense Oligonucleotide Intrathecal Q4W" />
        </div>
        <div class="form-group">
          <label class="form-label">Sponsor Organization</label>
          <input id="np-sponsor" class="form-input" required placeholder="Sponsor Name" />
        </div>
        <div class="form-group">
          <label class="form-label">Target Protocol Lock Date</label>
          <input id="np-lock" type="date" class="form-input" required />
        </div>
        <div class="form-group full" style="display:flex;justify-content:flex-end;gap:8px;">
          <button type="button" class="btn btn-secondary" id="np-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary">Create &amp; Open Design Engine &rarr;</button>
        </div>
      </form>
    `);
    const defLock = new Date();
    defLock.setDate(defLock.getDate() + 21);
    document.getElementById('np-lock').value = defLock.toISOString().slice(0, 10);
    document.getElementById('np-cancel')?.addEventListener('click', closeModal);

    document.getElementById('new-proto-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const code = document.getElementById('np-code').value.trim().toUpperCase();
      const ind = document.getElementById('np-ind').value.trim();
      const intr = document.getElementById('np-intr').value.trim();
      const newProto = {
        id: 'proto-' + code.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + Date.now().toString(36),
        code,
        studyName: document.getElementById('np-name').value.trim() || code,
        title: `A Randomized Clinical Study of ${intr} in ${ind}`,
        version: 'v0.1 (Concept & Precedent Design)',
        status: 'In Design',
        phase: document.getElementById('np-phase').value,
        therapeuticArea: document.getElementById('np-ta').value.trim(),
        indication: ind,
        intervention: intr,
        sponsor: document.getElementById('np-sponsor').value.trim(),
        cro: '',
        targetLockDate: document.getElementById('np-lock').value,
        targetLpiDate: '',
        sampleSizeN: 180,
        targetSites: 35,
        plannedCountries: ['United States', 'Canada', 'Germany', 'United Kingdom'],
        controlArm: 'Placebo or Standard of Care',
        primaryEndpoint: 'To be benchmarked in Step 1 Design Engine',
        secondaryEndpoints: [],
        operationalRequirements: { centralImaging: false, coldChainMinus80: false, unblindedPharmacist: true, specialtyBiopsyLab: false, ecoaProDevices: true, companionDiagnostic: false },
        designEngine: { proposedConcept: '', precedentTrials: [], approvalPrecedent: [], pressureCheck: [], benchmarks: {} },
        decisions: [],
        eligibility: { inclusion: ['1. Age >= 18 years with confirmed diagnosis of ' + ind + '.'], exclusion: ['1. Clinically significant unstable comorbidity.'] },
        soa: {
          visits: [
            { id: 'v1', label: 'Screening', window: 'Day -28 to -1', patientHours: 3.5, bloodMl: 30 },
            { id: 'v2', label: 'Day 1', window: 'Baseline', patientHours: 4.0, bloodMl: 25 },
            { id: 'v3', label: 'Week 12', window: '+/- 5d', patientHours: 3.0, bloodMl: 20 },
            { id: 'v4', label: 'End of Tx', window: 'Week 24', patientHours: 3.0, bloodMl: 25 }
          ],
          rows: [
            { proc: 'Informed Consent & Eligibility', category: 'Admin', cells: ['X', '', '', ''], footnote: '' },
            { proc: 'Safety Labs & Vital Signs', category: 'Safety', cells: ['X', 'X', 'X', 'X'], footnote: 'a' },
            { proc: 'Primary Efficacy Assessment', category: 'Efficacy', cells: ['X', 'X', 'X', 'X'], footnote: '' }
          ],
          footnotes: { a: 'Collect safety labs prior to study drug administration.' }
        },
        stressTest: { amendmentRiskScore: 15, riskRating: 'Pending Stress Test', findings: [] },
        qcChecks: { qcReadinessPct: 100, summary: 'Ready for initial draft.', checks: [] }
      };

      state.protocols.unshift(newProto);
      state.activeProtocolId = newProto.id;
      closeModal();
      await window.PP_API.saveProtocol(newProto);
      renderProtocolSelector();
      renderSidebarBadges();
      renderTopbar();
      switchView('design');
      showToast(`Created protocol workspace ${code}!`);
    });
  }

  // ==========================================================================
  // ADMIN & MULTI-SPONSOR ACCESS CONTROL VIEW
  // ==========================================================================
  async function renderAdminView(container) {
    const res = await window.PP_API.listUsers();
    const users = res.users || [];

    container.innerHTML = `
      <div class="section-hero">
        <div>
          <h1>🛡️ User Administration &amp; Multi-Sponsor Protocol Isolation</h1>
          <p>Provision sponsors, medical monitors, biostatisticians, and reviewers with strict per-protocol visibility and 7-day Set-Your-Password invites.</p>
        </div>
      </div>

      <!-- Invite New User Card -->
      <div class="card">
        <h3 class="card-title" style="margin-bottom:12px;">Invite Team Member or External Sponsor Reviewer</h3>
        <form id="invite-user-form" class="form-grid">
          <div class="form-group">
            <label class="form-label">First Name</label>
            <input id="iu-first" class="form-input" required />
          </div>
          <div class="form-group">
            <label class="form-label">Last Name</label>
            <input id="iu-last" class="form-input" required />
          </div>
          <div class="form-group">
            <label class="form-label">Email</label>
            <input id="iu-email" type="email" class="form-input" required />
          </div>
          <div class="form-group">
            <label class="form-label">Organization</label>
            <input id="iu-org" class="form-input" placeholder="Sponsor or CRO Name" />
          </div>
          <div class="form-group">
            <label class="form-label">Role</label>
            <select id="iu-role" class="form-select">
              <option value="protocol_lead">Protocol Lead (Full Edit &amp; Adjudicate)</option>
              <option value="reviewer">Functional Reviewer (Adjudicate &amp; Comment)</option>
              <option value="read_only">Read-Only Viewer</option>
              <option value="admin">Administrator (All Protocols)</option>
            </select>
          </div>
          <div class="form-group full" id="iu-proto-scope-wrap">
            <label class="form-label">Authorized Protocols (Multi-Sponsor Isolation)</label>
            <div style="display:flex;gap:12px;flex-wrap:wrap;padding:10px;background:var(--bg-subtle);border-radius:10px;border:1px solid var(--border-light);">
              ${state.protocols.map((pr) => `
                <label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:600;">
                  <input type="checkbox" name="iu-proto" value="${esc(pr.id)}" data-sponsor="${esc(pr.sponsor)}" />
                  ${esc(pr.code)} (${esc(pr.sponsor)})
                </label>
              `).join('')}
            </div>
            <div id="iu-multi-sponsor-warn" class="confidential-warning-box hidden"></div>
          </div>
          <div class="form-group full" style="display:flex;justify-content:flex-end;">
            <button type="submit" class="btn btn-primary">✉ Send Set-Your-Password Invite</button>
          </div>
        </form>
        <div id="invite-result-banner" class="hidden" style="margin-top:12px;"></div>
      </div>

      <!-- Existing Users Table -->
      <div class="card">
        <h3 class="card-title" style="margin-bottom:12px;">Active Accounts (${users.length})</h3>
        <div class="table-scroll">
          <table class="data-table">
            <thead>
              <tr><th>Name &amp; Email</th><th>Organization</th><th>Role</th><th>Authorized Protocols</th><th>Actions</th></tr>
            </thead>
            <tbody>
              ${users.map((u) => `
                <tr>
                  <td><strong>${esc(u.firstName)} ${esc(u.lastName)}</strong><div style="font-size:11.5px;color:var(--text-muted);">${esc(u.email)}</div></td>
                  <td>${esc(u.organization || '—')}</td>
                  <td><span class="badge badge-info">${esc(formatRole(u.role))}</span></td>
                  <td>
                    ${u.role === 'admin' || u.allowedProtocolIds === null
                      ? '<span class="badge badge-pass">All Protocols</span>'
                      : (u.allowedProtocolIds.map((pid) => {
                          const found = state.protocols.find((x) => x.id === pid);
                          return `<span class="badge badge-owner" style="margin-right:4px;">${esc(found ? found.code : pid)}</span>`;
                        }).join('') || '<span style="color:var(--danger-600);font-size:12px;">None Assigned</span>')}
                  </td>
                  <td>
                    ${u.id !== state.user.id ? `<button class="btn btn-danger-outline btn-sm" data-del-user="${esc(u.id)}">Remove</button>` : '<span style="font-size:11.5px;color:var(--text-muted);">Current User</span>'}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const checkMultiSponsor = () => {
      const role = container.querySelector('#iu-role').value;
      const wrap = container.querySelector('#iu-proto-scope-wrap');
      const warn = container.querySelector('#iu-multi-sponsor-warn');
      wrap.classList.toggle('hidden', role === 'admin');
      if (role === 'admin') return { sponsors: [] };

      const checked = Array.from(container.querySelectorAll('input[name="iu-proto"]:checked'));
      const sponsors = Array.from(new Set(checked.map((c) => c.dataset.sponsor).filter(Boolean)));
      if (sponsors.length > 1) {
        warn.classList.remove('hidden');
        warn.innerHTML = `
          <strong>⚠️ MULTI-SPONSOR CONFIDENTIALITY WARNING:</strong> You selected protocols belonging to <strong>${sponsors.length} distinct sponsors</strong> (${sponsors.map(esc).join(', ')}).
          <label style="display:flex;align-items:center;gap:6px;margin-top:6px;font-weight:700;">
            <input type="checkbox" id="iu-confirm-multisponsor" required />
            I confirm this user is an authorized cross-sponsor team member and will not expose Sponsor A's protocol to Sponsor B.
          </label>
        `;
      } else {
        warn.classList.add('hidden');
        warn.innerHTML = '';
      }
      return { sponsors };
    };

    container.querySelector('#iu-role')?.addEventListener('change', checkMultiSponsor);
    container.querySelectorAll('input[name="iu-proto"]').forEach((cb) => cb.addEventListener('change', checkMultiSponsor));

    container.querySelector('#invite-user-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const role = container.querySelector('#iu-role').value;
      const selectedIds = role === 'admin'
        ? null
        : Array.from(container.querySelectorAll('input[name="iu-proto"]:checked')).map((c) => c.value);

      if (role !== 'admin' && (!selectedIds || selectedIds.length === 0)) {
        showToast('Select at least one authorized protocol for non-admin users.', 'warn');
        return;
      }

      try {
        const created = await window.PP_API.createUser({
          firstName: container.querySelector('#iu-first').value.trim(),
          lastName: container.querySelector('#iu-last').value.trim(),
          email: container.querySelector('#iu-email').value.trim(),
          organization: container.querySelector('#iu-org').value.trim(),
          role,
          sendInvite: true,
          allowedProtocolIds: selectedIds
        });
        showToast(`User invited! ${created.inviteDelivery?.sent ? 'Onboarding email sent.' : 'Copy invite link below.'}`);
        await renderAdminView(container);
        if (created.inviteUrl) {
          const banner = container.querySelector('#invite-result-banner');
          if (banner) {
            banner.classList.remove('hidden');
            banner.innerHTML = `
              <div style="padding:12px;background:var(--mint-100);border:1px solid var(--teal-600);border-radius:10px;font-size:12.5px;">
                <strong>One-Time 7-Day Invite Link:</strong> <code>${esc(created.inviteUrl)}</code>
              </div>
            `;
          }
        }
      } catch (err) {
        showToast(err.message || 'Could not create user.', 'error');
      }
    });

    container.querySelectorAll('[data-del-user]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await window.PP_API.deleteUser(btn.dataset.delUser);
        showToast('User removed.');
        renderAdminView(container);
      });
    });
  }

  // Boot app when DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
