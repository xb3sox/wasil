"use client";
// CommandPalette (ISSUE-059-B2) — global ⌘K/Ctrl+K launcher over the shadcn
// Dialog+Command kit. Sources share ONE config with the sidebar
// (shell/nav-config) so role gating and group labels can never drift between
// the two surfaces.
import * as React from "react";
import { useTheme } from "next-themes";
import {
  Bot,
  Languages,
  Moon,
  Radar,
  Search,
  Sun,
} from "lucide-react";
// Search stays imported: the topbar trigger below still uses it.
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { can, useApp } from "@/lib/store";
import { GROUP_LABEL, NAV, type NavItem } from "./shell/nav-config";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const PALETTE_GROUPS: NavItem["group"][] = ["work", "intelligence", "business", "admin"];

export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t, lang, setLang } = useI18n();
  const activeRole = useApp((s) => s.activeRole);
  const user = useApp((s) => s.user);
  const navigate = useApp((s) => s.navigate);
  const setAgentWizardOpen = useApp((s) => s.setAgentWizardOpen);
  const setMissionOpen = useApp((s) => s.setMissionOpen);
  const { resolvedTheme, setTheme } = useTheme();

  // Global shortcut lives in app-shell; this palette only renders the dialog.
  const run = React.useCallback(
    (fn: () => void) => {
      onOpenChange(false);
      fn();
    },
    [onOpenChange],
  );

  const isPlatformAdmin = !!user?.isPlatformAdmin;
  const navItems = NAV.filter((n) => can(activeRole, n.minRole) && (!n.requiresPlatformAdmin || isPlatformAdmin));
  const canManageAgents = can(activeRole, "AGENT_MANAGER");

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("cmd.open")}
      description={t("cmd.placeholder")}
      className="sm:max-w-lg"
    >
      {/* D34 kit contract: the new CommandDialog no longer wraps children in
          the cmdk <Command> root (the preset dropped `<Command>{children}`
          from the wrapper — consumers self-host it, like source-manager's
          Combobox does). Without the root, useCommandState crashes on open
          with "reading 'subscribe'" — the whole ⌘K surface died silently
          after the preset re-apply. Root restored HERE (consumer side, per
          the kit-structure-wins policy, D34/D35). */}
      <Command>
        {/* dir lives on <html> — cmdk renders fine in RTL; the input mirrors automatically. */}
        <CommandInput placeholder={t("cmd.placeholder")} />
        <CommandList className="scroll-slim">
        <CommandEmpty>{t("cmd.empty")}</CommandEmpty>

        {/* Quick actions. Language + theme are SESSION-level controls, not
            agent-management: every role can switch language/theme (the topbar
            buttons already do) — only the agent wizard stays role-gated. */}
        <CommandGroup heading={t("cmd.actions")}>
          {canManageAgents && (
            <CommandItem
              value={`action ${t("cmd.createAgent")} agent wizard`}
              onSelect={() => run(() => { navigate("agents"); setAgentWizardOpen(true); })}
            >
              <Bot aria-hidden />
              <span className="flex-1">
                <span className="block text-sm font-medium">{t("cmd.createAgent")}</span>
                <span className="block text-xs text-muted-foreground">{t("cmd.createAgentDesc")}</span>
              </span>
            </CommandItem>
          )}
          {/* Mission Control — platform-admin only (ISSUE-110 phase 2): the
              session sheet polls /api/mission, which 403s workspace users. */}
          {isPlatformAdmin && (
            <CommandItem
              value={`action ${t("cmd.openMission")} mission control status roadmap blockers risks`}
              onSelect={() => run(() => setMissionOpen(true))}
            >
              <Radar aria-hidden />
              <span className="flex-1">{t("cmd.openMission")}</span>
            </CommandItem>
          )}
          <CommandItem
            value={`action ${t("a11y.switchLang")} language ${lang}`}
            onSelect={() => run(() => setLang(lang === "ar" ? "en" : "ar"))}
          >
            <Languages aria-hidden />
            <span className="flex-1">{t("a11y.switchLang")}</span>
          </CommandItem>
          <CommandItem
            value={`action ${t("a11y.toggleTheme")} theme dark light`}
            onSelect={() => run(() => setTheme(resolvedTheme === "dark" ? "light" : "dark"))}
          >
            {resolvedTheme === "dark" ? <Sun aria-hidden /> : <Moon aria-hidden />}
            <span className="flex-1">{t("a11y.toggleTheme")}</span>
          </CommandItem>
        </CommandGroup>
        <CommandSeparator />

        {PALETTE_GROUPS.map((g) => {
          const gItems = navItems.filter((n) => n.group === g);
          if (!gItems.length) return null;
          return (
            <CommandGroup key={g} heading={t(GROUP_LABEL[g])}>
              {gItems.map((item) => (
                <CommandItem
                  key={item.view}
                  value={`nav ${t(item.labelKey)} ${item.view}`}
                  onSelect={() => run(() => navigate(item.view))}
                >
                  <item.icon aria-hidden />
                  <span className="flex-1">{t(item.labelKey)}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          );
        })}
        </CommandList>
      </Command>

      {/* Footer hints — kit Kbd; pure decoration but mirrors OS convention. (The redundant Search-icon + placeholder echo was dropped — the input already carries it; hints stay for the OS convention.) Non-interactive decoration, intentionally OUTSIDE the cmdk root. */}
      <div className={cn("flex items-center justify-end gap-2 border-t px-3 py-2 text-2xs text-muted-foreground")}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1" aria-hidden>
          <span className="flex items-center gap-1">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd>
            {t("cmd.hintNav")}
          </span>
          <span className="flex items-center gap-1">
            <Kbd>↵</Kbd>
            {t("cmd.hintSelect")}
          </span>
          <span className="flex items-center gap-1">
            <Kbd>esc</Kbd>
            {t("cmd.hintClose")}
          </span>
        </div>
      </div>
    </CommandDialog>
  );
}

/** Topbar trigger — kit outline Button with the ⌘K hint (icon-only on mobile).
 *  Was a hand-rolled <button> with a ring-2 focus ring; the kit Button owns
 *  the focus ring (ring-3), transitions and svg auto-sizing now (ISSUE-075). */
export function CommandPaletteTrigger({ onOpen }: { onOpen: () => void }) {
  const { t } = useI18n();
  return (
    <Button
      type="button"
      variant="outline"
      onClick={onOpen}
      aria-keyshortcuts="Meta+K Control+K"
      className="min-h-10 gap-2 bg-muted/40 px-2.5 text-muted-foreground hover:bg-accent hover:text-accent-foreground sm:min-h-9"
    >
      <Search aria-hidden />
      <span className="hidden md:inline">{t("cmd.placeholder")}</span>
      {/* dir=ltr pins ⌘K — bidi scrambles the ⌘/K order inside RTL layout.
          No aria-label on the trigger: the rendered content (placeholder +
          ⌘K) IS the accessible name — any custom label without the visible
          ⌘K trips label-content-name-mismatch (ISSUE-128); the shortcut is
          also carried by aria-keyshortcuts. */}
      <Kbd className="hidden md:inline-flex" dir="ltr">⌘K</Kbd>
    </Button>
  );
}

/** Global ⌘K / Ctrl+K binding — mounted once by app-shell. */
export function useCommandPaletteKey(onToggle: () => void) {
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onToggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onToggle]);
}
