export default function OptionalDate({
  value,
  onChange,
}: {
  value?: string | null;
  onChange: (date: string | null) => void;
}) {
  return (
    <div>
      <label>
        Date <span>(optional)</span>
        <input
          type="date"
          value={value ?? ""}
          onChange={(event) => onChange(event.target.value || null)}
        />
      </label>
      {value && (
        <button
          type="button"
          className="text-button"
          onClick={() => onChange(null)}
        >
          Clear date
        </button>
      )}
    </div>
  );
}
