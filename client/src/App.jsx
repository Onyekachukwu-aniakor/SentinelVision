import { Route, Routes } from "react-router";
import { useAuth } from "./context/AuthContext.jsx";
import Account from "./pages/Account.jsx";
import ConfirmEmail from "./pages/ConfirmEmail.jsx";
import ForgotPassword from "./pages/ForgotPassword.jsx";
import Home from "./pages/Home.jsx";
import Login from "./pages/Login.jsx";
import Monitor from "./pages/Monitor.jsx";
import Register from "./pages/Register.jsx";
import ResetPassword from "./pages/ResetPassword.jsx";

function MonitorRoute() {
  const { user, status } = useAuth();
  if (status === "loading") return <p className="p-8 text-content-muted">Loading…</p>;
  // The key starts the page afresh for each user, so nobody sees another user's zones.
  return <Monitor key={user?.id ?? "visitor"} />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/confirm-email" element={<ConfirmEmail />} />
      <Route path="/account" element={<Account />} />
      <Route path="/monitor" element={<MonitorRoute />} />
    </Routes>
  );
}
