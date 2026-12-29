import { useEffect, useState } from "react";
import api from "../api/axios.js";

// The options of a camera filter. Without a connection, only "All cameras" is left.
export function useCameraOptions() {
  const [cameras, setCameras] = useState([]);

  useEffect(() => {
    let cancelled = false;
    api
      .get("/cameras")
      .then(({ data }) => !cancelled && setCameras(data.cameras))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  return { "": "All cameras", ...Object.fromEntries(cameras.map(({ id, name }) => [id, name])) };
}
