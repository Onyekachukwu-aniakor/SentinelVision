import { useState } from "react";
import { Link } from "react-router";
import ErrorState from "../components/ErrorState.jsx";
import ModelStatus from "../components/ModelStatus.jsx";
import PageHeader from "../components/PageHeader.jsx";
import ReplayView from "../components/ReplayView.jsx";
import { useMonitorData } from "../hooks/useMonitorData.js";
import { useReplay } from "../hooks/useReplay.js";
import { DEMO_ZONES } from "../utils/demoZones.js";

const linkStyle = "text-accent underline";

export default function Demo() {
  // No user, so nothing in the demo is ever saved, even when someone is signed in.
  const zoneData = useMonitorData(null, DEMO_ZONES);
  const replay = useReplay(zoneData.zones);
  const [videoFailed, setVideoFailed] = useState(false);

  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-5 px-4 py-8 sm:px-6">
      <PageHeader title="Demo">
        <button
          type="button"
          onClick={replay.toggle}
          disabled={videoFailed}
          className="cursor-pointer rounded-md bg-accent px-4 py-2 font-medium text-on-accent hover:opacity-90 disabled:cursor-default disabled:opacity-60"
        >
          {replay.toggleLabel}
        </button>
      </PageHeader>
      <p className="max-w-3xl text-content-muted">
        This is a recorded video, but the detection is live, in your browser. An alert appears when
        someone stays in the storage area, behind the striped tape, for 3 seconds, or on the walkway for 10. Change the
        zones or add your own. Nothing here is saved. To use your own camera,{" "}
        <Link to="/monitor" className={linkStyle}>
          open the monitor
        </Link>
        .
      </p>

      {videoFailed && (
        <ErrorState
          title="The demo video could not be loaded"
          message="Check your internet connection, then reload the page."
          onRetry={() => window.location.reload()}
        />
      )}
      <ModelStatus model={replay.model} onRetry={replay.loadModel} />

      <ReplayView
        replay={replay}
        zoneData={zoneData}
        src="/demo.mp4"
        label="Demo video: people in safety vests walk through a warehouse"
        onError={() => setVideoFailed(true)}
      >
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
          , made smaller, under{" "}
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
      </ReplayView>
    </main>
  );
}
