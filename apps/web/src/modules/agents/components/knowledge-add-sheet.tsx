"use client";

import { useTranslation } from "@workspace/i18n";
import { Icons } from "@workspace/ui-web/icons";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@workspace/ui-web/sheet";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui-web/tabs";

import { SOURCE_TABS } from "../lib/knowledge";
import { KnowledgeFilesTab } from "./knowledge-files-tab";
import { KnowledgeQaTab } from "./knowledge-qa-tab";
import { KnowledgeTextTab } from "./knowledge-text-tab";
import { KnowledgeWebsiteTab } from "./knowledge-website-tab";

import type { useKnowledgeUploads } from "../hooks/use-knowledge-uploads";
import type { useWebsiteReader } from "../hooks/use-website-reader";
import type { SourceTab } from "../lib/knowledge";
import type { KnowledgeSource } from "../lib/knowledge-api";
import type { RefObject } from "react";

const TAB_ICONS = {
  website: Icons.Globe2,
  files: Icons.FileText,
  text: Icons.StickyNote,
  qa: Icons.MessageCircleQuestion,
} as const;

/**
 * One place to add knowledge: website, files, text and Q&A. Every tab stays
 * mounted so a half-written text or Q&A is not lost by looking at another tab.
 */
export function KnowledgeAddSheet({
  open,
  onOpenChange,
  tab,
  onTabChange,
  orgId,
  agentId,
  sources,
  reader,
  uploads,
  returnFocusTo,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tab: SourceTab;
  onTabChange: (tab: SourceTab) => void;
  orgId: string;
  agentId: string;
  sources: readonly KnowledgeSource[];
  reader: ReturnType<typeof useWebsiteReader>;
  uploads: ReturnType<typeof useKnowledgeUploads>;
  /** The control that opened the sheet; focus goes back to it on close. */
  returnFocusTo: RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation("dashboard");

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        finalFocus={returnFocusTo}
        className="data-[side=left]:w-full data-[side=right]:w-full data-[side=left]:sm:max-w-lg data-[side=right]:sm:max-w-lg"
      >
        <SheetHeader className="pe-12">
          <SheetTitle className="font-heading text-lg">
            {t("agents.sources.sheet.title")}
          </SheetTitle>
          <SheetDescription>
            {t("agents.sources.sheet.description")}
          </SheetDescription>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto px-4 pb-6">
          <Tabs
            value={tab}
            onValueChange={(value) => onTabChange(value as SourceTab)}
          >
            <TabsList
              aria-label={t("agents.sources.sheet.tabsLabel")}
              className="grid h-auto w-full grid-cols-2 gap-1 sm:grid-cols-4"
            >
              {SOURCE_TABS.map((name) => {
                const Icon = TAB_ICONS[name];
                return (
                  <TabsTrigger
                    key={name}
                    value={name}
                    className="min-h-8 px-1.5"
                  >
                    <Icon aria-hidden className="hidden sm:block" />
                    {t(`agents.sources.tabs.${name}`)}
                  </TabsTrigger>
                );
              })}
            </TabsList>
            <TabsContent value="website" keepMounted className="pt-3">
              <KnowledgeWebsiteTab sources={sources} reader={reader} />
            </TabsContent>
            <TabsContent value="files" keepMounted className="pt-3">
              <KnowledgeFilesTab uploads={uploads} />
            </TabsContent>
            <TabsContent value="text" keepMounted className="pt-3">
              <KnowledgeTextTab
                orgId={orgId}
                agentId={agentId}
                onAdded={() => onOpenChange(false)}
              />
            </TabsContent>
            <TabsContent value="qa" keepMounted className="pt-3">
              <KnowledgeQaTab
                orgId={orgId}
                agentId={agentId}
                onAdded={() => onOpenChange(false)}
              />
            </TabsContent>
          </Tabs>
        </div>
      </SheetContent>
    </Sheet>
  );
}
