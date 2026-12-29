// The live numbers under the video.
export default function FrameStats({ stats, backend }) {
  return (
    <p>
      People in view: <strong className="text-content">{stats.people}</strong>
      {" · "}
      {Math.round(stats.durationMs)} ms per frame
      {" · "}
      {backend === "webgpu" ? "WebGPU" : "WASM"}
    </p>
  );
}
