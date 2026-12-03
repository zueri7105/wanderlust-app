import React, { useState } from 'react';
import { ArrowLeft, CalendarDays, MapPin, Wallet, Route as RouteIcon, BookOpen, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  TravelItinerary,
  SoloTraveler,
  SoloPersonalExpense,
  ExpenseItem,
  TravelTrip
} from '../types/travel';
import { getTranslation } from '../utils/i18n';
import { buildBasicGuide } from '../utils/guideBuilder';
import { canonicalCountrySegment, resolvePlaceCountry } from '../utils/worldGeo';
import { getFxRates, convertAmount } from '../utils/currency';
import { ItineraryView } from './ItineraryView';
import { TripCostView } from './TripCostView';
import { TravelGuidePanel } from './TravelGuidePanel';

interface TripDetailViewProps {
  itinerary: TravelItinerary;
  currentUser: SoloTraveler;
  travelers: SoloTraveler[];
  soloExpenses: SoloPersonalExpense[];
  sharedExpenses: ExpenseItem[];
  trips: TravelTrip[];
  itineraries: TravelItinerary[];
  onBack: () => void;
  onAddItinerary: (itinerary: TravelItinerary) => void;
  onUpdateItinerary: (itinerary: TravelItinerary) => void;
  onDeleteItinerary: (id: string) => void;
  onAddSoloExpense: (expense: Omit<SoloPersonalExpense, 'id'>) => void;
  onAddSharedExpense: (expense: Omit<ExpenseItem, 'id' | 'settled'>) => void;
  onToggleSharedSettled: (id: string) => void;
  onDeleteSoloExpense: (id: string) => void;
  onDeleteSharedExpense: (id: string) => void;
}

