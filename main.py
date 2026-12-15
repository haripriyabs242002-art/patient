"""Patient Admission Management API (FastAPI + SQLAlchemy).

Database: SQLite by default (file: patients.db). Set DATABASE_URL to use
PostgreSQL (recommended for hosting, so data survives restarts/redeploys).
"""
import os
import re
import base64
import hashlib
import hmac
import json
import secrets
import smtplib
import ssl
from email.message import EmailMessage
from datetime import date, datetime, timedelta, timezone
from typing import Optional
from zoneinfo import ZoneInfo
from dotenv import load_dotenv

from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import Date, ForeignKey, Integer, String, create_engine, delete, select
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

# ---------------------------------------------------------------- config
load_dotenv()
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./patients.db")
if DATABASE_URL.startswith("postgres://"):  # some hosts still use the old scheme
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql://", 1)

CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",") if o.strip()]

OPTIONS = {
    "genders": ["Male", "Female", "Other"],
    "wards": ["General Ward", "ICU", "Pediatric Ward", "Maternity Ward", "Emergency Ward"],
    "departments": ["Cardiology", "Neurology", "Orthopedics", "Pediatrics", "General Medicine", "Gynecology"],
    "doctors": ["Dr. Anjali Rao", "Dr. Suresh Kumar", "Dr. Meera Nair", "Dr. Rahul Verma", "Dr. Kavya Shetty"],
    "statuses": ["Admitted", "Discharged"],
}
NAME_RE = re.compile(r"^[A-Za-z]+(?: [A-Za-z]+)*$")  # letters only (single spaces between words)

# -------------------------------------------------------------------- db
connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(DATABASE_URL, connect_args=connect_args, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False)
AUTH_SECRET = os.getenv("AUTH_SECRET") or secrets.token_urlsafe(48)
if os.getenv("AUTH_SECRET") and len(AUTH_SECRET) < 32:
    raise RuntimeError("AUTH_SECRET must be at least 32 characters long.")
TOKEN_TTL = timedelta(hours=12)


class Base(DeclarativeBase):
    pass


class Patient(Base):
    __tablename__ = "patients"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(100), index=True)
    age: Mapped[int] = mapped_column(Integer)
    gender: Mapped[str] = mapped_column(String(20))
    ward: Mapped[str] = mapped_column(String(50), index=True)
    department: Mapped[str] = mapped_column(String(50), index=True)
    doctor: Mapped[str] = mapped_column(String(50), index=True)
    admission_date: Mapped[date] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(20), default="Admitted")

    def to_dict(self):
        return {
            "id": self.id, "name": self.name, "age": self.age, "gender": self.gender,
            "ward": self.ward, "department": self.department, "doctor": self.doctor,
            "admission_date": self.admission_date.isoformat(), "status": self.status,
        }


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(100))
    password_hash: Mapped[str] = mapped_column(String(256))
    role: Mapped[str] = mapped_column(String(20))
    patient_id: Mapped[Optional[int]] = mapped_column(ForeignKey("patients.id", ondelete="SET NULL"), nullable=True, unique=True)


class StaffInvitation(Base):
    __tablename__ = "staff_invitations"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    email: Mapped[str] = mapped_column(String(254), index=True)
    code_hash: Mapped[str] = mapped_column(String(64))
    expires_at: Mapped[int] = mapped_column(Integer)
    used_at: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)


Base.metadata.create_all(engine)


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 310_000)
    return f"pbkdf2_sha256$310000${base64.urlsafe_b64encode(salt).decode()}${base64.urlsafe_b64encode(digest).decode()}"


def verify_password(password: str, encoded: str) -> bool:
    try:
        algorithm, rounds, salt, expected = encoded.split("$")
        if algorithm != "pbkdf2_sha256":
            return False
        actual = hashlib.pbkdf2_hmac("sha256", password.encode(), base64.urlsafe_b64decode(salt), int(rounds))
        return hmac.compare_digest(base64.urlsafe_b64encode(actual).decode(), expected)
    except (ValueError, TypeError):
        return False


def token_encode(user: User) -> str:
    payload = json.dumps({"sub": user.id, "role": user.role, "exp": int((datetime.now(timezone.utc) + TOKEN_TTL).timestamp())}, separators=(",", ":")).encode()
    body = base64.urlsafe_b64encode(payload).decode().rstrip("=")
    signature = hmac.new(AUTH_SECRET.encode(), body.encode(), hashlib.sha256).digest()
    return f"{body}.{base64.urlsafe_b64encode(signature).decode().rstrip('=')}"


