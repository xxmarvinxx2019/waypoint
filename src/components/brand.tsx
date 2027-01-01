import Link from "next/link";
import Image from "next/image";

export function Brand({ light = false, compact = false, linked = true }: { light?: boolean; compact?: boolean; linked?: boolean }) {
  const content = (
    <>
      <Image src="/waypoint-mark.webp" alt="Waypoint emblem" width={50} height={50} className="brand-mark" priority />
      {!compact && <span className="brand-word"><span className="brand-way">Way</span><span className={light ? "brand-point-light" : "brand-point"}>point</span></span>}
    </>
  );
  return linked ? <Link href="/" className="brand" aria-label="Waypoint home">{content}</Link> : <div className="brand">{content}</div>;
}
