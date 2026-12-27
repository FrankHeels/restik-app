"use client";

import { createColorScheme, createLocalStorage } from "@ui-sdk/core";
import { Button } from "@ui-sdk/react/button";
import { Preferences, usePreference } from "@ui-sdk/react/preferences";
import { Moon, Sun } from "lucide-react";
import type { ReactNode } from "react";

const scheme = createColorScheme({
  global: true,
  storage: createLocalStorage("restik-theme"),
});

export function Theme({ children }: { children: ReactNode }) {
  return <Preferences preferences={[scheme]}>{children}</Preferences>;
}

export function ThemeButton() {
  const { resolved, system } = usePreference(scheme);
  const next = resolved === "dark" ? "light" : "dark";
  const label = next === "dark" ? "Включить тёмную тему" : "Включить светлую тему";
  return (
    <Button
      className="icon-btn theme-button"
      aria-label={label}
      title={label}
      onClick={() => {
        scheme.set(next === system ? "system" : next);
      }}
    >
      {next === "dark" ? <Moon size={21} /> : <Sun size={21} />}
    </Button>
  );
}
