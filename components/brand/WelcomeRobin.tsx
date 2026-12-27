import { Colors, Radius } from "@/constants/theme";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { G, Path, Rect } from "react-native-svg";
import { Robin } from "./Robin";

const c = Colors.light;

export const WelcomeRobin = () => {
  const { width } = useWindowDimensions();
  const card = Math.min(300, width - 96);

  return (
    <View
      style={[styles.card, { width: card, height: card }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={card * 0.79} height={card * 0.79} viewBox="0 6 236 236">
        {/* Cupboard and shelf */}
        <Rect
          x={20}
          y={78}
          width={196}
          height={146}
          rx={16}
          fill={c.surface}
          stroke={c.ink}
          strokeWidth={5}
        />
        <Rect x={22} y={146} width={192} height={5} fill={c.ink} />

        {/* Top shelf: jar, tin, box, small jar */}
        <Rect x={37} y={102} width={30} height={44} rx={8} fill={c.ink} />
        <Rect x={35} y={95} width={34} height={10} rx={3} fill={c.lineStrong} />
        <Rect
          x={42}
          y={116}
          width={20}
          height={14}
          rx={3}
          fill={c.surfaceRaised}
        />

        <Rect x={80} y={110} width={32} height={36} rx={5} fill={c.chart3} />
        <Rect x={80} y={121} width={32} height={12} fill={c.surfaceRaised} />

        <Rect x={122} y={90} width={36} height={56} rx={4} fill={c.ink} />
        <Rect
          x={128}
          y={100}
          width={24}
          height={18}
          rx={3}
          fill={c.surfaceRaised}
        />

        <Rect
          x={168}
          y={116}
          width={34}
          height={30}
          rx={8}
          fill={c.lineStrong}
        />
        <Rect x={172} y={110} width={26} height={8} rx={3} fill={c.ink} />

        {/* Bottom shelf: milk, bag, and the gap where something ran out */}
        <Rect
          x={40}
          y={172}
          width={34}
          height={48}
          rx={9}
          fill={c.surfaceRaised}
          stroke={c.ink}
          strokeWidth={3}
        />
        <Rect x={49} y={162} width={16} height={12} rx={3} fill={c.ink} />
        <Rect x={41.5} y={190} width={31} height={12} fill={c.ink} />

        <Path
          d="M88 220L92 176Q93 170 99 170L125 170Q131 170 132 176L136 220Z"
          fill={c.lineStrong}
        />
        <Rect x={95} y={164} width={34} height={10} rx={3} fill={c.chart3} />

        <Rect
          x={150}
          y={168}
          width={52}
          height={52}
          rx={9}
          fill="none"
          stroke={c.accent}
          strokeWidth={3}
          strokeDasharray="7 6"
        />

        {/* The robin, standing on top */}
        <G transform="translate(40 15.05) scale(2.6)">
          <Robin />
        </G>
      </Svg>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.surfaceRaised,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: Radius.hero + 8,
    transform: [{ rotate: "-4deg" }],
    shadowColor: c.ink,
    shadowOpacity: 0.1,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 24 },
    elevation: 6,
  },
});
