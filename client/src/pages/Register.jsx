import { Link, Navigate, useLocation } from "react-router";
import AccountForm from "../components/AccountForm.jsx";
import AccountPage from "../components/AccountPage.jsx";
import { useAuth } from "../context/AuthContext.jsx";

export default function Register() {
  const { user, register } = useAuth();
  const { state } = useLocation();
  // Back to the page that asked for an account.
  if (user) return <Navigate to={state?.from ?? "/monitor"} replace />;
  return (
    <AccountPage title="Create account">
      <AccountForm
        button="Create account"
        fields={{ name: "name", email: "email", password: "firstPassword" }}
        onSubmit={register}
      />
      <p className="text-content-muted">
        Already have an account?{" "}
        <Link to="/login" state={state} className="text-accent underline">
          Sign in
        </Link>
      </p>
    </AccountPage>
  );
}
