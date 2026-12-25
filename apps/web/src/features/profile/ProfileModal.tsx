import { CITIES, DIETS, KNOWN_ALLERGENS, type City, type Diet, type UpdateProfileInput } from '@twiggy/shared';
import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { UserProfile } from '../../services/api';

interface ProfileModalProps {
  open: boolean;
  user: UserProfile;
  onClose: () => void;
  onSave: (input: UpdateProfileInput) => Promise<unknown>;
}

export function ProfileModal({ open, user, onClose, onSave }: ProfileModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const fieldId = useId();

  const [name, setName] = useState(user.name);
  const [city, setCity] = useState<City>(user.city as City);
  const [address, setAddress] = useState(user.address);
  const [diet, setDiet] = useState<Diet>(user.diet);
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [budget, setBudget] = useState(user.default_budget);
  const [customAllergen, setCustomAllergen] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setName(user.name);
    setCity(user.city as City);
    setAddress(user.address);
    setDiet(user.diet);
    setAllergens(user.allergens);
    setBudget(user.default_budget);
  }, [user, open]);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const addCustom = () => {
    const trimmed = customAllergen.trim().toLowerCase();
    if (trimmed && !allergens.includes(trimmed)) {
      setAllergens((prev) => [...prev, trimmed]);
    }
    setCustomAllergen('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSave({
        name,
        city,
        address,
        diet,
        allergens,
        default_budget: budget,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto w-full max-w-lg rounded-2xl border border-stone-200 bg-white p-0 shadow-xl"
    >
      <div className="flex items-center justify-between border-b border-stone-200 px-6 py-4">
        <h1 id={titleId} className="text-lg font-bold text-stone-900">
          Profile &amp; Safety Preferences
        </h1>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close profile settings"
          className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-900"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 p-6">
        {error && (
          <div role="alert" className="rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-800">
            {error}
          </div>
        )}

        <div>
          <label htmlFor={`${fieldId}-name`} className="mb-1 block text-sm font-medium text-stone-800">
            Name
          </label>
          <input
            id={`${fieldId}-name`}
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={`${fieldId}-city`} className="mb-1 block text-sm font-medium text-stone-800">
              City
            </label>
            <select
              id={`${fieldId}-city`}
              value={city}
              onChange={(e) => setCity(e.target.value as City)}
              className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm"
            >
              {CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`${fieldId}-diet`} className="mb-1 block text-sm font-medium text-stone-800">
              Diet
            </label>
            <select
              id={`${fieldId}-diet`}
              value={diet}
              onChange={(e) => setDiet(e.target.value as Diet)}
              className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm"
            >
              {DIETS.map((d) => (
                <option key={d} value={d}>
                  {d === 'nonveg' ? 'Non-veg' : d.charAt(0).toUpperCase() + d.slice(1)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label htmlFor={`${fieldId}-addr`} className="mb-1 block text-sm font-medium text-stone-800">
              Delivery Address
            </label>
            <input
              id={`${fieldId}-addr`}
              type="text"
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor={`${fieldId}-budget`} className="mb-1 block text-sm font-medium text-stone-800">
              Default Budget (₹)
            </label>
            <input
              id={`${fieldId}-budget`}
              type="number"
              min={50}
              max={50000}
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value))}
              className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm"
            />
          </div>
        </div>

        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-stone-800">Blocked Allergens</legend>
          <div className="flex flex-wrap gap-2">
            {Array.from(new Set([...KNOWN_ALLERGENS, ...allergens])).map((a) => {
              const active = allergens.includes(a);
              return (
                <button
                  key={a}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleAllergen(a)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                    active
                      ? 'border-orange-600 bg-orange-600 text-white'
                      : 'border-stone-300 bg-stone-50 text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  {a.replace('_', ' ')}
                </button>
              );
            })}
          </div>
          <div className="mt-2.5 flex gap-2">
            <label htmlFor={`${fieldId}-custom-allergen`} className="visually-hidden">
              Add custom allergen
            </label>
            <input
              id={`${fieldId}-custom-allergen`}
              type="text"
              value={customAllergen}
              onChange={(e) => setCustomAllergen(e.target.value)}
              placeholder="Add custom allergen..."
              className="flex-1 rounded-xl border border-stone-300 px-3 py-1.5 text-xs"
            />
            <button
              type="button"
              onClick={addCustom}
              className="rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100"
            >
              Add
            </button>
          </div>
        </fieldset>

        <div className="flex justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-orange-600 px-5 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
