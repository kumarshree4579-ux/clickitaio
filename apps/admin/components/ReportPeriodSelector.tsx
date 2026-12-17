const REPORT_PERIODS = [7, 14, 30, 90];

export default function ReportPeriodSelector({
  value,
  onChange,
}: {
  value: number;
  onChange: (days: number) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {REPORT_PERIODS.map(period => (
        <button
          key={period}
          type="button"
          aria-pressed={value === period}
          onClick={() => onChange(period)}
          className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
            value === period ? 'bg-blue-600 text-white' : 'border bg-white text-gray-600 hover:bg-gray-50'
          }`}
        >
          {period}d
        </button>
      ))}
    </div>
  );
}
