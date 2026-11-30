export interface Item {
  title: string;
  href: string;
  icon: React.ReactNode;
  exact?: boolean;
  /** Live count after the title (e.g. the Inbox queue); owns its own a11y text. */
  badge?: React.ReactNode;
  menu?: Menu;
}

interface Group {
  label?: string;
  items: Item[];
}

export type Menu = Group[];

export const ROOT_MENU_HREF = "/";
