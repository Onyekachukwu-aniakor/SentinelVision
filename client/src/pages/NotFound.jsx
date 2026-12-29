import { Link } from "react-router";
import AccountPage from "../components/AccountPage.jsx";

export default function NotFound() {
  return (
    <AccountPage title="Page not found">
      <p className="text-content-muted">There is nothing at this address.</p>
      <Link to="/monitor" className="text-accent underline">
        Open the monitor
      </Link>
    </AccountPage>
  );
}
