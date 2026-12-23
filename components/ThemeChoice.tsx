"use client";

import { useEffect, useId, useState } from "react";
import { savedTheme, saveTheme, show, type Theme } from "@/lib/theme";

const CHOICES: [Theme, string][] = [["light", "Light"], ["dark", "Dark"], ["auto", "Auto"]];

/** Light, dark, or the same as the device. */
export function ThemeChoice() {
  const [theme, setTheme] = useState<Theme>("auto");
  const name = useId();

  useEffect(() => {
    setTheme(savedTheme());
    // Follow the device when it changes in the evening, and another tab where the user chose again.
    const device = matchMedia("(prefers-color-scheme: dark)");
    const follow = () => { setTheme(savedTheme()); show(savedTheme()); };
    device.addEventListener("change", follow);
    window.addEventListener("storage", follow);
    return () => { device.removeEventListener("change", follow); window.removeEventListener("storage", follow); };
  }, []);

  return (
    <fieldset className="flex items-center gap-1 rounded-full border border-line p-1 text-sm">
      <legend className="sr-only">Colors of this website</legend>
      {CHOICES.map(([value, label]) => (
        <label key={value} className="cursor-pointer rounded-full px-3 py-1 text-soft hover:text-ink has-checked:bg-wash has-checked:font-medium has-checked:text-ink has-focus-visible:outline-2 has-focus-visible:outline-leaf">
          <input type="radio" name={name} value={value} className="sr-only" checked={theme === value} onChange={() => { setTheme(value); saveTheme(value); }} />
          {label}
        </label>
      ))}
    </fieldset>
  );
}
