import { Link } from "react-router";
import AuthForm from "../components/AuthForm.jsx";
import { useAuth } from "../context/AuthContext.jsx";

export default function Register() {
  const { register } = useAuth();
  return (
    <AuthForm
      title="Create account"
      fields={{ name: "name", email: "email", password: "newPassword" }}
      onSubmit={register}
    >
      Already have an account?{" "}
      <Link to="/login" className="text-accent underline">
        Sign in
      </Link>
    </AuthForm>
  );
}
