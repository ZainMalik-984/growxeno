/**
 * Fiverr's small "fi" mark: a green disc with the white "fi" (owner-supplied artwork, 2026-12-24). Drawn as inline
 * SVG so it stays sharp at any size and needs no image request.
 */
export function FiverrIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="85 30 566 567" aria-hidden="true" focusable="false" className={className}>
      <circle cx="368" cy="313.5" r="283" fill="#00C16A" />
      <path
        fill="#fff"
        d="M230 237H272V210C272 165 295 137 340 137H417V197H372C355 197 347 205 347 222V237H490V464H417V298H347V464H272V298H230Z"
      />
    </svg>
  );
}
