// `options` maps each value to its label.
export default function SelectField({ label, value, options, onChange }) {
  return (
    <label className="text-sm text-content-muted">
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1 block max-w-60 rounded-md border border-edge bg-surface-raised px-3 py-2 text-base text-content"
      >
        {Object.entries(options).map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
