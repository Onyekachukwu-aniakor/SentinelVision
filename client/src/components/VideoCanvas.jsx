import { useEffect, useRef } from "react";

function drawBoxes(canvas, { tracks, width, height }) {
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;

  const context = canvas.getContext("2d");
  const styles = getComputedStyle(canvas);
  const accent = styles.getPropertyValue("--accent");
  const onAccent = styles.getPropertyValue("--on-accent");
  const line = Math.max(2, width / 400);
  const fontSize = Math.max(12, width / 55);
  const labelHeight = fontSize * 1.5;

  context.clearRect(0, 0, width, height);
  context.lineWidth = line;
  context.font = `600 ${fontSize}px system-ui, sans-serif`;
  context.textBaseline = "middle";

  for (const { x1, y1, x2, y2, score, trackId } of tracks) {
    const label = `#${trackId} ${Math.round(score * 100)}%`;
    const labelWidth = context.measureText(label).width + fontSize;
    const labelY = Math.max(0, y1 - labelHeight);

    context.strokeStyle = accent;
    context.strokeRect(x1, y1, x2 - x1, y2 - y1);
    context.fillStyle = accent;
    context.fillRect(x1 - line / 2, labelY, labelWidth, labelHeight);
    context.fillStyle = onAccent;
    context.fillText(label, x1 + fontSize / 2, labelY + labelHeight / 2);
  }
}

// Shows a camera's `stream`, or the video file at `src`, and draws the worker's boxes over it.
// `worker` is null until it is ready. `children` are placed on top, at the size of the video.
export default function VideoCanvas({
  stream = null,
  src,
  label = "Live camera",
  playing = true,
  onEnded,
  onBlocked,
  onError,
  worker,
  onResult,
  children,
}) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);

  useEffect(() => {
    const video = videoRef.current;
    video.srcObject = stream;
    return () => {
      video.srcObject = null;
    };
  }, [stream]);

  useEffect(() => {
    const video = videoRef.current;
    if (!playing) return video.pause();
    video.play().catch((error) => {
      // Any other error is harmless: the video was replaced or paused before it could start.
      if (error.name === "NotAllowedError") onBlocked?.();
    });
  }, [stream, playing, onBlocked]);

  useEffect(() => {
    if (!worker) return;

    const video = videoRef.current;
    const canvas = canvasRef.current;
    const usesVideoFrames = "requestVideoFrameCallback" in video;
    let stopped = false;
    let busy = false;
    let handle;

    const schedule = () => {
      handle = usesVideoFrames
        ? video.requestVideoFrameCallback(onFrame)
        : requestAnimationFrame(onFrame);
    };

    // Frames that arrive while the worker is busy are dropped, never queued.
    async function onFrame() {
      schedule();
      if (busy || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;

      busy = true;
      const timestamp = performance.now();
      try {
        const bitmap = await createImageBitmap(video);
        if (stopped) bitmap.close();
        else worker.postMessage({ type: "frame", bitmap, timestamp }, [bitmap]);
      } catch {
        // The video had no frame to give, so wait for the next one.
        busy = false;
      }
    }

    function onMessage({ data }) {
      if (data.type !== "result") return;
      busy = false;
      drawBoxes(canvas, data);
      onResult(data);
    }

    worker.addEventListener("message", onMessage);
    schedule();

    return () => {
      stopped = true;
      worker.removeEventListener("message", onMessage);
      if (usesVideoFrames) video.cancelVideoFrameCallback(handle);
      else cancelAnimationFrame(handle);
      canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [stream, src, worker, onResult]);

  // `children` sit outside the rounded clipping, which would swallow clicks in the corners.
  return (
    <div className="relative rounded-lg border border-edge bg-surface-raised">
      <div className="overflow-hidden rounded-[inherit]">
        <video
          ref={videoRef}
          // Without it, frames of a recording from Cloudinary cannot be given to the worker.
          crossOrigin="anonymous"
          src={src}
          muted
          playsInline
          aria-label={label}
          onEnded={onEnded}
          onError={onError}
          className="block w-full"
        />
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 size-full"
        />
      </div>
      {children}
    </div>
  );
}
