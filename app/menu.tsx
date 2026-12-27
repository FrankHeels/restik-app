"use client";

import { useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { Input, InputClear, InputGroup } from "@ui-sdk/react/input";
import { SegmentedControl, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import {
  CakeSlice,
  ChefHat,
  CookingPot,
  LayoutGrid,
  Salad,
  Sandwich,
  Search,
  Soup,
  Wheat,
  X,
  type LucideIcon,
} from "lucide-react";
import { demoCategories, demoDishes } from "./demo-menu";
import { DishCard } from "./dish-card";
import { Management } from "./management/management";
import type { SessionRole } from "./session-response";
import { ThemeButton } from "./theme";

const icons: Record<string, LucideIcon> = {
  Салаты: Salad,
  Закуски: Sandwich,
  Супы: Soup,
  Горячее: CookingPot,
  Паста: Wheat,
  Десерты: CakeSlice,
};

function normalized(text: string) {
  return text.toLowerCase().replaceAll("ё", "е").trim();
}

function preview(query: string, category: string | null) {
  const match = normalized(query);
  return demoDishes
    .filter((dish) => !category || dish.category === category)
    .flatMap((dish) => {
      if (normalized(dish.name).includes(match)) return [{ dish, excerpt: "" }];
      const index = normalized(dish.description).indexOf(match);
      if (index < 0) return [];
      const start = Math.max(0, index - 34);
      const end = index + match.length + 36;
      const excerpt =
        (start ? "…" : "") +
        dish.description.slice(start, end) +
        (end < dish.description.length ? "…" : "");
      return [{ dish, excerpt }];
    });
}

const plural = new Intl.PluralRules("ru");

function countLabel(count: number) {
  const form = plural.select(count);
  return `${count} ${form === "one" ? "блюдо" : form === "few" ? "блюда" : "блюд"}`;
}

export default function Menu({ role }: { role: SessionRole }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const items = preview(query, category);

  return (
    <>
      <header className="topbar">
        <div className="wrap header-inner">
          <div className="brand">
            <span className="brand-icon">
              <ChefHat size={27} strokeWidth={2.1} />
            </span>
            Restik
          </div>
          <ThemeButton />
          {role === "admin" && <Management />}
        </div>
      </header>
      <main className="wrap catalog">
        <div className="catalog-heading">
          <div className="heading-group">
            <h1>Меню</h1>
            <span className="count" aria-live="polite">
              {countLabel(items.length)}
            </span>
          </div>
          <InputGroup className="search">
            <Search size={21} />
            <Input
              type="search"
              aria-label="Поиск блюд"
              placeholder="Поиск по названию и описанию"
              value={query}
              onValueChange={setQuery}
            />
            <InputClear className="icon-btn" aria-label="Очистить поиск">
              <X size={19} />
            </InputClear>
          </InputGroup>
        </div>
        <SegmentedControl
          className="filters"
          aria-label="Категории блюд"
          value={category ?? "all"}
          onValueChange={(next) => setCategory(next === "all" ? null : next)}
        >
          <SegmentedControlItem value="all">
            <LayoutGrid size={18} /> Все
          </SegmentedControlItem>
          {demoCategories.map((name) => {
            const Icon = icons[name];
            return (
              <SegmentedControlItem key={name} value={name}>
                <Icon size={19} /> {name}
              </SegmentedControlItem>
            );
          })}
        </SegmentedControl>
        {items.length > 0 ? (
          <ul className="dish-grid">
            {items.map(({ dish, excerpt }, index) => (
              <li key={dish.id}>
                <DishCard
                  dish={dish}
                  icon={icons[dish.category]}
                  excerpt={excerpt}
                  eager={index < 3}
                />
              </li>
            ))}
          </ul>
        ) : (
          <div className="empty">
            <Search size={34} />
            <h2>Блюд не найдено</h2>
            <Button
              className="action"
              onClick={() => {
                setQuery("");
                setCategory(null);
              }}
            >
              Сбросить поиск и фильтр
            </Button>
          </div>
        )}
      </main>
    </>
  );
}
