WanderLust Trip Details update - Deploy Preview #2

Replace src/components/TripDetailView.tsx and src/components/JourneyBoard.tsx in your repository with the corresponding files in this patch.

Updates:
1. Cover image upload with preview, zoom and position cropping, save, replace and remove. Saved cover is used by trip cards.
2. One combined MM/DD - MM/DD date-range field. First click selects start, second selects end. Calendar supports month navigation. Saving synchronizes itinerary day count and dates; shortening asks before removing days.
3. Refreshed overview panels, more readable spacing, clearer cover section and checklist.

Limitations: Cover storage remains existing browser localStorage and may not sync across devices. Cropping uses canvas and fixed 16:9 output. Application build and browser QA were not possible in this environment; test in preview before merging.
