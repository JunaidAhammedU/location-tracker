export interface Tool {
  id: string;
  name: string;
  description: string;
  icon: string; // SF Symbol name
  route: string; // Expo Router path
  gradientColors: [string, string];
}

export const tools: Tool[] = [
  {
    id: "dice-roller",
    name: "Dice Roller",
    description: "Roll a virtual die",
    icon: "dice.fill",
    route: "/tools/dice-roller",
    gradientColors: ["#8B5CF6", "#6D28D9"],
  },
  {
    id: "color-picker",
    name: "Color Picker",
    description: "Pick a random color",
    icon: "paintpalette.fill",
    route: "/tools/color-picker",
    gradientColors: ["#06B6D4", "#0891B2"],
  },
  {
    id: "km-tracker",
    name: "Track KM",
    description: "GPS distance tracker",
    icon: "location.fill",
    route: "/tools/km-tracker",
    gradientColors: ["#10B981", "#059669"],
  },
];
