import ErrorState from "./ErrorState.jsx";

// Shows how far the model has loaded, what went wrong, or that it runs on the slower backend.
export default function ModelStatus({ model, onRetry }) {
  if (model.error) return <ErrorState {...model.error} onRetry={onRetry} />;
  if (model.status === "loading") {
    return (
      <div>
        <label htmlFor="model-progress" className="text-content-muted">
          {model.percent < 95 ? "Downloading the detection model…" : "Preparing the model…"}
        </label>
        <progress
          id="model-progress"
          max="100"
          value={model.percent}
          className="mt-2 block h-2 w-full appearance-none overflow-hidden rounded bg-edge [&::-moz-progress-bar]:bg-accent [&::-webkit-progress-bar]:bg-edge [&::-webkit-progress-value]:bg-accent"
        />
      </div>
    );
  }
  if (model.backend === "wasm") {
    return (
      <p role="status" className="rounded-lg border border-edge bg-surface-raised px-4 py-3">
        WebGPU is not available, so detection is running on the processor. It works, but boxes
        update more slowly.
      </p>
    );
  }
  return null;
}
