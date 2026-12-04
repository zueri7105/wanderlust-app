import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Footprints,
  TramFront,
  TrainFront,
  TrainFrontTunnel,
  Bus,
  CarTaxiFront,
  Car,
  Ship,
  Plane,
  Plus,
  Route as RouteIcon,
  ImagePlus,
  X,
  Check,
  ChevronUp,
  ChevronDown,
  BedDouble,
  Utensils,
  Camera,
  Compass,
  NotebookPen,
  Image as ImageIcon,
  Trash2,
  MapPin,
  CalendarDays,
  GripVertical,
  Sparkles,
  Star,
  Pencil,
  Sunrise,
  Sun,
  Sunset
} from 'lucide-react';

/* Slot section headers for the day view — each part of the day gets its own
   sun icon so the timeline reads Morning → Afternoon → Evening. */
const SLOT_HEADER_ICONS: Record<string, typeof Sunrise> = {
  morningActivity: Sunrise,
  afternoonActivity: Sun,
  eveningActivity: Sunset
};
import { TravelItinerary, ItineraryDay } from '../types/travel';
import { TripRouteMap } from './TripRouteMap';
import {
  estimateLeg,
  estimateLegForMode,
  isAirportLeg,
  dayRouteColor,
  getLegRoute,
  onRouteResolved,
  legOperatorFor,
  TravelMode
} from '../utils/placeGeo';
import { geoForTask, geoForPinnedTask, requestGeocode, onGeocodeResolved, tripGeoContext, isAddressQuery, geocodeAddress, storeGeocode, searchPlaceSuggestions, GeocodeCandidate } from '../utils/geocode';
import { haversineKm } from '../utils/units';
import { activityImageUrl } from '../utils/activityImages';
import { getTranslation, tv } from '../utils/i18n';
import {
  loadChecklistItems,
  saveChecklistItems,
  checkKeyFor,
  loadChecked,
  toggleChecked
} from '../utils/checklistStore';
import { getTripCover, setTripCover } from '../utils/tripCovers';
import TripRescueModal from './TripRescueModal';

/* ── Stop parsing (mirrors TripRouteMap, but keeps non-geocodable tasks) ──── */

const SLOT_KEYS = [
  { key: 'morningActivity' as const, labelKey: 'slotMorning' },
  { key: 'afternoonActivity' as const, labelKey: 'slotAfternoon' },
  { key: 'eveningActivity' as const, labelKey: 'slotEvening' }
];

const splitTasks = (text: string): string[] =>
  (text || '')
    .split(/[\n\r]+|[·•;]\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

interface StopItem {
  label: string;
  slotLabelKey: string;
  slotKey: (typeof SLOT_KEYS)[number]['key'];
  lat?: number;
  lng?: number;
}

const stopsOf = (day: ItineraryDay, context = ''): StopItem[] => {
  const out: StopItem[] = [];
  SLOT_KEYS.forEach(({ key, labelKey }) => {
    splitTasks(day[key]).forEach((task) => {
      // A typed pinpoint (address / street / postcode / coords) outranks the
      // guessed geocode of the stop's name.
      const override = day.locationOverrides?.[task]?.trim();
      const explicitPin = day.locationPins?.[task];
      const geo = (explicitPin && Number.isFinite(explicitPin.lat) && Number.isFinite(explicitPin.lng)) ? explicitPin : (override ? geoForTask(override, context) : null) || geoForTask(task, context);
      out.push({ label: task, slotLabelKey: labelKey, slotKey: key, lat: geo?.lat, lng: geo?.lng });
    });
  });
  return out;
};

/** Legs between consecutive geocoded stops of a day (distance + travel mode). */
const legsOf = (day: ItineraryDay, context = '', routeVer = 0) => {
  const stops = stopsOf(day, context);
  return stops.slice(1).map((to, i) => {
    const from = stops[i];
    if (from.lat == null || to.lat == null || from.lng == null || to.lng == null) return null;
    const km = haversineKm(from.lat, from.lng, to.lat, to.lng);
    // Road-network distance once OSRM has measured it — same figure as the map.
    const measuredKm =
      from.lat != null && from.lng != null && to.lat != null && to.lng != null
        ? getLegRoute([from.lat, from.lng], [to.lat, to.lng])?.km ?? null
        : null;
    const chosen = day.legModes?.[`${from.label}→${to.label}`] as TravelMode | undefined;
    // Airport ⇄ airport defaults to flying — nobody drives between airports.
    const est = chosen
      ? { km: measuredKm ?? km, minutes: estimateLegForMode(km, chosen, measuredKm ?? undefined), mode: chosen }
      : isAirportLeg(from.label, to.label)
      ? { km: measuredKm ?? km, minutes: estimateLegForMode(km, 'flight', measuredKm ?? undefined), mode: 'flight' as TravelMode }
      : estimateLeg(km, measuredKm);
    return { from: from.label, to: to.label, measuredKm, ...est };
  });
};

/* ── Category chips — keyword inference, Pi-Travel style ───────────────────── */

type StopCategory = 'transport' | 'food' | 'lodging' | 'other' | 'sights';

const categorize = (label: string): StopCategory => {
  const t = label.toLowerCase();
  if (/(flight|airport|fly to|train|rail|metro|subway|shinkansen|bus|taxi|ferry|drive to|transfer|station|harbor|port)\b/.test(t))
    return 'transport';
  if (/(hotel|check[- ]?in|hostel|ryokan|airbnb|resort|lodge|stay at|guesthouse|inn)\b/.test(t))
    return 'lodging';
  if (/(breakfast|lunch|dinner|brunch|café|cafe|coffee|restaurant|ramen|sushi|izakaya|food|eat at|street food|night market|tea house|bakery|market|bar)\b/.test(t))
    return 'food';
  if (/(shopping|shop|souvenir|free time|rest|relax|laundry|packing|pack)\b/.test(t)) return 'other';
  return 'sights';
};

const CAT_META: Record<StopCategory, { key: string; cls: string; Icon: typeof Camera }> = {
  transport: {
    key: 'jdCatTransport',
    cls: 'text-sky-800 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 border-sky-200/80 dark:border-sky-800',
    Icon: TramFront
  },
  sights: {
    key: 'jdCatSights',
    cls: 'text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200/80 dark:border-emerald-800',
    Icon: Camera
  },
  food: {
    key: 'jdCatFood',
    cls: 'text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border-amber-200/80 dark:border-amber-800',
    Icon: Utensils
  },
  lodging: {
    key: 'jdCatLodging',
    cls: 'text-violet-800 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/60 border-violet-200/80 dark:border-violet-800',
    Icon: BedDouble
  },
  other: {
    key: 'jdCatOther',
    cls: 'text-stone-600 dark:text-stone-300 bg-stone-100 dark:bg-stone-800/70 border-stone-200 dark:border-stone-700',
    Icon: Compass
  }
};

/** Per-mode icon: foot / underground / bus / train / taxi / car / ferry / flight. */
const modeIcon = (mode: string) => {
  switch (mode) {
    case 'walk':
      return Footprints;
    case 'transit':
      return TrainFrontTunnel; // underground / metro
    case 'bus':
      return Bus;
    case 'train':
      return TrainFront;
    case 'taxi':
      return CarTaxiFront;
    case 'ferry':
      return Ship;
    case 'flight':
      return Plane;
    case 'drive':
      return Car;
    default:
      return TramFront;
  }
};

/** Modes offered when the traveller picks how to travel a leg. */
const LEG_MODE_CHOICES: Array<{ mode: TravelMode; labelKey: string }> = [
  { mode: 'walk', labelKey: 'modeWalk' },
  { mode: 'transit', labelKey: 'modeTransit' },
  { mode: 'bus', labelKey: 'modeBus' },
  { mode: 'train', labelKey: 'modeTrain' },
  { mode: 'taxi', labelKey: 'modeTaxi' },
  { mode: 'drive', labelKey: 'modeDrive' },
  { mode: 'ferry', labelKey: 'modeFerry' },
  { mode: 'flight', labelKey: 'modeFlight' }
];

/* ── Swipe-left-to-delete stop bullet ──────────────────────────────────────── */

const STOP_SWIPE_WIDTH = 72;

/**
 * One activity bullet in a day card. Swipe (or drag) left to reveal the red
 * delete zone; release past halfway — or tap the revealed trash — to delete.
 */
const SwipeableStop: React.FC<{ onDelete: () => void; children: React.ReactNode }> = ({
  onDelete,
  children
}) => {
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ startX: number; startY: number; startOffset: number; moved: boolean; vertical: boolean } | null>(null);
  const offsetRef = useRef(0);
  // After a real drag, the browser still fires a click on release — that
  // phantom click must not immediately close the zone we just opened.
  const suppressClick = useRef(false);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-drag-handle], input, textarea, select, a, [contenteditable=true]')) return;
    suppressClick.current = false;
    drag.current = { startX: e.clientX, startY: e.clientY, startOffset: offset, moved: false, vertical: false };
    try {
      // keep the gesture on this element even when the pointer leaves the card
      // (mouse drags otherwise fire pointerleave mid-swipe and cancel it)
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* older browsers — touch devices capture implicitly anyway */
    }
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.startX;
    const dy = e.clientY - drag.current.startY;
    if (drag.current.vertical) return;
    if (!drag.current.moved) {
      if (Math.abs(dy) > 9 && Math.abs(dy) > Math.abs(dx)) { drag.current.vertical = true; return; }
      if (Math.abs(dx) < 9 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
    }
    drag.current.moved = true;
    setDragging(true);
    const next = Math.min(0, Math.max(-STOP_SWIPE_WIDTH, drag.current.startOffset + dx));
    offsetRef.current = next;
    setOffset(next);
  };
  const endDrag = () => {
    if (!drag.current) return;
    const wasMoved = drag.current.moved;
    drag.current = null;
    setDragging(false);
    if (!wasMoved) return; // plain tap — the open/close is handled by click capture
    suppressClick.current = true;
    window.setTimeout(() => {
      suppressClick.current = false;
    }, 350);
    const staysOpen = offsetRef.current < -STOP_SWIPE_WIDTH / 2;
    setOpen(staysOpen);
    offsetRef.current = staysOpen ? -STOP_SWIPE_WIDTH : 0;
    setOffset(offsetRef.current);
  };

  return (
    <div className="relative rounded-xl w-full min-w-0 overflow-hidden overscroll-x-none" style={{ touchAction: "pan-y" }}>
      {/* Red delete zone behind the bullet, revealed on swipe-left. Only
          mounted while open so it never pokes out behind the bullet — in
          Daybreak (light mode) the bullet's translucent light card would
          otherwise show a red sliver at the right edge. */}
      {(open || dragging) && (
        <button
          type="button"
          onClick={onDelete}
          className="absolute inset-y-0 right-0 w-[72px] rounded-r-xl bg-gradient-to-br from-red-500 to-rose-600 flex flex-col items-center justify-center gap-0.5 text-white cursor-pointer shadow-lg"
          title="Delete"
        >
          <Trash2 className="w-4 h-4" />
          <span className="text-[9px] font-bold uppercase tracking-wider">Delete</span>
        </button>
      )}
      <div
        style={{ transform: `translateX(${offset}px)` }}
        className={`relative w-full min-w-0 touch-pan-y select-none ${dragging ? '' : 'transition-transform'}`}
        onPointerDownCapture={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}

        onClickCapture={(e) => {
          if (suppressClick.current) { e.preventDefault(); e.stopPropagation(); return; }
          if (open) {
            // open + plain tap (not the trash) → close instead of bubbling a
            // click through to whatever's inside the bullet. Clicks that
            // immediately follow a drag are phantom release-clicks — swallow
            // them but keep the zone open.
            e.preventDefault();
            e.stopPropagation();
            if (suppressClick.current) return;
            setOpen(false);
            offsetRef.current = 0;
            setOffset(0);
          }
        }}
      >
        {children}
      </div>
    </div>
  );
};

