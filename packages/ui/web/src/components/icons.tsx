import * as Icons from "./icon-set";

export { Icons };

export type Icon = (typeof Icons)[keyof typeof Icons];
