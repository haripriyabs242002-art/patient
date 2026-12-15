"""Run: pytest -q   (uses a temporary SQLite DB)"""
import os, tempfile
os.environ["DATABASE_URL"] = f"sqlite:///{tempfile.mkdtemp()}/t.db"
from datetime import date, timedelta
from fastapi.testclient import TestClient
from main import app

c = TestClient(app)
good = {"name": "Priya Sharma", "age": 34, "gender": "Female", "ward": "ICU",
        "department": "Cardiology", "doctor": "Dr. Anjali Rao",
        "admission_date": date.today().isoformat()}

def test_crud_flow():
    r = c.post("/api/patients", json=good); assert r.status_code == 201
    pid = r.json()["id"]; assert r.json()["status"] == "Admitted"
    assert len(c.get("/api/patients").json()) == 1
    assert len(c.get("/api/patients?search=priy").json()) == 1
    assert len(c.get("/api/patients?ward=ICU&doctor=Dr. Anjali Rao").json()) == 1
    assert c.get("/api/patients?ward=General Ward").json() == []
    assert c.put(f"/api/patients/{pid}", json={**good, "age": 35}).json()["age"] == 35
    assert c.patch(f"/api/patients/{pid}/discharge").json()["status"] == "Discharged"
    assert c.patch(f"/api/patients/{pid}/discharge").status_code == 409
    assert c.delete(f"/api/patients/{pid}").status_code == 200
    assert c.get(f"/api/patients/{pid}").status_code == 404

def test_validation():
    bad = {"name": "R2D2", "age": 121, "gender": "x", "ward": "", "department": "Nope",
           "doctor": None, "admission_date": (date.today() + timedelta(days=2)).isoformat()}
    r = c.post("/api/patients", json=bad); assert r.status_code == 422
    e = r.json()["errors"]
    assert set(e) == {"name", "age", "gender", "ward", "department", "doctor", "admission_date"}
    assert c.post("/api/patients", json={**good, "age": -1}).status_code == 422
    assert c.post("/api/patients", json={**good, "age": 0}).status_code == 201
    assert c.post("/api/patients", json={**good, "age": 120}).status_code == 201
    assert c.post("/api/patients", json={}).status_code == 422
    assert c.post("/api/patients", content="nope").status_code == 400
