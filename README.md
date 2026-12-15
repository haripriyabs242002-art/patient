# Patient Admission Management App

A full-stack patient admission management app. It implements the assignment's required patient workflows, validation, responsive interface, and persistent storage. Separate staff and patient portals are also included, per your request; the assignment says these are optional.

**Live app:** `<PASTE FRONTEND LINK HERE>`
**Live API (Swagger docs at /docs):** `<PASTE BACKEND LINK HERE>`

## Tech stack

| Layer | Choice |
|---|---|
| Frontend | React 18 (Vite), plain CSS, responsive (mobile / tablet / desktop) |
| Backend | Python 3, FastAPI, SQLAlchemy |
| Database | PostgreSQL in production (`DATABASE_URL`), SQLite file locally. Data persists across restarts |
| Hosting | Render (API + Postgres), Vercel (frontend) |

## Features

1. Add a patient
2. View all patients (table on desktop/tablet, cards on mobile)
3. Filter by Ward, Department and Doctor
4. Search by name
5. Edit a patient
6. Delete with a confirmation dialog
7. Mark as Discharged (one click; status badge updates)
8. Responsive, clean design
9. Administrator sign-in and patient account registration
10. Patient portal access is linked to a record by hospital staff
11. Patient records and management actions require an administrator session

## Account setup

Set these backend environment variables before starting the API:

| Variable | Purpose |
|---|---|
| `AUTH_SECRET` | Long random secret used to sign 12-hour access tokens. Keep it private and stable across restarts. |
| `ADMIN_EMAIL` | Email for the first hospital administrator account. |
| `ADMIN_PASSWORD` | Initial administrator password (at least 12 characters). |
| `SMTP_EMAIL` | SMTP sender/login email address. |
| `SMTP_APP_PASSWORD` | SMTP password or provider app password. `SMTP_PASSWORD` is also accepted. |
| `SMTP_HOST` / `SMTP_PORT` | SMTP server settings (defaults: Gmail, port 587). |

The first administrator is created when the API starts if both admin variables are set. Without them, choose **Create an account** on the staff sign-in screen, then **Email me a setup code** to bootstrap the first administrator using `ADMIN_EMAIL` or `SMTP_EMAIL`. Once an administrator exists, staff accounts must be invited from the dashboard; the API emails a one-time code to the invited address. Codes expire after 30 minutes. Configure SMTP first. For Gmail, use an App Password rather than your regular account password. The sample settings are in `backend/.env.example`; copy them to `backend/.env` and replace the placeholder values. Patient users can register at `/patient-login`. Their accounts do not expose any patient record until an administrator links the account to a record from the patient directory. Confirm the patient's identity before linking. Admin login is available at `/admin-login`.

For hosted use, add SMTP credentials as private environment variables in the hosting provider. Do not commit credentials. Set a strong `AUTH_SECRET`; if it is omitted, the API creates a temporary secret and existing sessions will stop working after a restart. The API loads `backend/.env` for local use.

## Validation (frontend **and** backend)

| Field | Rule |
|---|---|
| Name | Required, letters only (spaces allowed between words) |
| Age | Required, whole number 0-120 |
| Gender, Ward, Department, Doctor | Required, must be a value from the list |
| Admission date | Required, cannot be in the future |

The backend re-checks everything and returns `422` with a clear message per field, e.g.
```json
{ "message": "Validation failed.",
  "errors": { "name": "Name must contain letters only (no numbers or symbols).",
              "age": "Age must be between 0 and 120." } }
```
The frontend shows these messages under the relevant field.

## API

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/options` | Dropdown values |
| GET | `/api/patients?search=&ward=&department=&doctor=&status=` | List / search / filter |
| POST | `/api/patients` | Add |
| PUT | `/api/patients/{id}` | Edit |
| PATCH | `/api/patients/{id}/discharge` | Mark discharged |
| DELETE | `/api/patients/{id}` | Delete |
| POST | `/api/auth/login` | Sign in as administrator or patient |
| POST | `/api/auth/register` | Create an unlinked patient portal account |
| POST | `/api/auth/initial-admin-invitation` | Email a setup code when no administrator exists |
| POST | `/api/auth/register-admin` | Create a staff account with a one-time invitation code |
| GET | `/api/patients/mine` | View the signed-in patient's linked record |
| GET | `/api/admin/patient-accounts` | List patient accounts awaiting record linking (admin only) |
| POST | `/api/admin/patient-links` | Link a patient account to a record (admin only) |
| POST | `/api/admin/staff-invitations` | Email a staff invitation code (admin only; SMTP required) |

## Run locally

Requires Python 3.10+ and Node 18+ (Node is only used to build/run the React frontend).

```bash
# 1. Backend
cd backend
python -m venv .venv && source .venv/bin/activate     # Windows: .venv\Scripts\activate
pip install -r requirements.txt
# Configure a private signing secret and first administrator account before starting the API.
# PowerShell example: $env:AUTH_SECRET = "<long-random-secret>"; $env:ADMIN_EMAIL = "admin@hospital.com"; $env:ADMIN_PASSWORD = "<12+-character-secret>"; $env:SMTP_EMAIL = "hospital@gmail.com"; $env:SMTP_APP_PASSWORD = "<provider-app-password>"
uvicorn main:app --reload --port 8002                 # creates patients.db automatically

# 2. Frontend (new terminal)
cd frontend
cp .env.example .env          # VITE_API_URL=http://localhost:8002
npm install
npm run dev                   # http://localhost:5173
```

Run backend tests: `cd backend && pip install pytest httpx && pytest -q`

## Deploy

**Backend (Render):** New > Blueprint > pick this repo (uses `render.yaml`), or create a Web Service with root dir `backend`,
build `pip install -r requirements.txt`, start `uvicorn main:app --host 0.0.0.0 --port $PORT`, and add a free
Postgres database, then set `DATABASE_URL` to its connection string. Set `CORS_ORIGINS` to your frontend URL.

**Frontend (Vercel/Netlify):** root dir `frontend`, build `npm run build`, output `dist`,
env var `VITE_API_URL=<your Render backend URL>`.

No secrets are committed; `.env` and `*.db` are git-ignored.

## Screenshots

| Desktop | Mobile |
|---|---|
| ![Desktop list](docs/desktop-list.png) | ![Mobile list](docs/mobile-list.png) |
| ![Desktop validation](docs/desktop-validation.png) | ![Mobile validation](docs/mobile-validation.png) |
