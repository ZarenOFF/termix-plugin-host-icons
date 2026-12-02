import { useState } from "react";
import { useTranslation } from "@termix-ssh/plugin-sdk/frontend";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  PluginIcon,
} from "@termix-ssh/plugin-sdk/ui";
import { OPEN_HELP_ACTION, invokePrivate, isViewFrame } from "./frame-bridge";

/** The component id, as manifest.json names it on the `help` user setting. */
export const HELP_FIELD_COMPONENT = "icon-help";

/** The memo lines, as keys under `help.` in the locale files. */
export const HELP_LINES = ["order", "rules", "badge"] as const;

/**
 * Compact dialog with the priority order memo. Mounted inside `shell.overlay`
 * when opened from a sandboxed settings view frame so the settings iframe
 * never resizes or shifts the fields below it.
 */
export function HelpDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        data-host-icons-dialog="sm"
        data-testid="help-memo"
        className="w-full"
      >
        <DialogHeader>
          <DialogTitle className="text-sm font-medium">
            {t("settings.user.help.label")}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {t("settings.user.help.order")}
          </DialogDescription>
        </DialogHeader>
        <ul className="flex flex-col gap-2 text-xs leading-snug list-disc pl-4">
          {HELP_LINES.map((line) => (
            <li key={line}>{t(`settings.user.help.${line}`)}</li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

/**
 * A help line at the top of the plugin's settings: "Priority order" with an
 * info icon. Clicking opens a compact dialog (delegated to `shell.overlay`
 * when running inside a view frame) so the settings list stays still.
 */
export function HelpField() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  const openHelp = () => {
    if (isViewFrame()) {
      void invokePrivate(OPEN_HELP_ACTION);
      return;
    }
    setOpen(true);
  };

  return (
    <div className="py-3 min-w-0 border-b border-border last:border-0">
      <button
        type="button"
        onClick={openHelp}
        className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground focus-visible:text-foreground rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <PluginIcon name="Info" aria-hidden className="size-4 shrink-0" />
        {t("settings.user.help.label")}
      </button>
      {open && <HelpDialog open onClose={() => setOpen(false)} />}
    </div>
  );
}