def token_decode(token: str) -> dict:
    try:
        body, signature = token.split(".", 1)
        expected = hmac.new(AUTH_SECRET.encode(), body.encode(), hashlib.sha256).digest()
        supplied = base64.urlsafe_b64decode(signature + "=" * (-len(signature) % 4))
        if not hmac.compare_digest(expected, supplied):
            raise ValueError
        payload = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
        if payload.get("exp", 0) < int(datetime.now(timezone.utc).timestamp()):
            raise ValueError
        return payload
    except (ValueError, TypeError, json.JSONDecodeError):
        raise HTTPException(status_code=401, detail="Your session is invalid or has expired. Please sign in again.")


def invitation_digest(code: str) -> str:
    return hmac.new(AUTH_SECRET.encode(), code.encode(), hashlib.sha256).hexdigest()


def send_staff_invitation(email: str, code: str, first_admin: bool = False) -> None:
    host = os.getenv("SMTP_HOST", "smtp.gmail.com")
    smtp_email = os.getenv("SMTP_EMAIL", os.getenv("SMTP_email", ""))
    password = os.getenv("SMTP_PASSWORD", os.getenv("SMTP_APP_PASSWORD", ""))
    sender = os.getenv("SMTP_FROM_EMAIL", smtp_email)
    username = os.getenv("SMTP_USERNAME", smtp_email)
    if not host or not sender or not username or not password:
        raise RuntimeError("SMTP_EMAIL and SMTP_APP_PASSWORD (or SMTP_PASSWORD) must be configured to send staff invitations.")
    port = int(os.getenv("SMTP_PORT", "587"))
    use_ssl = os.getenv("SMTP_USE_SSL", "").lower() in {"1", "true", "yes"} or port == 465
    message = EmailMessage()
    message["Subject"] = "Your Careboard administrator setup code" if first_admin else "Your Careboard hospital staff invitation"
    message["From"] = sender
    message["To"] = email
    intro = "Use this code to set up the first Careboard hospital administrator account.\n\n" if first_admin else "You have been invited to create a Careboard hospital staff account.\n\n"
    message.set_content(
        intro + f"Your one-time invitation code is: {code}\n\n"
        "Enter this code on the staff account creation page within 30 minutes. "
        "If you did not expect this invitation, you can ignore this email."
    )
    if use_ssl:
        with smtplib.SMTP_SSL(host, port, timeout=15, context=ssl.create_default_context()) as smtp:
            smtp.login(username, password)
            smtp.send_message(message)
    else:
        with smtplib.SMTP(host, port, timeout=15) as smtp:
            smtp.starttls(context=ssl.create_default_context())
            smtp.login(username, password)
            smtp.send_message(message)


def provision_admin():
    email = os.getenv("ADMIN_EMAIL", "").strip().lower()
    password = os.getenv("ADMIN_PASSWORD", "")
    if bool(email) != bool(password):
        raise RuntimeError("Set both ADMIN_EMAIL and ADMIN_PASSWORD to provision the hospital administrator.")
    if not email or not password:
        return
    if len(password) < 12:
        raise RuntimeError("ADMIN_PASSWORD must contain at least 12 characters.")
    with SessionLocal() as db:
        existing = db.scalar(select(User).where(User.email == email))
        if not existing:
            db.add(User(email=email, full_name="Hospital Administrator", password_hash=hash_password(password), role="admin"))
            db.commit()
        elif existing.role == "admin" and not verify_password(password, existing.password_hash):
            existing.password_hash = hash_password(password)
            db.commit()


provision_admin()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# ------------------------------------------------------------ validation
def today_ist() -> date:
    return datetime.now(ZoneInfo("Asia/Kolkata")).date()


