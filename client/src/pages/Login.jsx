import { Link } from "react-router";
import AuthForm from "../components/AuthForm.jsx";
import { useAuth } from "../context/AuthContext.jsx";

export default function Login() {
  const { signIn } = useAuth();
  return (
    <AuthForm title="Sign in" fields={{ email: "email", password: "password" }} onSubmit={signIn}>
      New here?{" "}
      <Link to="/register" className="text-accent underline">
        Create an account
      </Link>
    </AuthForm>
  );
}
