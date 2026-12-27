import { useState } from "react";
import Image from "next/image";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@ui-sdk/react/dialog";
import { SegmentedControl, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { Pencil, Plus, SlidersHorizontal, X } from "lucide-react";
import { demoCategories, demoDishes, type Dish } from "../demo-menu";
import { Batch } from "./batch";
import { Categories } from "./categories";
import { DishForm } from "./dish-form";
import { Editor } from "./editor";
import "./management.css";

function ManagementPreview() {
  const [section, setSection] = useState<string | null>("dishes");
  const [categories, setCategories] = useState(demoCategories);
  const [dishes, setDishes] = useState(demoDishes);

  function apply(items: Dish[]) {
    const changed = new Map(items.map((dish) => [dish.id, dish]));
    setDishes([
      ...items.filter((item) => !dishes.some((dish) => dish.id === item.id)),
      ...dishes.map((dish) => changed.get(dish.id) ?? dish),
    ]);
    setSection("dishes");
  }

  return (
    <>
      <div className="panel-heading">
        <DialogTitle>Управление</DialogTitle>
        <DialogClose aria-label="Закрыть управление" className="icon-btn">
          <X size={21} />
        </DialogClose>
      </div>
      <DialogDescription className="demo-note">
        Макет. Изменения видны только здесь и сбросятся при закрытии.
      </DialogDescription>
      <SegmentedControl
        aria-label="Раздел управления"
        className="manage-sections"
        value={section}
        onValueChange={setSection}
      >
        <SegmentedControlItem value="dishes">Блюда</SegmentedControlItem>
        <SegmentedControlItem value="categories">Категории</SegmentedControlItem>
        <SegmentedControlItem value="batch">Партия</SegmentedControlItem>
      </SegmentedControl>
      {section === "batch" ? (
        <Batch categories={categories} dishes={dishes} onApply={apply} />
      ) : (
        <div className="scroll-body manage-body" key={section}>
          {section === "categories" ? (
            <Categories {...{ categories, dishes, setCategories, setDishes }} />
          ) : (
            <>
              <Editor
                title="Новое блюдо"
                trigger={
                  <>
                    <Plus size={20} />
                    Добавить блюдо
                  </>
                }
              >
                {(close) => (
                  <DishForm
                    categories={categories}
                    onSave={(dish) => {
                      apply([dish]);
                      close();
                    }}
                  />
                )}
              </Editor>
              <ul className="manage-list">
                {dishes.map((dish) => (
                  <li key={dish.id}>
                    <Editor
                      title="Изменить блюдо"
                      label={`Изменить блюдо «${dish.name}»`}
                      trigger={
                        <>
                          <Image src={dish.photo} width={54} height={54} unoptimized alt="" />
                          <span>
                            {dish.name}
                            <small>{dish.category}</small>
                          </span>
                          <Pencil size={17} />
                        </>
                      }
                    >
                      {(close) => (
                        <DishForm
                          dish={dish}
                          categories={categories}
                          onSave={(value) => {
                            apply([value]);
                            close();
                          }}
                          onDelete={() => {
                            setDishes(dishes.filter((item) => item.id !== dish.id));
                            close();
                          }}
                        />
                      )}
                    </Editor>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </>
  );
}

export function Management() {
  return (
    <Dialog>
      <DialogTrigger className="action manage-link">
        <SlidersHorizontal size={18} />
        <span>Управление</span>
      </DialogTrigger>
      <DialogBackdrop className="backdrop" />
      <DialogContent className="panel management" initialFocus="content">
        <ManagementPreview />
      </DialogContent>
    </Dialog>
  );
}
