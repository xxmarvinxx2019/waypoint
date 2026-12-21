import Image from "next/image";
import Link from "next/link";

type BrandProps = {
  light?: boolean;
  compact?: boolean;
  linked?: boolean;
};

export function Brand({
  light = false,
  compact = false,
  linked = true,
}: BrandProps) {
  const content = (
    <>
      <Image
        src="/waypoint-mark.webp"
        alt="Waypoint"
        width={50}
        height={50}
        priority
        className="brand-mark"
      />

      {!compact && (
        <span className="brand-word">
          <span className="brand-way">Way</span>
          <span className={light ? "brand-point-light" : "brand-point"}>
            point
          </span>
        </span>
      )}
    </>
  );

  return linked ? (
    <Link href="/" className="brand" aria-label="Waypoint home">
      {content}
    </Link>
  ) : (
    <div className="brand">{content}</div>
  );
}
