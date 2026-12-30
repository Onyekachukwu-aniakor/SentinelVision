import { Navigate, Route, Routes, useLocation } from "react-router";
import AccountPage from "./components/AccountPage.jsx";
import ErrorState from "./components/ErrorState.jsx";
import { useAuth } from "./context/AuthContext.jsx";
import Account from "./pages/Account.jsx";
import Analytics from "./pages/Analytics.jsx";
import Assistant from "./pages/Assistant.jsx";
import ConfirmEmail from "./pages/ConfirmEmail.jsx";
import Demo from "./pages/Demo.jsx";
import ForgotPassword from "./pages/ForgotPassword.jsx";
import Home from "./pages/Home.jsx";
import Incidents from "./pages/Incidents.jsx";
import Login from "./pages/Login.jsx";
import Monitor from "./pages/Monitor.jsx";
import NotFound from "./pages/NotFound.jsx";
import Recordings from "./pages/Recordings.jsx";
import Register from "./pages/Register.jsx";
import ResetPassword from "./pages/ResetPassword.jsx";

function MonitorRoute() {
  const { user, status } = useAuth();
  if (status === "loading") return <p className="p-8 text-content-muted">Loading…</p>;
  // The key starts the page afresh for each user, so nobody sees another user's zones.
  return <Monitor key={user?.id ?? "visitor"} />;
}

// For pages that need an account. After signing in, the user comes back to the same page.
function UserRoute({ children }) {
  const { user, status, reload } = useAuth();
  const { pathname, search } = useLocation();
  if (status === "loading") return <p className="p-8 text-content-muted">Loading…</p>;
  if (status === "error") {
    return (
      <AccountPage title="No connection">
        <ErrorState
          title="Your account could not be loaded"
          message="Check your internet connection, then try again."
          onRetry={reload}
        />
      </AccountPage>
    );
  }
  if (!user) return <Navigate to="/login" replace state={{ from: pathname + search }} />;
  return children;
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
      <Route path="/demo" element={<Demo />} />
      <Route path="/monitor" element={<MonitorRoute />} />
      <Route
        path="/account"
        element={
          <UserRoute>
            <Account />
          </UserRoute>
        }
      />
      <Route
        path="/recordings"
        element={
          <UserRoute>
            <Recordings />
          </UserRoute>
        }
      />
      <Route
        path="/incidents"
        element={
          <UserRoute>
            <Incidents />
          </UserRoute>
        }
      />
      <Route
        path="/analytics"
        element={
          <UserRoute>
            <Analytics />
          </UserRoute>
        }
      />
      <Route
        path="/assistant"
        element={
          <UserRoute>
            <Assistant />
          </UserRoute>
        }
      />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
