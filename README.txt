WanderLust preview #2 targeted patch
Files changed: PassportView.tsx, landmarkArt.tsx, SharedActivitiesView.tsx, TripRouteMap.tsx.
Changes: passport stamp fallback uses country instead of 'Visited city not recorded'; destination city used when itinerary.cities missing; Activities search and heading styling brought closer to Stories & Tips; route map wrapper width made explicit and desktop map height increased.
Limitations: Journal-memory synchronization is NOT implemented. It needs a shared data source and completed-trip status semantics. Trip map may still be constrained by ancestor layout outside these components. Build could not be run because vite was unavailable in the execution environment.
Install: copy src folder into repository on passport-map-redesign, review diff, run npm run build, commit/push if successful. Do not merge to master before visual QA.
