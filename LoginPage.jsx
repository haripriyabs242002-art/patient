import { useState } from "react";
import { api } from "./api.js";

const PORTALS = {
  administrator: {
    title: "Administrator sign in",
    description: "Access admissions, wards, and patient records.",
    label: "Work email",
    placeholder: "name@hospital.com",
    button: "Sign in to staff portal",
  },
  patient: {
    title: "Patient portal",
    description: "Sign in to manage your hospital care journey.",
    label: "Email address",
    placeholder: "you@example.com",
    button: "Sign in to patient portal",
  },
};

export default function LoginPage() {
  const initialPortal = window.location.pathname.includes("patient") ? "patient" : "administrator";
  const [portal, setPortal] = useState(initialPortal);
  const [notice, setNotice] = useState("");
  const [registering, setRegistering] = useState(false);
  const [accountCreated, setAccountCreated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const [email, setEmail] = useState("");
  const current = PORTALS[portal];

  const switchPortal = (next) => {
    setPortal(next);
    setNotice("");
    setRegistering(false);
    setAccountCreated(false);
    window.history.replaceState({}, "", next === "patient" ? "/patient-login" : "/admin-login");
  };

  const submit = async (event) => {
    event.preventDefault();
    setNotice("");
    setBusy(true);
    const fields = new FormData(event.currentTarget);
    try {
      if (registering) {
        const account = { name: fields.get("name"), email: fields.get("email"), password: fields.get("password") };
        if (portal === "administrator") await api.registerAdmin({ ...account, invite_code: fields.get("invite_code") });
        else await api.register(account);
        setAccountCreated(true);
        setBusy(false);
        return;
      }
      const session = await api.login({ email: fields.get("email"), password: fields.get("password"), role: portal === "patient" ? "patient" : "admin" });
      sessionStorage.setItem("careboard_token", session.token);
      sessionStorage.setItem("careboard_role", session.role);
      sessionStorage.setItem("careboard_name", session.name);
      window.location.assign(session.role === "patient" ? "/patient-portal" : "/dashboard");
    } catch (error) {
      setNotice(error.message || "Unable to sign in. Please try again.");
      setBusy(false);
    }
  };

  const requestFirstAdminCode = async () => {
    setSendingCode(true);
    setNotice("");
    try {
      const result = await api.requestInitialAdminCode();
      setEmail(result.email);
      setNotice(result.message);
    } catch (error) {
      setNotice(error.message || "Could not send the administrator setup code.");
    } finally {
      setSendingCode(false);
    }
  };

  return (
    <main className="login-page">
      <section className="login-story" aria-label="Careboard introduction">
        <a className="login-brand" href="/"><span className="login-brand-mark">+</span><span>CAREBOARD<small>HOSPITAL ADMISSIONS</small></span></a>
        <div className="story-copy">
          <span className="story-kicker">BETTER CARE STARTS HERE</span>
          <h1>Care, coordinated<br />around you.</h1>
          <p>A simpler way for hospital teams and patients to stay connected throughout every admission.</p>
          <div className="care-illustration" aria-hidden="true">
            <div className="illustration-halo" />
            <div className="illustration-cross">+</div>
            <div className="illustration-card card-one"><span className="illustration-dot" /> Care team connected</div>
            <div className="illustration-card card-two"><span className="illustration-lines" />Patient first, always</div>
          </div>
        </div>
        <div className="story-footer">A more connected hospital experience <span>•</span> Careboard</div>
      </section>

      <section className="login-panel">
        <div className="mobile-login-brand"><span className="login-brand-mark">+</span><b>CAREBOARD</b></div>
        <div className="login-card">
          <div className="login-heading"><span className="login-eyebrow">{registering ? portal === "patient" ? "PATIENT ACCESS" : "STAFF ACCESS" : "WELCOME BACK"}</span><h2>{accountCreated ? "Account created" : registering ? portal === "patient" ? "Create patient account" : "Create staff account" : current.title}</h2><p>{accountCreated ? portal === "patient" ? "Your patient portal registration is complete." : "Your hospital staff account is ready. Sign in to continue." : registering ? portal === "patient" ? "Create an account to access your patient portal." : "Create a staff account using your hospital invitation code." : current.description}</p></div>
          {accountCreated ? (
            <div className="registration-success" role="status"><span className="registration-check">✓</span><h3>{portal === "patient" ? "Your account is ready" : "Staff account created"}</h3><p>{portal === "patient" ? "Your portal account needs to be linked to your hospital record before admission details can be shown. Please contact the admissions desk and share the email address used for this account." : "You can now sign in using your work email and the password you just created."}</p><button type="button" className="login-submit" onClick={() => { setAccountCreated(false); setRegistering(false); }}>{portal === "patient" ? "Continue to patient sign in" : "Continue to staff sign in"}<span aria-hidden="true">→</span></button></div>
          ) : <>
          {!registering && <div className="portal-switch" role="tablist" aria-label="Choose sign-in portal">
            <button type="button" role="tab" aria-selected={portal === "administrator"} className={portal === "administrator" ? "chosen" : ""} onClick={() => switchPortal("administrator")}>Hospital staff</button>
            <button type="button" role="tab" aria-selected={portal === "patient"} className={portal === "patient" ? "chosen" : ""} onClick={() => switchPortal("patient")}>Patient</button>
          </div>}
          <form className="login-form" onSubmit={submit}>
            {registering && <><label htmlFor="login-name">Full name</label><input id="login-name" name="name" autoComplete="name" placeholder="Your full name" required /></>}
            {registering && portal === "administrator" && <><label htmlFor="login-invite">Email invitation code</label><button type="button" className="login-inline-link code-request" onClick={requestFirstAdminCode} disabled={sendingCode}>{sendingCode ? "Sending setup code..." : "First administrator? Email me a setup code"}</button><input id="login-invite" name="invite_code" type="text" autoComplete="one-time-code" placeholder="Enter the code sent to your work email" required /></>}
            <label htmlFor="login-email">{current.label}</label>
            <input id="login-email" name="email" type="email" autoComplete="username" placeholder={current.placeholder} value={email} onChange={(e) => setEmail(e.target.value)} required />
            <div className="password-label"><label htmlFor="login-password">Password</label><span className="forgot-hint">Forgot password? Contact hospital staff.</span></div>
            <input id="login-password" name="password" type="password" autoComplete={registering ? "new-password" : "current-password"} minLength={registering ? 12 : undefined} placeholder={registering ? "At least 12 characters" : "Enter your password"} required />
            {notice && <div className="login-notice" role="status">{notice}</div>}
            <button className="login-submit" type="submit" disabled={busy}>{busy ? "Please wait..." : registering ? portal === "patient" ? "Create patient account" : "Create staff account" : current.button}<span aria-hidden="true">→</span></button>
          </form>
          <div className="login-help">{!registering ? <>New to {portal === "patient" ? "the patient portal" : "the staff portal"}? <button type="button" className="login-inline-link" onClick={() => { setRegistering(true); setNotice(""); }}>Create an account</button><br /></> : <>Already registered? <button type="button" className="login-inline-link" onClick={() => { setRegistering(false); setNotice(""); }}>Sign in</button><br /></>}For access help, contact your hospital admissions desk.</div>
          <div className="login-security"><span aria-hidden="true">▣</span> Your health information deserves a secure connection.</div>
          </>}
        </div>
        <footer className="login-legal">© {new Date().getFullYear()} Careboard <span>Privacy</span><span>Help center</span></footer>
      </section>
    </main>
  );
}