def validate_payload(data: dict) -> tuple[dict, dict]:
    """Return (clean_data, errors). Errors map field -> clear message."""
    errors: dict[str, str] = {}
    clean: dict = {}

    # Name
    name = data.get("name")
    if not isinstance(name, str) or not name.strip():
        errors["name"] = "Name is required."
    else:
        name = " ".join(name.split())
        if not NAME_RE.match(name):
            errors["name"] = "Name must contain letters only (no numbers or symbols)."
        elif len(name) > 100:
            errors["name"] = "Name must be 100 characters or fewer."
        else:
            clean["name"] = name

    # Age
    age = data.get("age")
    if age is None or (isinstance(age, str) and not age.strip()):
        errors["age"] = "Age is required."
    else:
        if isinstance(age, bool):
            age = None
        elif isinstance(age, str):
            age = int(age) if re.fullmatch(r"\d+", age.strip()) else None
        elif isinstance(age, float):
            age = int(age) if age.is_integer() else None
        if not isinstance(age, int):
            errors["age"] = "Age must be a whole number."
        elif not 0 <= age <= 120:
            errors["age"] = "Age must be between 0 and 120."
        else:
            clean["age"] = age

    # Selects
    for field, key, label in [("gender", "genders", "Gender"), ("ward", "wards", "Ward"),
                              ("department", "departments", "Department"), ("doctor", "doctors", "Doctor")]:
        v = data.get(field)
        if not isinstance(v, str) or not v.strip():
            errors[field] = f"{label} is required."
        elif v not in OPTIONS[key]:
            errors[field] = f"{label} must be one of: {', '.join(OPTIONS[key])}."
        else:
            clean[field] = v

    # Admission date
    d = data.get("admission_date")
    if not isinstance(d, str) or not d.strip():
        errors["admission_date"] = "Admission date is required."
    else:
        try:
            parsed = date.fromisoformat(d.strip())
        except ValueError:
            errors["admission_date"] = "Admission date must be a valid date (YYYY-MM-DD)."
        else:
            if parsed > today_ist():
                errors["admission_date"] = "Admission date cannot be in the future."
            else:
                clean["admission_date"] = parsed

    # Status (optional, defaults to Admitted)
    status = data.get("status", "Admitted")
    if status not in OPTIONS["statuses"]:
        errors["status"] = "Status must be Admitted or Discharged."
    else:
        clean["status"] = status

    return clean, errors


async def read_json(request: Request) -> dict:
    try:
        body = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="Request body must be valid JSON.")
    if not isinstance(body, dict):
        raise HTTPException(status_code=400, detail="Request body must be a JSON object.")
    return body


def invalid(errors: dict):
    return JSONResponse(status_code=422, content={"message": "Validation failed.", "errors": errors})


# ------------------------------------------------------------------- app
app = FastAPI(title="Patient Admission Management API")
app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS, allow_methods=["*"], allow_headers=["*"])


@app.exception_handler(HTTPException)
async def http_exc(_, exc: HTTPException):
    return JSONResponse(status_code=exc.status_code, content={"message": exc.detail, "errors": {}})


@app.exception_handler(RequestValidationError)
async def query_exc(_, exc: RequestValidationError):
    return JSONResponse(status_code=422, content={"message": "Invalid request.", "errors": {}})


@app.get("/")
def root():
    return {"status": "ok", "service": "Patient Admission Management API", "docs": "/docs"}


@app.get("/api/options")
def options():
    return OPTIONS


def current_user(request: Request, db: Session = Depends(get_db)) -> User:
    auth = request.headers.get("authorization", "")
    if not auth.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Please sign in to continue.")
    payload = token_decode(auth[7:].strip())
    user = db.get(User, payload.get("sub"))
    if not user or user.role != payload.get("role"):
        raise HTTPException(status_code=401, detail="Your session is no longer valid.")
    return user


def administrator(user: User = Depends(current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="Administrator access is required.")
    return user


@app.post("/api/auth/login")
async def login(request: Request, db: Session = Depends(get_db)):
    data = await read_json(request)
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))
    role = data.get("role")
    if role not in {"admin", "patient"} or not email or not password:
        raise HTTPException(status_code=400, detail="Enter a valid email, password, and portal.")
    user = db.scalar(select(User).where(User.email == email, User.role == role))
    if not user or not verify_password(password, user.password_hash):
        raise HTTPException(status_code=401, detail="Email or password is incorrect.")
    return {"token": token_encode(user), "role": user.role, "name": user.full_name, "linked": user.patient_id is not None}


@app.post("/api/auth/register", status_code=201)
async def register_patient(request: Request, db: Session = Depends(get_db)):
    data = await read_json(request)
    name = re.sub(r"\s+", " ", str(data.get("name", "")).strip())
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))
    if not NAME_RE.fullmatch(name) or len(name) > 100:
        raise HTTPException(status_code=422, detail="Enter your full name using letters and spaces.")
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email) or len(email) > 254:
        raise HTTPException(status_code=422, detail="Enter a valid email address.")
    if len(password) < 12:
        raise HTTPException(status_code=422, detail="Use a password with at least 12 characters.")
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status_code=409, detail="An account already exists for this email.")
    user = User(email=email, full_name=name, password_hash=hash_password(password), role="patient")
    db.add(user)
    db.commit()
    return {"message": "Patient portal account created."}


