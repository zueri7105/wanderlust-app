/**
 * Original WanderLust destination artwork. No third-party photo hotlinks.
 * The illustrations are generated locally as SVG, avoiding image licensing
 * ambiguity. Add a curated, licence-verified photo catalogue later if desired.
 */
export function activityKeyword(activityText: string, destinationHint = ''): string {
  return (activityText || destinationHint || 'Travel').trim();
}

const escapeXml = (value: string) => value.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c] || c));

export function activityImageUrl(activityText: string, destinationHint: string, size: 'thumb' | 'card' = 'thumb'): string {
  const place = activityKeyword(activityText, destinationHint);
  const lower = place.toLowerCase();
  const airport = /airport|terminal|aeropuerto|flughafen/.test(lower);
  const zagreb = /zagreb/.test(lower);
  const dubrovnik = /dubrovnik/.test(lower) && !airport;
  const stockholm = /stockholm|arlanda/.test(lower) && !airport;
  const city = zagreb || dubrovnik || stockholm;
  const label = escapeXml(place.length > 26 ? place.slice(0, 25) + '…' : place);
  const skyline = airport
    ? `<path d="M22 126h212v36H22z" fill="#DDEAF2"/><path d="M38 100h180v32H38z" fill="#FAFCFF" stroke="#4D799A" stroke-width="3"/><path d="M52 111h152" stroke="#8BC5D9" stroke-width="9" stroke-dasharray="15 5"/><path d="M150 100V62h9v38" stroke="#4D799A" stroke-width="3" fill="none"/><path d="M138 62h33l-7-12h-18z" fill="#E7F2FA" stroke="#4D799A" stroke-width="2"/><path d="M75 70l45 9 35-16 10 3-27 23 18 7-4 7-31-6-27 11-8-4 22-20-36-9z" fill="#286DA0"/>`
    : zagreb
    ? `<path d="M26 166V100h45v66M72 166V75h44v91M121 166V99h38v67M165 166V80h55v86" fill="#F5E4C9" stroke="#C97E68" stroke-width="3"/><path d="M79 75l15-22 15 22M171 80l21-28 21 28" fill="#D98073"/><path d="M93 53V34M191 52V30" stroke="#6C86A2" stroke-width="4"/><path d="M43 117h15m30-17h14m76 10h25" stroke="#79B8D2" stroke-width="7"/>`
    : dubrovnik
    ? `<path d="M10 158q42-10 72-3t70 0 94 2v40H10" fill="#4C9FBE"/><path d="M32 145V92h30v53M68 145V65h38v80M110 145V90h32v55M148 145V75h55v70" fill="#F3D6B1" stroke="#C4775D" stroke-width="3"/><path d="M26 92l21-16 21 16M62 65l25-20 25 20M143 75l33-22 33 22" fill="#C47B5B"/><path d="M10 145h225" stroke="#C4775D" stroke-width="8"/>`
    : stockholm
    ? `<path d="M12 163h230v26H12" fill="#67AECB"/><path d="M25 160V92h42v68M74 160V69h49v91M130 160V100h44v60M181 160V82h41v78" fill="#EACBAA" stroke="#9A7486" stroke-width="3"/><path d="M68 92l-21-22-22 22M74 69l25-28 24 28M181 82l20-22 21 22" fill="#C78578"/><path d="M96 41V22" stroke="#526C8B" stroke-width="3"/>`
    : `<path d="M22 165V106h45v59M72 165V77h52v88M130 165V96h45v69M182 165V114h44v51" fill="#E8D9C8" stroke="#829EB4" stroke-width="3"/><path d="M70 77l28-22 28 22" fill="#C77C80"/><path d="M34 119h21m34-17h20m37 17h17" stroke="#91BDD2" stroke-width="7"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256"><defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#D5EEFA"/><stop offset="1" stop-color="#FAF2E9"/></linearGradient></defs><rect width="256" height="256" fill="url(#sky)"/><circle cx="207" cy="48" r="22" fill="#FFE2A2"/><path d="M0 175q70-19 128 0t128 0v81H0" fill="#B9D8CE"/>${skyline}<rect x="0" y="195" width="256" height="61" fill="#F8FAFC" opacity=".95"/><text x="128" y="225" text-anchor="middle" font-family="Arial,sans-serif" font-size="${place.length > 19 ? 12 : 15}" font-weight="bold" fill="#264866">${label}</text><text x="128" y="244" text-anchor="middle" font-family="Arial,sans-serif" font-size="9" fill="#66849A">WANDERLUST · ORIGINAL ILLUSTRATION</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