/** Photo with a graceful activity-symbol tile when the photo service hiccups —
 *  named places still get real photos; generic activities get a simple drawing
 *  of what they are (a bed for a hotel stay, utensils for dinner…). */
const SmartImage: React.FC<{
  src: string;
  color: string;
  className: string;
  iconCls?: string;
  Icon?: typeof Camera;
}> = ({ src, color, className, iconCls = 'w-6 h-6', Icon = Camera }) => {
  const [failed, setFailed] = useState(false);
  return (
    <span
      className={`${className} overflow-hidden flex items-center justify-center`}
      style={{ background: `linear-gradient(135deg, ${color}40, ${color}14)` }}
    >
      {failed ? (
        <Icon className={iconCls} aria-hidden style={{ color }} />
      ) : (
        <img
          src={src}
          alt=""
          loading="lazy"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      )}
    </span>
  );
};

/** Commons photographs are accepted only after checking machine-readable commercial-use licences.
 * Attribution is exposed beside the image; no random third-party image hotlinks.
 * For locations without a verified photograph, retain the original local illustration.
 */
const licensedPhotoCache = new Map<string, {url:string; attribution:string} | null>();
/** Wikimedia Commons thumbnails: no Google-image scraping or unlicensed stock photos.
 * Only accept an image whose filename matches the actual named place and whose
 * metadata explicitly allows commercial use. Keep attribution attached to the photo.
 */
const LicensedPlaceImage: React.FC<{place:string; destination:string; fallback:string; className:string}> = ({place,destination,fallback,className}) => {
  const [photo,setPhoto] = useState<{url:string;attribution:string}|null>(null);
  const [broken,setBroken] = useState(false);
  useEffect(()=>{
    let live=true;
    setBroken(false);
    setPhoto(null);
    const key=`${place}|${destination}`.toLocaleLowerCase();
    if(licensedPhotoCache.has(key)) {setPhoto(licensedPhotoCache.get(key)||null);return ()=>{live=false};}
    const controller=new AbortController();
    const normalized=place.trim().replace(/\s*\([^)]*\)/g,'');
    const query=/airport|aeropuerto|flughafen|arlanda/i.test(normalized)
      ? `\"${normalized}\" airport` : `\"${normalized}\" landmark`; 
    const params=new URLSearchParams({action:'query',generator:'search',gsrsearch:query,gsrnamespace:'6',gsrlimit:'20',prop:'imageinfo',iiprop:'url|extmetadata',iiurlwidth:'600',format:'json',origin:'*'});
    const clean=(v:string)=>v.replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').trim();
    fetch(`https://commons.wikimedia.org/w/api.php?${params}`,{signal:controller.signal})
      .then(r=>r.ok?r.json():Promise.reject(new Error('Commons unavailable')))
      .then(data=>{
        const pages=Object.values(data?.query?.pages||{}) as any[];
        const tokens=normalized.toLocaleLowerCase().split(/[^\p{L}\p{N}]+/u).filter(t=>t.length>=4);
        const valid=pages.map(page=>{
          const info=page.imageinfo?.[0];const meta=info?.extmetadata||{};
          const license=clean(String(meta.LicenseShortName?.value||'')).toLowerCase();
          const permitted=/^(cc0|public domain|cc by(?:-sa)?(?:[ -]?[234]\.0)?)/i.test(license) && !/\bnc\b|\bnd\b/i.test(license);
          const title=String(page.title||'').toLocaleLowerCase();
          const score=tokens.reduce((n,t)=>n+(title.includes(t)?1:0),0);
          return {info,meta,license,score,permitted};
        }).filter(c=>c.permitted&&c.info&&(c.info.thumburl||c.info.url)&&c.score>0)
          .sort((a,b)=>b.score-a.score);
        const best=valid[0];
        const value=best?{url:best.info.thumburl||best.info.url,attribution:`Wikimedia Commons · ${clean(String(best.meta.Artist?.value||'Contributor')).slice(0,100)} · ${best.license}`} : null;
        licensedPhotoCache.set(key,value);
        if(live)setPhoto(value);
      }).catch(()=>{if(live)setPhoto(null)});
    return ()=>{live=false;controller.abort()};
  },[place,destination]);
  return <span className={`${className} relative overflow-hidden block bg-slate-100 dark:bg-slate-800`} title={photo?.attribution||`WanderLust illustration: ${place}`}>
    <img src={photo&&!broken?photo.url:fallback} alt={place} loading="lazy" onError={()=>setBroken(true)} className="w-full h-full object-cover" />
    {photo&&!broken&&<span className="absolute bottom-0 left-0 right-0 bg-black/75 text-white text-[8px] leading-tight px-1 py-0.5 truncate" title={photo.attribution}>{photo.attribution}</span>}
  </span>;
};

/** Downscale an uploaded photo so data URLs stay localStorage-friendly. */
const fileToDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read failed'));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 800;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => resolve(String(reader.result));
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });

interface JourneyBoardProps {
  itinerary: TravelItinerary;
  onUpdateItinerary?: (itinerary: TravelItinerary) => void;
}

/**
 * Day-by-day journey board. The route map is ALWAYS on top and follows the
 * selected day. Overview: checklist first, then the notebook for penning
 * notes, then the trip-cover picker. Day view: every day stacked as one
 * dotted-line timeline — a heading + remark box per day, double-tap to edit.
 */
