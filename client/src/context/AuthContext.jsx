import { createContext, useContext, useEffect, useMemo, useState } from "react";
import api from "../api/axios.js";

// status: "loading" until the server says who is signed in, then "ready", or "error" when it
// cannot be reached.
const AuthContext = createContext({ user: null, status: "ready" });

async function findUser() {
  try {
    const { data } = await api.get("/auth/me");
    if (!data?.user) throw new Error("Unexpected answer from /api/auth/me");
    return { user: data.user, status: "ready" };
  } catch (error) {
    return { user: null, status: error.response?.status === 401 ? "ready" : "error" };
  }
}

export function AuthProvider({ children }) {
  const [{ user, status }, setState] = useState({ user: null, status: "loading" });

  useEffect(() => {
    findUser().then(setState);
  }, []);

  const value = useMemo(() => {
    const enter = (path) => async (values) => {
      const { data } = await api.post(path, values);
      setState({ user: data.user, status: "ready" });
    };
    return {
      user,
      status,
      reload: () => findUser().then(setState),
      signIn: enter("/auth/login"),
      register: enter("/auth/register"),
      signOut: async () => {
        await api.post("/auth/logout");
        setState({ user: null, status: "ready" });
      },
    };
  }, [user, status]);

  return <AuthContext value={value}>{children}</AuthContext>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext);
