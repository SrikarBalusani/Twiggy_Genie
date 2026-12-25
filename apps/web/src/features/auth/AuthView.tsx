import { CITIES, DIETS, KNOWN_ALLERGENS, type City, type Diet } from '@twiggy/shared';
import { ShieldCheck, Sparkles, UtensilsCrossed } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';

interface AuthViewProps {
  onLogin: (input: { email: string; password: string }) => Promise<unknown>;
  onSignup: (input: {
    name: string;
    email: string;
    password: string;
    city: City;
    address: string;
    diet: Diet;
    allergens: string[];
    default_budget: number;
  }) => Promise<unknown>;
}

export function AuthView({ onLogin, onSignup }: AuthViewProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('signup');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [city, setCity] = useState<City>('Bengaluru');
  const [address, setAddress] = useState('Indiranagar, 100 Feet Road');
  const [diet, setDiet] = useState<Diet>('veg');
  const [allergens, setAllergens] = useState<string[]>([]);
  const [budget, setBudget] = useState(400);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const formId = useId();

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await onLogin({ email, password });
      } else {
        await onSignup({
          name: name.trim() || 'Foodie',
          email,
          password,
          city,
          address,
          diet,
          allergens,
          default_budget: budget,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-gradient-to-br from-orange-50 via-stone-50 to-amber-50 px-4 py-10">
      <div className="mx-auto grid max-w-5xl items-center gap-10 lg:grid-cols-2">
        <section className="space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full bg-orange-100 px-3.5 py-1.5 text-sm font-medium text-orange-800">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>AI-First Food Ordering over Remote MCP</span>
          </div>
          <h1 className="text-4xl font-bold tracking-tight text-stone-900 sm:text-5xl">
            Twiggy Genie
          </h1>
          <p className="text-lg leading-relaxed text-stone-700">
            Order across 120 restaurants and 3,000 dishes in 6 Indian cities using natural
            language — powered by the exact same Streamable HTTP MCP tools used by external AI
            assistants.
          </p>

          <ul className="space-y-3 text-sm text-stone-700">
            <li className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
              <span>
                <strong>Code-enforced diet &amp; allergen guardrails:</strong> Vegetarian, Jain
                (strictly <code>jain_friendly</code>), Eggetarian, and allergen blocks enforced on
                the backend before every cart mutation.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <UtensilsCrossed className="mt-0.5 h-5 w-5 shrink-0 text-orange-600" aria-hidden="true" />
              <span>
                <strong>Transparent preview &amp; confirmation gate:</strong> Every order shows real
                server-calculated totals and ETA and requires explicit confirmation (plus extra
                verification above ₹2,000).
              </span>
            </li>
          </ul>
        </section>

        <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-6 flex rounded-xl bg-stone-100 p-1" role="tablist" aria-label="Account mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              onClick={() => {
                setMode('signup');
                setError(null);
              }}
              className={`flex-1 rounded-lg py-2 text-sm font-semibold transition ${
                mode === 'signup' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Create Account
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex-1 rounded-lg py-2 text-sm font-semibold transition ${
                mode === 'login' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Sign In
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div>
                <label htmlFor={`${formId}-name`} className="mb-1 block text-sm font-medium text-stone-800">
                  Full Name
                </label>
                <input
                  id={`${formId}-name`}
                  type="text"
                  required
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Aarav Sharma"
                  className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm text-stone-900"
                />
              </div>
            )}

            <div>
              <label htmlFor={`${formId}-email`} className="mb-1 block text-sm font-medium text-stone-800">
                Email Address
              </label>
              <input
                id={`${formId}-email`}
                type="email"
                required
                inputMode="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm text-stone-900"
              />
            </div>

            <div>
              <label htmlFor={`${formId}-password`} className="mb-1 block text-sm font-medium text-stone-800">
                Password
              </label>
              <input
                id={`${formId}-password`}
                type="password"
                required
                minLength={6}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm text-stone-900"
              />
            </div>

            {mode === 'signup' && (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor={`${formId}-city`} className="mb-1 block text-sm font-medium text-stone-800">
                      City
                    </label>
                    <select
                      id={`${formId}-city`}
                      value={city}
                      onChange={(e) => setCity(e.target.value as City)}
                      className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900"
                    >
                      {CITIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor={`${formId}-diet`} className="mb-1 block text-sm font-medium text-stone-800">
                      Dietary Preference
                    </label>
                    <select
                      id={`${formId}-diet`}
                      value={diet}
                      onChange={(e) => setDiet(e.target.value as Diet)}
                      className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900"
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
                    <label htmlFor={`${formId}-addr`} className="mb-1 block text-sm font-medium text-stone-800">
                      Delivery Address
                    </label>
                    <input
                      id={`${formId}-addr`}
                      type="text"
                      required
                      autoComplete="street-address"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm text-stone-900"
                    />
                  </div>
                  <div>
                    <label htmlFor={`${formId}-budget`} className="mb-1 block text-sm font-medium text-stone-800">
                      Budget (₹)
                    </label>
                    <input
                      id={`${formId}-budget`}
                      type="number"
                      min={50}
                      max={50000}
                      value={budget}
                      onChange={(e) => setBudget(Number(e.target.value))}
                      className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm text-stone-900"
                    />
                  </div>
                </div>

                <fieldset>
                  <legend className="mb-1.5 text-sm font-medium text-stone-800">
                    Allergens to strictly block
                  </legend>
                  <div className="flex flex-wrap gap-2">
                    {KNOWN_ALLERGENS.map((a) => {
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
                </fieldset>
              </>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-orange-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-orange-700 disabled:opacity-60"
            >
              {submitting
                ? 'Please wait...'
                : mode === 'signup'
                  ? 'Start Ordering with Genie'
                  : 'Sign In'}
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
