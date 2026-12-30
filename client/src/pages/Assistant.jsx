import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import api from "../api/axios.js";
import PageHeader from "../components/PageHeader.jsx";

const EXAMPLES = [
  "How many alerts were there last week?",
  "Which zone had the most alerts this month?",
  "When was the last high-severity alert?",
  "What time of day is the busiest?",
];
// Earlier questions and answers sent along, so that "and yesterday?" makes sense.
const REMEMBERED = 10;
const button = "cursor-pointer rounded-md border font-medium";

function failureMessage(error) {
  if (!error.response) return "No answer arrived. Check your internet connection, then try again.";
  if (error.response.status === 401) return "You have been signed out. Sign in, then ask again.";
  return error.response.data?.message ?? "Something went wrong. Please try again.";
}

function Message({ role, content }) {
  const mine = role === "user";
  return (
    <li
      className={`max-w-2xl rounded-lg px-4 py-3 wrap-break-word whitespace-pre-wrap ${
        mine ? "self-end bg-accent text-on-accent" : "self-start border border-edge bg-surface-raised"
      }`}
    >
      <span className="sr-only">{mine ? "You: " : "Assistant: "}</span>
      {content}
    </li>
  );
}

export default function Assistant() {
  // Kept only while the page is open.
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(null);
  const [failure, setFailure] = useState(null);
  const endRef = useRef(null);
  const requestRef = useRef(null);

  useEffect(() => {
    if (messages.length || asking) endRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [messages, asking, failure]);
  useEffect(() => () => requestRef.current?.abort(), []);

  async function ask(text) {
    const content = text.trim();
    if (!content || asking) return;
    const asked = { role: "user", content };
    const request = new AbortController();
    requestRef.current = request;
    setAsking(content);
    setQuestion("");
    setFailure(null);
    try {
      const { data } = await api.post(
        "/assistant",
        {
          messages: [...messages.slice(-REMEMBERED), asked],
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
        // The server gives up after 80 seconds.
        { timeout: 90_000, signal: request.signal },
      );
      if (request.signal.aborted) return;
      setMessages((all) => [...all, asked, { role: "assistant", content: data.answer }]);
    } catch (error) {
      if (request.signal.aborted) return;
      setFailure(failureMessage(error));
      // Back in the box, ready to send again.
      setQuestion(content);
    }
    setAsking(null);
  }

  function startAgain() {
    requestRef.current?.abort();
    setMessages([]);
    setAsking(null);
    setFailure(null);
  }

  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-5 px-4 py-8 sm:px-6">
      <PageHeader title="Assistant">
        {messages.length > 0 && (
          <button
            type="button"
            onClick={startAgain}
            className={`${button} border-edge px-4 py-2 hover:border-content-muted`}
          >
            Start again
          </button>
        )}
      </PageHeader>
      <p className="max-w-2xl text-content-muted">
        Ask about your alerts, cameras and zones. Your question and the details of matching alerts,
        such as times and zone names, go to Claude, an AI service run by Anthropic. Photos and video
        are never sent.
      </p>

      {messages.length === 0 && !asking && (
        <ul className="flex flex-wrap gap-3">
          {EXAMPLES.map((example) => (
            <li key={example}>
              <button
                type="button"
                onClick={() => ask(example)}
                className={`${button} border-edge bg-surface-raised px-4 py-2 text-left hover:border-content-muted`}
              >
                {example}
              </button>
            </li>
          ))}
        </ul>
      )}

      <ol aria-live="polite" aria-label="Conversation" className="flex flex-col gap-3">
        {messages.map((message, i) => (
          <Message key={i} {...message} />
        ))}
        {asking && <Message role="user" content={asking} />}
        {asking && <li className="self-start px-4 py-3 text-content-muted">Checking your alerts…</li>}
      </ol>
      {failure && (
        <p role="alert" className="rounded-lg border border-danger bg-surface-raised px-4 py-3">
          {failure}
        </p>
      )}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          ask(question);
        }}
        className="flex flex-wrap items-end gap-3"
      >
        <label className="flex min-w-60 flex-1 flex-col gap-1 text-sm text-content-muted">
          Your question
          <input
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            maxLength={500}
            autoComplete="off"
            className="min-h-11 w-full rounded-md border border-edge bg-surface-raised px-3 text-base text-content"
          />
        </label>
        <button
          type="submit"
          disabled={!question.trim() || Boolean(asking)}
          className={`${button} min-h-11 border-accent bg-accent px-5 text-on-accent hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50`}
        >
          Ask
        </button>
      </form>
      <p ref={endRef} className="text-sm text-content-muted">
        Answers can be wrong. Check important ones in your{" "}
        <Link to="/incidents" className="text-accent underline">
          History
        </Link>
        .
      </p>
    </main>
  );
}
