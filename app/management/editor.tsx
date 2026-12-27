import { useState, type ReactNode } from "react";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@ui-sdk/react/dialog";
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@ui-sdk/react/alert-dialog";
import { Button } from "@ui-sdk/react/button";
import { Trash2, X } from "lucide-react";

type EditorProps = {
  title: string;
  trigger: ReactNode;
  label?: string;
  children: (close: () => void) => ReactNode;
};

export function Editor({ title, trigger, label, children }: EditorProps) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger className={label ? "edit-row" : "action new-item"} aria-label={label}>
        {trigger}
      </DialogTrigger>
      <DialogBackdrop className="backdrop" />
      <DialogContent className="panel editor" initialFocus="content">
        <div className="panel-heading">
          <DialogTitle>{title}</DialogTitle>
          <DialogClose aria-label="Закрыть редактор" className="icon-btn">
            <X size={21} />
          </DialogClose>
        </div>
        {children(() => setOpen(false))}
      </DialogContent>
    </Dialog>
  );
}

export function EditorActions({
  form,
  name,
  onDelete,
}: {
  form: string;
  name?: string;
  onDelete?: () => void;
}) {
  return (
    <div className="editor-actions">
      {name && onDelete && (
        <AlertDialog
          onOpenChange={(open, details) => {
            if (!open && details.returnValue === "confirm") onDelete();
          }}
        >
          <AlertDialogTrigger className="icon-btn danger" aria-label={`Удалить «${name}»`}>
            <Trash2 size={20} />
          </AlertDialogTrigger>
          <AlertDialogBackdrop className="backdrop" />
          <AlertDialogContent className="panel confirmation">
            <AlertDialogTitle>Удалить «{name}»?</AlertDialogTitle>
            <AlertDialogDescription>
              Восстановить позицию после удаления невозможно.
            </AlertDialogDescription>
            <div className="confirm-actions">
              <AlertDialogClose className="action secondary">Отмена</AlertDialogClose>
              <AlertDialogClose
                value="confirm"
                className="action destructive"
                data-agent-confirm={`Удалить «${name}» без возможности восстановления`}
              >
                Удалить навсегда
              </AlertDialogClose>
            </div>
          </AlertDialogContent>
        </AlertDialog>
      )}
      <DialogClose className="action secondary">Отмена</DialogClose>
      <Button className="action" type="submit" form={form}>
        Сохранить
      </Button>
    </div>
  );
}
