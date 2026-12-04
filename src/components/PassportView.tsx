import React, { useEffect, useRef, useState } from 'react';
import {
  Globe,
  BookOpen,
  Stamp as StampIcon,
  Plane,
  Languages,
  Heart,
  Route,
  Instagram,
  Link2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Camera,
  Settings,
  X
} from 'lucide-react';
import { SoloTraveler, TravelItinerary, SoloPersonalExpense, ExpenseItem } from '../types/travel';
import { getTranslation } from '../utils/i18n';
import { PassportStamp, flagForCountry } from '../utils/landmarkArt';
import { haversineKm } from '../utils/units';
import { stopsForDay } from './TripRouteMap';

interface PassportViewProps {
  currentUser: SoloTraveler;
  itineraries: TravelItinerary[];
  soloExpenses: SoloPersonalExpense[];
  sharedExpenses: ExpenseItem[];
  onUpdateProfile?: (updated: Partial<SoloTraveler>) => void;
  onOpenSettings?: () => void;
}

// Stamp-ink colours cycle so neighbouring stamps never share an ink
const STAMP_INKS = [
  'text-indigo-700 border-indigo-700/70 dark:text-indigo-400 dark:border-indigo-400/70',
  'text-red-700 border-red-700/70 dark:text-red-400 dark:border-red-400/70',
  'text-emerald-700 border-emerald-700/70 dark:text-emerald-400 dark:border-emerald-400/70',
  'text-sky-700 border-sky-700/70 dark:text-sky-400 dark:border-sky-400/70',
  'text-amber-700 border-amber-700/70 dark:text-amber-400 dark:border-amber-400/70'
];

interface StampEntry {
  country: string;
  year: string;
  cities: string[]; // every city visited in that country — drives the unique stamp art
}

const STAMPS_PER_PAGE = 4;

/** Deterministic PRNG (Park–Miller) so each page gets a stable but organic scatter. */
const scatterRnd = (seed: number) => {
  let s = (seed * 2654435761) % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
};

/** Scatter four enlarged stamps like real passport ink — freely misaligned,
    never a tidy 2×2 grid, guaranteed non-overlapping at any viewport. Stamps
    are circles, so rotation can't make them collide; two stamps only overlap
    if they are closer than one stamp diameter on BOTH axes. Tracks are ≥50%
    and bands ≥48% apart — more than a stamp diameter even at the smallest
    phone — while stamps may kiss the page edge like real ink. Each page
    picks a column-ish or row-ish layout, so pages look organically
    different yet stay stable between renders. */
const stampScatter = (pageIdx: number): { left: string; top: string }[] => {
  const rnd = scatterRnd(pageIdx + 1);
  // Enlarged stamps: w-36 (144px) on phones, w-44 (176px) on desktop.
  // Circles collide only if origins are within one diameter on BOTH axes.
  // Worst-case phone viewport: area 270×360px → diameter = 48% (horiz) / 40% (vert).
  // Guarantees: tracks ≥53% apart horizontally, bands ≥47.5% apart vertically,
  // so two stamps are always separated by ≥1 diameter on at least one axis.
  const trackA = rnd() * 2;        // 0%..2%
  const trackB = 55 + rnd() * 2;   // 55%..57% — ≥53% apart
  const high = 2 + rnd() * 2;      // 2%..4%
  const low = high + 54 + rnd() * 2;  // 56%..60% — ≥54% from high
  const vertical = rnd() < 0.5;    // columns one page, rows the next
  const slots = [
    { a: trackA, b: high },
    { a: trackB, b: high },
    { a: trackA, b: low },
    { a: trackB, b: low }
  ];
  return slots.map(({ a, b }) => {
    const left = vertical ? a : b;
    const top = vertical ? b : a;
    return { left: `${left.toFixed(1)}%`, top: `${top.toFixed(1)}%` };
  });
};

