import { useEffect, useRef, useState } from "react";
import { keepPending } from "../utils/pendingRecording.js";
import { reportError } from "../utils/reportError.js";

export const MAX_SECONDS = 120;
// About 23 MB for 2 minutes.
const BITS_PER_SECOND = 1_500_000;
// MP4 first, because every browser can play it.
const FORMATS = ["video/mp4;codecs=avc1.42E01F", "video/mp4", "video/webm;codecs=vp8", "video/webm"];

// Records the camera's stream. The result goes to pendingRecording.js, also when the recording
// ends because the camera was stopped or the page was left.
export function useRecorder() {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [failed, setFailed] = useState(false);
  const recorderRef = useRef(null);
  const timerRef = useRef(null);

  useEffect(() => () => clearInterval(timerRef.current), []);

  function stop() {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }

  function start(stream) {
    setFailed(false);
    setSeconds(0);
    try {
      const mimeType = FORMATS.find((format) => MediaRecorder.isTypeSupported(format));
      const recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: BITS_PER_SECOND,
      });
      const parts = [];
      recorder.addEventListener("dataavailable", ({ data }) => data.size && parts.push(data));
      recorder.addEventListener("error", ({ error }) => reportError(error));
      recorder.addEventListener("stop", () => {
        clearInterval(timerRef.current);
        setRecording(false);
        // Cloudinary and the video player need the type without the codecs.
        const type = (recorder.mimeType || mimeType || "video/webm").split(";")[0];
        if (parts.length) keepPending(new Blob(parts, { type }));
        else setFailed(true);
      });
      recorder.start();
      recorderRef.current = recorder;
      setRecording(true);
    } catch (error) {
      reportError(error);
      setFailed(true);
      return;
    }

    const startedAt = performance.now();
    timerRef.current = setInterval(() => {
      const passed = (performance.now() - startedAt) / 1000;
      setSeconds(Math.min(MAX_SECONDS, Math.floor(passed)));
      if (passed >= MAX_SECONDS) stop();
    }, 250);
  }

  return { recording, seconds, failed, start, stop };
}
