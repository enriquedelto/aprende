"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ClipboardCheck, Home, Settings, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";

export const SECTIONS = [
  { href: "/", label: "Inicio", icon: Home },
  { href: "/revision", label: "Revisión", icon: ShieldAlert },
  { href: "/pendientes", label: "Correcciones", icon: ClipboardCheck },
  { href: "/ajustes", label: "Ajustes", icon: Settings },
] as const;

const isActive = (path: string, href: string) => (href === "/" ? path === "/" || path.startsWith("/materias") : path === href || path.startsWith(href + "/"));

export function Sidebar() {
  const path = usePathname();
  return (
    <nav aria-label="Secciones" className="no-print sticky top-0 hidden h-dvh w-56 shrink-0 flex-col gap-1 border-r border-line px-3 py-5 lg:flex">
      <Link href="/" className="mb-4 flex items-center gap-2 px-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icons/icon.svg" alt="" className="size-8" />
        <span className="font-display text-xl font-semibold">Aprende</span>
      </Link>
      {SECTIONS.map(({ href, label, icon: Icon }) => (
        <Link key={href} href={href} className={cn("flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-ink-2 hover:bg-paper-2", isActive(path, href) && "bg-accent-soft text-accent")}>
          <Icon className="size-4" /> {label}
        </Link>
      ))}
    </nav>
  );
}

export function BottomTabs() {
  const path = usePathname();
  return (
    <nav aria-label="Secciones" className="no-print safe-bottom fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-paper/95 backdrop-blur lg:hidden">
      {SECTIONS.map(({ href, label, icon: Icon }) => (
        <Link key={href} href={href} className={cn("flex flex-1 flex-col items-center gap-0.5 pt-2 text-[11px] font-medium text-ink-3", isActive(path, href) && "text-accent")}>
          <Icon className="size-5" /> {label}
        </Link>
      ))}
    </nav>
  );
}
