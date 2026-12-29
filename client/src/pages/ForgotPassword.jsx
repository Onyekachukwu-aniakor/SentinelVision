import api from "../api/axios.js";
import AccountForm from "../components/AccountForm.jsx";
import AccountPage from "../components/AccountPage.jsx";

export default function ForgotPassword() {
  return (
    <AccountPage title="Reset your password">
      <p className="text-content-muted">We will email you a link to choose a new one.</p>
      <AccountForm
        button="Email me a link"
        fields={{ email: "email" }}
        onSubmit={(values) => api.post("/auth/forgot-password", values)}
        done="If that email has an account, a link is on its way. It works for 1 hour. Check your spam folder too."
      />
    </AccountPage>
  );
}
