'use client';

const GENDER_OPTIONS = [
  { value: 'female', label: 'Female', icon: '♀' },
  { value: 'male', label: 'Male', icon: '♂' },
  { value: 'non_binary', label: 'Non-binary', icon: '◈' },
  { value: 'prefer_not_to_say', label: 'Prefer not to say', icon: '—' },
];

export default function GenderPicker({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 block text-sm font-semibold text-gray-700">Gender</legend>
      <div id={id} role="radiogroup" aria-label="Gender" className="grid grid-cols-2 gap-2">
        {GENDER_OPTIONS.map(option => {
          const selected = value === option.value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(option.value)}
              className={`flex min-h-12 items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                selected
                  ? 'border-primary bg-primary-light text-primary-dark ring-1 ring-primary/20'
                  : 'border-gray-200 bg-white text-gray-600 hover:border-primary/40 hover:bg-gray-50'
              }`}
            >
              <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-base ${
                selected ? 'bg-white text-primary' : 'bg-gray-100 text-gray-500'
              }`} aria-hidden="true">{option.icon}</span>
              <span>{option.label}</span>
              {selected && <span className="ml-auto text-primary" aria-hidden="true">✓</span>}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
