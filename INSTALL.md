# WanderLust Preview #2 consolidated update
Copy the `src` folder into your repository while on `passport-map-redesign`, preserving other files. Run `npm install` (if needed), `npm run build`, commit, push, and test Netlify Deploy Preview #2. Do not merge until verified.

Changes:
- Passport stamps: use itinerary city data when present; never repeat the country name as the city; neutral placeholder if no city is saved.
- Equal Earth footprint map: start more zoomed on narrow screens; remove visible map name badge.
- Activities: searchable title, destination, category, description and meeting place; neutral location label styling.
- Trip cards: compact spacing, smaller status pill, destination-based fallback title without overwriting stored names.

Limitations: build could not be run in this environment because the uploaded node_modules lacks a working Vite executable. Run the build locally before pushing. Mobile map initial zoom crops some world edges intentionally; pan to explore. No changes to backend, safety, OAuth, or route map.