@app.post("/api/auth/register-admin", status_code=201)
async def register_admin(request: Request, db: Session = Depends(get_db)):
    data = await read_json(request)
    supplied_code = str(data.get("invite_code", ""))
    name = re.sub(r"\s+", " ", str(data.get("name", "")).strip())
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))
    if not NAME_RE.fullmatch(name) or len(name) > 100:
        raise HTTPException(status_code=422, detail="Enter your full name using letters and spaces.")
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email) or len(email) > 254:
        raise HTTPException(status_code=422, detail="Enter a valid work email address.")
    if len(password) < 12:
        raise HTTPException(status_code=422, detail="Use a password with at least 12 characters.")
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status_code=409, detail="An account already exists for this email.")
    invitations = db.scalars(select(StaffInvitation).where(StaffInvitation.email == email, StaffInvitation.used_at.is_(None)).order_by(StaffInvitation.id.desc())).all()
    invitation = next((i for i in invitations if i.expires_at > int(datetime.now(timezone.utc).timestamp()) and hmac.compare_digest(invitation_digest(supplied_code), i.code_hash)), None)
    if not invitation:
        raise HTTPException(status_code=403, detail="The invitation code is invalid or expired. Ask an administrator to send a new one.")
    invitation.used_at = int(datetime.now(timezone.utc).timestamp())
    db.add(User(email=email, full_name=name, password_hash=hash_password(password), role="admin"))
    db.commit()
    return {"message": "Hospital staff account created."}


@app.post("/api/auth/initial-admin-invitation", status_code=202)
def initial_admin_invitation(db: Session = Depends(get_db)):
    if db.scalar(select(User.id).where(User.role == "admin")):
        raise HTTPException(status_code=409, detail="A hospital administrator already exists. Ask an administrator to invite you.")
    email = (os.getenv("ADMIN_EMAIL") or os.getenv("SMTP_EMAIL") or os.getenv("SMTP_email") or "").strip().lower()
    if not email or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        raise HTTPException(status_code=503, detail="Set ADMIN_EMAIL or SMTP_EMAIL in backend/.env before setting up the first administrator.")
    now = int(datetime.now(timezone.utc).timestamp())
    pending = db.scalars(select(StaffInvitation).where(StaffInvitation.email == email, StaffInvitation.used_at.is_(None))).all()
    if any(i.expires_at - now > 29 * 60 for i in pending):
        raise HTTPException(status_code=429, detail="A setup code was sent recently. Check that inbox or try again in one minute.")
    db.execute(delete(StaffInvitation).where(StaffInvitation.email == email, StaffInvitation.used_at.is_(None)))
    code = secrets.token_urlsafe(9)
    invitation = StaffInvitation(email=email, code_hash=invitation_digest(code), expires_at=now + 30 * 60)
    db.add(invitation)
    db.commit()
    try:
        send_staff_invitation(email, code, first_admin=True)
    except (OSError, smtplib.SMTPException, RuntimeError, ValueError):
        db.delete(invitation)
        db.commit()
        raise HTTPException(status_code=503, detail="Could not send the setup email. Check SMTP_EMAIL and SMTP_APP_PASSWORD in backend/.env.")
    return {"message": "Administrator setup code sent. It expires in 30 minutes.", "email": email}


@app.post("/api/admin/staff-invitations", status_code=202)
async def create_staff_invitation(request: Request, user: User = Depends(administrator), db: Session = Depends(get_db)):
    data = await read_json(request)
    email = str(data.get("email", "")).strip().lower()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email) or len(email) > 254:
        raise HTTPException(status_code=422, detail="Enter a valid staff email address.")
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status_code=409, detail="A Careboard account already exists for this email.")
    db.execute(delete(StaffInvitation).where(StaffInvitation.email == email, StaffInvitation.used_at.is_(None)))
    code = secrets.token_urlsafe(9)
    invitation = StaffInvitation(email=email, code_hash=invitation_digest(code), expires_at=int((datetime.now(timezone.utc) + timedelta(minutes=30)).timestamp()))
    db.add(invitation)
    db.commit()
    try:
        send_staff_invitation(email, code)
    except (OSError, smtplib.SMTPException, RuntimeError, ValueError):
        db.delete(invitation)
        db.commit()
        raise HTTPException(status_code=503, detail="Could not send the invitation email. Check SMTP settings and try again.")
    return {"message": f"Invitation sent to {email}. It expires in 30 minutes."}


