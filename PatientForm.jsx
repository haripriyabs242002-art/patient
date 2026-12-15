import { useState } from "react";
import { api } from "./api.js";
import { todayStr, validatePatient } from "./validate.js";

function Field({ id, label, error, children }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {error && <p className="err" id={`${id}-err`}>{error}</p>}
    </div>
  );
}

export default function PatientForm({ options, patient, onClose, onSaved }) {
  const editing = Boolean(patient);
  const [form, setForm] = useState(
    patient
      ? { ...patient }
      : { name: "", age: "", gender: "", ward: "", department: "", doctor: "", admission_date: todayStr(), status: "Admitted" }
  );
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [maximized, setMaximized] = useState(false);

  const set = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    if (errors[k]) setErrors((er) => ({ ...er, [k]: undefined }));
  };

  const submit = async (e) => {
    e.preventDefault();
    setFormError("");
    const found = validatePatient(form, options);
    setErrors(found);
    if (Object.keys(found).length) return;

    const body = { ...form, name: form.name.trim().replace(/\s+/g, " "), age: Number(form.age) };
    setSaving(true);
    try {
      if (editing) await api.update(patient.id, body);
      else await api.create(body);
      onSaved(editing ? "Patient updated." : "Patient added.");
    } catch (err) {
      // Show the backend's field-level messages if it rejected the data
      setErrors(err.errors || {});
      setFormError(err.message);
      setSaving(false);
    }
  };

  const select = (id, list, placeholder) => (
    <select id={id} className={`input ${errors[id] ? "invalid" : ""}`} value={form[id]} onChange={set(id)}>
      <option value="">{placeholder}</option>
      {list.map((o) => <option key={o}>{o}</option>)}
    </select>
  );

  return (
    <div className={`overlay ${minimized ? "overlay-minimized" : ""}`} onClick={() => !saving && !minimized && onClose()}>
      <form className={`dialog patient-dialog ${minimized ? "dialog-minimized" : ""} ${maximized ? "dialog-maximized" : ""}`} noValidate onSubmit={submit} onClick={(e) => e.stopPropagation()} aria-labelledby="form-title">
        <div className="patient-dialog-heading">
          <h2 id="form-title">{editing ? "Edit patient" : "Add patient"}</h2>
          <div className="dialog-window-controls">
            {!minimized && <button type="button" className="window-control" aria-label="Minimize dialog" title="Minimize" onClick={() => setMinimized(true)}>−</button>}
            <button type="button" className="window-control" aria-label={minimized ? "Restore dialog" : maximized ? "Restore dialog size" : "Maximize dialog"} title={minimized ? "Restore" : maximized ? "Restore size" : "Maximize"} onClick={() => { if (minimized) setMinimized(false); else setMaximized((value) => !value); }}>{minimized ? "□" : maximized ? "❐" : "□"}</button>
            <button type="button" className="window-control window-close" aria-label="Close dialog" title="Close" onClick={() => !saving && onClose()} disabled={saving}>×</button>
          </div>
        </div>
        {!minimized && <>
        {formError && <div className="alert" role="alert">{formError}</div>}

        <div className="grid">
          <Field id="name" label="Full name" error={errors.name}>
            <input id="name" className={`input ${errors.name ? "invalid" : ""}`} value={form.name} onChange={set("name")} autoFocus autoComplete="off" />
          </Field>
          <Field id="age" label="Age" error={errors.age}>
            <input id="age" type="number" inputMode="numeric" min="0" max="120" className={`input ${errors.age ? "invalid" : ""}`} value={form.age} onChange={set("age")} />
          </Field>
          <Field id="gender" label="Gender" error={errors.gender}>{select("gender", options.genders, "Select gender")}</Field>
          <Field id="admission_date" label="Admission date" error={errors.admission_date}>
            <input id="admission_date" type="date" max={todayStr()} className={`input ${errors.admission_date ? "invalid" : ""}`} value={form.admission_date} onChange={set("admission_date")} />
          </Field>
          <Field id="ward" label="Ward" error={errors.ward}>{select("ward", options.wards, "Select ward")}</Field>
          <Field id="department" label="Department" error={errors.department}>{select("department", options.departments, "Select department")}</Field>
          <Field id="doctor" label="Doctor" error={errors.doctor}>{select("doctor", options.doctors, "Select doctor")}</Field>
          {editing && (
            <Field id="status" label="Status" error={errors.status}>{select("status", options.statuses, "Select status")}</Field>
          )}
        </div>

        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? "Saving…" : editing ? "Save changes" : "Add patient"}
          </button>
        </div>
        </>}
      </form>
    </div>
  );
}
