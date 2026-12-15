import { useCallback, useEffect, useState } from "react";
import { api } from "./api.js";
import PatientForm from "./PatientForm.jsx";

const EMPTY_FILTERS = { search: "", ward: "", department: "", doctor: "" };

const fmtDate = (iso) =>
  new Date(iso + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });

function StatusBadge({ status }) {
  return <span className={`badge ${status === "Admitted" ? "badge-in" : "badge-out"}`}>{status}</span>;
}

function RowActions({ p, onEdit, onDischarge, onDelete, onLink }) {
  return (
    <div className="actions">
      <button className="btn btn-small" onClick={() => onEdit(p)}>Edit</button>
      {p.status === "Admitted" && (
        <button className="btn btn-small btn-accent" onClick={() => onDischarge(p)}>Discharge</button>
      )}
      <button className="btn btn-small" onClick={() => onLink(p)}>Link portal</button>
      <button className="btn btn-small btn-danger-outline" onClick={() => onDelete(p)}>Delete</button>
    </div>
  );
}

export default function App() {
  const [options, setOptions] = useState(null);
  const [patients, setPatients] = useState([]);
  const [allPatients, setAllPatients] = useState([]);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [formFor, setFormFor] = useState(null); // null | "new" | patient object
  const [toDelete, setToDelete] = useState(null);
  const [linkFor, setLinkFor] = useState(null);
  const [patientAccounts, setPatientAccounts] = useState([]);
  const [linkEmail, setLinkEmail] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteMinimized, setInviteMinimized] = useState(false);
  const [inviteMaximized, setInviteMaximized] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteBusy, setInviteBusy] = useState(false);
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3000);
  };

  useEffect(() => {
    api.options().then(setOptions).catch((e) => setError(e.message));
  }, []);

  const load = useCallback(async () => {
    try {
      const [visiblePatients, records] = await Promise.all([api.list(filters), api.list(EMPTY_FILTERS)]);
      setPatients(visiblePatients);
      setAllPatients(records);
      setError("");
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  // Debounce so typing in search doesn't fire a request per keystroke
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  const setFilter = (k) => (e) => setFilters((f) => ({ ...f, [k]: e.target.value }));
  const hasFilters = Object.values(filters).some(Boolean);

  const discharge = async (p) => {
    try {
      await api.discharge(p.id);
      notify(`${p.name} discharged.`);
      load();
    } catch (e) {
      notify(e.message);
    }
  };

  const confirmDelete = async () => {
    setBusy(true);
    try {
      await api.remove(toDelete.id);
      notify(`${toDelete.name} deleted.`);
      setToDelete(null);
      load();
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  };

  const onSaved = (msg) => {
    setFormFor(null);
    notify(msg);
    load();
  };

  const openLink = async (patient) => {
    try {
      const accounts = await api.patientAccounts();
      setPatientAccounts(accounts);
      setLinkEmail(accounts[0]?.email || "");
      setLinkFor(patient);
      if (!accounts.length) notify("No unlinked patient accounts yet. Ask the patient to register first.");
    } catch (e) {
      notify(e.message);
    }
  };

  const confirmLink = async () => {
    try {
      await api.linkPatient({ patient_id: linkFor.id, email: linkEmail });
      setLinkFor(null);
      notify("Patient portal account linked.");
    } catch (e) {
      notify(e.message);
    }
  };

  const sendStaffInvite = async (event) => {
    event.preventDefault();
    setInviteBusy(true);
    try {
      const response = await api.inviteStaff({ email: inviteEmail });
      setInviteOpen(false);
      setInviteEmail("");
      notify(response.message);
    } catch (e) {
      notify(e.message);
    } finally {
      setInviteBusy(false);
    }
  };

  const admittedCount = allPatients.filter((p) => p.status === "Admitted").length;
  const dischargedCount = allPatients.length - admittedCount;
  const wardCount = new Set(allPatients.filter((p) => p.status === "Admitted").map((p) => p.ward)).size;

  return (
    <div className="app-shell">
      <aside className="app-sidebar">
        <a className="site-brand" href="#overview"><span className="site-mark">+</span><span>CAREBOARD<small>HOSPITAL SYSTEM</small></span></a>
        <div className="app-nav-label">WORKSPACE</div>
        <nav className="app-nav" aria-label="Workspace navigation"><a className="app-nav-link selected" href="#overview"><span>H</span>Dashboard</a><a className="app-nav-link" href="#patients"><span>P</span>Patient directory</a></nav>
        <div className="sidebar-status"><span className="online-dot"/>Admissions system online</div>
      </aside>
      <main className="main-area">
      <header className="app-topbar"><div className="app-breadcrumb">Hospital workspace <span>/</span> <strong>Admissions</strong></div><div className="staff-profile"><span>{sessionStorage.getItem("careboard_name") || "Hospital staff"}</span><button type="button" onClick={() => { sessionStorage.clear(); window.location.assign("/admin-login"); }}>Sign out</button><b>AT</b></div></header>
      <div className="page" id="overview">
      <header className="top"><div><div className="eyebrow">HOSPITAL OPERATIONS</div><h1>Patient admissions</h1><p className="sub">Monitor active stays and manage patient records.</p></div><div className="header-actions"><button className="btn" onClick={() => { setInviteMinimized(false); setInviteMaximized(false); setInviteOpen(true); }}>Invite staff</button><button className="btn btn-primary add-button" onClick={() => setFormFor("new")} disabled={!options}>+ Add patient</button></div></header>
      <section className="stats-grid" aria-label="Admission summary">
        <article className="stat-card"><div className="stat-top"><span>Total patients</span><span className="stat-icon lavender">▤</span></div><div className="stat-value">{loading ? "—" : allPatients.length}</div><div className="stat-note">All patient records</div></article>
        <article className="stat-card"><div className="stat-top"><span>Currently admitted</span><span className="stat-icon mint">＋</span></div><div className="stat-value">{loading ? "—" : admittedCount}</div><div className="stat-note"><span className="status-dot" /> Active admissions</div></article>
        <article className="stat-card"><div className="stat-top"><span>Discharged</span><span className="stat-icon sand">↗</span></div><div className="stat-value">{loading ? "—" : dischargedCount}</div><div className="stat-note">Completed stays</div></article>
        <article className="stat-card"><div className="stat-top"><span>Active wards</span><span className="stat-icon blue">⌂</span></div><div className="stat-value">{loading ? "—" : wardCount}</div><div className="stat-note">With active admissions</div></article>
      </section>
      <section className="records-section" id="patients"><div className="section-heading"><div><div className="eyebrow">ADMISSIONS</div><h2>Patient directory</h2><p className="section-sub">Search, review, and manage hospital admissions.</p></div><span className="record-count">{loading ? "Loading records…" : `${patients.length} ${patients.length === 1 ? "record" : "records"}`}</span></div>      <section className="toolbar" aria-label="Search and filters">
        <input
          type="search"
          className="input search"
          placeholder="Search by patient name"
          value={filters.search}
          onChange={setFilter("search")}
          aria-label="Search by patient name"
        />
        {[["ward", "wards", "All wards"], ["department", "departments", "All departments"], ["doctor", "doctors", "All doctors"]].map(
          ([k, ok, all]) => (
            <select key={k} className="input" value={filters[k]} onChange={setFilter(k)} aria-label={`Filter by ${k}`}>
              <option value="">{all}</option>
              {options?.[ok].map((o) => <option key={o}>{o}</option>)}
            </select>
          )
        )}
        {hasFilters && (
          <button className="btn btn-link" onClick={() => setFilters(EMPTY_FILTERS)}>Clear filters</button>
        )}
      </section>

      {error && <div className="alert" role="alert">{error}</div>}

      {!loading && !error && patients.length === 0 && (
        <div className="empty">
          <h2>{hasFilters ? "No patients match these filters" : "No patients admitted yet"}</h2>
          <p>{hasFilters ? "Try a different name or clear the filters." : "Add the first patient to start tracking admissions."}</p>
          {!hasFilters && options && <button className="btn btn-primary" onClick={() => setFormFor("new")}>Add patient</button>}
        </div>
      )}

      {patients.length > 0 && (
        <>
          {/* Table: tablet & desktop */}
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Name</th><th>Age</th><th>Gender</th><th>Ward</th><th>Department</th>
                  <th>Doctor</th><th>Admitted on</th><th>Status</th><th><span className="sr">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {patients.map((p) => (
                  <tr key={p.id} className={p.status === "Discharged" ? "muted-row" : ""}>
                    <td className="strong">{p.name}</td>
                    <td>{p.age}</td><td>{p.gender}</td><td>{p.ward}</td><td>{p.department}</td>
                    <td>{p.doctor}</td><td>{fmtDate(p.admission_date)}</td>
                    <td><StatusBadge status={p.status} /></td>
                    <td><RowActions p={p} onEdit={setFormFor} onDischarge={discharge} onDelete={setToDelete} onLink={openLink} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Cards: mobile */}
          <ul className="cards">
            {patients.map((p) => (
              <li key={p.id} className={`card ${p.status === "Discharged" ? "muted-row" : ""}`}>
                <div className="card-head">
                  <div>
                    <div className="strong">{p.name}</div>
                    <div className="small">{p.age} yrs, {p.gender}</div>
                  </div>
                  <StatusBadge status={p.status} />
                </div>
                <dl>
                  <div><dt>Ward</dt><dd>{p.ward}</dd></div>
                  <div><dt>Department</dt><dd>{p.department}</dd></div>
                  <div><dt>Doctor</dt><dd>{p.doctor}</dd></div>
                  <div><dt>Admitted on</dt><dd>{fmtDate(p.admission_date)}</dd></div>
                </dl>
                <RowActions p={p} onEdit={setFormFor} onDischarge={discharge} onDelete={setToDelete} onLink={openLink} />
              </li>
            ))}
          </ul>
        </>
      )}

      {formFor && options && (
        <PatientForm
          options={options}
          patient={formFor === "new" ? null : formFor}
          onClose={() => setFormFor(null)}
          onSaved={onSaved}
        />
      )}

      {toDelete && (
        <div className="overlay" onClick={() => !busy && setToDelete(null)}>
          <div className="dialog small-dialog" role="alertdialog" aria-labelledby="del-title" onClick={(e) => e.stopPropagation()}>
            <h2 id="del-title">Delete {toDelete.name}?</h2>
            <p>This permanently removes the patient record. You can't undo this.</p>
            <div className="dialog-actions">
              <button className="btn" onClick={() => setToDelete(null)} disabled={busy} autoFocus>Cancel</button>
              <button className="btn btn-danger" onClick={confirmDelete} disabled={busy}>
                {busy ? "Deleting…" : "Delete patient"}
              </button>
            </div>
          </div>
        </div>
      )}

      {linkFor && (
        <div className="overlay" onClick={() => setLinkFor(null)}>
          <div className="dialog small-dialog" role="dialog" aria-labelledby="link-title" onClick={(e) => e.stopPropagation()}>
            <h2 id="link-title">Link portal access</h2>
            <p>Connect a registered patient account to <strong>{linkFor.name}</strong>. Confirm the patient's identity before linking.</p>
            {patientAccounts.length ? <label className="link-account-field">Registered account<select className="input" value={linkEmail} onChange={(e) => setLinkEmail(e.target.value)}>{patientAccounts.map((account) => <option key={account.email} value={account.email}>{account.name} · {account.email}</option>)}</select></label> : <p>No unlinked patient accounts are available yet.</p>}
            <div className="dialog-actions"><button className="btn" onClick={() => setLinkFor(null)}>Cancel</button><button className="btn btn-primary" onClick={confirmLink} disabled={!patientAccounts.length}>Link account</button></div>
          </div>
        </div>
      )}

      {inviteOpen && (
        <div className={`overlay ${inviteMinimized ? "overlay-minimized" : ""}`} onClick={() => !inviteBusy && !inviteMinimized && setInviteOpen(false)}>
          <form className={`dialog small-dialog ${inviteMinimized ? "dialog-minimized" : ""} ${inviteMaximized ? "dialog-maximized" : ""}`} onSubmit={sendStaffInvite} onClick={(e) => e.stopPropagation()} aria-labelledby="invite-title">
            <div className="patient-dialog-heading">
              <h2 id="invite-title">Invite hospital staff</h2>
              <div className="dialog-window-controls">
                {!inviteMinimized && <button type="button" className="window-control" aria-label="Minimize dialog" title="Minimize" onClick={() => setInviteMinimized(true)}>−</button>}
                <button type="button" className="window-control" aria-label={inviteMinimized ? "Restore dialog" : inviteMaximized ? "Restore dialog size" : "Maximize dialog"} title={inviteMinimized ? "Restore" : inviteMaximized ? "Restore size" : "Maximize"} onClick={() => { if (inviteMinimized) setInviteMinimized(false); else setInviteMaximized((value) => !value); }}>{inviteMinimized ? "□" : inviteMaximized ? "❐" : "□"}</button>
                <button type="button" className="window-control window-close" aria-label="Close dialog" title="Close" onClick={() => !inviteBusy && setInviteOpen(false)} disabled={inviteBusy}>×</button>
              </div>
            </div>
            {!inviteMinimized && <>
            <p>We will email a one-time account invitation code to the staff member.</p>
            <label className="link-account-field" htmlFor="staff-invite-email">Work email<input id="staff-invite-email" className="input" type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="staff@hospital.com" required /></label>
            <div className="dialog-actions"><button type="button" className="btn" onClick={() => setInviteOpen(false)} disabled={inviteBusy}>Cancel</button><button type="submit" className="btn btn-primary" disabled={inviteBusy}>{inviteBusy ? "Sending..." : "Send invitation"}</button></div>
            </>}
          </form>
        </div>
      )}

      {toast && <div className="toast" role="status">{toast}</div>}
      </section>
      </div>
      </main>
    </div>
  );
}
