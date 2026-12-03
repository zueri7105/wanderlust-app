WanderLust PR #2 targeted patch

1. PassportView.tsx restores the existing circular ink-ring PassportStamp design on the stamps page.
2. landmarkArt.tsx retains the original stamp rings and puts a glossy circular flag-ball at their centre.
3. TripRouteMap.tsx preserves Leaflet routes, markers, gestures, and map controls, while changing raster basemap tiles to CARTO Voyager (standard) and CARTO Positron (alternate).

INSTALL: Copy src into the project on passport-map-redesign; review diff; run npm run build; commit and push. Do not merge until preview checked.

LICENSING: Leaflet is BSD-2-Clause; OSM data is ODbL; CARTO tiles have service terms, usage limits, and attribution requirements. The CARTO endpoints used here are a visual preview, NOT a promise of free unlimited commercial hosting. Review provider terms or select a commercial/self-hosted tile provider before launch. Attribution is retained in the map.

VERIFICATION: Source changes checked; full build unavailable in this isolated patch workspace because installed node_modules binaries were not present. Run the build in your working repository.
