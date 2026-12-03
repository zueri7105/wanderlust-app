WanderLust Trip Map preview fix

Replace src/components/TripRouteMap.tsx on passport-map-redesign.
Run npm run build, commit and push.
The OSM standard public tile server is for low-volume preview/testing only; comply with https://operations.osmfoundation.org/policies/tiles/ and use a suitable provider or self-hosting before commercial production. Attribution must remain visible.
The English-label toggle remains in the UI but both states now show the same standard OSM basemap until a licensed alternate style is configured.
