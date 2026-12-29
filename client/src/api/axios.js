import axios from "axios";

// Same-origin path: Vite proxies it in development, Vercel rewrites it in production.
const api = axios.create({ baseURL: "/api", timeout: 15_000 });

export default api;