export const JourneyBoard: React.FC<JourneyBoardProps> = ({
  itinerary,
  onUpdateItinerary
}) => {
  const [manageDaysOpen, setManageDaysOpen] = useState(false);
  const draggedDay = useRef<number | null>(null);
  const [dropTargetDay, setDropTargetDay] = useState<number | null>(null);
  const [pendingDeleteDay, setPendingDeleteDay] = useState<number | null>(null);
  const [moveTarget, setMoveTarget] = useState<number | null>(null);
  const [activeDay, setActiveDay] = useState(0); // 0 = Overview, else 1-based day number
  // Activity cards are compact by default; each one retains its original editor.
  const [expandedStops, setExpandedStops] = useState<Record<string, boolean>>({});
  const isStopExpanded = (key: string) => expandedStops[key] ?? false;
  const toggleStopExpanded = (key: string) => setExpandedStops(prev => ({ ...prev, [key]: !isStopExpanded(key) }));

  // Trip card name — the traveller can rename the trip; empty falls back to the default.
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const tripDisplayName = (itinerary.name || '').trim();
  const commitName = () => {
    if (nameDraft === null) return;
    onUpdateItinerary?.({ ...itinerary, name: nameDraft.trim() });
    setNameDraft(null);
  };

  // Trip Rescue (AI day planner): which day's modal is open, and the
  // must-see stars a traveller pins on stops. Stars persist across sessions.
  const [rescueDay, setRescueDay] = useState<ItineraryDay | null>(null);
  const MUSTSEE_KEY = 'wanderlust_mustsee_v1';
  const [stopImportance, setStopImportance] = useState<Record<string, 1 | 2>>(() => {
    try {
      return JSON.parse(localStorage.getItem(MUSTSEE_KEY) || '{}');
    } catch {
      return {};
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(MUSTSEE_KEY, JSON.stringify(stopImportance));
    } catch {
      /* storage full/blocked — stars just won't persist */
    }
  }, [stopImportance]);
  const toggleImportance = (label: string) =>
    setStopImportance((prev) => ({ ...prev, [label]: prev[label] === 2 ? 1 : 2 }));
  const applyRescue = (dayNumber: number, slots: string[][]) => {
    commitSlots(dayNumber, slots);
    setRescueDay(null);
  };

  // Exact-place geocoding: re-render when an online lookup lands, and queue
  // one for any stop the local landmark table doesn't know yet.
  const geoContext = tripGeoContext(itinerary.destination, itinerary.country);
  const [geoVer, setGeoVer] = useState(0);
  useEffect(() => onGeocodeResolved(() => setGeoVer((v) => v + 1)), []);
  // Re-render when a road-network (OSRM) measurement lands — leg chips then
  // show the real driven km/minutes instead of the straight-line guess.
  useEffect(() => onRouteResolved(() => setGeoVer((v) => v + 1)), []);
  useEffect(() => {
    itinerary.days.forEach((d) => {
      SLOT_KEYS.forEach(({ key }) => {
        splitTasks(d[key]).forEach((task) => {
          const override = d.locationOverrides?.[task]?.trim();
          if (override) {
            if (!geoForTask(override, geoContext)) requestGeocode(override, geoContext);
          } else if (!geoForTask(task, geoContext)) requestGeocode(task, geoContext);
        });
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itinerary.days, geoContext, geoVer]);

  // Which leg's inline transport picker is open: "dayNumber|from→to"
  const [openLegPicker, setOpenLegPicker] = useState<string | null>(null);

  const chooseLegMode = (day: ItineraryDay, key: string, mode: TravelMode) => {
    updateDay(day.dayNumber, { legModes: { ...(day.legModes || {}), [key]: mode } });
    setOpenLegPicker(null);
  };

  // Overview note — tap the box and pen straight away; saves on blur
  const [noteDraft, setNoteDraft] = useState<string | null>(null);

  // Double-tap editing: which day card is currently in edit form
  const [editingDay, setEditingDay] = useState<number | null>(null);
  // Draft while editing: day heading + one heading/box pair per activity
  const [editDraft, setEditDraft] = useState<{
    dayNumber: number;
    title: string;
    items: Array<{
      name: string;
      detail: string;
      slot: (typeof SLOT_KEYS)[number]['key'];
    }>;
  } | null>(null);

  const beginEditDay = (d: ItineraryDay) => {
    // Keep each activity's Morning / Afternoon / Evening slot so the slot
    // headings survive an edit instead of collapsing into one list.
    const items = stopsOf(d, geoContext).map((s) => ({
      name: s.label,
      detail: d.stopDetails?.[s.label] ?? '',
      slot: s.slotKey
    }));
    setEditingDay(d.dayNumber);
    setEditDraft({
      dayNumber: d.dayNumber,
      title: d.title,
      items: items.length > 0 ? items : [{ name: '', detail: '', slot: 'morningActivity' }]
    });
  };

  const commitEditDraft = () => {
    if (!editDraft) return;
    const details: Record<string, string> = {};
    // Write each activity back to the slot it came from — morning,
    // afternoon and evening headings all stay intact after the edit.
    const bySlot: Record<string, string[]> = {
      morningActivity: [],
      afternoonActivity: [],
      eveningActivity: []
    };
    editDraft.items.forEach((i) => {
      const n = i.name.trim();
      if (!n) return;
      bySlot[i.slot].push(n);
      if (i.detail.trim()) details[n] = i.detail.trim();
    });
    updateDay(editDraft.dayNumber, {
      title: editDraft.title,
      morningActivity: bySlot.morningActivity.join('\n'),
      afternoonActivity: bySlot.afternoonActivity.join('\n'),
      eveningActivity: bySlot.eveningActivity.join('\n'),
      stopDetails: details
    });
    setEditingDay(null);
    setEditDraft(null);
  };

  /* ── Live place suggestions for the activity NAME and PINPOINT fields ────
     While the traveller types a store / landmark / address, Photon &
     Nominatim return matches near the trip; the list sits in a fixed-height
     scrollable box so it never grows past the viewport. Picking one pins the
     stop at that exact place (and drops it straight into the pinpoint box). ── */
  const [nameSuggest, setNameSuggest] = useState<{
    key: string;
    q: string;
    items: GeocodeCandidate[];
    open: boolean;
    searching: boolean;
  }>({ key: '', q: '', items: [], open: false, searching: false });
  const nameSuggestTimer = useRef<number | null>(null);
  const pinSuggestTimer = useRef<number | null>(null);
  const nameSuggestKey = (dayNumber: number, itemIdx: number) => `${dayNumber}:${itemIdx}`;

  const handleNameSuggest = (dayNumber: number, itemIdx: number, value: string) => {
    const key = nameSuggestKey(dayNumber, itemIdx);
    setNameSuggest((st) => ({ ...st, key, q: value, open: true }));
    if (nameSuggestTimer.current) window.clearTimeout(nameSuggestTimer.current);
    const v = value.trim();
    if (v.length < 3) {
      setNameSuggest((st) => ({ ...st, items: [], searching: false }));
      return;
    }
    setNameSuggest((st) => ({ ...st, searching: true }));
    nameSuggestTimer.current = window.setTimeout(() => {
      void searchPlaceSuggestions(v, geoContext, 12).then((items) => {
        setNameSuggest((st) =>
          st.key === key && st.q.trim() === v ? { ...st, items, searching: false } : st
        );
      });
    }, 320);
  };

  const applyNameSuggestion = (dayNumber: number, itemIdx: number, c: GeocodeCandidate) => {
    setNameSuggest((st) => ({ ...st, open: false }));
    if (!editDraft || editDraft.dayNumber !== dayNumber) return;
    const pin = pinLabelFor(c);
    // Rename the activity to the picked place and pin it exactly.
    setEditDraft({
      ...editDraft,
      items: editDraft.items.map((x, j) => (j === itemIdx ? { ...x, name: pin } : x))
    });
    storeGeocode(c.display, geoContext, c.lat, c.lng);
    storeGeocode(pin, geoContext, c.lat, c.lng);
    updateDay(dayNumber, {
      locationOverrides: { ...locationOverridesFor(dayNumber), [pin]: pin },
      locationPins: { ...(itinerary.days.find(d => d.dayNumber === dayNumber)?.locationPins || {}), [pin]: { lat: c.lat, lng: c.lng, name: pin, providerId: c.providerId, type: c.type } }
    });
  };

  /** Live suggestions for the PINPOINT box too — as the traveller types an
      address / station / store, matches appear in a fixed scrollable box. */
  const handlePinSuggest = (label: string, value: string) => {
    if (pinSuggestTimer.current) window.clearTimeout(pinSuggestTimer.current);
    const v = value.trim();
    if (v.length < 3) {
      setLocSuggest((st) => ({ ...st, label, q: v, candidates: [], best: null, searching: false, open: false }));
      return;
    }
    setLocSuggest((st) => ({ ...st, label, q: v, searching: true }));
    pinSuggestTimer.current = window.setTimeout(() => {
      void searchPlaceSuggestions(v, geoContext, 12).then((items) => {
        setLocSuggest((st) =>
          st.label === label && st.q.trim() === v
            ? { ...st, candidates: items, best: items[0] ?? null, searching: false, open: true }
            : st
        );
      });
    }, 320);
  };

  /** Current locationOverrides for a day (helper for suggestion applies). */
  const locationOverridesFor = (dayNumber: number) => {
    const d = itinerary.days.find((x) => x.dayNumber === dayNumber);
    return d?.locationOverrides || {};
  };

  // Trip cover picker (rendered on the trip card back on the Trips list)
  const [coverOpen, setCoverOpen] = useState(false);
  const [coverDraft, setCoverDraft] = useState<string | null>(null);
  const [coverZoom, setCoverZoom] = useState(1);
  const [coverX, setCoverX] = useState(50);
  const [coverY, setCoverY] = useState(50);
  const cropPointers = useRef(new Map<number, {x:number;y:number}>());
  const cropGesture = useRef<{x:number;y:number;distance:number;zoom:number;cx:number;cy:number}|null>(null);
  const cropAreaRef = useRef<HTMLDivElement>(null);
  const clampCrop = (value:number) => Math.max(0, Math.min(100, value));
  const pointerDownCrop = (e:React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    cropPointers.current.set(e.pointerId,{x:e.clientX,y:e.clientY});
    const pts=[...cropPointers.current.values()];
    cropGesture.current={x:pts.reduce((a,p)=>a+p.x,0)/pts.length,y:pts.reduce((a,p)=>a+p.y,0)/pts.length,
      distance:pts.length>1?Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y):0,zoom:coverZoom,cx:coverX,cy:coverY};
  };
  const pointerMoveCrop = (e:React.PointerEvent<HTMLDivElement>) => {
    if(!cropPointers.current.has(e.pointerId)) return;
    cropPointers.current.set(e.pointerId,{x:e.clientX,y:e.clientY});
    const pts=[...cropPointers.current.values()], g=cropGesture.current, rect=cropAreaRef.current?.getBoundingClientRect();
    if(!g||!rect) return;
    const x=pts.reduce((a,p)=>a+p.x,0)/pts.length,y=pts.reduce((a,p)=>a+p.y,0)/pts.length;
    const distance=pts.length>1?Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y):0;
    if(pts.length>1&&g.distance>0) setCoverZoom(Math.max(1,Math.min(4,g.zoom*distance/g.distance)));
    setCoverX(clampCrop(g.cx+(x-g.x)/Math.max(rect.width,1)*100));
    setCoverY(clampCrop(g.cy+(y-g.y)/Math.max(rect.height,1)*100));
  };
  const pointerUpCrop = (e:React.PointerEvent<HTMLDivElement>) => {
    cropPointers.current.delete(e.pointerId);
    const pts=[...cropPointers.current.values()];
    cropGesture.current=pts.length?{x:pts[0].x,y:pts[0].y,distance:0,zoom:coverZoom,cx:coverX,cy:coverY}:null;
  };

  const saveCroppedCover = async () => {
    if (!coverDraft) return;
    const image = new Image(); image.src = coverDraft;
    await new Promise<void>((resolve,reject) => { image.onload=()=>resolve(); image.onerror=()=>reject(new Error('Image unavailable')); });
    const canvas=document.createElement('canvas'); canvas.width=1200; canvas.height=675;
    const ctx=canvas.getContext('2d'); if (!ctx) return;
    const scale=Math.max(canvas.width/image.width,canvas.height/image.height)*coverZoom;
    const w=image.width*scale, h=image.height*scale;
    const x=(canvas.width-w)*(coverX/100), y=(canvas.height-h)*(coverY/100);
    ctx.drawImage(image,x,y,w,h);
    setTripCover(itinerary.id,canvas.toDataURL('image/jpeg',0.85));
    setCoverDraft(null); setCoverVer(v=>v+1);
  };
  const [coverVer, setCoverVer] = useState(0);
  const coverFileRef = useRef<HTMLInputElement>(null);
  const cover = getTripCover(itinerary.id); // eslint-disable-line react-hooks/exhaustive-deps -- coverVer forces re-read
  // The remote stock-photo URL is only offered when it actually loads —
  // an unreachable host renders the browser's broken-image glyph (the
  // "question mark picture") in the picker, so it's swapped for a clean
  // gradient tile below.
  const [stockCoverOk, setStockCoverOk] = useState(true);
  const coverOptions = useMemo(() => {
    const options: string[] = [];
    if (stockCoverOk) options.push(activityImageUrl(itinerary.destination, itinerary.destination, 'card'));
    return options.concat(itinerary.days.flatMap((d) => d.photos || [])).slice(0, 8);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itinerary.destination, itinerary.days, coverVer, stockCoverOk]);

  // Checklist (shared store with the trips list)
  const [checklistVer, setChecklistVer] = useState(0);
  const [itemDraft, setItemDraft] = useState('');
  const checklist = useMemo(
    () => loadChecklistItems(itinerary.id),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [itinerary.id, checklistVer]
  );
  const checked = useMemo(() => loadChecked(), [checklistVer]);

  const dayRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const dayDate = (idx: number): string => {
    const d = new Date(itinerary.startDate);
    if (isNaN(d.getTime())) return '';
    d.setDate(d.getDate() + idx);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  };

  const totalStops = useMemo(
    () => itinerary.days.reduce((n, d) => n + stopsOf(d, geoContext).length, 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [itinerary.days, geoContext, geoVer]
  );

  const updateDay = (dayNumber: number, patch: Partial<ItineraryDay>) => {
    onUpdateItinerary?.({
      ...itinerary,
      days: itinerary.days.map((d) => (d.dayNumber === dayNumber ? { ...d, ...patch } : d))
    });
  };

  /* Stop editing + reorder: positions are flattened across the day's three
     slots, so moving past a slot boundary naturally reassigns the slot. */
  const slotsOfDay = (d: ItineraryDay): string[][] => SLOT_KEYS.map(({ key }) => splitTasks(d[key]));
  const flatPositions = (d: ItineraryDay): Array<[number, number]> => {
    const out: Array<[number, number]> = [];
    SLOT_KEYS.forEach(({ key }, s) => splitTasks(d[key]).forEach((_, t) => out.push([s, t])));
    return out;
  };
  const commitSlots = (dayNumber: number, slots: string[][]) =>
    updateDay(dayNumber, {
      morningActivity: slots[0].join(' · '),
      afternoonActivity: slots[1].join(' · '),
      eveningActivity: slots[2].join(' · ')
    });

  const moveStop = (d: ItineraryDay, flatIdx: number, dir: -1 | 1) => {
    const slots = slotsOfDay(d);
    const flat = flatPositions(d);
    const a = flat[flatIdx];
    const b = flat[flatIdx + dir];
    if (!a || !b) return;
    const tmp = slots[a[0]][a[1]];
    slots[a[0]][a[1]] = slots[b[0]][b[1]];
    slots[b[0]][b[1]] = tmp;
    commitSlots(d.dayNumber, slots);
  };

  // Pointer-based drag: the whole card follows the finger. Only the handle
  // starts a drag, so taps, text fields and normal vertical scrolling still work.
  const activityDrag = useRef<{ day: ItineraryDay; from: number; y: number; card: HTMLElement; pointer: number } | null>(null);
  const startActivityDrag = (e: React.PointerEvent<HTMLButtonElement>, day: ItineraryDay, from: number) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const card = e.currentTarget.closest('[data-activity-index]') as HTMLElement | null;
    if (!card) return;
    e.preventDefault();
    e.stopPropagation();
    activityDrag.current = { day, from, y: e.clientY, card, pointer: e.pointerId };
    card.style.position = 'relative';
    card.style.zIndex = '50';
    card.style.transition = 'none';
    card.style.boxShadow = '0 14px 30px rgba(24,55,50,.18)';
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const moveActivityDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = activityDrag.current;
    if (!drag || drag.pointer !== e.pointerId) return;
    e.preventDefault();
    drag.card.style.transform = `translateY(${e.clientY - drag.y}px)`;
    const edge = 90;
    if (e.clientY < edge) window.scrollBy(0, -12);
    else if (e.clientY > window.innerHeight - edge) window.scrollBy(0, 12);
  };
  const finishActivityDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = activityDrag.current;
    if (!drag || drag.pointer !== e.pointerId) return;
    const dy = e.clientY - drag.y;
    const cards = Array.from(document.querySelectorAll(`[data-day-activity="${drag.day.dayNumber}"][data-activity-index]`) || []) as HTMLElement[];
    let target = drag.from;
    let closest = Infinity;
    for (const card of cards) {
      if (card === drag.card) continue;
      const rect = card.getBoundingClientRect();
      const dist = Math.abs(e.clientY - (rect.top + rect.height / 2));
      if (dist < closest) { closest = dist; target = Number(card.dataset.activityIndex); }
    }
    drag.card.style.transform = '';
    drag.card.style.position = '';
    drag.card.style.zIndex = '';
    drag.card.style.transition = '';
    drag.card.style.boxShadow = '';
    activityDrag.current = null;
    if (Math.abs(dy) < 12 || target === drag.from || !Number.isFinite(target)) return;
    const slots = slotsOfDay(drag.day);
    const flat = flatPositions(drag.day);
    const values = flat.map(([slot, index]) => slots[slot][index]);
    const [moved] = values.splice(drag.from, 1);
    values.splice(target, 0, moved);
    flat.forEach(([slot, index], i) => { slots[slot][index] = values[i]; });
    commitSlots(drag.day.dayNumber, slots);
  };
  const cancelActivityDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = activityDrag.current;
    if (!drag) return;
    drag.card.style.transform = '';
    drag.card.style.position = '';
    drag.card.style.zIndex = '';
    drag.card.style.boxShadow = '';
    activityDrag.current = null;
  };

  const renameStop = (d: ItineraryDay, flatIdx: number, newLabel: string) => {
    const slots = slotsOfDay(d);
    const pos = flatPositions(d)[flatIdx];
    if (!pos) return;
    const v = newLabel.trim();
    const oldLabel = slots[pos[0]][pos[1]];
    let detailsPatch: Record<string, string> | undefined;
    let photosPatch: Record<string, string[]> | undefined;
    let locPatch: Record<string, string> | undefined;
    if (!v) {
      slots[pos[0]].splice(pos[1], 1); // clearing the text removes the stop…
      if (d.stopDetails && oldLabel in d.stopDetails) {
        detailsPatch = { ...d.stopDetails };
        delete detailsPatch[oldLabel]; // …and its write-box notes go with it
      }
      if (d.stopPhotos && oldLabel in d.stopPhotos) {
        photosPatch = { ...d.stopPhotos };
        delete photosPatch[oldLabel]; // …and its photos too
      }
      if (d.locationOverrides && oldLabel in d.locationOverrides) {
        locPatch = { ...d.locationOverrides };
        delete locPatch[oldLabel]; // …and its pinpoint override
      }
    } else if (oldLabel === v) return;
    else {
      slots[pos[0]][pos[1]] = v;
      if (d.stopDetails && oldLabel in d.stopDetails) {
        detailsPatch = { ...d.stopDetails };
        detailsPatch[v] = detailsPatch[oldLabel];
        delete detailsPatch[oldLabel];
      }
      if (d.stopPhotos && oldLabel in d.stopPhotos) {
        photosPatch = { ...d.stopPhotos };
        photosPatch[v] = photosPatch[oldLabel];
        delete photosPatch[oldLabel];
      }
      if (d.locationOverrides && oldLabel in d.locationOverrides) {
        locPatch = { ...d.locationOverrides };
        locPatch[v] = locPatch[oldLabel];
        delete locPatch[oldLabel];
      }
    }
    // Keep explicit coordinates attached to the activity when it is renamed.
    const pins = { ...(d.locationPins || {}) };
    if (oldLabel in pins) {
      if (v) pins[v] = pins[oldLabel];
      delete pins[oldLabel];
    }
    updateDay(d.dayNumber, {
      locationPins: pins,
      morningActivity: slots[0].join(' · '),
      afternoonActivity: slots[1].join(' · '),
      eveningActivity: slots[2].join(' · '),
      ...(detailsPatch ? { stopDetails: detailsPatch } : {}),
      ...(photosPatch ? { stopPhotos: photosPatch } : {}),
      ...(locPatch ? { locationOverrides: locPatch } : {})
    });
  };

  /** Pinpoint override for one stop — address / street / postcode / coords. */
  const setStopLocation = (d: ItineraryDay, label: string, loc: string) =>
    updateDay(d.dayNumber, {
      locationOverrides: { ...(d.locationOverrides || {}), [label]: loc },
      // Editing the text invalidates an earlier explicit pin until a new place is chosen.
      locationPins: Object.fromEntries(Object.entries(d.locationPins || {}).filter(([key]) => key !== label))
    });

  /* ── Exact pin resolution: a typed address is looked up live (building
     level, not city centroid), candidates drop down to pick from, and the
     chosen one is stored under its place NAME (or address — coordinates
     only when the place has neither) so the box stays human-readable. ── */
  const [locSuggest, setLocSuggest] = useState<{
    label: string;
    q: string;
    candidates: GeocodeCandidate[];
    best: GeocodeCandidate | null;
    searching: boolean;
    open: boolean;
  }>({ label: '', q: '', candidates: [], best: null, searching: false, open: false });

  /** Non-null when the override already resolves to an exact point. */
  const locOverrideGeo = (d: ItineraryDay, label: string) => {
    if (d.locationPins?.[label]) return d.locationPins[label];
    const v = (d.locationOverrides?.[label] || '').trim();
    return v ? geoForPinnedTask(v, geoContext) : null;
  };

  /** Human label for a pinned place: its name, else its address, else —
      only when neither exists — the raw coordinates. */
  const pinLabelFor = (c: GeocodeCandidate): string => {
    const name = (c.name || '').trim();
    if (name) return name;
    const addr = (c.address || '').trim();
    if (addr) return addr;
    return `${c.lat.toFixed(6)}, ${c.lng.toFixed(6)}`;
  };

  const applyPin = (d: ItineraryDay, label: string, c: GeocodeCandidate) => {
    // Cache the exact point under every spelling involved (the full display,
    // the stop label and the stored label) so future lookups hit it instantly.
    const pin = pinLabelFor(c);
    storeGeocode(c.display, geoContext, c.lat, c.lng);
    storeGeocode(label, geoContext, c.lat, c.lng);
    storeGeocode(pin, geoContext, c.lat, c.lng);
    updateDay(d.dayNumber, { locationOverrides: { ...(d.locationOverrides || {}), [label]: pin }, locationPins: { ...(d.locationPins || {}), [label]: { lat: c.lat, lng: c.lng, name: pin, providerId: c.providerId, type: c.type } } });
    setLocSuggest((s) => ({ ...s, candidates: [], best: null, searching: false, open: false }));
  };

  const resolvePin = (d: ItineraryDay, label: string) => {
    const v = (d.locationOverrides?.[label] || '').trim();
    if (!v) return;
    // Coordinates: exact already — just store under the stop label.
    const g = geoForTask(v, geoContext);
    if (/^\s*-?\d/.test(v) && g) {
      storeGeocode(label, geoContext, g.lat, g.lng);
      return;
    }
    setLocSuggest((s) => ({ ...s, label, q: v, searching: true, candidates: [], best: null, open: false }));
    void (async () => {
      const res = await geocodeAddress(v, geoContext);
      setLocSuggest((s) => {
        if (s.label !== label || s.q !== v) return { ...s, searching: false, open: false };
        if (res && res !== 'miss' && res.best) {
          // Pin immediately at the best match — exact for addresses.
          applyPinQuiet(label, res.best);
          return { ...s, searching: false, best: res.best, candidates: res.candidates.slice(1), open: false };
        }
        // No building-level hit — fall back to the queued geocoder (city).
        requestGeocode(v, geoContext, isAddressQuery(v));
        return { ...s, searching: false, candidates: [], best: null, open: false };
      });
    })();
  };

  /** Store + pin without touching React state from inside the async callback. */
  const applyPinQuiet = (label: string, c: GeocodeCandidate) => {
    const pin = pinLabelFor(c);
    storeGeocode(c.display, geoContext, c.lat, c.lng);
    storeGeocode(label, geoContext, c.lat, c.lng);
    storeGeocode(pin, geoContext, c.lat, c.lng);
    const d = itinerary.days.find((x) => x.locationOverrides && label in x.locationOverrides);
    if (d) {
      updateDay(d.dayNumber, { locationOverrides: { ...(d.locationOverrides || {}), [label]: pin }, locationPins: { ...(d.locationPins || {}), [label]: { lat: c.lat, lng: c.lng, name: pin, providerId: c.providerId, type: c.type } } });
    }
  };

  /** Write-box content for one stop (its own little note under the heading). */
  const setStopDetail = (d: ItineraryDay, label: string, detail: string) =>
    updateDay(d.dayNumber, { stopDetails: { ...(d.stopDetails || {}), [label]: detail } });

  /** "+ day" pill on the tab bar — appends a blank day and extends the trip. */
  const addDay = () => {
    const n = itinerary.days.length + 1;
    const end = new Date(itinerary.endDate);
    if (!isNaN(end.getTime())) end.setDate(end.getDate() + 1);
    onUpdateItinerary?.({
      ...itinerary,
      endDate: isNaN(end.getTime()) ? itinerary.endDate : end.toISOString().slice(0, 10),
      days: [
        ...itinerary.days,
        { dayNumber: n, title: '', morningActivity: '', afternoonActivity: '', eveningActivity: '' }
      ]
    });
    setActiveDay(n);
  };

  // Drag handles reorder day contents without silently changing the trip date range.
  // Dates belong to calendar slots; the activities move to the new slot.
  const reorderDay = (from: number, to: number) => {
    if (from === to || !onUpdateItinerary) return;
    const days = [...itinerary.days];
    const fromIndex = days.findIndex(d => d.dayNumber === from);
    const toIndex = days.findIndex(d => d.dayNumber === to);
    if (fromIndex < 0 || toIndex < 0) return;
    const calendarDates = days.map((d, i) => d.date || dateForDay(d, i));
    const [moved] = days.splice(fromIndex, 1);
    days.splice(toIndex, 0, moved);
    onUpdateItinerary({ ...itinerary, days: days.map((d, i) => ({
      ...d, dayNumber: i + 1, date: calendarDates[i]
    })) });
    setActiveDay(0);
  };

  const dayHasContent = (d: ItineraryDay) => Boolean(
    d.morningActivity?.trim() || d.afternoonActivity?.trim() || d.eveningActivity?.trim() ||
    d.note?.trim() || d.photos?.length || Object.values(d.stopPhotos || {}).some(p => p.length)
  );
  const removeDay = (dayNumber: number, targetNumber?: number) => {
    if (itinerary.days.length <= 1) return;
    const removed = itinerary.days.find(d => d.dayNumber === dayNumber);
    if (!removed) return;
    const survivors = itinerary.days.filter(d => d.dayNumber !== dayNumber);
    if (targetNumber !== undefined) {
      const target = survivors.find(d => d.dayNumber === targetNumber);
      if (!target) return;
      // Merge textual activity slots without losing the target day's existing stops.
      const join = (a: string, b: string) => [a?.trim(), b?.trim()].filter(Boolean).join(' · ');
      const merged: ItineraryDay = {
        ...target,
        morningActivity: join(target.morningActivity, removed.morningActivity),
        afternoonActivity: join(target.afternoonActivity, removed.afternoonActivity),
        eveningActivity: join(target.eveningActivity, removed.eveningActivity),
        note: [target.note, removed.note].filter(Boolean).join('\n\n'),
        photos: [...(target.photos || []), ...(removed.photos || [])],
        stopDetails: { ...target.stopDetails, ...removed.stopDetails },
        stopPhotos: { ...target.stopPhotos, ...removed.stopPhotos },
        locationOverrides: { ...target.locationOverrides, ...removed.locationOverrides },
        locationPins: { ...target.locationPins, ...removed.locationPins },
        activityTimes: { ...target.activityTimes, ...removed.activityTimes },
        legModes: { ...target.legModes, ...removed.legModes }
      };
      const idx = survivors.findIndex(d => d.dayNumber === targetNumber);
      survivors[idx] = merged;
    }
    // Preserve original calendar dates for all remaining days. Removing a middle
    // itinerary day must not silently shift flights or hotel reservations.
    onUpdateItinerary?.({ ...itinerary, days: survivors.map((d, i) => {
      const originalIndex = itinerary.days.findIndex(original => original.dayNumber === d.dayNumber);
      const originalDate = new Date(`${itinerary.startDate}T12:00:00`);
      originalDate.setDate(originalDate.getDate() + Math.max(0, originalIndex));
      const date = d.date || `${originalDate.getFullYear()}-${String(originalDate.getMonth()+1).padStart(2,'0')}-${String(originalDate.getDate()).padStart(2,'0')}`;
      return { ...d, dayNumber: i + 1, date };
    }) });
    setActiveDay(0);
    setPendingDeleteDay(null);
    setMoveTarget(null);
  };
  const dateForDay = (d: ItineraryDay, i: number) => {
    if (d.date) return d.date;
    const date = new Date(`${itinerary.startDate}T12:00:00`);
    date.setDate(date.getDate() + i);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };



  const pickCover = async (files: FileList | null) => {
    if (!files || !files[0]) return;
    try {
      const url = await fileToDataUrl(files[0]);
      setCoverDraft(url);
      setCoverZoom(1); setCoverX(50); setCoverY(50); setCoverOpen(true);
    } catch {
      /* ignore */
    }
  };

  const focusDay = (n: number) => {
    setActiveDay(n);
    requestAnimationFrame(() => {
      dayRefs.current[n]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const pillCls = (active: boolean) =>
    `shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
      active
        ? 'bg-[#355E64] text-white border-[#355E64] shadow-sm'
        : 'bg-[#FDFCF8] dark:bg-slate-900 text-[#355E64] dark:text-slate-300 border-[#DEDCD2] dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-500'
    }`;

  return (
    <div className="wl-reference-itinerary space-y-4 min-w-0 w-full max-w-none">
      <div className="wl-reference-itinerary-heading flex items-center justify-between gap-3 px-1 py-2">
        <h2 className="font-display font-bold text-lg text-slate-950 dark:text-white">Your itinerary</h2>
        <button type="button" onClick={() => setManageDaysOpen(true)} className="inline-flex items-center gap-2 rounded-full border border-[#DEDCD2] dark:border-blue-700 bg-[#FDFCF8] dark:bg-blue-950 px-3 py-2 text-xs font-bold text-[#355E64] dark:text-blue-200 hover:bg-[#E3EBE5]">
          <CalendarDays className="w-4 h-4" /> Manage days
        </button>
      </div>

      {/* Horizontal date tab bar — Overview + one pill per day (owns the map too) */}
      <div className="wl-reference-daytabs flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 scrollbar-thin">
        <button type="button" onClick={() => setActiveDay(0)} className={pillCls(activeDay === 0)}>
          <RouteIcon className="w-3.5 h-3.5" />
          <span>{getTranslation('overview')}</span>
        </button>
        {itinerary.days.map((d, i) => (
          <button
            key={d.dayNumber}
            type="button"
            onClick={() => focusDay(d.dayNumber)}
            className={pillCls(activeDay === d.dayNumber)}
          >
            <span>{tv('dayN', { n: d.dayNumber })}</span>
            <span className={activeDay === d.dayNumber ? 'opacity-70' : 'text-stone-400'}>
              {dayDate(i)}
            </span>
          </button>
        ))}
        <button
          type="button"
          onClick={addDay}
          title={getTranslation('addAnotherDay')}
          className="shrink-0 inline-flex items-center gap-1 px-3 py-2 rounded-2xl text-xs font-bold border border-dashed border-stone-300 dark:border-stone-600 text-stone-400 hover:text-violet-500 hover:border-violet-400 transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>

      {manageDaysOpen && (
        <div className="wl-reference-sheet-backdrop fixed inset-0 z-[2500] flex items-end sm:items-center justify-center bg-slate-950/45 p-0 sm:p-4" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) setManageDaysOpen(false); }}>
          <div role="dialog" aria-modal="true" aria-label="Manage itinerary days" className="wl-reference-sheet w-full sm:max-w-lg max-h-[88dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#F5F3EE] p-5 sm:p-6 shadow-2xl text-[#25383A] border border-[#DEDCD2]">
            <div className="flex items-start justify-between gap-3 mb-5">
              <div><h2 className="text-xl font-semibold">Manage itinerary days</h2><p className="text-sm text-[#667773] mt-1">Drag to reorder, or add and remove days.</p></div>
              <button type="button" aria-label="Close" onClick={() => setManageDaysOpen(false)} className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800"><X className="w-5 h-5" /></button>
            </div>
            <div className="wl-reference-dayrows space-y-2">
              {itinerary.days.map((d,i) => (
                <div key={d.dayNumber} data-day-drop={d.dayNumber} className={`flex items-center gap-3 rounded-2xl border border-[#DEDCD2] dark:border-slate-700 bg-[#FDFCF8] dark:bg-slate-800 p-3 ${dropTargetDay === d.dayNumber ? "wl-drop-target" : ""}`}>
                  <button type="button" data-drag-handle aria-label={`Drag Day ${d.dayNumber} to reorder`} title="Hold and drag to reorder" className="shrink-0 p-2 -m-1 cursor-grab active:cursor-grabbing touch-none text-[#355E64]" onPointerDown={e => {
                    if (e.pointerType === 'mouse' && e.button !== 0) return;
                    e.preventDefault();
                    draggedDay.current = d.dayNumber;
                    const pointerId = e.pointerId;
                    const handle = e.currentTarget;
                    handle.setPointerCapture(pointerId);
                    const locate = (x: number, y: number) => {
                      const el = document.elementFromPoint(x, y)?.closest('[data-day-drop]');
                      const n = Number(el?.getAttribute('data-day-drop'));
                      setDropTargetDay(n || null);
                      const dialog = handle.closest('[role="dialog"]');
                      if (dialog && y < dialog.getBoundingClientRect().top + 65) dialog.scrollTop -= 16;
                      else if (dialog && y > dialog.getBoundingClientRect().bottom - 65) dialog.scrollTop += 16;
                      return n;
                    };
                    const move = (event: PointerEvent) => { if(event.pointerId === pointerId) { event.preventDefault(); locate(event.clientX, event.clientY); } };
                    const finish = (event: PointerEvent) => {
                      if (event.pointerId !== pointerId) return;
                      const target = locate(event.clientX, event.clientY);
                      const source = draggedDay.current;
                      draggedDay.current = null;
                      setDropTargetDay(null);
                      if (source !== null && target && source !== target && event.type === 'pointerup') reorderDay(source, target);
                      window.removeEventListener('pointermove', move);
                      window.removeEventListener('pointerup', finish);
                      window.removeEventListener('pointercancel', finish);
                      if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
                    };
                    window.addEventListener('pointermove', move, {passive:false});
                    window.addEventListener('pointerup', finish);
                    window.addEventListener('pointercancel', finish);
                  }}><GripVertical className="w-5 h-5" /></button>
                  <span className="w-9 h-9 rounded-xl bg-[#E3EBE5] flex items-center justify-center text-[#355E64]"><CalendarDays className="w-4 h-4" /></span>
                  <div className="flex-1 min-w-0"><div className="font-bold text-sm">Day {d.dayNumber}</div><div className="text-xs text-slate-500 dark:text-slate-400">{dateForDay(d,i)}{dayHasContent(d) ? ' · Has saved content' : ''}</div></div>
                  <button type="button" disabled={itinerary.days.length<=1} aria-label={`Remove Day ${d.dayNumber}`} title={`Remove Day ${d.dayNumber}`} onClick={() => { if(dayHasContent(d)){setPendingDeleteDay(d.dayNumber);setMoveTarget(null);}else removeDay(d.dayNumber); }} className="p-2 rounded-xl text-red-600 hover:bg-red-50 dark:hover:bg-red-950 disabled:opacity-30"><Trash2 className="w-5 h-5" /></button>
                </div>
              ))}
            </div>
            <button type="button" onClick={addDay} className="wl-reference-add-day w-full mt-5 flex items-center justify-center gap-2 rounded-2xl bg-[#355E64] hover:bg-[#294B50] text-white py-3 font-bold shadow-sm"><Plus className="w-5 h-5" /> Add day</button>
          </div>
        </div>
      )}
      {pendingDeleteDay !== null && (
        <div className="fixed inset-0 z-[2600] flex items-center justify-center bg-slate-950/60 p-4">
          <div role="alertdialog" aria-modal="true" aria-label="Remove itinerary day" className="wl-reference-delete-dialog w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-2xl space-y-4 text-slate-950 dark:text-white">
            <div className="mx-auto w-14 h-14 rounded-full bg-red-100 text-red-600 flex items-center justify-center"><Trash2 className="w-7 h-7" /></div>
            <div className="text-center"><h2 className="text-xl font-extrabold">Remove Day {pendingDeleteDay}?</h2><p className="mt-2 text-sm text-slate-600 dark:text-slate-300">This day contains saved activities, notes or photos. Choose what happens to them.</p></div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">Move activities to another day</label>
            <select value={moveTarget ?? ''} onChange={e => setMoveTarget(e.target.value ? Number(e.target.value) : null)} className="w-full p-3 rounded-xl border border-blue-200 dark:border-slate-600 bg-blue-50 dark:bg-slate-800 text-sm">
              <option value="">Choose destination day</option>
              {itinerary.days.filter(d => d.dayNumber !== pendingDeleteDay).map(d => <option key={d.dayNumber} value={d.dayNumber}>Day {d.dayNumber}</option>)}
            </select>
            <button type="button" disabled={moveTarget===null} onClick={() => removeDay(pendingDeleteDay, moveTarget!)} className="w-full py-3 rounded-xl bg-blue-600 text-white font-bold disabled:opacity-40">Move activities & remove day</button>
            <button type="button" onClick={() => { if(window.confirm(`Permanently delete Day ${pendingDeleteDay} and all its saved content?`)) removeDay(pendingDeleteDay); }} className="w-full py-3 rounded-xl bg-red-50 dark:bg-red-950 text-red-700 dark:text-red-300 font-bold">Delete day & activities</button>
            <button type="button" onClick={() => {setPendingDeleteDay(null);setMoveTarget(null);}} className="w-full py-3 rounded-xl bg-slate-100 dark:bg-slate-800 font-semibold">Cancel</button>
          </div>
        </div>
      )}

      {/* The route map is always here — it follows the selected day and every
          stop the traveller types appears on it immediately. */}
      <TripRouteMap
        itinerary={itinerary}
        onUpdateItinerary={onUpdateItinerary}
        activeDay={activeDay}
        onActiveDayChange={setActiveDay}
        hideDayTabs
      />

      {activeDay === 0 ? (
        /* ── Overview: checklist first, then the notebook for penning notes ── */
        <div className="space-y-5">
          <div className="flex justify-end">
            <button type="button" onClick={() => setCoverOpen(v => !v)} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border border-[#DEDCD2] bg-[#FDFCF8] text-[#355E64] hover:bg-[#E3EBE5]">
              <ImageIcon className="w-4 h-4" />{getTranslation('coverBtn')}
            </button>
          </div>


          {coverOpen && <section className="rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm">
            <h3 className="font-bold text-sm text-stone-900 dark:text-white">Trip cover photo</h3>
            {cover && !coverDraft && <div className="relative rounded-xl overflow-hidden aspect-video"><img src={cover} alt="Saved trip cover" className="w-full h-full object-cover" /></div>}
            {coverDraft && <>
              <div ref={cropAreaRef} className="aspect-video relative overflow-hidden rounded-xl bg-stone-200 dark:bg-stone-800 cursor-grab active:cursor-grabbing select-none"
                style={{touchAction:'none'}} aria-label="Cover crop preview: drag to reposition, pinch to zoom"
                onPointerDown={pointerDownCrop} onPointerMove={pointerMoveCrop} onPointerUp={pointerUpCrop} onPointerCancel={pointerUpCrop}
                onWheel={e=>{e.preventDefault();setCoverZoom(z=>Math.max(1,Math.min(4,z+(e.deltaY<0?0.1:-0.1))))}}>
                <img src={coverDraft} alt="Crop preview" draggable={false} className="absolute w-full h-full object-cover pointer-events-none"
                  style={{transform:`scale(${coverZoom})`,objectPosition:`${coverX}% ${coverY}%`,transformOrigin:`${coverX}% ${coverY}%`}} />
                <div className="absolute inset-0 border-2 border-white/80 pointer-events-none rounded-xl" />
              </div>
              <p className="text-xs text-stone-600 dark:text-stone-300">Drag to reposition · Pinch with two fingers to zoom · Mouse wheel on desktop</p>
              <div className="flex gap-2"><button type="button" className="rounded-xl px-4 py-2 bg-blue-600 text-white text-xs font-bold" onClick={()=>void saveCroppedCover()}>Save cover</button><button type="button" className="rounded-xl px-4 py-2 border text-xs" onClick={()=>setCoverDraft(null)}>Cancel</button></div>
            </>}
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={()=>coverFileRef.current?.click()} className="rounded-xl px-4 py-2 bg-blue-600 text-white text-xs font-semibold">{cover ? 'Replace photo' : 'Upload photo'}</button>
              {cover && <button type="button" onClick={()=>{setTripCover(itinerary.id,null);setCoverVer(v=>v+1);setCoverDraft(null);}} className="rounded-xl px-4 py-2 border border-red-200 text-red-600 text-xs font-semibold">Remove photo</button>}
            </div>
            <input ref={coverFileRef} type="file" accept="image/*" className="hidden" onChange={e=>{void pickCover(e.target.files);e.target.value='';}} />
          </section>}

          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-[#25383A] dark:text-white">Trip essentials</h3>
              <span className="text-xs sm:text-sm font-medium text-[#355E64] dark:text-[#A6C9BE] whitespace-nowrap">{itinerary.days.length} days · {totalStops} places</span>

            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
          {/* Checklist — add your own, tap to strike through when done */}
          <div className="rounded-2xl border border-blue-100 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4 shadow-sm h-full">
            <div className="text-xs font-bold text-stone-900 dark:text-stone-100">
              {getTranslation('checklistNotes')}
            </div>
            {checklist.map((item, idx) => {
              const key = checkKeyFor(itinerary.id, item, idx);
              const done = !!checked[key];
              return (
                <div key={key} className="flex items-center gap-2.5 group">
                  <button
                    type="button"
                    onClick={() => {
                      toggleChecked(key);
                      setChecklistVer((v) => v + 1);
                    }}
                    className={`w-4.5 h-4.5 w-[18px] h-[18px] rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                      done
                        ? 'bg-emerald-500 border-emerald-500 text-white'
                        : 'border-stone-300 dark:border-stone-600 hover:border-emerald-400'
                    }`}
                    aria-pressed={done}
                  >
                    {done && <Check className="w-3 h-3" />}
                  </button>
                  <span
                    onClick={() => {
                      toggleChecked(key);
                      setChecklistVer((v) => v + 1);
                    }}
                    className={`flex-1 text-xs cursor-pointer select-none ${
                      done
                        ? 'line-through text-stone-400 dark:text-stone-500'
                        : 'text-stone-700 dark:text-stone-200'
                    }`}
                  >
                    {item}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      saveChecklistItems(itinerary.id, checklist.filter((_, i) => i !== idx));
                      setChecklistVer((v) => v + 1);
                    }}
                    className="opacity-0 group-hover:opacity-100 text-stone-400 hover:text-red-500 transition-opacity cursor-pointer"
                    aria-label="Remove"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
            <div className="flex gap-2 pt-1">
              <input
                type="text"
                value={itemDraft}
                onChange={(e) => setItemDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && itemDraft.trim()) {
                    saveChecklistItems(itinerary.id, [...checklist, itemDraft.trim()]);
                    setItemDraft('');
                    setChecklistVer((v) => v + 1);
                  }
                }}
                placeholder={getTranslation('jdItemPh')}
                className="flex-1 min-w-0 px-3.5 py-2 text-xs border border-stone-200 dark:border-stone-700 rounded-xl bg-stone-50 dark:bg-stone-800 text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-violet-400"
              />
              <button
                type="button"
                onClick={() => {
                  if (!itemDraft.trim()) return;
                  saveChecklistItems(itinerary.id, [...checklist, itemDraft.trim()]);
                  setItemDraft('');
                  setChecklistVer((v) => v + 1);
                }}
                className="w-9 h-9 rounded-xl bg-stone-950 dark:bg-violet-400 text-violet-300 dark:text-stone-950 flex items-center justify-center hover:scale-105 transition-all cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Trip notebook — no edit button: tap the box and write */}
          <div className="rounded-2xl border border-blue-100 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-3 shadow-sm h-full">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-900 dark:text-slate-100">
              <NotebookPen className="w-4 h-4 text-violet-600 dark:text-violet-300" />
              <span>{getTranslation('myNotes')}</span>
            </div>
            <textarea
              value={noteDraft ?? itinerary.notes ?? ''}
              onChange={(e) => setNoteDraft(e.target.value)}
              onBlur={() => {
                if (noteDraft !== null && noteDraft !== itinerary.notes) {
                  onUpdateItinerary?.({ ...itinerary, notes: noteDraft });
                }
                setNoteDraft(null);
              }}
              placeholder={getTranslation('jdNotePh')}
              rows={Math.max(2, (noteDraft ?? itinerary.notes ?? '').split('\n').length)}
              className="w-full bg-transparent text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 leading-relaxed resize-none focus:outline-none"
            />
          </div>

            </div>
          </section>

          <h3 className="text-base font-bold text-[#25383A] dark:text-white">Journey at a glance</h3>
          {/* B4 Contemporary Journey: one editorial list, no calendar badges. */}
          <div className="overflow-hidden rounded-2xl border border-[#C6D0C9] bg-white dark:bg-slate-900 divide-y divide-[#D8DED8] dark:divide-slate-700">
            {itinerary.days.map((d, i) => {
              const dayStops = stopsOf(d, geoContext);
              const overviewDayColor = dayRouteColor(d.dayNumber);
              const rawDate = d.date || dateForDay(d, i);
              const dateObj = new Date(`${rawDate}T12:00:00`);
              const dateLabel = Number.isNaN(dateObj.getTime()) ? dayDate(i) : dateObj.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase();
              return (
                <div key={d.dayNumber} data-overview-day={d.dayNumber}
                  className={`w-full flex items-center gap-3 px-3 sm:px-5 py-4 text-left hover:bg-[#F0F3EF] dark:hover:bg-slate-800 transition-colors min-w-0 group ${dropTargetDay === d.dayNumber ? 'bg-[#E3EBE5] ring-2 ring-inset ring-[#355E64]' : ''}`}>
                  <button type="button" aria-label={`Drag Day ${d.dayNumber} to reorder`} title="Drag to reorder days" data-drag-handle
                    className="shrink-0 cursor-grab active:cursor-grabbing touch-none p-2 text-[#355E64]"
                    onPointerDown={e => {
                      if (e.pointerType === 'mouse' && e.button !== 0) return;
                      e.preventDefault(); e.stopPropagation();
                      const handle = e.currentTarget;
                      const id = e.pointerId;
                      draggedDay.current = d.dayNumber;
                      handle.setPointerCapture(id);
                      const targetAt = (x: number, y: number) => {
                        const node = document.elementFromPoint(x, y)?.closest('[data-overview-day]');
                        const target = Number(node?.getAttribute('data-overview-day')) || null;
                        setDropTargetDay(target);
                        const scrollMargin = 70;
                        if (y < scrollMargin) window.scrollBy(0, -18);
                        else if (y > window.innerHeight - scrollMargin) window.scrollBy(0, 18);
                        return target;
                      };
                      const move = (event: PointerEvent) => {
                        if (event.pointerId !== id) return;
                        event.preventDefault(); targetAt(event.clientX, event.clientY);
                      };
                      const finish = (event: PointerEvent) => {
                        if (event.pointerId !== id) return;
                        const target = targetAt(event.clientX, event.clientY);
                        const source = draggedDay.current;
                        draggedDay.current = null; setDropTargetDay(null);
                        window.removeEventListener('pointermove', move);
                        window.removeEventListener('pointerup', finish);
                        window.removeEventListener('pointercancel', finish);
                        if (handle.hasPointerCapture(id)) handle.releasePointerCapture(id);
                        if (event.type === 'pointerup' && source !== null && target && source !== target) reorderDay(source, target);
                      };
                      window.addEventListener('pointermove', move, { passive: false });
                      window.addEventListener('pointerup', finish);
                      window.addEventListener('pointercancel', finish);
                    }}><GripVertical className="w-5 h-5" /></button>
                  <span aria-hidden="true" className="w-1 self-stretch min-h-[48px] shrink-0 rounded-full" style={{ backgroundColor: overviewDayColor }} />
                  <button type="button" onClick={() => focusDay(d.dayNumber)} className="min-w-0 flex-1 space-y-1.5 text-left">
                    <span className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold tracking-wide text-[#355E64] dark:text-[#A6C9BE]">DAY {String(d.dayNumber).padStart(2, '0')}</span>
                      <span className="text-[#B7B9AF]">/</span>
                      <span className="text-[#A07854]">{dateLabel}</span>
                    </span>
                    <span className={`block text-sm leading-relaxed break-words ${dayStops.length ? 'text-[#25383A] dark:text-stone-100' : 'text-[#9BA09A] italic'}`}>
                      {dayStops.length ? dayStops.map(stop => stop.label).join(' → ') : 'Add your first destination'}
                    </span>
                  </button>
                  <button type="button" aria-label={`Open Day ${d.dayNumber}`} onClick={() => focusDay(d.dayNumber)} className="shrink-0 p-2 text-[#82958C] group-hover:text-[#355E64]">↗</button>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* 2A.2: clean day header and independent activity cards. */
        <div className="w-full min-w-0">
          <div className="space-y-4">
              {itinerary.days.filter((d) => d.dayNumber === activeDay).map((d, dayIdx) => {
                const dayColor = dayRouteColor(d.dayNumber);
                const stops = stopsOf(d, geoContext);
                const legs = legsOf(d, geoContext, geoVer);
                const editing = editingDay === d.dayNumber;
                return (
                  <div key={d.dayNumber} ref={(el) => { dayRefs.current[d.dayNumber] = el; }} className="w-full min-w-0 scroll-mt-24">
                    <div
                      onDoubleClick={(e) => {
                        const t = e.target as HTMLElement;
                        if (t.closest('textarea, input, button, a, img')) return;
                        beginEditDay(d);
                      }}
                      className="rounded-[22px] bg-[#FDFCF8] dark:bg-slate-900 border border-[#E4E4DD] dark:border-slate-700 px-3 py-4 sm:px-5 space-y-4 min-w-0"
                    >
                      {/* Heading — and DIRECTLY below it one heading + write box
                          per activity. Display: heading + notes box + picture +
                          stop bullets (each with its own box). Edit (double-tap):
                          a heading input, then per activity a name field with its
                          own box below — never one shared box for all headings. */}
                      {editing && editDraft && editDraft.dayNumber === d.dayNumber ? (
                        <>
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={editDraft.title}
                              onChange={(e) => setEditDraft({ ...editDraft, title: e.target.value })}
                              placeholder={getTranslation('jdTitlePh')}
                              autoFocus
                              className="flex-1 min-w-0 py-1.5 bg-transparent border-b-2 border-violet-200 dark:border-violet-800 font-display text-base font-bold text-stone-950 dark:text-stone-50 placeholder:text-stone-400 focus:outline-none focus:border-violet-400 transition-colors"
                            />
                            <button
                              type="button"
                              onClick={commitEditDraft}
                              className="w-8 h-8 shrink-0 rounded-full bg-stone-950 dark:bg-violet-400 text-violet-300 dark:text-stone-950 flex items-center justify-center hover:scale-105 transition-all cursor-pointer"
                              title={getTranslation('saveAllChanges')}
                            >
                              <Check className="w-4 h-4" />
                            </button>
                          </div>
                          <div className="space-y-2">
                            {editDraft.items.map((it, itemIdx) => (
                              <div
                                key={itemIdx}
                                className="rounded-xl bg-stone-50/80 dark:bg-slate-800/40 px-3 py-2 border border-stone-200/70 dark:border-slate-700/50"
                              >
                                {/* one box per activity: the name is the box's
                                    header row, its note sits right under it */}
                                <div className="flex items-center gap-2">
                                  <span
                                    className="w-5 h-5 rounded-full text-white text-[10px] font-bold flex items-center justify-center shrink-0"
                                    style={{ backgroundColor: dayColor }}
                                  >
                                    {itemIdx + 1}
                                  </span>
                                  <div className="relative flex-1 min-w-0">
                                    <input
                                      type="text"
                                      value={it.name}
                                      onChange={(e) => {
                                        setEditDraft({
                                          ...editDraft,
                                          items: editDraft.items.map((x, j) =>
                                            j === itemIdx ? { ...x, name: e.target.value } : x
                                          )
                                        });
                                        handleNameSuggest(editDraft.dayNumber, itemIdx, e.target.value);
                                      }}
                                      onBlur={() => {
                                        // close shortly after blur so a tap on a row still lands
                                        window.setTimeout(() => setNameSuggest((st) => ({ ...st, open: false })), 180);
                                      }}
                                      onFocus={() => {
                                        if (nameSuggest.items.length > 0) setNameSuggest((st) => ({ ...st, open: true }));
                                      }}
                                      placeholder={getTranslation('jdNamePh')}
                                      className="w-full py-1 bg-transparent border-b border-transparent focus:border-violet-400 text-xs font-semibold text-stone-900 dark:text-stone-50 placeholder:text-stone-400 focus:outline-none transition-colors"
                                    />
                                    {/* live place suggestions — fixed-height box, scroll for more */}
                                    {nameSuggest.key === nameSuggestKey(editDraft.dayNumber, itemIdx) &&
                                      nameSuggest.open &&
                                      (nameSuggest.searching || nameSuggest.items.length > 0) && (
                                        <div className="absolute left-0 right-0 top-full mt-1 z-[9999] rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
                                          <div className="max-h-44 overflow-y-auto overscroll-contain">
                                            {nameSuggest.searching && nameSuggest.items.length === 0 && (
                                              <div className="px-3 py-2.5 text-[10px] text-stone-400 flex items-center gap-2">
                                                <span className="w-3 h-3 rounded-full border-2 border-violet-400 border-t-transparent animate-spin" />
                                                Searching worldwide places…
                                              </div>
                                            )}
                                            {nameSuggest.items.map((c, ci) => (
                                              <button
                                                key={ci}
                                                type="button"
                                                onMouseDown={(e) => {
                                                  e.preventDefault();
                                                  applyNameSuggestion(editDraft.dayNumber, itemIdx, c);
                                                }}
                                                className="w-full flex items-start gap-2 px-3 py-2 text-left hover:bg-violet-50 dark:hover:bg-violet-950/40 transition-colors cursor-pointer border-b border-stone-100 dark:border-stone-800 last:border-0"
                                              >
                                                <MapPin className="w-3 h-3 text-violet-500 shrink-0 mt-0.5" />
                                                <span className="flex-1 min-w-0 text-[10px] text-stone-700 dark:text-stone-200 leading-snug">
                                                  {(c.name || c.address || '').trim() && (
                                                    <span className="font-bold block truncate">
                                                      {(c.name || c.address || '').trim()}
                                                    </span>
                                                  )}
                                                  <span className="block text-stone-400 truncate">{c.display}</span>
                                                </span>
                                              </button>
                                            ))}
                                          </div>
                                        </div>
                                      )}
                                  </div>
                                  {/* Slot picker — keeps Morning / Afternoon / Evening
                                      headings meaningful after the edit */}
                                  <select
                                    value={it.slot}
                                    onChange={(e) =>
                                      setEditDraft({
                                        ...editDraft,
                                        items: editDraft.items.map((x, j) =>
                                          j === itemIdx
                                            ? { ...x, slot: e.target.value as typeof it.slot }
                                            : x
                                        )
                                      })
                                    }
                                    className="shrink-0 text-[10px] font-bold uppercase tracking-wide bg-stone-100 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-stone-500 dark:text-stone-400 rounded-lg px-1.5 py-1 cursor-pointer focus:outline-none"
                                    aria-label="Time of day"
                                  >
                                    {SLOT_KEYS.map(({ key, labelKey }) => (
                                      <option key={key} value={key}>
                                        {getTranslation(labelKey)}
                                      </option>
                                    ))}
                                  </select>
                                  {editDraft.items.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setEditDraft({
                                          ...editDraft,
                                          items: editDraft.items.filter((_, j) => j !== itemIdx)
                                        })
                                      }
                                      className="p-1 text-stone-400 hover:text-red-500 shrink-0 cursor-pointer"
                                      title="Remove activity"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                                <textarea
                                  rows={2}
                                  value={it.detail}
                                  onChange={(e) =>
                                    setEditDraft({
                                      ...editDraft,
                                      items: editDraft.items.map((x, j) =>
                                        j === itemIdx ? { ...x, detail: e.target.value } : x
                                      )
                                    })
                                  }
                                  placeholder={getTranslation('jdStopNotePh')}
                                  className="w-full mt-1 pt-1.5 bg-transparent border-t border-dashed border-stone-200 dark:border-slate-700 text-xs text-stone-900 dark:text-stone-50 placeholder:text-stone-400 leading-relaxed focus:outline-none resize-none"
                                />
                              </div>
                            ))}
                            <button
                              type="button"
                              onClick={() =>
                                setEditDraft({
                                  ...editDraft,
                                  items: [
                                    ...editDraft.items,
                                    {
                                      name: '',
                                      detail: '',
                                      // a new activity joins the same slot as the one above it
                                      slot:
                                        editDraft.items[editDraft.items.length - 1]?.slot ??
                                        'morningActivity'
                                    }
                                  ]
                                })
                              }
                              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-bold text-stone-500 dark:text-stone-400 bg-white dark:bg-slate-900 border border-dashed border-stone-300 dark:border-stone-600 rounded-xl hover:text-violet-600 dark:hover:text-violet-400 hover:border-violet-300 dark:hover:border-violet-700 transition-colors cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>{getTranslation('jdAddActivity')}</span>
                            </button>
                          </div>
                        </>
                      ) : (
                        /* 2A.2: no pink banner, top colour column, badge, or outer dotted spine. */
                        <div className="flex items-center justify-between gap-3 pb-1">
                          <div className="min-w-0">
                            <h3 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#25383A] dark:text-stone-50">{d.title || tv('dayN', { n: d.dayNumber })}</h3>
                            <p className="text-xs text-[#747D77] mt-1">{dayDate(dayIdx)} · {tv('jdStops', { n: stops.length })}</p>
                          </div>
                          <button type="button" onClick={() => setRescueDay(d)} disabled={stops.length < 2}
                            className="shrink-0 rounded-full px-3 py-1.5 text-xs text-[#355E64] border border-[#CED8D1] hover:bg-[#EDF3EF] disabled:opacity-40" title="Optimize this day">
                            <Sparkles className="inline w-3.5 h-3.5 mr-1" />Rescue
                          </button>
                        </div>
                      )}

                      {stops.length === 0 && !editing && (
                        <div className="p-4 text-center text-xs text-stone-500 dark:text-stone-400 bg-stone-50 dark:bg-slate-800/50 border border-dashed border-stone-300 dark:border-stone-700 rounded-xl">
                          {getTranslation('jdEmptyDay')}
                        </div>
                      )}

                      {!editing && stops.length === 0 && SLOT_KEYS.map(({ key, labelKey }) => {
                        const SectionIcon = SLOT_HEADER_ICONS[key] || Sun;
                        return <div key={key} className="flex items-center gap-2 py-2 min-h-12" data-drop-slot={key}>
                          <SectionIcon className="w-4 h-4 shrink-0" style={{ color: dayColor }} />
                          <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#A07854]">{getTranslation(labelKey)}</span>
                          <span className="flex-1 h-px bg-[#D8DED8]" />
                        </div>;
                      })}
                      {!editing &&
                        stops.map((stop, idx) => {
                          const cat = categorize(stop.label);
                          const meta = CAT_META[cat];
                          const leg = idx > 0 ? legs[idx - 1] : null;
                          const LegIcon = leg ? modeIcon(leg.mode) : null;
                          const legPickerKey = leg ? `${d.dayNumber}|${leg.from}→${leg.to}` : '';
                          /* A new slot section starts at the first stop of
                             Morning / Afternoon / Evening. */
                          const SlotIcon = SLOT_HEADER_ICONS[stop.slotKey] || Sun;
                          const slotHeader =
                            idx === 0 || stops[idx - 1].slotKey !== stop.slotKey;
                          const legStoreKey = leg ? `${leg.from}→${leg.to}` : '';
                          const stopCardKey = `${itinerary.id}:${d.dayNumber}:${stop.label}`;
                          const stopExpanded = isStopExpanded(stopCardKey);
                          const stopImage = activityImageUrl(stop.label, itinerary.destination);
                          return (
                            <React.Fragment key={`${idx}_${stop.label}`}>
                              {slotHeader && SLOT_KEYS.filter(({ key }) =>
                                !stops.some((s) => s.slotKey === key) &&
                                SLOT_KEYS.findIndex((slot) => slot.key === key) < SLOT_KEYS.findIndex((slot) => slot.key === stop.slotKey) &&
                                (idx === 0 || SLOT_KEYS.findIndex((slot) => slot.key === key) > SLOT_KEYS.findIndex((slot) => slot.key === stops[idx - 1].slotKey))
                              ).map(({ key, labelKey }) => {
                                const SectionIcon = SLOT_HEADER_ICONS[key] || Sun;
                                return <div key={key} className="flex items-center gap-2 py-2 min-h-12" data-drop-slot={key}>
                                  <SectionIcon className="w-4 h-4 shrink-0" style={{ color: dayColor }} />
                                  <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#A07854]">{getTranslation(labelKey)}</span>
                                  <span className="flex-1 h-px bg-[#D8DED8]" />
                                </div>;
                              })}
                              {slotHeader && (
                                <div className="flex items-center gap-2 pt-1" data-drop-slot={stop.slotKey}>
                                  <SlotIcon className="w-3.5 h-3.5 shrink-0" style={{ color: dayColor }} />
                                  <span className="text-[10px] font-black uppercase tracking-[0.15em] text-stone-400 dark:text-stone-500">
                                    {getTranslation(stop.slotLabelKey)}
                                  </span>
                                  <span className="flex-1 h-px bg-gradient-to-r from-stone-200 dark:from-stone-700 to-transparent" />
                                </div>
                              )}
                              {idx > 0 && (
                                <div className="py-1 space-y-1">
                                  <div className="flex w-full items-center justify-center text-center">
                                    {leg && LegIcon && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setOpenLegPicker((cur) => (cur === legPickerKey ? null : legPickerKey))
                                        }
                                        className="inline-flex mx-auto items-center justify-center gap-2 text-center text-xs font-semibold text-stone-500 dark:text-stone-400 bg-stone-100/80 dark:bg-stone-800/60 hover:bg-violet-100 dark:hover:bg-violet-900/40 hover:text-violet-700 dark:hover:text-violet-300 px-2 py-0.5 rounded-full transition-colors cursor-pointer"
                                        title={getTranslation('travelModeTitle')}
                                      >
                                        <LegIcon className="w-3 h-3" />
                                        <span className="font-bold text-violet-600 dark:text-violet-300">
                                          {legOperatorFor(leg.mode, itinerary.country, leg.from, leg.to) ??
                                            getTranslation(LEG_MODE_CHOICES.find((c) => c.mode === leg.mode)?.labelKey || '')}
                                        </span>
                                        <span className="font-mono tabular-nums">
                                          {tv('jdLeg', { km: leg.km.toFixed(1), min: leg.minutes })}
                                        </span>
                                      </button>
                                    )}
                                  </div>
                                  {/* Inline transport picker — tap the leg chip, pick a mode,
                                      compare the minutes, choose what suits best */}
                                  {leg && openLegPicker === legPickerKey && (
                                    <div className="flex flex-wrap gap-1 ml-7">
                                      {LEG_MODE_CHOICES.map(({ mode, labelKey }) => {
                                        const MIcon = modeIcon(mode);
                                        const active = leg.mode === mode;
                                        const mins = estimateLegForMode(leg.km, mode, leg.measuredKm ?? undefined);
                                        const operator = legOperatorFor(mode, itinerary.country, leg.from, leg.to);
                                        return (
                                          <button
                                            key={mode}
                                            type="button"
                                            onClick={() => chooseLegMode(d, legStoreKey, mode)}
                                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg border text-[10px] font-semibold transition-all cursor-pointer ${
                                              active
                                                ? 'bg-stone-950 dark:bg-violet-400 text-violet-300 dark:text-stone-950 border-transparent'
                                                : 'bg-white dark:bg-slate-800 text-stone-600 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-violet-400'
                                            }`}
                                          >
                                            <MIcon className="w-3 h-3" />
                                            <span>
                                              {getTranslation(labelKey)}
                                              {operator ? ` · ${operator}` : ''}
                                            </span>
                                            <span className={`font-mono tabular-nums text-[9px] ${active ? 'opacity-70' : 'text-stone-400'}`}>
                                              ~{mins}m
                                            </span>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              )}
                              {/* Stop bullet — heading + its own write box below;
                                  swipe left to delete the whole bullet */}
                              <div data-day-activity={d.dayNumber} data-activity-index={idx}><SwipeableStop onDelete={() => renameStop(d, idx, '')}>
                                <div className="w-full overflow-hidden rounded-xl border border-[#D7DCD6] dark:border-slate-700 bg-white dark:bg-slate-900 shadow-sm hover:shadow-md transition-shadow">
                                  <div className="flex items-stretch">
                                    <span className="w-1 shrink-0" style={{ backgroundColor: dayColor }} aria-hidden="true" />
                                    <div className="flex items-center gap-2 sm:gap-3 p-2.5 sm:p-3 min-w-0 w-full">
                                    <button type="button" data-drag-handle className="shrink-0 flex items-center justify-center w-8 h-12 text-[#82958C] cursor-grab active:cursor-grabbing select-none touch-none" aria-label={`Drag ${stop.label} to reorder`} title="Drag to reorder" onPointerDown={(e) => startActivityDrag(e, d, idx)} onPointerMove={moveActivityDrag} onPointerUp={finishActivityDrag} onPointerCancel={cancelActivityDrag}>
                                      <GripVertical className="w-5 h-5 pointer-events-none" />
                                    </button>
                                    <LicensedPlaceImage place={stop.label} destination={itinerary.destination} fallback={stopImage} className="w-[58px] h-[58px] sm:w-[64px] sm:h-[64px] rounded-xl shrink-0 border border-[#E3E7E1] dark:border-slate-700 object-cover" />
                                    <button type="button" onClick={() => toggleStopExpanded(stopCardKey)} aria-expanded={stopExpanded} aria-label={`${stopExpanded ? 'Collapse' : 'Expand'} ${stop.label}`} className="flex-1 min-w-0 text-left flex flex-col items-start gap-1 cursor-pointer">
                                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400"><strong className="text-[12px] font-semibold text-[#386061] dark:text-slate-300">{String(idx + 1).padStart(2, '0')}</strong> · {getTranslation(meta.key)}</span>
                                      <span className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-50 leading-snug break-words">{stop.label}</span>
                                    </button>
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => toggleImportance(stop.label)}
                                        className="shrink-0 cursor-pointer ml-auto"
                                        title={stopImportance[stop.label] === 2 ? 'Must-see (tap to unstar)' : 'Mark as must-see for Trip Rescue'}
                                        aria-label={`Must-see ${stop.label}`}
                                      >
                                        <Star
                                          className={`w-3.5 h-3.5 transition-colors ${
                                            stopImportance[stop.label] === 2
                                              ? 'fill-amber-400 text-amber-400'
                                              : 'text-stone-300 dark:text-stone-600 hover:text-amber-400'
                                          }`}
                                        />
                                      </button>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => toggleStopExpanded(stopCardKey)}
                                      aria-expanded={stopExpanded}
                                      aria-label={`${stopExpanded ? 'Collapse' : 'Expand'} ${stop.label} details`}
                                      className="shrink-0 p-2 text-[#355E64] hover:bg-[#F0F3EF] rounded-lg transition-colors cursor-pointer"
                                    >
                                      {stopExpanded ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                                    </button>
                                    </div>
                                  </div>
                                  {/* notes + photos for this activity — flat, no nested box;
                                      write straight in, saves as you type */}
                                  {stopExpanded && <div className="border-t border-[#E4E8E3] dark:border-slate-700 p-3">
                                    <textarea
                                      value={d.stopDetails?.[stop.label] ?? ''}
                                      onChange={(e) => setStopDetail(d, stop.label, e.target.value)}
                                      placeholder={getTranslation('jdStopNotePh')}
                                      rows={Math.max(1, (d.stopDetails?.[stop.label] ?? '').split('\n').length)}
                                      className="w-full py-1 bg-transparent text-[11px] text-stone-800 dark:text-stone-200 placeholder:text-stone-400 dark:placeholder:text-stone-500 leading-relaxed resize-none focus:outline-none"
                                    />
                                    {/* pinpoint box — type an address, street,
                                        postcode or coordinates and the map pins
                                        the EXACT spot; candidates drop down so
                                        you pick the right one */}
                                    <div className="relative">
                                      <div className="flex items-center gap-1.5 pb-1">
                                        <MapPin className="w-3 h-3 text-stone-400 shrink-0" />
                                        <input
                                          type="text"
                                          value={d.locationOverrides?.[stop.label] ?? ''}
                                          onChange={(e) => {
                                            setStopLocation(d, stop.label, e.target.value);
                                            handlePinSuggest(stop.label, e.target.value);
                                          }}
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                              e.preventDefault();
                                              const sug = locSuggest;
                                              if (sug.label === stop.label && sug.best) {
                                                applyPin(d, stop.label, sug.best);
                                              } else {
                                                (e.target as HTMLInputElement).blur();
                                              }
                                            }
                                          }}
                                          onBlur={() => {
                                            // close shortly after blur so a tap on a row still lands
                                            window.setTimeout(() => setLocSuggest((st) => ({ ...st, open: false })), 180);
                                            resolvePin(d, stop.label);
                                          }}
                                          placeholder={getTranslation('jdLocationPh')}
                                          className="flex-1 min-w-0 py-0.5 bg-transparent text-[10px] text-stone-600 dark:text-stone-300 placeholder:text-stone-400/70 dark:placeholder:text-stone-500 focus:outline-none border-b border-transparent focus:border-violet-400 transition-colors"
                                        />
                                        {locSuggest.label === stop.label && locSuggest.searching && (
                                          <span className="w-3 h-3 rounded-full border-2 border-violet-400 border-t-transparent animate-spin shrink-0" aria-label="Locating" />
                                        )}
                                        {locSuggest.label === stop.label && !locSuggest.searching && (locOverrideGeo(d, stop.label) ? locSuggest.best || geoForTask((d.locationOverrides?.[stop.label] || '').trim(), geoContext) : null) && (
                                          <span className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400 shrink-0" title={typeof (locSuggest.best?.display) === 'string' ? locSuggest.best!.display : 'Pinned'}>
                                            ✓ precise pin
                                          </span>
                                        )}
                                      </div>
                                      {locSuggest.label === stop.label && locSuggest.open && locSuggest.candidates.length > 0 && (
                                        <div className="absolute left-4 right-0 top-full mt-0.5 z-[9999] max-h-64 overflow-y-auto overscroll-contain rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-slate-900 shadow-2xl">
                                          {locSuggest.candidates.map((c, ci) => (
                                            <button
                                              key={ci}
                                              type="button"
                                              onMouseDown={(e) => {
                                                e.preventDefault();
                                                applyPin(d, stop.label, c);
                                              }}
                                              className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-violet-50 dark:hover:bg-violet-950/40 transition-colors cursor-pointer"
                                            >
                                              <MapPin className="w-3 h-3 text-violet-500 shrink-0" />
                                              <span className="flex-1 min-w-0 text-[10px] text-stone-700 dark:text-stone-200 truncate">{c.display}</span>
                                            </button>
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                  </div>}
                                </div>
                              </SwipeableStop></div>
                            </React.Fragment>
                          );
                        })}
                      {!editing && stops.length > 0 && SLOT_KEYS.filter(({ key }) =>
                        !stops.some((stop) => stop.slotKey === key) &&
                        SLOT_KEYS.findIndex((slot) => slot.key === key) > SLOT_KEYS.findIndex((slot) => slot.key === stops[stops.length - 1].slotKey)
                      ).map(({ key, labelKey }) => {
                        const SectionIcon = SLOT_HEADER_ICONS[key] || Sun;
                        return <div key={key} className="flex items-center gap-2 py-2 min-h-12" data-drop-slot={key}>
                          <SectionIcon className="w-4 h-4 shrink-0" style={{ color: dayColor }} />
                          <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#A07854]">{getTranslation(labelKey)}</span>
                          <span className="flex-1 h-px bg-[#D8DED8]" />
                        </div>;
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

      )}

      {/* Trip Rescue (AI day planner) — pick the best of a broken day, or
          re-order the whole day for least travel. */}
      {rescueDay && (
        <TripRescueModal
          day={rescueDay}
          dayDateLabel={dayDate(Math.max(0, itinerary.days.findIndex((d) => d.dayNumber === rescueDay.dayNumber)))}
          geoContext={geoContext}
          importance={stopImportance}
          onToggleImportance={toggleImportance}
          onApply={(slots) => applyRescue(rescueDay.dayNumber, slots)}
          onClose={() => setRescueDay(null)}
        />
      )}
    </div>
  );
};

export default JourneyBoard;