export const PassportView: React.FC<PassportViewProps> = ({
  currentUser,
  itineraries,
  onUpdateProfile,
  onOpenSettings
}) => {
  // ── Stamps derived from real trips: one per country, earliest visit wins ──
  const splitCities = (dest: string): string[] =>
    dest
      .split(',')[0]
      .split(/\s*[&+]\s*|\s+and\s+/i)
      .map((c) => c.trim())
      .filter(Boolean);

  const stamps: StampEntry[] = [];
  const byCountry = new Map<string, StampEntry>();
  const homeCountry = (currentUser.country || '').trim();
  const homeStamp: StampEntry | null = homeCountry
    ? { country: homeCountry, year: '', cities: currentUser.homeCity ? [currentUser.homeCity.split(/[,·;\n]/)[0].trim()] : [] }
    : null;
  if (homeStamp) byCountry.set(homeCountry.toLowerCase(), homeStamp);
  [...itineraries]
    .sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime())
    .forEach((it) => {
      const country = (it.country || it.destination.split(',').pop() || '').trim();
      if (!country) return;
      const key = country.toLowerCase();
      const rawCities = (it.cities || []).map(c => String(c).trim()).filter(Boolean);
      // A destination such as 'Dubrovnik, Croatia' is a valid city source
      // even when the optional cities array was not populated.
      const destinationCity = (it.destination || '').split(',')[0].trim();
      const cities = (rawCities.length ? rawCities : (destinationCity && destinationCity.toLowerCase() !== country.toLowerCase() ? [destinationCity] : []))
        .filter(c => c.toLowerCase() !== country.toLowerCase());
      const existing = byCountry.get(key);
      if (existing) {
        // The home stamp is profile-only. Never mutate its city list with
        // itinerary destinations (this caused unrelated provinces/cities).
        if (homeStamp && existing === homeStamp) return;
        cities.forEach((c) => {
          if (!existing.cities.some((x) => x.toLowerCase() === c.toLowerCase())) existing.cities.push(c);
        });
        return;
      }
      const entry: StampEntry = { country, year: (it.startDate || '').slice(0, 4), cities };
      byCountry.set(key, entry);
      stamps.push(entry);
    });

  // ── Book pages: page 0 is the identity cover, then stamp pages of 6 ──
  const stampPages: StampEntry[][] = [];
  for (let i = 0; i < stamps.length; i += STAMPS_PER_PAGE) {
    stampPages.push(stamps.slice(i, i + STAMPS_PER_PAGE));
  }
  if (stampPages.length === 0) stampPages.push([]); // always at least one stamps page
  const totalPages = 1 + stampPages.length;
  const [page, setPage] = useState(0);
  // Book-style page turn: the CURRENT page swings away over the left spine
  // while the page underneath (the target) stays perfectly still.
  const [flip, setFlip] = useState<'next' | 'prev' | null>(null);
  const [targetPage, setTargetPage] = useState<number | null>(null);
  const flipTimer = useRef<number | null>(null);
  const touchStartX = useRef<number | null>(null);
  const goTo = (p: number) => {
    const clamped = Math.max(0, Math.min(totalPages - 1, p));
    if (clamped === page || flip) return; // one turn at a time
    const dir = clamped > page ? 'next' : 'prev';
    setFlip(dir);
    setTargetPage(clamped);
    flipTimer.current = window.setTimeout(() => {
      setPage(clamped);
      setFlip(null);
      setTargetPage(null);
      flipTimer.current = null;
    }, 240);
  };
  useEffect(() => () => {
    if (flipTimer.current !== null) window.clearTimeout(flipTimer.current);
  }, []);

  // ── Stats ──
  const totalDistanceKm = Math.round(
    itineraries.reduce((tripSum, it) => {
      return (
        tripSum +
        (it.days || []).reduce((daySum, d) => {
          const stops = stopsForDay(d);
          let legSum = 0;
          for (let i = 0; i < stops.length - 1; i++) {
            legSum += haversineKm(stops[i].lat, stops[i].lng, stops[i + 1].lat, stops[i + 1].lng);
          }
          return daySum + legSum;
        }, 0)
      );
    }, 0)
  );
  // Summary uses existing trip records; no duplicate identity or first-journey fields.
  const uniqueCities = new Set(
    itineraries.flatMap(it => splitCities(it.destination).map(city => `${(it.country || '').trim().toLowerCase()}|${city.toLowerCase()}`))
      .filter(Boolean)
  );
  const recordedPlaces = itineraries.reduce((total, it) => total + (it.days || []).reduce((n, day) => n + stopsForDay(day).length, 0), 0);
  const recordedDays = itineraries.reduce((total, it) => total + (it.days || []).length, 0);
  const countryCount = stamps.length; // Same visited-country definition as the stamp collection and achievements.
  const languages = currentUser.languages || [];
  const hobbies = currentUser.interests || [];
  // Year the traveller registered with WanderLust — persisted on first launch
  const memberSince = (() => {
    try {
      const ts = localStorage.getItem('wanderlust_registered_at');
      if (ts) return String(new Date(ts).getFullYear());
    } catch { /* fall through */ }
    return String(new Date().getFullYear());
  })();

  // ── Edit profile (passport identity page fields) ──
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState(currentUser.name);
  const [editCountry, setEditCountry] = useState(currentUser.country);
  const [editHomeCity, setEditHomeCity] = useState(currentUser.homeCity);
  const [editBio, setEditBio] = useState(currentUser.bio);
  const [editInstagram, setEditInstagram] = useState(currentUser.instagram || '');
  const [editWebsite, setEditWebsite] = useState(currentUser.website || '');
  const [editAvatar, setEditAvatar] = useState(currentUser.avatar || '');
  const avatarFileRef = useRef<HTMLInputElement>(null);

  /** Profile photo upload — downscaled so the data URL stays storage-friendly. */
  const handleAvatarFile = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 512;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
        setEditAvatar(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => setEditAvatar(String(reader.result));
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };
  const [editLanguages, setEditLanguages] = useState(languages.join(', '));
  const [editHobbies, setEditHobbies] = useState(hobbies.join(', '));
  const openEditor = () => {
    setEditName(currentUser.name);
    setEditCountry(currentUser.country);
    setEditHomeCity(currentUser.homeCity);
    setEditBio(currentUser.bio);
    setEditInstagram(currentUser.instagram || '');
    setEditWebsite(currentUser.website || '');
    setEditAvatar(currentUser.avatar || '');
    setEditLanguages((currentUser.languages || []).join(', '));
    setEditHobbies((currentUser.interests || []).join(', '));
    setIsEditing(true);
  };
  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateProfile?.({
      name: editName.trim() || currentUser.name,
      country: editCountry.trim(),
      homeCity: editHomeCity.trim(),
      bio: editBio.trim(),
      instagram: editInstagram.replace(/^@/, '').trim(),
      website: editWebsite.trim(),
      avatar: editAvatar,
      languages: editLanguages.split(',').map((x) => x.trim()).filter(Boolean),
      interests: editHobbies.split(',').map((x) => x.trim()).filter(Boolean)
    });
    setIsEditing(false);
  };

  const instagramHandle = (currentUser.instagram || '').replace(/^@/, '').trim();
  const websiteUrl = (currentUser.website || '').trim();
  const websiteHref = websiteUrl
    ? (/^https?:\/\//i.test(websiteUrl) ? websiteUrl : `https://${websiteUrl}`)
    : '';
  const websiteLabel = websiteUrl.replace(/^https?:\/\//i, '').replace(/\/$/, '');

  const pageShellCls = (p: number) =>
    `wl-book-page relative ml-2 overflow-hidden rounded-r-[2rem] rounded-l-md h-[38rem] sm:h-[42rem] touch-pan-y select-none ${
      p === 0
        ? 'wl-passport-cover bg-[#faf9f5] text-slate-900 dark:bg-[#0c0a09] dark:text-stone-100 shadow-xl'
        : 'bg-[radial-gradient(ellipse_80%_60%_at_50%_0%,rgba(139,92,246,0.14),transparent_70%)] bg-white dark:bg-[#0e0820] border border-stone-200 dark:border-violet-900/40 shadow-xl'
    }`;

  const pageTurnHandlers = {
    onTouchStart: (e: React.TouchEvent) => { touchStartX.current = e.touches[0].clientX; },
    onTouchEnd: (e: React.TouchEvent) => {
      const start = touchStartX.current;
      touchStartX.current = null;
      if (start === null) return;
      const dx = e.changedTouches[0].clientX - start;
      if (dx <= -50) goTo(page + 1); // swipe left — next page
      else if (dx >= 50) goTo(page - 1); // swipe right — previous page
    },
    onPointerDown: (e: React.PointerEvent) => { if (e.pointerType === 'mouse') touchStartX.current = e.clientX; },
    onPointerUp: (e: React.PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const start = touchStartX.current;
      touchStartX.current = null;
      if (start === null) return;
      const dx = e.clientX - start;
      if (dx <= -50) goTo(page + 1);
      else if (dx >= 50) goTo(page - 1);
    }
  };

  /** One passport book page. With `swing` the page animates; without it, the
      page sits still — the base page. Forward: the page you're on turns away
      over the spine. Backward: the PREVIOUS page swings back in from the left
      over the spine while the current page stays put (like a real book).
      The swing overlay's position MUST be set inline: a conflicting
      `absolute` class loses to the shell's `relative` in the compiled CSS,
      which used to drop the flipping page BELOW the book. */
  const BookPage: React.FC<{ p: number; swing?: 'next' | 'in' }> = ({ p, swing }) => (
    <div
      {...pageTurnHandlers}
      className={`${pageShellCls(p)}${swing ? (swing === 'next' ? ' wl-flip-away-next' : ' wl-flip-in-prev') : ''}`}
      style={
        swing
          ? { position: 'absolute', top: 0, bottom: 0, left: 8, right: 0, marginLeft: 0, zIndex: 10 }
          : undefined
      }
    >
      {p === 0 ? (
            /* ── Identity cover page ── */
            <div className="wl-cover-marks contents">
              {/* cosmic wash — deep space at night, dawn sky in Daybreak */}
              <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_85%_0%,rgba(96,165,250,0.14),transparent_70%),radial-gradient(ellipse_45%_40%_at_5%_100%,rgba(59,130,246,0.10),transparent_70%)] dark:bg-[radial-gradient(ellipse_60%_50%_at_85%_0%,rgba(139,92,246,0.28),transparent_70%),radial-gradient(ellipse_45%_40%_at_5%_100%,rgba(76,29,149,0.35),transparent_70%)]" />
              {/* constellation motif */}
              <svg className="absolute top-5 left-6 sm:left-9 w-36 h-24 text-violet-300/50 dark:text-violet-300/50 text-violet-900/60" viewBox="0 0 144 96" fill="none" aria-hidden>
                <path d="M12 74 L44 30 L86 52 L128 18" stroke="currentColor" strokeWidth="0.8" strokeDasharray="2 4" strokeLinecap="round" />
                <circle cx="12" cy="74" r="2.4" fill="currentColor" />
                <circle cx="44" cy="30" r="3" fill="currentColor" />
                <circle cx="86" cy="52" r="2" fill="currentColor" />
                <circle cx="128" cy="18" r="2.8" fill="currentColor" />
                <circle cx="66" cy="12" r="1.2" fill="currentColor" opacity="0.7" />
                <circle cx="104" cy="82" r="1.2" fill="currentColor" opacity="0.7" />
                <circle cx="20" cy="20" r="1" fill="currentColor" opacity="0.5" />
              </svg>
              {/* faint globe watermark */}
              <Globe className="absolute -right-10 -top-10 w-56 h-56 text-indigo-300/35 dark:text-violet-200/10" strokeWidth={0.6} />
              <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-sky-300 via-blue-400 to-indigo-500 dark:from-violet-300 dark:via-violet-400 dark:to-emerald-400" />
              {/* dotted flight path sweeping along the bottom with an aeroplane */}
              <svg className="absolute bottom-2 left-0 w-full h-14" viewBox="0 0 600 56" preserveAspectRatio="none" aria-hidden>
                <path
                  d="M-8 46 Q 120 8 260 30 T 590 12"
                  fill="none"
                  stroke="rgba(196,181,253,0.4)"
                  strokeWidth="1.6"
                  strokeDasharray="0.5 8"
                  strokeLinecap="round"
                />
              </svg>
              <Plane className="absolute right-6 bottom-6 w-4 h-4 text-indigo-400 rotate-45 dark:text-violet-300/80" />

              <div className="wl-mobile-cover-content relative z-10 p-4 pb-16 sm:p-9 sm:pb-20">
                <div className="wl-mobile-identity flex flex-col sm:flex-row sm:items-center justify-between gap-4 sm:gap-8">
                  <div>
                    <div className="flex items-center gap-2 text-indigo-700 dark:text-violet-300">
                      <StampIcon className="w-4 h-4" />
                      <span className="text-[10px] font-bold uppercase tracking-[0.3em]">
                        {getTranslation('passportKicker')}
                      </span>
                    </div>
                    <h1 className="mt-2 sm:mt-3 font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-slate-950 dark:text-white">
                      {currentUser.name}
                    </h1>
                    <p className="mt-2 sm:mt-2 text-xs sm:text-sm text-slate-700 dark:text-stone-400 max-w-md">{getTranslation('passportSub')}</p>
                  </div>

                  {/* photo + home immigration stamp — spread to opposite ends of
                      the row: photo on the left, stamp parked on the far right
                      so the two fill the space symmetrically instead of
                      clustering on one side */}
                  <div className="wl-mobile-identity-badges flex items-center justify-between gap-3 sm:gap-5 w-full sm:w-auto sm:max-w-[270px]">
                    <div className="flex flex-col items-center gap-2">
                      {currentUser.avatar ? (
                        <img
                          src={currentUser.avatar}
                          alt={currentUser.name}
                          className="w-16 h-16 sm:w-24 sm:h-24 rounded-2xl object-cover border-2 border-violet-300/70 rotate-2 shadow-lg"
                        />
                      ) : (
                        <div className="w-16 h-16 sm:w-24 sm:h-24 rounded-2xl bg-violet-300 text-stone-950 flex items-center justify-center font-display font-extrabold text-2xl rotate-2 shadow-lg">
                          {currentUser.name.split(' ').map((s) => s[0]).slice(0, 2).join('')}
                        </div>
                      )}
                      {/* social links under the photo */}
                      <div className="flex flex-col items-center gap-1">
                        {instagramHandle && (
                          <a
                            href={`https://instagram.com/${instagramHandle}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-300 text-stone-950 hover:scale-105 transition-all"
                            title="Open Instagram profile"
                          >
                            <Instagram className="w-3 h-3" />
                            <span>@{instagramHandle}</span>
                          </a>
                        )}
                        {websiteUrl && (
                          <a
                            href={websiteHref}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border border-violet-300/50 text-violet-200 hover:bg-white/10 transition-colors"
                            title="Open personal website"
                          >
                            <Link2 className="w-3 h-3" />
                            <span>{websiteLabel}</span>
                          </a>
                        )}
                      </div>
                    </div>

                    {/* home stamp — immigration cleared; inked badge on its own
                        backdrop so the design reads on the dark header */}
                    {homeStamp && (
                      <div
                        className="w-16 h-16 sm:w-24 sm:h-24 -rotate-6 shrink-0 select-none rounded-full bg-white/[0.06] ring-1 ring-emerald-300/30 p-1.5 text-emerald-400 shadow-[0_0_24px_-6px_rgba(52,211,153,0.45)]"
                        title={`${homeStamp.country} · Immigration Cleared`}
                      >
                        <PassportStamp
                          country={homeStamp.country}
                          year=""
                          cities={homeStamp.cities}
                          bottomText="HOME"
                          className="w-full h-full"
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* Passport data strip */}
                <div className="mt-5 sm:mt-8 pt-4 sm:pt-5 border-t border-slate-300/80 dark:border-stone-800 grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3 sm:gap-6 text-xs">
                  <div>
                    <div className="text-[9px] font-bold uppercase tracking-[0.22em] text-slate-600 dark:text-stone-400">
                      Departure
                    </div>
                    <div className="mt-1 font-mono font-semibold text-slate-900 dark:text-stone-200 truncate">
                      {currentUser.country || currentUser.homeCity || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] font-bold uppercase tracking-[0.22em] text-slate-600 dark:text-stone-400">
                      Arrival
                    </div>
                    <div className="mt-1 font-mono font-semibold text-slate-900 dark:text-stone-200">World</div>
                  </div>
                  <div>
                    <div className="text-[9px] font-bold uppercase tracking-[0.22em] text-slate-600 dark:text-stone-400">
                      {getTranslation('passportSince')}
                    </div>
                    <div className="mt-1 font-mono font-semibold text-slate-900 dark:text-stone-200">{memberSince}</div>
                  </div>
                  <div>
                    <div className="text-[9px] font-bold uppercase tracking-[0.22em] text-slate-600 dark:text-stone-400">ID</div>
                    <div className="mt-1 font-mono font-semibold text-indigo-700 dark:text-violet-300">
                      WL·{String(
                        currentUser.id.split('').reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) % 1000000, 7)
                      ).padStart(6, '0')}
                    </div>
                  </div>
                </div>
                {/* Security-document details and the former achievements, unified with identity. */}
                <div className="mt-3 sm:mt-7 pt-3 sm:pt-5 border-t border-slate-300 dark:border-violet-200/25">
                  <div className="flex items-center justify-between gap-3 mb-2 sm:mb-4">
                    <div className="flex items-center gap-2">
                      <Route className="h-4 w-4 text-indigo-700 dark:text-violet-200" />
                      <span className="text-sm sm:text-lg font-bold tracking-tight text-slate-900 dark:text-violet-100">Travel record</span>
                    </div>
                    <div className="relative h-8 w-8 sm:h-12 sm:w-12 shrink-0 rounded-full border border-cyan-200/50 bg-[conic-gradient(from_20deg,rgba(165,243,252,.35),rgba(196,181,253,.4),rgba(253,230,138,.3),rgba(165,243,252,.35))] shadow-[0_0_18px_rgba(165,243,252,.16)] flex items-center justify-center" aria-label="WanderLust decorative security seal">
                      <div className="h-6 w-6 sm:h-9 sm:w-9 rounded-full border border-indigo-400 dark:border-white/50 flex items-center justify-center text-[8px] font-bold tracking-widest text-indigo-900 dark:text-white/85">WL</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 sm:gap-4">
                    {([
                      ['Countries', countryCount.toLocaleString()],
                      ['Cities', uniqueCities.size.toLocaleString()],
                      ['Places', recordedPlaces.toLocaleString()],
                      ['Trips', itineraries.length.toLocaleString()],
                      ['Recorded days', recordedDays.toLocaleString()],
                      ['Distance', `${totalDistanceKm.toLocaleString()} km`]
                    ] as const).map(([label, value]) => (
                      <div key={label} className="min-w-0 rounded-2xl border border-slate-200/90 bg-sky-50/90 dark:border-violet-200/20 dark:bg-white/[0.07] px-2.5 py-3 sm:px-5 sm:py-5 shadow-sm">
                        <div className="text-[10px] font-medium tracking-[0.02em] text-slate-600 dark:text-violet-100/75">{label}</div>
                        <div className="mt-1.5 font-display text-lg sm:text-3xl font-bold text-indigo-900 dark:text-white tabular-nums break-words">{value}</div>
                      </div>
                    ))}
                  </div>

                </div>
              </div>
              {/* Centered passport inscription, anchored within the page rather than after overflowing content. */}
              <div className="absolute z-20 bottom-4 sm:bottom-6 left-5 right-5 flex justify-center items-center gap-2 border-t border-slate-300/70 dark:border-violet-200/20 pt-2 sm:pt-3 pointer-events-none">
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center" aria-hidden="true">
                  <svg viewBox="0 0 40 26" className="h-4 w-6 text-indigo-800 dark:text-violet-200" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <rect x="1" y="2" width="38" height="22" rx="2.5" fill="currentColor" />
                    <path d="M2 8.5H38M2 17.5H38" stroke="#F8F7FF" strokeWidth="3.2" />
                    <circle cx="20" cy="13" r="7" fill="currentColor" stroke="#F8F7FF" strokeWidth="3.2" />
                  </svg>
                </span>
                <span className="text-[9px] sm:text-xs font-bold tracking-[0.08em] sm:tracking-[0.16em] uppercase text-indigo-800 dark:text-violet-100/85 text-center">Passport · Passeport · Pasaporte</span>
              </div>
            </div>
          ) : (
            /* ── Stamps page ── */
            <>
              {/* passport-page guilloché texture */}
              <div
                className="absolute inset-0 opacity-[0.05] dark:opacity-[0.08] pointer-events-none"
                style={{
                  backgroundImage:
                    'radial-gradient(circle at 25% 25%, currentColor 1px, transparent 1px), radial-gradient(circle at 75% 75%, currentColor 1px, transparent 1px)',
                  backgroundSize: '26px 26px, 34px 34px'
                }}
                aria-hidden
              />
              <div className="relative z-10 p-4 sm:p-9 text-stone-900 dark:text-stone-100">
                <div className="flex items-baseline justify-between gap-3 mb-3 sm:mb-6">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-[0.3em] text-violet-600 dark:text-violet-400 mb-1">
                      {getTranslation('passportKicker')}
                    </div>
                    <h2 className="font-display text-xl font-bold tracking-tight">
                      {getTranslation('passportStamps')}
                    </h2>
                  </div>
                  <span className="font-mono text-xs text-stone-400 tabular-nums">
                    {stamps.length} {getTranslation('statStamps')}
                  </span>
                </div>

                {stampPages[p - 1].length === 0 ? (
                  <div className="p-10 text-center border border-dashed border-stone-300 dark:border-violet-800/50 rounded-3xl text-sm text-stone-500 dark:text-stone-400">
                    {getTranslation('passportEmpty')}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-5 sm:gap-5 py-3 sm:py-8">
                    {stampPages[p - 1].map((st, index) => (
                      <div key={`${st.country}-${st.year}`} className="min-w-0 flex items-start justify-center" title={`${st.cities.join(', ')}, ${st.country} · ${st.year}`}>
                        <PassportStamp
                          country={st.country}
                          year={st.year}
                          cities={st.cities}
                          className={`w-full max-w-[145px] sm:max-w-[172px] aspect-square ${STAMP_INKS[index % STAMP_INKS.length]}`}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
    </div>
  );

  return (
    <div className="space-y-8">
      {/* ── The passport book ──────────────────────────────────────────── */}
      <div className="wl-book relative">
        {/* page stack — the turning page's absolute top/bottom:0 anchors to
            this inner box so it always matches the page underneath exactly,
            never the controls row below. The binding spine lives in here too,
            so it hugs the page edge precisely instead of the whole book.
            wl-book-stack scopes the 3D perspective to the pages only. */}
        <div className="relative wl-book-stack">
        {/* binding spine with stitching */}
        <div className="wl-spine absolute inset-y-3 left-0 w-2.5 rounded-l-[2rem] bg-gradient-to-b from-violet-950 via-stone-950 to-violet-950 dark:from-black dark:via-violet-950 dark:to-black z-20" aria-hidden>
          <div className="absolute inset-y-4 left-1/2 -translate-x-1/2 border-l-2 border-dotted border-violet-300/40" />
        </div>
        {/* A single page is mounted at a time. Prevents the two page layers
            leaking into one another during a 3D turn on Chromium/Windows. */}
        <div className={flip ? 'wl-page-transition' : ''}>
          <BookPage p={flip !== null && targetPage !== null ? targetPage : page} />
        </div>
        </div>

        {/* page-turn controls — clear air below the book so the buttons never
            crowd (or get visually clipped by) the page above */}
        <div className="mt-6 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => goTo(page - 1)}
            disabled={page === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-2xl bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:bg-stone-200 dark:hover:bg-stone-700 disabled:opacity-35 disabled:cursor-not-allowed transition-all cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            {getTranslation('prevPage')}
          </button>

          <div className="flex items-center gap-1.5">
            {Array.from({ length: totalPages }).map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => goTo(i)}
                aria-label={`Page ${i + 1}`}
                className={`rounded-full transition-all cursor-pointer ${
                  i === page
                    ? 'w-5 h-2 bg-violet-500 dark:bg-violet-400'
                    : 'w-2 h-2 bg-stone-300 dark:bg-stone-700 hover:bg-violet-300'
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => goTo(page + 1)}
            disabled={page === totalPages - 1}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-2xl bg-stone-950 dark:bg-violet-400 text-violet-300 dark:text-stone-950 hover:brightness-105 disabled:opacity-35 disabled:cursor-not-allowed transition-all cursor-pointer"
          >
            {getTranslation('nextPage')}
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* ── What I have to say ─────────────────────────────────────────── */}
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl p-6 sm:p-7 shadow-xs space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-violet-600 dark:text-violet-400">
            <Heart className="w-4 h-4" />
            <span className="text-[10px] font-bold uppercase tracking-[0.3em]">
              {getTranslation('aboutTitle')}
            </span>
          </div>
          <div className="flex items-center gap-2">
          {onUpdateProfile && (
            <button
              type="button"
              onClick={openEditor}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold rounded-full border border-violet-300/50 dark:border-violet-800/60 text-violet-700 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-950/40 transition-colors cursor-pointer"
            >
              <Edit3 className="w-3 h-3" />
              {getTranslation('editProfileBtn')}
            </button>
          )}
          {onOpenSettings && (
            <button type="button" onClick={onOpenSettings} title={getTranslation('settingsTitle')} aria-label={getTranslation('settingsTitle')} className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-violet-300/50 dark:border-violet-800/60 text-violet-700 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-950/40 transition-colors">
              <Settings className="w-4 h-4" />
            </button>
          )}
          </div>
        </div>
        <p className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed max-w-3xl">
          {currentUser.bio}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/70 dark:border-stone-700">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300 uppercase tracking-wider mb-2">
              <Languages className="w-3.5 h-3.5" />
              <span>{getTranslation('statLanguages')}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {languages.map((lang) => (
                <span key={lang} className="px-2 py-0.5 bg-white dark:bg-stone-800 border border-sky-200 dark:border-sky-800 rounded-md text-stone-800 dark:text-stone-200 font-medium text-[11px]">
                  {lang}
                </span>
              ))}
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/70 dark:border-stone-700">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-violet-700 dark:text-violet-300 uppercase tracking-wider mb-2">
              <Heart className="w-3.5 h-3.5" />
              <span>{getTranslation('statHobbies')}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {hobbies.map((interest) => (
                <span key={interest} className="px-2 py-0.5 bg-white dark:bg-stone-800 border border-violet-200 dark:border-violet-800 rounded-md text-stone-800 dark:text-stone-200 font-medium text-[11px]">
                  {interest}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Edit Profile — passport identity fields, galaxy modal */}
      {isEditing && (
        <div className="wl-modal-overlay" onClick={() => setIsEditing(false)}>
          <div
            className="wl-modal-card w-full max-w-xl mx-4 max-h-[88vh] overflow-y-auto p-6 sm:p-8"
            onClick={(e) => e.stopPropagation()}
          >
            <button type="button" className="wl-modal-close" onClick={() => setIsEditing(false)} aria-label="Close">
              <X className="w-4 h-4" />
            </button>
            <div className="wl-modal-eyebrow">Travel Passport</div>
            <h3 className="wl-modal-title mb-5">{getTranslation('editProfileBtn')}</h3>

            <form onSubmit={handleSaveProfile} className="space-y-4 text-xs">
              {/* Profile photo — upload your own picture for the passport */}
              <div className="flex items-center gap-4">
                {editAvatar ? (
                  <img
                    src={editAvatar}
                    alt=""
                    className="w-16 h-16 rounded-2xl object-cover border-2 border-violet-300/70 rotate-2 shadow-md"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-2xl bg-violet-300 text-stone-950 flex items-center justify-center font-display font-extrabold text-lg rotate-2 shadow-md">
                    {(editName || currentUser.name).split(' ').map((x) => x[0]).slice(0, 2).join('')}
                  </div>
                )}
                <div className="space-y-1.5">
                  <label className="block font-semibold text-stone-700 dark:text-stone-300">Profile photo</label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => avatarFileRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-950 dark:bg-violet-400 text-violet-300 dark:text-stone-950 font-bold hover:brightness-110 cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      {editAvatar ? 'Change photo' : 'Add photo'}
                    </button>
                    {editAvatar && (
                      <button
                        type="button"
                        onClick={() => setEditAvatar('')}
                        className="px-2.5 py-1.5 rounded-lg border border-stone-300 dark:border-stone-600 text-stone-500 dark:text-stone-400 font-semibold hover:text-rose-500 cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <input
                    ref={avatarFileRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      handleAvatarFile(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">Full name</label>
                  <input type="text" required value={editName} onChange={(e) => setEditName(e.target.value)} className="w-full" />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">Nationality (Departure)</label>
                  <input type="text" required value={editCountry} onChange={(e) => setEditCountry(e.target.value)} className="w-full" />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    Home city <span className="font-normal text-stone-400">(optional)</span>
                  </label>
                  <input type="text" value={editHomeCity} onChange={(e) => setEditHomeCity(e.target.value)} className="w-full" />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    Instagram <span className="font-normal text-stone-400">(optional)</span>
                  </label>
                  <input type="text" placeholder="wander.elena" value={editInstagram} onChange={(e) => setEditInstagram(e.target.value)} className="w-full" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    Blog / Website <span className="font-normal text-stone-400">(optional)</span>
                  </label>
                  <input type="text" placeholder="wanderlust-elenarostova.com" value={editWebsite} onChange={(e) => setEditWebsite(e.target.value)} className="w-full" />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">{getTranslation('aboutTitle')}</label>
                <textarea rows={3} value={editBio} onChange={(e) => setEditBio(e.target.value)} className="w-full resize-none" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">{getTranslation('statLanguages')} (comma separated)</label>
                  <input type="text" value={editLanguages} onChange={(e) => setEditLanguages(e.target.value)} className="w-full" />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">{getTranslation('statHobbies')} (comma separated)</label>
                  <input type="text" value={editHobbies} onChange={(e) => setEditHobbies(e.target.value)} className="w-full" />
                </div>
              </div>

              <div className="pt-3 border-t border-stone-200 dark:border-stone-700 flex justify-end gap-2.5">
                <button type="button" onClick={() => setIsEditing(false)} className="px-4 py-2 text-xs font-medium text-stone-700 dark:text-stone-300 bg-stone-100 dark:bg-stone-800 rounded-lg hover:bg-stone-200">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 text-xs font-bold bg-stone-950 dark:bg-violet-400 text-violet-300 dark:text-stone-950 rounded-xl hover:brightness-105">
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
