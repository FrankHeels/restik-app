import { useId, useState } from "react";
import { Field, FieldLabel, FieldError } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Button } from "@ui-sdk/react/button";
import { ArrowDown, ArrowUp, Pencil, Plus } from "lucide-react";
import { Editor, EditorActions } from "./editor";
import type { Dish } from "../demo-menu";

type Props = {
  categories: string[];
  dishes: Dish[];
  setCategories: (value: string[]) => void;
  setDishes: (value: Dish[]) => void;
};

function CategoryForm({
  original,
  categories,
  onSave,
  onDelete,
}: {
  original?: string;
  categories: string[];
  onSave: (name: string) => void;
  onDelete?: () => void;
}) {
  const form = useId();
  const [name, setName] = useState(original ?? "");
  const [error, setError] = useState("");
  return (
    <>
      <form
        id={form}
        className="scroll-body form-fields"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const next = name.trim();
          if (!next) return setError("Введите название категории");
          if (
            categories.some(
              (item) => item !== original && item.toLowerCase() === next.toLowerCase(),
            )
          ) {
            return setError("Такая категория уже есть");
          }
          onSave(next);
        }}
      >
        <Field invalid={Boolean(error)}>
          <FieldLabel>Название категории</FieldLabel>
          <Input
            value={name}
            required
            onValueChange={(value) => {
              setName(value);
              setError("");
            }}
          />
          {error && <FieldError match>{error}</FieldError>}
        </Field>
        {original && !onDelete && (
          <p className="hint">
            Чтобы удалить категорию, сначала перенесите или удалите все её блюда.
          </p>
        )}
      </form>
      <EditorActions form={form} name={original} onDelete={onDelete} />
    </>
  );
}

export function Categories({ categories, dishes, setCategories, setDishes }: Props) {
  function move(index: number, step: number) {
    const next = [...categories];
    const [item] = next.splice(index, 1);
    next.splice(index + step, 0, item);
    setCategories(next);
  }

  return (
    <>
      <Editor
        title="Новая категория"
        trigger={
          <>
            <Plus size={20} />
            Добавить категорию
          </>
        }
      >
        {(close) => (
          <CategoryForm
            categories={categories}
            onSave={(name) => {
              setCategories([...categories, name]);
              close();
            }}
          />
        )}
      </Editor>
      <ul className="manage-list">
        {categories.map((name, index) => {
          const occupied = dishes.some((dish) => dish.category === name);
          return (
            <li key={name}>
              <Editor
                title="Изменить категорию"
                label={`Изменить категорию «${name}»`}
                trigger={
                  <>
                    <span>{name}</span>
                    <Pencil size={17} />
                  </>
                }
              >
                {(close) => (
                  <CategoryForm
                    original={name}
                    categories={categories}
                    onSave={(next) => {
                      setCategories(categories.map((item) => (item === name ? next : item)));
                      setDishes(
                        dishes.map((dish) =>
                          dish.category === name ? { ...dish, category: next } : dish,
                        ),
                      );
                      close();
                    }}
                    onDelete={
                      occupied
                        ? undefined
                        : () => {
                            setCategories(categories.filter((item) => item !== name));
                            close();
                          }
                    }
                  />
                )}
              </Editor>
              <Button
                className="icon-btn"
                aria-label={`Переместить «${name}» вверх`}
                disabled={index === 0}
                onClick={() => move(index, -1)}
              >
                <ArrowUp size={19} />
              </Button>
              <Button
                className="icon-btn"
                aria-label={`Переместить «${name}» вниз`}
                disabled={index === categories.length - 1}
                onClick={() => move(index, 1)}
              >
                <ArrowDown size={19} />
              </Button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
