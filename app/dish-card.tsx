import Image from "next/image";
import { ChevronRight, X, type LucideIcon } from "lucide-react";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@ui-sdk/react/dialog";

import type { Dish } from "./demo-menu";

type Props = { dish: Dish; icon: LucideIcon; excerpt?: string; eager: boolean };

export function DishCard({ dish, icon: Icon, excerpt, eager }: Props) {
  return (
    <Dialog>
      <DialogTrigger className="dish-card" aria-label={`Открыть блюдо «${dish.name}»`}>
        <span className="dish-photo">
          <Image
            src={dish.photo}
            width={508}
            height={337}
            unoptimized
            alt=""
            loading={eager ? "eager" : "lazy"}
          />
        </span>
        <span className="dish-info">
          <span className="dish-name">{dish.name}</span>
          <span className="dish-category">{dish.category}</span>
          <ChevronRight className="dish-chevron" size={20} />
          {excerpt && <span className="excerpt">{excerpt}</span>}
        </span>
      </DialogTrigger>
      <DialogBackdrop className="backdrop" />
      <DialogContent className="panel dish-detail" initialFocus="content">
        <div className="detail-heading">
          <span>
            <Icon size={20} />
            {dish.category}
          </span>
          <DialogClose className="icon-btn" aria-label="Закрыть карточку">
            <X size={21} />
          </DialogClose>
        </div>
        <section className="scroll-body" tabIndex={0} aria-label="Описание блюда">
          <Image src={dish.photo} width={508} height={337} unoptimized alt={dish.name} />
          <div className="detail-text">
            <DialogTitle>{dish.name}</DialogTitle>
            <DialogDescription>{dish.description}</DialogDescription>
          </div>
        </section>
      </DialogContent>
    </Dialog>
  );
}
