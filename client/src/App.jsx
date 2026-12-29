import { Route, Routes } from "react-router";
import Home from "./pages/Home.jsx";
import Monitor from "./pages/Monitor.jsx";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/monitor" element={<Monitor />} />
    </Routes>
  );
}
