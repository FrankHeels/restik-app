import { useState } from "react";
import Image from "next/image";
import { Button } from "@ui-sdk/react/button";
import { Check, FileCheck2 } from "lucide-react";
import { getDemoDish, type Dish } from "../demo-menu";
import { CategoryPicker } from "./dish-form";

const tiramisu = getDemoDish("tiramisu");
const sample = [
  { ...getDemoDish("pumpkin"), id: "sample-soup", name: "Тыквенный суп с тимьяном", category: "" },
  {
    ...getDemoDish("burrata"),
    description: "Буррату подаём с базиликом и спелыми томатами двух сортов.",
  },
  { ...tiramisu },
];

type Props = {
  categories: string[];
  dishes: Dish[];
  onApply: (items: Dish[]) => void;
};

export function Batch({ categories, dishes, onApply }: Props) {
  const [items, setItems] = useState(sample);
  const [skipped, setSkipped] = useState([tiramisu.id]);
  const selected = items.filter((item) => !skipped.includes(item.id));
  const previous = (item: Dish) => dishes.find((dish) => dish.id === item.id);
  const updated = selected.filter(previous).length;
  const incomplete = selected.some((item) => !categories.includes(item.category));

  return (
    <>
      <div className="scroll-body batch-body">
        <h3>
          <FileCheck2 size={21} /> Проверка партии
        </h3>
        <p className="hint">Пример из трёх позиций. Выберите категории и исключите лишние блюда.</p>
        <ul className="manage-list">
          {items.map((item) => {
            const skip = skipped.includes(item.id);
            const old = previous(item);
            const verb = skip ? "Вернуть" : "Пропустить";
            return (
              <li key={item.id} className="batch-item">
                <div className="batch-row">
                  <Image src={item.photo} alt="" width={54} height={54} unoptimized />
                  <div>
                    <strong>{item.name}</strong>
                    <p className="hint">
                      {skip ? "Пропущено" : old ? "Обновление" : "Новое блюдо"}
                    </p>
                  </div>
                  <Button
                    className="text-btn"
                    aria-label={`${verb} «${item.name}»`}
                    onClick={() =>
                      setSkipped(
                        skip ? skipped.filter((id) => id !== item.id) : [...skipped, item.id],
                      )
                    }
                  >
                    {verb}
                  </Button>
                </div>
                {!skip && (
                  <>
                    {old && old.description !== item.description && (
                      <p className="hint">
                        <del>{old.description}</del>
                      </p>
                    )}
                    <p>{item.description}</p>
                    <CategoryPicker
                      dishName={item.name}
                      categories={categories}
                      value={categories.includes(item.category) ? item.category : ""}
                      onChange={(category) =>
                        setItems(
                          items.map((entry) =>
                            entry.id === item.id ? { ...entry, category } : entry,
                          ),
                        )
                      }
                    />
                  </>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      <div className="batch-actions">
        <p className="hint" aria-live="polite">
          Новых {selected.length - updated} · Обновляемых {updated} · Пропущено {skipped.length}
        </p>
        <Button
          className="action"
          disabled={incomplete || !selected.length}
          data-agent-confirm="Применить выбранные изменения в макете"
          onClick={() => onApply(selected)}
        >
          <Check size={19} /> Импортировать
        </Button>
      </div>
    </>
  );
}
