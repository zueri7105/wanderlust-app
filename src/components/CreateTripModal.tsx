import React, { useEffect, useState } from 'react';
import { TravelTrip, SoloTraveler, TravelPace, BudgetTier, TripScope } from '../types/travel';
import { PlaceTypeahead } from './PlaceTypeahead';
import kyotoImg from '../assets/images/destination_kyoto_bamboo_1792119350483.jpg';
import oaxacaImg from '../assets/images/destination_oaxaca_market_1792119352389.jpg';
import amalfiImg from '../assets/images/destination_amalfi_boat_1792119352021.jpg';
import companionsImg from '../assets/images/hero_travel_companions_1792119350242.jpg';

interface CreateTripModalProps {
  currentUser: SoloTraveler;
  isOpen: boolean;
  onClose: () => void;
  onSaveTrip: (trip: Omit<TravelTrip, 'id' | 'travelerId'>) => void;
}

const AVAILABLE_INTERESTS = [
  'Photography',
  'Day Hikes',
  'Street Food',
  'Architecture',
  'Local Markets',
  'Roadtrips',
  'Sailing & Boating',
  'Museums & Galleries',
  'Mezcal & Wine',
  'Cafes & Remote Work',
  'Trail Running'
];

const SCOPES: TripScope[] = ['Full Trip', 'Part of Trip', 'Flexible (Full or Part)'];

const field =
  'w-full px-3 py-2.5 text-sm border border-stone-300 dark:border-stone-700 rounded-lg bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#355E64]/50';
const label = 'block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1';

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const pickCover = (destination: string): string => {
  const d = destination.toLowerCase();
  if (d.includes('oaxaca') || d.includes('mexico')) return oaxacaImg;
  if (d.includes('amalfi') || d.includes('italy')) return amalfiImg;
  if (d.includes('lisbon') || d.includes('portugal')) return companionsImg;
  return kyotoImg;
};

