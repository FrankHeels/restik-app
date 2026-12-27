import { useId, useState } from "react";
import Image from "next/image";
import { Field, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { FileInput, FileInputTrigger } from "@ui-sdk/react/file-input";
import { Input } from "@ui-sdk/react/input";
import { Select, SelectContent, SelectTrigger, SelectValue } from "@ui-sdk/react/select";
import { Textarea } from "@ui-sdk/react/textarea";
import { ImagePlus } from "lucide-react";
import type { Dish } from "../demo-menu";
import { EditorActions } from "./editor";

export function CategoryPicker({
  categories,
  value,
  onChange,
  invalid,
  dishName,
}: {
  categories: string[];
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  dishName?: string;
}) {
  return (
    <Field invalid={invalid}>
      <FieldLabel>
        Категория{dishName && <span className="sr-only"> для «{dishName}»</span>}
      </FieldLabel>
      <Select
        items={categories}
        value={value || null}
        required
        placeholder="Выберите категорию"
        onValueChange={(next) => onChange(next ?? "")}
      >
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="category-options" />
      </Select>
      {invalid && <FieldError match>Выберите категорию</FieldError>}
    </Field>
  );
}

type Props = {
  dish?: Dish;
  categories: string[];
  onSave: (value: Dish) => void;
  onDelete?: () => void;
};

let nextPreviewDishId = 1;

export function DishForm({ dish, categories, onSave, onDelete }: Props) {
  const form = useId();
  const [name, setName] = useState(dish?.name ?? "");
  const [category, setCategory] = useState(dish?.category ?? "");
  const [description, setDescription] = useState(dish?.description ?? "");
  const [photo, setPhoto] = useState(dish?.photo ?? "");
  const [attempted, setAttempted] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [loading, setLoading] = useState(false);

  function choosePhoto([file]: File[]) {
    if (!file) return;
    const reader = new FileReader();
    setLoading(true);
    setPhotoError("");
    reader.onload = () => setPhoto(String(reader.result));
    reader.onerror = () => setPhotoError("Не удалось прочитать фото");
    reader.onloadend = () => setLoading(false);
    reader.readAsDataURL(file);
  }

  return (
    <>
      <form
        id={form}
        className="scroll-body form-fields"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setAttempted(true);
          if (!name.trim() || !category || !description.trim() || !photo || loading || photoError)
            return;
          const id = dish?.id ?? `preview-dish-${nextPreviewDishId++}`;
          onSave({ id, name: name.trim(), category, description, photo });
        }}
      >
        <Field invalid={Boolean(photoError) || (attempted && !photo)}>
          <FieldLabel>Фотография блюда</FieldLabel>
          <div className="photo-field">
            {photo && (
              <Image src={photo} unoptimized alt="Предпросмотр фото" width={76} height={66} />
            )}
            <FileInput
              accept="image/*"
              onValueChange={choosePhoto}
              disabled={loading}
              onReject={() => setPhotoError("Выберите файл изображения")}
            >
              <FileInputTrigger className="action secondary">
                <ImagePlus size={19} /> {photo ? "Заменить фото" : "Выбрать фото"}
              </FileInputTrigger>
            </FileInput>
          </div>
          {(photoError || (attempted && !photo)) && (
            <FieldError match>{photoError || "Добавьте фотографию"}</FieldError>
          )}
        </Field>
        <Field invalid={attempted && !name.trim()}>
          <FieldLabel>Название блюда</FieldLabel>
          <Input
            value={name}
            onValueChange={setName}
            placeholder="Например, тыквенный суп"
            required
          />
          {attempted && !name.trim() && <FieldError match>Введите название блюда</FieldError>}
        </Field>
        <CategoryPicker
          categories={categories}
          value={category}
          onChange={setCategory}
          invalid={attempted && !category}
        />
        <Field invalid={attempted && !description.trim()}>
          <FieldLabel>Описание</FieldLabel>
          <Textarea
            value={description}
            onValueChange={setDescription}
            placeholder="Полный текст для заучивания"
            rows={5}
            required
          />
          {attempted && !description.trim() && <FieldError match>Добавьте описание</FieldError>}
        </Field>
      </form>
      <EditorActions form={form} name={dish?.name} onDelete={onDelete} />
    </>
  );
}
