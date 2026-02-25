import React from "react";
import { StyleSheet, View } from "react-native";

interface DiceFaceProps {
  value: number;
  size: number;
}

// Dot positions for each dice face (1-6), expressed as [row, col] on a 3x3 grid
const DOT_LAYOUTS: Record<number, [number, number][]> = {
  1: [[1, 1]],
  2: [
    [0, 2],
    [2, 0],
  ],
  3: [
    [0, 2],
    [1, 1],
    [2, 0],
  ],
  4: [
    [0, 0],
    [0, 2],
    [2, 0],
    [2, 2],
  ],
  5: [
    [0, 0],
    [0, 2],
    [1, 1],
    [2, 0],
    [2, 2],
  ],
  6: [
    [0, 0],
    [0, 2],
    [1, 0],
    [1, 2],
    [2, 0],
    [2, 2],
  ],
};

export default function DiceFace({ value, size }: DiceFaceProps) {
  const dotSize = size * 0.18;
  const padding = size * 0.15;
  const innerSize = size - padding * 2;
  const cellSize = innerSize / 3;
  const dots = DOT_LAYOUTS[value] || DOT_LAYOUTS[1];

  return (
    <View
      style={[
        styles.face,
        { width: size, height: size, borderRadius: size * 0.15 },
      ]}
    >
      {dots.map(([row, col], index) => (
        <View
          key={index}
          style={[
            styles.dot,
            {
              width: dotSize,
              height: dotSize,
              borderRadius: dotSize / 2,
              position: "absolute",
              top: padding + row * cellSize + (cellSize - dotSize) / 2,
              left: padding + col * cellSize + (cellSize - dotSize) / 2,
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  face: {
    backgroundColor: "#1E1E3A",
    borderWidth: 2,
    borderColor: "rgba(139, 92, 246, 0.4)",
    shadowColor: "#8B5CF6",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 10,
  },
  dot: {
    backgroundColor: "#FFFFFF",
    shadowColor: "#FFFFFF",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 4,
    elevation: 3,
  },
});