export const CreateTripModal: React.FC<CreateTripModalProps> = ({ isOpen, onClose, onSaveTrip }) => {
  // Hooks must run on every render, so the `isOpen` early return comes after them.
  const [destination, setDestination] = useState('');
  const [country, setCountry] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [flexibilityDays, setFlexibilityDays] = useState(1);
  const [tripScope, setTripScope] = useState<TripScope>('Flexible (Full or Part)');
  const [desiredPace, setDesiredPace] = useState<TravelPace>('Moderate Explorer');
  const [budgetTier, setBudgetTier] = useState<BudgetTier>('$$');
  const [selectedInterests, setSelectedInterests] = useState<string[]>([]);
  const [headline, setHeadline] = useState('');
  const [description, setDescription] = useState('');
  const [plannedActivities, setPlannedActivities] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const reset = () => {
    setDestination('');
    setCountry('');
    setStartDate('');
    setEndDate('');
    setFlexibilityDays(1);
    setTripScope('Flexible (Full or Part)');
    setDesiredPace('Moderate Explorer');
    setBudgetTier('$$');
    setSelectedInterests([]);
    setHeadline('');
    setDescription('');
    setPlannedActivities('');
    setError('');
  };

  const toggleInterest = (interest: string) =>
    setSelectedInterests((prev) => (prev.includes(interest) ? prev.filter((i) => i !== interest) : [...prev, interest]));

  const handleStart = (v: string) => {
    setStartDate(v);
    setError('');
    if (v && (!endDate || endDate < v)) setEndDate(v);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const place = destination.trim();
    if (!place) return setError('Where are you going?');
    if (!startDate || !endDate) return setError('Pick your start and end dates.');
    if (endDate < startDate) return setError('The end date is before the start date.');

    // "Kyoto, Japan" → country "Japan" when the traveller typed it rather than picking a suggestion.
    const tail = place.includes(',') ? place.split(',').pop()!.trim() : '';
    const resolvedCountry = country || tail || place;

    onSaveTrip({
      destination: place,
      country: resolvedCountry,
      region: '',
      coverImage: pickCover(place),
      startDate,
      endDate,
      flexibilityDays: Number(flexibilityDays),
      tripScope,
      desiredPace,
      budgetTier,
      interests: selectedInterests,
      headline: headline.trim() || `${place.split(',')[0].trim()}, looking for company`,
      description: description.trim(),
      plannedActivities: plannedActivities
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    });
    reset();
    onClose();
  };

  const close = () => {
    reset();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-stone-900/50 backdrop-blur-xs flex items-center justify-center p-4"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Post a trip"
        className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 max-w-lg w-full p-6 shadow-xl relative max-h-[90vh] overflow-y-auto"
      >
        <button
          type="button"
          onClick={close}
          aria-label="Close"
          className="absolute top-4 right-4 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 text-lg leading-none cursor-pointer"
        >
          ✕
        </button>

        <h3 className="font-display font-bold text-lg text-stone-950 dark:text-stone-50">Post a trip</h3>
        <p className="text-sm text-stone-500 dark:text-stone-400 mt-1">
          Tell other travellers where and when you're going, and whether you'd like company for all of it or just part.
        </p>

        <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
          <div>
            <label className={label}>Where to?</label>
            <PlaceTypeahead
              value={destination}
              onChange={(v) => {
                setDestination(v);
                setCountry('');
                setError('');
              }}
              onPick={(hit) => {
                setDestination(hit.kind === 'country' ? hit.name : `${hit.name}, ${hit.countryName}`);
                setCountry(hit.countryName);
              }}
              placeholder="e.g. Kyoto, Japan"
              className={field}
              wrapperClassName="w-full"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label}>From</label>
              <input
                type="date"
                min={todayIso()}
                value={startDate}
                onChange={(e) => handleStart(e.target.value)}
                className={`${field} [color-scheme:light] dark:[color-scheme:dark]`}
              />
            </div>
            <div>
              <label className={label}>To</label>
              <input
                type="date"
                min={startDate || todayIso()}
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setError('');
                }}
                className={`${field} [color-scheme:light] dark:[color-scheme:dark]`}
              />
            </div>
          </div>

          <div>
            <label className={label}>Company wanted for</label>
            <div className="grid grid-cols-3 gap-2">
              {SCOPES.map((scope) => (
                <button
                  type="button"
                  key={scope}
                  onClick={() => setTripScope(scope)}
                  aria-pressed={tripScope === scope}
                  className={`px-2 py-2 rounded-lg text-xs text-center transition-colors cursor-pointer ${
                    tripScope === scope
                      ? 'bg-[#355E64] text-white font-semibold'
                      : 'bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-700'
                  }`}
                >
                  {scope === 'Flexible (Full or Part)' ? 'Either' : scope}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className={label}>Dates</label>
              <select value={flexibilityDays} onChange={(e) => setFlexibilityDays(Number(e.target.value))} className={field}>
                <option value={0}>Fixed</option>
                <option value={1}>± 1 day</option>
                <option value={2}>± 2 days</option>
              </select>
            </div>
            <div>
              <label className={label}>Pace</label>
              <select value={desiredPace} onChange={(e) => setDesiredPace(e.target.value as TravelPace)} className={field}>
                <option value="Chill & Scenic">Slow</option>
                <option value="Moderate Explorer">Steady</option>
                <option value="Brisk & Fast-Paced">Fast</option>
              </select>
            </div>
            <div>
              <label className={label}>Budget</label>
              <select value={budgetTier} onChange={(e) => setBudgetTier(e.target.value as BudgetTier)} className={field}>
                <option value="$">$ · Lean</option>
                <option value="$$">$$ · Mid</option>
                <option value="$$$">$$$ · Comfortable</option>
              </select>
            </div>
          </div>

          <div>
            <label className={label}>Interests</label>
            <div className="flex flex-wrap gap-1.5">
              {AVAILABLE_INTERESTS.map((interest) => {
                const on = selectedInterests.includes(interest);
                return (
                  <button
                    type="button"
                    key={interest}
                    onClick={() => toggleInterest(interest)}
                    aria-pressed={on}
                    className={`px-2.5 py-1 rounded-full text-xs transition-colors cursor-pointer ${
                      on
                        ? 'bg-[#355E64] text-white font-medium'
                        : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700'
                    }`}
                  >
                    {interest}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className={label}>
              Title <span className="text-stone-400 font-normal">(optional)</span>
            </label>
            <input
              type="text"
              placeholder="e.g. Autumn temples and food crawls"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              className={field}
            />
          </div>

          <div>
            <label className={label}>
              Things you'd like to do <span className="text-stone-400 font-normal">(separate with commas)</span>
            </label>
            <input
              type="text"
              placeholder="Sunrise at Fushimi Inari, cooking class, day trip to Nara"
              value={plannedActivities}
              onChange={(e) => setPlannedActivities(e.target.value)}
              className={field}
            />
          </div>

          <div>
            <label className={label}>
              About the trip <span className="text-stone-400 font-normal">(optional)</span>
            </label>
            <textarea
              rows={3}
              placeholder="What's the plan, and who would you get along with?"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={field}
            />
          </div>

          {error && (
            <p role="alert" className="text-sm font-medium text-rose-600 dark:text-rose-400">
              {error}
            </p>
          )}

          <div className="pt-3 border-t border-stone-200 dark:border-stone-800 flex justify-end gap-3">
            <button
              type="button"
              onClick={close}
              className="px-4 py-2 text-sm font-medium text-stone-700 dark:text-stone-300 bg-stone-100 dark:bg-stone-800 rounded-lg hover:bg-stone-200 dark:hover:bg-stone-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-semibold text-white bg-[#355E64] rounded-lg hover:bg-[#2c4f54] cursor-pointer"
            >
              Post trip
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
