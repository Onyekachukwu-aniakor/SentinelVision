export default function ErrorState({ title, message, onRetry }) {
  return (
    <div role="alert" className="rounded-lg border border-danger bg-surface-raised p-5">
      <h2 className="font-semibold">{title}</h2>
      <p className="mt-1 text-content-muted">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 cursor-pointer rounded-md border border-edge px-4 py-2 font-medium hover:border-content-muted"
      >
        Try again
      </button>
    </div>
  );
}
