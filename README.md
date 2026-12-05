# WanderLust passport and footprint-map update

Changes are limited to:
- src/components/PassportView.tsx: preserves the existing identity page and adds travel-record statistics to its unused lower section.
- src/utils/landmarkArt.tsx: country flag centred inside each stamp, full country names, synchronised city names and year; no duplicate badge.
- src/components/TravelMapMemoriesView.tsx: retains existing OpenStreetMap map, GeoJSON country highlighting, zoom, layer controls and interactions; removes the redundant map legend and changes large memory pins to compact clickable dots.

The source archive is based on the uploaded wanderlust-app-master.zip. This is not guaranteed to include changes made to GitHub after that snapshot. Compare these three files against your current repository before replacing them. The UN basemap request is NOT implemented: the existing OpenStreetMap tiles and country data remain in place rather than claiming UN endorsement or introducing unverified boundaries.

Statistics use existing itinerary data. "Recorded days" counts itinerary day records; "Places" counts geocoded stops, not necessarily distinct or completed visits. These are not claims of verified travel history.

Verification: automated npm dependency installation timed out in this environment; a full build and browser QA could not be completed. Run npm install, npm run build, and npm run lint in your current repository before committing. Deploy to a test branch first.
