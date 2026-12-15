import { useEffect, useState } from "react";
import { api } from "./api.js";

function signOut() {
  sessionStorage.clear();
  window.location.assign("/patient-login");
}

export default function PatientPortal() {
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.myRecord().then(setResult).catch((e) => setError(e.message));
  }, []);

  const name = sessionStorage.getItem("careboard_name") || "Patient";
  const patient = result?.record;

  return (
    <div className="patient-portal">
      <header className="patient-portal-header"><a className="patient-portal-brand" href="/patient-portal"><span>+</span> CAREBOARD</a><div><span>Patient portal</span><button type="button" onClick={signOut}>Sign out</button></div></header>
      <main className="patient-portal-main">
        <div className="portal-welcome"><span className="login-eyebrow">YOUR CARE SPACE</span><h1>Welcome, {name}</h1><p>View your hospital admission information and stay connected with your care team.</p></div>
        {error && <div className="login-notice" role="alert">{error}</div>}
        {!result && !error && <div className="portal-record-card">Loading your patient information...</div>}
        {result && !result.linked && <section className="portal-link-pending"><div className="pending-icon">i</div><h2>No admission details available</h2><p>Patient information will appear here when it is available.</p></section>}
        {result?.linked && patient && <section className="portal-record-card"><div className="portal-card-heading"><div><span className="login-eyebrow">ADMISSION SUMMARY</span><h2>{patient.name}</h2></div><span className={`badge ${patient.status === "Admitted" ? "badge-in" : "badge-out"}`}>{patient.status}</span></div><dl><div><dt>Admission date</dt><dd>{new Date(`${patient.admission_date}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" })}</dd></div><div><dt>Ward</dt><dd>{patient.ward}</dd></div><div><dt>Department</dt><dd>{patient.department}</dd></div><div><dt>Care team</dt><dd>{patient.doctor}</dd></div></dl></section>}
      </main>
      <footer className="patient-portal-footer">For urgent medical assistance, please contact your hospital directly.</footer>
    </div>
  );
}
