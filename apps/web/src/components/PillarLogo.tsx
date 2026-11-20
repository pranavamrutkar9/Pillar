import Image from "next/image";
import Link from "next/link";

interface PillarLogoProps {
  size?: number;
  showText?: boolean;
  textClassName?: string;
  className?: string;
  href?: string;
}

export default function PillarLogo({
  size = 24,
  showText = true,
  textClassName = "font-semibold tracking-tight text-zinc-900 dark:text-zinc-100",
  className = "",
  href,
}: PillarLogoProps) {
  const content = (
    <div className={`inline-flex items-center gap-2.5 ${className}`}>
      <Image
        src="/logo.png"
        alt="Pillar Logo"
        width={size}
        height={size}
        className="object-contain dark:invert shrink-0"
        style={{ width: `${size}px`, height: `${size}px` }}
        priority
      />
      {showText && <span className={textClassName}>Pillar</span>}
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="inline-flex items-center hover:opacity-85 transition-opacity">
        {content}
      </Link>
    );
  }

  return content;
}

