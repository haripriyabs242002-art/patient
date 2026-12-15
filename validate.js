// Frontend validation: mirrors the backend rules exactly.
export const todayStr = () => {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
};

export function validatePatient(f, options) {
  const e = {};
  const name = (f.name || "").trim().replace(/\s+/g, " ");
  if (!name) e.name = "Name is required.";
  else if (!/^[A-Za-z]+( [A-Za-z]+)*$/.test(name)) e.name = "Name must contain letters only (no numbers or symbols).";
  else if (name.length > 100) e.name = "Name must be 100 characters or fewer.";

  const age = String(f.age ?? "").trim();
  if (!age) e.age = "Age is required.";
  else if (!/^\d+$/.test(age)) e.age = "Age must be a whole number.";
  else if (Number(age) > 120) e.age = "Age must be between 0 and 120.";

  [["gender", "genders", "Gender"], ["ward", "wards", "Ward"],
   ["department", "departments", "Department"], ["doctor", "doctors", "Doctor"]].forEach(([k, ok, label]) => {
    if (!f[k]) e[k] = `${label} is required.`;
    else if (!options[ok].includes(f[k])) e[k] = `Choose a ${label.toLowerCase()} from the list.`;
  });

  if (!f.admission_date) e.admission_date = "Admission date is required.";
  else if (f.admission_date > todayStr()) e.admission_date = "Admission date cannot be in the future.";
  return e;
}
