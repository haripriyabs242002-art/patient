import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import LoginPage from "./LoginPage.jsx";
import PatientPortal from "./PatientPortal.jsx";
import "./styles.css";

const isLoginPage = window.location.pathname.includes("login");
const token = sessionStorage.getItem("careboard_token");
const role = sessionStorage.getItem("careboard_role");
const page = isLoginPage || !token ? <LoginPage /> : role === "patient" ? <PatientPortal /> : <App />;
createRoot(document.getElementById("root")).render(page);
