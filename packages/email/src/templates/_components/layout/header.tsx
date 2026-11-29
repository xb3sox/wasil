import { Img, Text } from "react-email";

interface HeaderProps {
  readonly origin: string;
}

export const Header = ({ origin }: HeaderProps) => {
  return (
    <div className="mb-10 flex items-center gap-3">
      <Img
        src={`${origin}/images/logo.png`}
        alt="Wasil"
        height={45}
        width={45}
      />
      {/* oxlint-disable-next-line i18next/no-literal-string */}
      <Text className="m-0 text-2xl font-bold">Wasil</Text>
    </div>
  );
};
