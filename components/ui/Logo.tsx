import { Text } from "./Text";
import Svg from "react-native-svg";
import { Robin } from "../brand/Robin";
import { Colors, Fonts } from "@/constants/theme";
import { StyleSheet, TextStyle, View } from "react-native";

const c = Colors.light;

type Props = {
  size?: number;
  variant?: "lockup" | "mark" | "wordmark";
};

export const Logo = ({ size = 40, variant = "lockup" }: Props) => {
  const wordStyle: TextStyle = {
    fontFamily: Fonts.display,
    fontSize: Math.round(size * 0.6),
    lineHeight: Math.round(size * 0.8),
    letterSpacing: -size * 0.012,
  };

  return (
    <View
      style={[styles.row, { gap: Math.round(size * 0.25) }]}
      accessible
      accessibilityRole="image"
      accessibilityLabel="Cupboard Robin"
    >
      {variant !== "wordmark" ? (
        <View
          style={[
            styles.tile,
            {
              width: size,
              height: size,
              borderRadius: Math.round(size * 0.27),
            },
          ]}
        >
          <Svg width={size * 0.66} height={size * 0.66} viewBox="0 0 24 24">
            <Robin onDark />
          </Svg>
        </View>
      ) : null}

      {variant !== "mark" ? (
        <Text style={wordStyle}>
          Cupboard
          <Text style={wordStyle} color={c.accent}>
            Robin
          </Text>
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  tile: {
    backgroundColor: c.inverse,
    alignItems: "center",
    justifyContent: "center",
  },
});
