WanderLust Journey Timeline photo integration

Branch: passport-map-redesign
Replace src/components/JourneyBoard.tsx only.

Changes:
- Preserves current journey map, day tabs, time-of-day sections and transport mode controls.
- Activity cards now have a compact photo thumbnail alongside the activity name.
- Existing user-uploaded stop photos are preferred; otherwise the app's existing activity image URL helper is used.
- Tap an activity title/photo row to expand or collapse the existing note, precise location, and photo editor.
- Existing activity reordering, star and delete gestures remain.

Notes:
- The existing remote activity image service is best-effort, may be unavailable or inaccurate, and is not a vetted commercial image licence source. For production use, replace it with licensed image sourcing.
- Full npm build could not run here because the uploaded node_modules contain platform-incompatible binaries and registry installation timed out. Run npm run build in your Windows repository and test on Netlify preview.
