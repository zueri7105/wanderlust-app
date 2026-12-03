WanderLust Trip Map targeted correction

Replace src/components/TripRouteMap.tsx on passport-map-redesign.

Changes:
- Stronger dark casing on routes and dots.
- Sanity check for exact city-name stops Zagreb and Budapest; a stale location pin more than 30 km from the city centre is ignored when no specific pinned type or location override is supplied.
- Airport, street address, and explicitly typed location overrides are left alone.

IMPORTANT: This does NOT fully solve the 299 km vs 513 km discrepancy. The itinerary distance comes from separate logic and requires a shared route-result implementation. OSRM's public demo service is not a production SLA.

Run npm run build and test both markers and the route before merging. If a city is still misplaced, inspect the itinerary's locationPins and locationOverrides.
