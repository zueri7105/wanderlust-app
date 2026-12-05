WanderLust preview patch - Trip Map polish and Passport stamp redesign

Copy the src folder into your existing passport-map-redesign repository.

Changes:
- Passport stamp collection: replaces large double-ring stamps with compact round flag medallions, full country name and year.
- Trip route map: compact circular numbered stops, subtle neutral container styling, slightly taller inline viewport; retains existing route logic, tile sources, transport controls and search integrations.
- Explicitly enables touch, drag and double-click interactions in the Trip Route Map.

Commercial licensing:
- Existing map tile sources remain unchanged. Public OSM tiles are subject to service usage policies; do not assume unlimited commercial tile hosting. Esri tiles also have provider-specific terms. Attribution remains in place.
- Emoji flag rendering depends on operating system fonts and is not guaranteed pixel-identical across devices.

Validation:
- Source patch prepared, but full build could not run here because uploaded node_modules contains Windows binaries and Linux native modules are unavailable. Run npm install and npm run build on your Windows machine.
- Test passport on mobile, map zoom, search, routes and save flows in Deploy Preview #2 before merging.
