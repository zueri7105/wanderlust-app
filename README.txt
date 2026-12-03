WanderLust Passport Revision for PR #2 (passport-map-redesign)

Replace only these two source files in your existing GitHub Desktop repository:
 src/components/PassportView.tsx
 src/utils/landmarkArt.tsx

This revision:
 - Merges the separate achievements into the existing passport lower panel.
 - Adds a multilingual passport label and decorative holographic seal.
 - Reworks stamps with full country names, circular flags, city names, and dates.
 - Removes unreliable SVG foreignObject flags in favour of HTML emoji rendering.
 - Keeps home stamp based on currentUser.country and currentUser.homeCity.
 - Uses the same visited-country count for passport and stamps.
 - Leaves login, map, and cloud data logic unchanged.

Important: The uploaded source uses App.tsx handleUpdateProfile -> setCurrentUser and localStorage persistence. Confirm any cloud-sync behaviour separately on preview. Profile changes to home country/city update the stamp on re-render.

Validation: Both changed TSX files passed TypeScript transpile syntax diagnostics. A complete Vite build could not be run in this environment (dependencies not installed); run npm run build in your project before pushing.

Do not merge PR #2 until the new preview is visually reviewed.
