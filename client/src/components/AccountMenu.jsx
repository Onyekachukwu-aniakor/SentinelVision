import { Link } from "react-router";
import { useAuth } from "../context/AuthContext.jsx";
import SignOutButton from "./SignOutButton.jsx";

// The account links in the navbar. Phones only have room for the first one: the sign-in page
// links to creating an account, and the account page has a button to sign out. The smallest
// phones have the first one in the menu instead.
export default function AccountMenu({ keepOpen = false }) {
  const { user, status } = useAuth();
  const target = keepOpen ? "_blank" : undefined;

  if (status !== "ready") return null;
  if (!user) {
    return (
      <>
        <Link to="/login" target={target} className="whitespace-nowrap hover:underline max-[359px]:hidden">
          Sign in
        </Link>
        <Link
          to="/register"
          target={target}
          className="rounded-md bg-accent px-3 py-1.5 font-medium whitespace-nowrap text-on-accent hover:opacity-90 max-sm:hidden"
        >
          Create account
        </Link>
      </>
    );
  }
  return (
    <>
      <Link
        to="/account"
        target={target}
        title={`Signed in as ${user.name}`}
        className="hover:underline max-[359px]:hidden"
      >
        Account
      </Link>
      <SignOutButton className="whitespace-nowrap max-sm:hidden" />
    </>
  );
}
