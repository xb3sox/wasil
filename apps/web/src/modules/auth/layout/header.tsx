import React, { memo } from "react";

interface AuthHeaderProps {
  readonly title: React.ReactNode;
  readonly description: React.ReactNode;
}

export const AuthHeader = memo<AuthHeaderProps>(({ title, description }) => {
  return (
    <div className="space-y-3 border-be pb-5">
      <h1 className="font-heading text-3xl font-semibold sm:text-4xl">
        {title}
      </h1>
      <p className="text-muted-foreground text-sm">{description}</p>
    </div>
  );
});

AuthHeader.displayName = "AuthHeader";
