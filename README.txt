WanderLust route distance consistency patch

Files:
- src/utils/placeGeo.ts
- src/components/TripRouteMap.tsx

Changes:
- One OSRM response supplies road geometry, distance, and driving duration.
- Removes the second independent road-geometry request in TripRouteMap.
- Chooses the shortest route among OSRM alternatives and rejects routes with endpoints snapped >10 km from the requested coordinates.
- Avoids unnecessary road requests for flight and ferry legs.
- Leaves existing markers, map provider, UI and route styling unchanged.

IMPORTANT: This does not correct wrongly geocoded stops or guarantee a match to Google Maps. Confirm Zagreb and Budapest coordinates and test on the preview. Public OSRM demo is not production-grade routing infrastructure.

Install: Copy src/ into repository on passport-map-redesign, run npm run build, commit and push.
