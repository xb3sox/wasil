import { PageHeader } from "./page-header";

interface SettingsHeadingProps {
  readonly title: string;
  readonly description?: string;
}

/** Settings pages use the shared page header (#287). */
export function SettingsHeading({ title, description }: SettingsHeadingProps) {
  return <PageHeader title={title} description={description} />;
}
