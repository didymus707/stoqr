import { Colors } from "@/constants/theme";
import { Circle, Path } from "react-native-svg";

const c = Colors.light;

type Props = {
  onDark?: Boolean;
};

export const Robin = ({ onDark = false }: Props) => {
  const body = onDark ? c.onInverse : c.ink;
  const detail = onDark ? c.inverse : c.surfaceRaised;

  return (
    <>
      <Path
        d="M5.2 14.8L1.6 19C1.1 19.6 1.5 20.3 2.3 20.2L8.6 19.4Z"
        fill={body}
      />
      <Circle cx={11} cy={13.5} r={7} fill={body} />
      <Circle cx={15.2} cy={8.2} r={4.6} fill={body} />
      <Path
        d="M19.6 7.6L22.6 8.6L19.6 9.8Z"
        fill={body}
        stroke={body}
        strokeWidth={0.6}
        strokeLinejoin="round"
      />
      <Circle cx={16.2} cy={12.6} r={4.2} fill={c.accent} />
      <Circle cx={16.8} cy={7.3} r={0.95} fill={detail} />
      <Path
        d="M6.8 12.2Q8.6 17.4 13.6 17.6"
        fill="none"
        stroke={detail}
        strokeWidth={1.3}
        strokeLinecap="round"
      />
      <Path
        d="M10.4 20.3L10 22.6M13.2 20.3L13.5 22.6"
        fill="none"
        stroke={body}
        strokeWidth={1.3}
        strokeLinecap="round"
      />
    </>
  );
};
