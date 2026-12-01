import { useTranslation } from "@workspace/i18n";
import { isExternal } from "@workspace/shared/utils";
import { cn } from "@workspace/ui";
import { Icons } from "@workspace/ui-web/icons";
import {
  NavigationMenu,
  NavigationMenuList,
  NavigationMenuItem,
  NavigationMenuTrigger,
  NavigationMenuLink,
  NavigationMenuContent,
  navigationMenuTriggerStyle,
} from "@workspace/ui-web/navigation-menu";

import { TurboLink } from "~/modules/common/turbo-link";

import type { NavigationLinkItem, NavigationProps } from "./types";

export const Navigation = ({ links }: NavigationProps) => {
  // Explicit namespaces: calling the hook without any waits on every namespace
  // and lazy-loads the ones marketing pages do not ship. Labels are typed as
  // app-wide keys, so translate through the instance.
  const { i18n } = useTranslation(["common", "marketing"]);
  return (
    <NavigationMenu className="hidden lg:flex">
      <NavigationMenuList>
        {links.map((link) => (
          <NavigationMenuItem key={link.label}>
            {"href" in link ? (
              <NavigationMenuLink
                render={
                  <TurboLink
                    href={link.href}
                    className={navigationMenuTriggerStyle()}
                  >
                    {i18n.t(link.label)}
                  </TurboLink>
                }
              />
            ) : (
              <>
                <NavigationMenuTrigger>
                  {i18n.t(link.label)}
                </NavigationMenuTrigger>
                <NavigationMenuContent>
                  <ul className="w-80">
                    {link.items.map((item) => (
                      <li key={item.title}>
                        <Item {...item} />
                      </li>
                    ))}
                  </ul>
                </NavigationMenuContent>
              </>
            )}
          </NavigationMenuItem>
        ))}
      </NavigationMenuList>
    </NavigationMenu>
  );
};

export const Item = ({
  title,
  href,
  description,
  icon: Icon,
  ...props
}: React.ComponentProps<typeof TurboLink> & NavigationLinkItem) => {
  // Explicit namespaces: calling the hook without any waits on every namespace
  // and lazy-loads the ones marketing pages do not ship. Labels are typed as
  // app-wide keys, so translate through the instance.
  const { i18n } = useTranslation(["common", "marketing"]);
  return (
    <NavigationMenuLink
      render={
        <TurboLink
          {...props}
          href={href}
          {...(isExternal(href) && {
            target: "_blank",
            rel: "noopener noreferrer",
          })}
          className={cn("group", props.className)}
        >
          <div className="flex items-center gap-3 p-1 py-0.5 lg:py-1">
            <div className="bg-background flex size-10 shrink-0 items-center justify-center rounded-lg border transition-colors">
              <Icon className="text-muted-foreground group-hover:text-foreground size-5 shrink-0" />
            </div>
            <div className="w-full min-w-0">
              <span className="relative w-fit text-sm leading-none font-medium">
                {i18n.t(title)}
                {isExternal(href) && (
                  <Icons.ArrowUpRight className="ms-0.5 -mt-1 inline size-2.5 rtl:-scale-x-100" />
                )}
              </span>
              <p className="text-muted-foreground truncate text-sm leading-snug">
                {i18n.t(description)}
              </p>
            </div>
          </div>
        </TurboLink>
      }
    />
  );
};
