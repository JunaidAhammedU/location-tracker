import { Colors } from "@/constants/theme";
import { Stack } from "expo-router";

export default function ToolsLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: {
          backgroundColor: Colors.dark.background,
        },
        headerTintColor: Colors.dark.text,
        headerTitleStyle: {
          fontWeight: "700",
        },
        contentStyle: {
          backgroundColor: Colors.dark.background,
        },
        headerShadowVisible: false,
      }}
    >
      <Stack.Screen
        name="dice-roller"
        options={{
          headerShown: false,
          animation: "fade",
          animationDuration: 300,
        }}
      />
      <Stack.Screen
        name="color-picker"
        options={{
          headerShown: false,
          animation: "fade",
          animationDuration: 300,
        }}
      />
      <Stack.Screen
        name="km-tracker"
        options={{
          headerShown: false,
          animation: "fade",
          animationDuration: 300,
        }}
      />
    </Stack>
  );
}
