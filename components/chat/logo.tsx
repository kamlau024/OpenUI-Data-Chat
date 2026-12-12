import Image from "next/image";
import icon from "@/app/icon.svg";

/** The app mark (database + command prompt). Same file as the favicon. Decorative: the name sits beside it. */
export function Logo({ className }: { className?: string }) {
  return <Image alt="" className={className} priority src={icon} />;
}
