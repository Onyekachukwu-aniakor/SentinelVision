import { Link, Navigate, useLocation } from "react-router";
import AccountForm from "../components/AccountForm.jsx";
import AccountPage from "../components/AccountPage.jsx";
import { useAuth } from "../context/AuthContext.jsx";

export default function Login() {
  const { user, signIn } = useAuth();
  const { state } = useLocation();
  // Back to the page that asked for an account.
  if (user) return <Navigate to={state?.from ?? "/monitor"} replace />;
  return (
    <AccountPage title="Sign in">
      <AccountForm
        button="Sign in"
        fields={{ email: "email", password: "password" }}
        onSubmit={signIn}
      />
      <p className="text-content-muted">
        <Link to="/forgot-password" className="text-accent underline">
          Forgot your password?
        </Link>
      </p>
      <p className="text-content-muted">
        New here?{" "}
        <Link to="/register" state={state} className="text-accent underline">
          Create an account
        </Link>
      </p>
    </AccountPage>
  );
}
