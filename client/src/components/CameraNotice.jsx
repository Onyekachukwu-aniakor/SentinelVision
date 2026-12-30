// Shown before the camera is used for the first time in this browser.
export default function CameraNotice({ signedIn, onAccept, onCancel }) {
  return (
    <section
      aria-labelledby="notice-title"
      className="rounded-lg border border-accent bg-surface-raised p-5"
    >
      <h2 id="notice-title" className="text-lg font-semibold">
        Before you start the camera
      </h2>
      <ul className="mt-3 flex max-w-2xl list-disc flex-col gap-2 pl-5">
        <li>
          Detection runs on this device. The video is not recorded unless you press Record, and not
          uploaded unless you then press Save.
        </li>
        <li>
          {signedIn
            ? "A photo of each alert is saved to your account. It is deleted after 30 days, or sooner if you delete it."
            : "Without an account, no photos are kept, and your alerts are gone when you close the page."}
        </li>
        <li>
          Only watch places you are allowed to watch, and tell the people there that a camera is in
          use. In many places the law requires it.
        </li>
      </ul>
      <div className="mt-4 flex flex-wrap gap-3">
        <button
          type="button"
          autoFocus
          onClick={onAccept}
          className="cursor-pointer rounded-md bg-accent px-4 py-2 font-medium text-on-accent hover:opacity-90"
        >
          I understand, start the camera
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="cursor-pointer rounded-md border border-edge px-4 py-2 font-medium hover:border-content-muted"
        >
          Cancel
        </button>
      </div>
    </section>
  );
}
