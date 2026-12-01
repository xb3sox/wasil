import { usePathname } from "next/navigation";
import { useState } from "react";

import { getPathname, useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@workspace/ui-web/accordion";
import { buttonVariants } from "@workspace/ui-web/button";
import {
  NavigationMenu,
  NavigationMenuItem,
  NavigationMenuList,
  navigationMenuTriggerStyle,
} from "@workspace/ui-web/navigation-menu";
import { Sheet, SheetContent, SheetTrigger } from "@workspace/ui-web/sheet";

import { pathsConfig } from "~/config/paths";
import { TurboLink } from "~/modules/common/turbo-link";
import { CtaButton } from "~/modules/marketing/layout/cta-button";

import { Hamburger } from "./hamburger";
import { Item } from "./navigation";

import type { NavigationProps } from "./types";
import type { Session } from "~/lib/auth/client";

export const MobileNavigation = ({
  links,
  initialSession,
}: NavigationProps & {
  initialSession: Session | null;
}) => {
  // Explicit namespaces: calling the hook without any waits on every namespace
  // and lazy-loads the ones marketing pages do not ship. Labels are typed as
  // app-wide keys, so translate through the instance.
  const { i18n } = useTranslation(["common", "marketing"]);
  const pathname = usePathname();
  const homePath = getPathname({
    locale: i18n.language,
    path: pathsConfig.index,
  });
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={(props, state) => (
          <Hamburger open={state.open} className="lg:hidden" {...props} />
        )}
      />
      <SheetContent
        side="top"
        showCloseButton={false}
        className="z-30 rounded-b-md px-[1.7rem] pb-6 data-[side=top]:top-14 sm:px-8"
        overlay={{ className: "top-14 z-30" }}
      >
        <NavigationMenu className="w-full max-w-full py-2 [&>div]:w-full">
          <NavigationMenuList className="-mx-4 flex-col space-y-1">
            {links.map((link) => {
              // A native fragment jump activates :target and fires hashchange,
              // so deferred sections can render before the final scroll.
              const fragment =
                pathname === homePath &&
                "href" in link &&
                link.href.startsWith(`${pathsConfig.index}#`)
                  ? link.href.slice(pathsConfig.index.length)
                  : null;
              const Link = fragment ? "a" : TurboLink;

              return (
                <NavigationMenuItem key={link.label} className="w-full">
                  {"items" in link ? (
                    <Accordion>
                      <AccordionItem value="item-1">
                        <AccordionTrigger
                          className={cn(
                            navigationMenuTriggerStyle(),
                            "justify-between text-base font-medium hover:no-underline",
                          )}
                        >
                          {i18n.t(link.label)}
                        </AccordionTrigger>
                        <AccordionContent className="py-2 [&_a]:no-underline">
                          <ul className="flex flex-col">
                            {link.items.map((item) => (
                              <Item
                                key={item.title}
                                {...item}
                                onClick={() => setOpen(false)}
                              />
                            ))}
                          </ul>
                        </AccordionContent>
                      </AccordionItem>
                    </Accordion>
                  ) : (
                    <Link
                      href={fragment ?? link.href}
                      className={cn(
                        navigationMenuTriggerStyle(),
                        "w-full justify-start text-base font-medium",
                      )}
                      onClick={() => setOpen(false)}
                    >
                      {i18n.t(link.label)}
                    </Link>
                  )}
                </NavigationMenuItem>
              );
            })}
          </NavigationMenuList>
        </NavigationMenu>

        <div className="flex w-full flex-col gap-2">
          <TurboLink
            href={pathsConfig.auth.login}
            className={buttonVariants({ variant: "outline" })}
            onClick={() => setOpen(false)}
          >
            {i18n.t("marketing:nav.signIn")}
          </TurboLink>
          <CtaButton initialSession={initialSession} />
        </div>
      </SheetContent>
    </Sheet>
  );
};