export const TripDetailView: React.FC<TripDetailViewProps> = ({
  itinerary,
  currentUser,
  travelers,
  soloExpenses,
  sharedExpenses,
  trips,
  itineraries,
  onBack,
  onAddItinerary,
  onUpdateItinerary,
  onDeleteItinerary,
  onAddSoloExpense,
  onAddSharedExpense,
  onToggleSharedSettled,
  onDeleteSoloExpense,
  onDeleteSharedExpense
}) => {
  // Tabs in order: Trips (the plan) → Trip costs → Travel Guide
  const [tab, setTab] = useState<'plan' | 'costs' | 'guide'>('plan');

  // Blank-destination trip (created via "+ Add a new trip"): the masthead is a
  // destination input; committing it names the trip and builds its guide.
  const [destDraft, setDestDraft] = useState('');
  const [destSaving, setDestSaving] = useState(false);
  // Rename mode: double-tap the big title to edit the city/country in place.
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  // Date edit mode: tap the date pill under the heading to change the window.
  const [editingDates, setEditingDates] = useState(false);
  const [dateStartDraft, setDateStartDraft] = useState(itinerary.startDate);
  const [dateEndDraft, setDateEndDraft] = useState(itinerary.endDate);
  const [calendarMonth, setCalendarMonth] = useState(() => new Date(`${itinerary.startDate}T12:00:00`));
  const [rangeStep, setRangeStep] = useState<0 | 1 | 2>(0);
  const chooseDate = (date: string) => {
    if (rangeStep !== 1) { setDateStartDraft(date); setDateEndDraft(''); setRangeStep(1); }
    else { setDateStartDraft(date < dateStartDraft ? date : dateStartDraft); setDateEndDraft(date < dateStartDraft ? dateStartDraft : date); setRangeStep(2); }
  };
  const shortDate = (date: string) => date ? `${date.slice(5, 7)}/${date.slice(8, 10)}` : 'Select';
  const commitDates = () => {
    const s = dateStartDraft || itinerary.startDate;
    let e = dateEndDraft || itinerary.endDate;
    if (e < s) e = s;
    setEditingDates(false);
    if (s === itinerary.startDate && e === itinerary.endDate) return;
    const count = Math.round((new Date(`${e}T12:00:00`).getTime() - new Date(`${s}T12:00:00`).getTime()) / 86400000) + 1;
    if (count < itinerary.days.length && !window.confirm(`This range has ${count} days. Remove the last ${itinerary.days.length - count} itinerary day(s)?`)) return;
    const days = Array.from({ length: count }, (_, i) => {
      const dayDate = new Date(`${s}T12:00:00`);
      dayDate.setDate(dayDate.getDate() + i);
      const date = `${dayDate.getFullYear()}-${String(dayDate.getMonth() + 1).padStart(2, '0')}-${String(dayDate.getDate()).padStart(2, '0')}`;
      return { ...(itinerary.days[i] || { dayNumber: i + 1, title: `Day ${i + 1}`, morningActivity: '', afternoonActivity: '', eveningActivity: '' }), dayNumber: i + 1, date };
    });
    onUpdateItinerary({ ...itinerary, startDate: s, endDate: e, days });
  };
  const applyDestination = async (raw: string) => {
    const dest = raw.trim();
    if (!dest || destSaving) return;
    setDestSaving(true);
    // Any city or region in the world resolves to its real country via the
    // offline gazetteer (GeoNames) — never guessed, never left blank when
    // the place is known.
    const world = await resolvePlaceCountry(dest);
    const typedRaw = dest.includes(',') ? (dest.split(',').pop() || '').trim() : '';
    const typedCountry = canonicalCountrySegment(typedRaw);
    const country = typedCountry || world?.countryName || '';
    const guide = buildBasicGuide(
      dest,
      country,
      dest.split(',')[0]?.trim(),
      currentUser.country || '',
      itinerary.startDate,
      itinerary.endDate
    );
    onUpdateItinerary({
      ...itinerary,
      destination: dest,
      country: country || guide.destinationCountry,
      travelGuide: guide
    });
    setDestSaving(false);
  };
  const commitDestination = () => applyDestination(destDraft);
  const commitRename = async () => {
    const dest = renameDraft.trim();
    setRenaming(false);
    if (!dest || dest === itinerary.destination) return;
    await applyDestination(dest);
  };

  // Per-trip spend (destination-prefix match, converted to USD for the chip)
  const fx = getFxRates();
  const seg = itinerary.destination.toLowerCase().split(',')[0].trim();
  const matches = (d: string) => !!seg && (d || '').toLowerCase().includes(seg);
  const tripExpenses = [
    ...soloExpenses.filter((e) => matches(e.destination)),
    ...sharedExpenses.filter((e) => matches(e.destination))
  ];
  const totalUSD = tripExpenses.reduce(
    (sum, e) => sum + convertAmount(e.amount, e.currency || 'USD', 'USD', fx),
    0
  );
  const placesCount = itinerary.days.reduce(
    (n, d) =>
      n +
      (d.morningActivity || '').split('·').filter((t) => t.trim()).length +
      (d.afternoonActivity || '').split('·').filter((t) => t.trim()).length +
      (d.eveningActivity || '').split('·').filter((t) => t.trim()).length,
    0
  );

  const tabPill = (key: 'plan' | 'costs' | 'guide', label: string, Icon: React.FC<{ className?: string }>) => (
    <button
      type="button"
      onClick={() => setTab(key)}
      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
        tab === key
          ? 'bg-stone-950 dark:bg-violet-400 text-violet-300 dark:text-stone-950 shadow-md'
          : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 bg-stone-100 dark:bg-stone-800'
      }`}
    >
      <Icon className="w-3.5 h-3.5" />
      <span>{label}</span>
    </button>
  );

  return (
    <div className="space-y-8">
      {/* Masthead: back link + big destination + trip meta */}
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold bg-stone-950 dark:bg-violet-400 text-violet-300 dark:text-stone-950 hover:scale-[1.03] transition-all cursor-pointer shadow-md"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{getTranslation('backToTrips').replace('← ', '')}</span>
        </button>

        {(itinerary.country || itinerary.destination.split(',').pop()?.trim()) && (
          <div className="text-[10px] font-bold uppercase tracking-[0.3em] text-violet-600 dark:text-violet-400">
            {getTranslation('myTripsTitle')} · {itinerary.country || itinerary.destination.split(',').pop()?.trim()}
          </div>
        )}
        {itinerary.destination.trim() && !renaming ? (
          <h1
            onDoubleClick={() => { setRenameDraft(itinerary.destination); setRenaming(true); }}
            title={getTranslation('tapToRename')}
            className="font-display text-3xl sm:text-6xl font-extrabold tracking-tight text-stone-950 dark:text-stone-50 leading-[1.05] break-words cursor-text select-none"
          >
            {itinerary.destination}
          </h1>
        ) : itinerary.destination.trim() && renaming ? (
          <div className="max-w-xl">
            <input
              autoFocus
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void commitRename();
                } else if (e.key === 'Escape') {
                  setRenaming(false);
                }
              }}
              onBlur={() => { void commitRename(); }}
              placeholder={getTranslation('whereToPh')}
              className="w-full font-display text-2xl sm:text-4xl font-extrabold tracking-tight bg-white dark:bg-stone-900 border-2 border-dashed border-violet-300 dark:border-violet-700 rounded-2xl px-4 py-3 text-stone-950 dark:text-stone-50 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:outline-none focus:border-violet-500"
            />
            {destSaving && (
              <p className="mt-2 text-xs font-semibold text-violet-500">…</p>
            )}
          </div>
        ) : (
          <div className="max-w-xl">
            <input
              autoFocus
              value={destDraft}
              onChange={(e) => setDestDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void commitDestination();
                }
              }}
              onBlur={() => { void commitDestination(); }}
              placeholder={getTranslation('whereToPh')}
              className="w-full font-display text-2xl sm:text-4xl font-extrabold tracking-tight bg-white dark:bg-stone-900 border-2 border-dashed border-violet-300 dark:border-violet-700 rounded-2xl px-4 py-3 text-stone-950 dark:text-stone-50 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:outline-none focus:border-violet-500"
            />
            {destSaving && (
              <p className="mt-2 text-xs font-semibold text-violet-500">…</p>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="relative">
            <button type="button" onClick={() => { setDateStartDraft(itinerary.startDate); setDateEndDraft(itinerary.endDate); setRangeStep(0); setCalendarMonth(new Date(`${itinerary.startDate}T12:00:00`)); setEditingDates(v => !v); }}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 font-semibold text-stone-800 dark:text-stone-100 shadow-sm hover:border-violet-400">
              <CalendarDays className="w-4 h-4 text-violet-500" />
              <span className="tabular-nums">{shortDate(itinerary.startDate)} – {shortDate(itinerary.endDate)}</span>
            </button>
            {editingDates && <div className="absolute z-[1200] top-full left-0 mt-2 w-[min(340px,calc(100vw-40px))] rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 shadow-2xl p-3 sm:p-4 text-stone-900 dark:text-white">
              <div className="flex items-center justify-between mb-3">
                <button type="button" aria-label="Previous month" className="p-2 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800" onClick={() => setCalendarMonth(d => new Date(d.getFullYear(), d.getMonth()-1, 1))}><ChevronLeft className="w-5 h-5" /></button>
                <strong className="text-sm">{calendarMonth.toLocaleDateString('en-US', {month:'long',year:'numeric'})}</strong>
                <button type="button" aria-label="Next month" className="p-2 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800" onClick={() => setCalendarMonth(d => new Date(d.getFullYear(), d.getMonth()+1, 1))}><ChevronRight className="w-5 h-5" /></button>
              </div>
              <p className="text-xs text-center text-stone-500 dark:text-stone-400 mb-3">{rangeStep === 0 ? 'Select start date' : rangeStep === 1 ? 'Select end date' : 'Review selected trip dates'}</p>
              <div className="grid grid-cols-7 gap-0.5 text-center">
                {['S','M','T','W','T','F','S'].map((d,i) => <span key={i} className="text-[11px] text-stone-500 py-1">{d}</span>)}
                {Array.from({length:new Date(calendarMonth.getFullYear(),calendarMonth.getMonth(),1).getDay()},(_,i) => <span key={`pad-${i}`} />)}
                {Array.from({length:new Date(calendarMonth.getFullYear(),calendarMonth.getMonth()+1,0).getDate()},(_,i) => {
                  const n=i+1; const date=`${calendarMonth.getFullYear()}-${String(calendarMonth.getMonth()+1).padStart(2,'0')}-${String(n).padStart(2,'0')}`;
                  const edge=date===dateStartDraft || date===dateEndDraft;
                  const middle=!!dateEndDraft && date>dateStartDraft && date<dateEndDraft;
                  return <button key={date} type="button" onClick={() => chooseDate(date)} className={`h-10 rounded-lg text-sm font-semibold tabular-nums ${edge?'bg-blue-600 text-white':middle?'bg-blue-100 dark:bg-blue-900/50 text-blue-900 dark:text-blue-100':'hover:bg-stone-100 dark:hover:bg-stone-800'}`}>{n}</button>;
                })}
              </div>
              <div className="flex items-center justify-between gap-2 mt-4 border-t border-stone-200 dark:border-stone-700 pt-3">
                <span className="text-xs font-semibold tabular-nums">{shortDate(dateStartDraft)} – {shortDate(dateEndDraft)}</span>
                <div className="flex gap-2">
                  <button type="button" className="px-3 py-2 rounded-lg text-xs border border-stone-200 dark:border-stone-700" onClick={() => setEditingDates(false)}>Cancel</button>
                  <button type="button" disabled={!dateStartDraft || !dateEndDraft} className="px-3 py-2 rounded-lg text-xs font-bold bg-blue-600 text-white disabled:opacity-40" onClick={commitDates}>Save dates</button>
                </div>
              </div>
            </div>}
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 font-semibold text-stone-700 dark:text-stone-200">
            <MapPin className="w-3.5 h-3.5 text-stone-400" />
            {itinerary.days.length} days · {placesCount} places
          </span>
          {tripExpenses.length > 0 && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-violet-200 dark:bg-violet-300 border border-violet-400/60 font-bold text-stone-900 tabular-nums">
              <Wallet className="w-3.5 h-3.5" />
              ${Math.round(totalUSD).toLocaleString()}
            </span>
          )}
        </div>

        {/* Page tabs: Trips (default) / Trip costs / Travel Guide */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {tabPill('plan', getTranslation('navTrips'), RouteIcon)}
          {tabPill('costs', getTranslation('tripCostsTitle'), Wallet)}
          {tabPill('guide', getTranslation('travelGuideTab'), BookOpen)}
        </div>
      </div>

      {tab === 'guide' ? (
        /* Travel Guide — visa, weather, checklist, currency, customs, safety */
        itinerary.travelGuide ? (
          <TravelGuidePanel itinerary={itinerary} currentUser={currentUser} />
        ) : (
          <div className="p-12 text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl">
            <BookOpen className="w-10 h-10 text-slate-400 mx-auto mb-3" />
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {getTranslation('travelGuideEmpty')}
            </p>
          </div>
        )
      ) : tab === 'costs' ? (
        /* Full trip costs — currency basket, budget, split ledger, locked to this trip */
        <TripCostView
          soloExpenses={soloExpenses}
          sharedExpenses={sharedExpenses}
          travelers={travelers}
          currentUser={currentUser}
          selectedDestination={itinerary.destination}
          itineraries={itineraries}
          trips={trips}
          lockedDestination={itinerary.destination}
          onAddSoloExpense={onAddSoloExpense}
          onAddSharedExpense={onAddSharedExpense}
          onToggleSharedSettled={onToggleSharedSettled}
          onDeleteSoloExpense={onDeleteSoloExpense}
          onDeleteSharedExpense={onDeleteSharedExpense}
        />
      ) : (
        /* The trip planner — days, route map, wishlist pool, guides */
        <ItineraryView
          itineraries={[itinerary]}
          currentUser={currentUser}
          soloExpenses={soloExpenses}
          sharedExpenses={sharedExpenses}
          onAddItinerary={onAddItinerary}
          onUpdateItinerary={onUpdateItinerary}
          onDeleteItinerary={(id) => {
            onDeleteItinerary(id);
            onBack();
          }}
          detailTripId={itinerary.id}
        />
      )}
    </div>
  );
};
