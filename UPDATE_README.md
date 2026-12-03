# WanderLust Equal Earth Preview Update

Branch: passport-map-redesign. This patch replaces only the footprint map's Leaflet tile rendering with an original SVG Equal Earth projection using the repository's bundled Natural Earth 110m country boundaries. No remote map tiles are requested by this footprint view. It preserves visited-country styling, destination click callbacks, travel-memory records, and zoom/pan interactions. Other map components, such as itinerary routing, are untouched.

Changes: `src/components/WanderlustEqualEarthMap.tsx` (new), `src/components/TravelMapMemoriesView.tsx`, `src/components/PassportView.tsx`, and `src/utils/landmarkArt.tsx`. The passport pages share a fixed height, and the home stamp no longer repeats HOME. Profile city/country continue to be read from `currentUser`.

## Limitations / verification

- **Build not verified in this environment:** npm dependencies were not available and npm install timed out. Run `npm run build` locally before committing. Do not merge until the preview is tested.
- This is a new SVG world overview, not a complete drop-in substitute for every Leaflet interaction: country hover/click details, fly-to map animations, and fine-grained street-level zoom are not provided. Memory-dot clicks still invoke the existing memory selection callback.
- Country boundaries come from the repository's existing simplified Natural Earth 110m file, not a newly sourced UN political boundary dataset. The map must not be labelled an official UN map.
- The map is a global footprint overview. Detailed street mapping remains in the app's other components.
- The new page-height setting may require adjustment for small screens or users with many stamps; test mobile.
- Never copy `.git`, `.env`, `node_modules` or `dist` from an archive into the repo.
