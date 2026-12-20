import Link from "next/link";

export function Brand({ light = false, compact = false, linked = true }: { light?: boolean; compact?: boolean; linked?: boolean }) {
  const content = (
    <>
      <svg className="brand-mark" viewBox="0 0 100 100" role="img" aria-label="Waypoint emblem" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <clipPath id="waypoint-icon-clip"><rect width="100" height="100" rx="13" /></clipPath>
          <linearGradient id="waypoint-icon-green" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#159b61"/><stop offset="1" stopColor="#07864e"/></linearGradient>
          <linearGradient id="waypoint-icon-dark" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#343638"/><stop offset="1" stopColor="#17191a"/></linearGradient>
        </defs>
        <g clipPath="url(#waypoint-icon-clip)">
          <rect width="100" height="100" fill="url(#waypoint-icon-green)"/>
          <path d="M0 0H100V48C86 38 77 37 64 43L0 82Z" fill="#159b61"/>
          <path d="M0 0C31 14 48 39 57 67L0 100Z" fill="#fff" opacity=".20"/>
          <path d="M0 87C22 70 48 47 67 38C80 32 90 36 100 45V100H13C6 100 0 94 0 87Z" fill="url(#waypoint-icon-dark)"/>
          <path d="M54 49C65 42 76 39 84 47C92 55 93 77 93 100H60C61 82 61 64 54 49Z" fill="#111314" opacity=".28"/>
          <path d="M0 76C22 59 48 36 67 27C80 21 90 25 100 34V48C89 38 81 35 70 41C50 51 23 74 0 91Z" fill="#fff"/>
        </g>
      </svg>
      {!compact && <span className="brand-word"><span className="brand-way">Way</span><span className={light ? "brand-point-light" : "brand-point"}>point</span></span>}
    </>
  );
  return linked ? <Link href="/" className="brand" aria-label="Waypoint home">{content}</Link> : <div className="brand">{content}</div>;
}
