const linkStyle = "text-accent underline";

// The licence of the sample video asks for its source, its licence and what was `changed`,
// wherever the video is shown.
export default function VideoCredit({ changed }) {
  return (
    <p className="text-sm text-content-muted">
      Video:{" "}
      <a
        href="https://github.com/intel-iot-devkit/sample-videos"
        target="_blank"
        rel="noreferrer"
        className={linkStyle}
      >
        Intel IoT DevKit sample videos
      </a>
      , {changed}, under{" "}
      <a
        href="https://creativecommons.org/licenses/by/4.0/"
        target="_blank"
        rel="noreferrer"
        className={linkStyle}
      >
        CC BY 4.0
      </a>
      .
    </p>
  );
}
