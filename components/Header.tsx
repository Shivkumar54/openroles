"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useAppliedStore } from "@/lib/client/applied-store";
import { ArrowUpRight, Moon, Sun } from "./icons";

function ThemeToggle() {
  const [theme, setTheme] = useState<"light" | "dark" | null>(null);
  useEffect(() => {
    setTheme(document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light");
  }, []);
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      className="icon-btn"
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
      onClick={() => {
        document.documentElement.setAttribute("data-theme", next);
        try {
          localStorage.setItem("openroles:theme", next);
        } catch {
          /* private mode */
        }
        setTheme(next);
      }}
    >
      {theme === "dark" ? <Sun /> : <Moon />}
    </button>
  );
}

export function Header() {
  const path = usePathname();
  const store = useAppliedStore();
  const applied = Object.keys(store.applied).length;
  return (
    <header className="header">
      <div className="container header__inner">
        <Link href="/" className="brand" aria-label="openroles home">
          <span className="brand__mark"><ArrowUpRight size={16} w={2.6} /></span>
          <span className="brand__name">openroles</span>
        </Link>
        <div className="header__right">
          <nav className="seg" aria-label="Main">
            <Link href="/" className="seg__item" aria-current={path === "/" ? "page" : undefined}>Search</Link>
            <Link href="/applied" className="seg__item" aria-current={path === "/applied" ? "page" : undefined}>
              Applied <span className="count" aria-label={`${applied} applied`}>{applied}</span>
            </Link>
          </nav>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