@app.get("/api/auth/me")
def who_am_i(user: User = Depends(current_user)):
    return {"id": user.id, "email": user.email, "name": user.full_name, "role": user.role, "linked": user.patient_id is not None}


@app.get("/api/patients/mine")
def my_patient_record(user: User = Depends(current_user), db: Session = Depends(get_db)):
    if user.role != "patient":
        raise HTTPException(status_code=403, detail="This page is for patient accounts.")
    if not user.patient_id:
        return {"linked": False, "record": None}
    patient = db.get(Patient, user.patient_id)
    return {"linked": True, "record": patient.to_dict() if patient else None}


@app.get("/api/admin/patient-accounts")
def unlinked_patient_accounts(user: User = Depends(administrator), db: Session = Depends(get_db)):
    users = db.scalars(select(User).where(User.role == "patient", User.patient_id.is_(None)).order_by(User.email)).all()
    return [{"email": account.email, "name": account.full_name} for account in users]


@app.post("/api/admin/patient-links")
async def link_patient_account(request: Request, user: User = Depends(administrator), db: Session = Depends(get_db)):
    data = await read_json(request)
    email = str(data.get("email", "")).strip().lower()
    try:
        patient_id = int(data.get("patient_id"))
    except (TypeError, ValueError):
        raise HTTPException(status_code=422, detail="Select a valid patient record.")
    account = db.scalar(select(User).where(User.email == email, User.role == "patient"))
    patient = db.get(Patient, patient_id)
    if not account or not patient:
        raise HTTPException(status_code=404, detail="Patient account or record not found.")
    if account.patient_id or db.scalar(select(User).where(User.patient_id == patient_id)):
        raise HTTPException(status_code=409, detail="This account or patient record is already linked.")
    account.patient_id = patient_id
    db.commit()
    return {"message": "Patient portal account linked."}


@app.get("/api/patients")
def list_patients(
    search: Optional[str] = Query(None), ward: Optional[str] = None,
    department: Optional[str] = None, doctor: Optional[str] = None,
    status: Optional[str] = None, db: Session = Depends(get_db), user: User = Depends(administrator),
):
    q = select(Patient)
    if search and search.strip():
        q = q.where(Patient.name.ilike(f"%{search.strip()}%"))
    if ward:
        q = q.where(Patient.ward == ward)
    if department:
        q = q.where(Patient.department == department)
    if doctor:
        q = q.where(Patient.doctor == doctor)
    if status:
        q = q.where(Patient.status == status)
    rows = db.scalars(q.order_by(Patient.admission_date.desc(), Patient.id.desc())).all()
    return [p.to_dict() for p in rows]


def get_or_404(db: Session, pid: int) -> Patient:
    p = db.get(Patient, pid)
    if not p:
        raise HTTPException(status_code=404, detail="Patient not found.")
    return p


@app.get("/api/patients/{pid}")
def get_patient(pid: int, db: Session = Depends(get_db), user: User = Depends(administrator)):
    return get_or_404(db, pid).to_dict()


@app.post("/api/patients", status_code=201)
async def create_patient(request: Request, db: Session = Depends(get_db), user: User = Depends(administrator)):
    clean, errors = validate_payload(await read_json(request))
    if errors:
        return invalid(errors)
    p = Patient(**clean)
    db.add(p)
    db.commit()
    db.refresh(p)
    return p.to_dict()


@app.put("/api/patients/{pid}")
async def update_patient(pid: int, request: Request, db: Session = Depends(get_db), user: User = Depends(administrator)):
    p = get_or_404(db, pid)
    clean, errors = validate_payload(await read_json(request))
    if errors:
        return invalid(errors)
    for k, v in clean.items():
        setattr(p, k, v)
    db.commit()
    db.refresh(p)
    return p.to_dict()


@app.patch("/api/patients/{pid}/discharge")
def discharge_patient(pid: int, db: Session = Depends(get_db), user: User = Depends(administrator)):
    p = get_or_404(db, pid)
    if p.status == "Discharged":
        raise HTTPException(status_code=409, detail="Patient is already discharged.")
    p.status = "Discharged"
    db.commit()
    db.refresh(p)
    return p.to_dict()


@app.delete("/api/patients/{pid}")
def delete_patient(pid: int, db: Session = Depends(get_db), user: User = Depends(administrator)):
    p = get_or_404(db, pid)
    linked_accounts = db.scalars(select(User).where(User.patient_id == pid)).all()
    for account in linked_accounts:
        account.patient_id = None
    db.delete(p)
    db.commit()
    return {"message": "Patient deleted.", "id": pid}
