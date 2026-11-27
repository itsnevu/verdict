import Image from 'next/image';

/** Quarn mark: three arcs, white to violet. Transparent PNG cut from the supplied artwork (public/brand). */
export function Mark({ size = 26, className, priority }: { size?: number; className?: string; priority?: boolean }) {
  return <Image src="/brand/quarn-mark.png" alt="" aria-hidden width={size} height={size} className={className} priority={priority} />;
}

export default function Logo({ size = 26 }: { size?: number }) {
  return (
    <>
      <Mark size={size} priority />
      <span className="brand-word">Quarn</span>
    </>
  );
}
