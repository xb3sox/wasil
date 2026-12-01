interface SettingsHeadingProps {
  readonly title: string;
  readonly description?: string;
}

export function SettingsHeading({ title, description }: SettingsHeadingProps) {
  return (
    <header className="space-y-2">
      <h1 className="font-heading text-2xl font-semibold sm:text-3xl">
        {title}
      </h1>
      {description && (
        <p className="text-muted-foreground text-sm">{description}</p>
      )}
    </header>
  );
}
