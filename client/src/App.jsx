import { Route, Routes } from "react-router";
import { useAuth } from "./context/AuthContext.jsx";
import Home from "./pages/Home.jsx";
import Login from "./pages/Login.jsx";
import Monitor from "./pages/Monitor.jsx";
import Register from "./pages/Register.jsx";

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
      <Route path="/monitor" element={<MonitorRoute />} />
    </Routes>
  );
}
