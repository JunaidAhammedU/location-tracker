import { BorderRadius, Colors, Spacing } from "@/constants/theme";
import React from "react";
import { StyleSheet, Text, View } from "react-native";

interface StatCardProps {
    label: string;
    value: string;
    icon: string;
    color?: string;
}

export default function StatCard({
    label,
    value,
    icon,
    color = Colors.dark.accent,
}: StatCardProps) {
    return (
        <View style={styles.card}>
            <View style={[styles.iconBg, { backgroundColor: color + "20" }]}>
                <Text style={styles.icon}>{icon}</Text>
            </View>
            <Text style={styles.value}>{value}</Text>
            <Text style={styles.label}>{label}</Text>
        </View>
    );
}

const styles = StyleSheet.create({
    card: {
        flex: 1,
        backgroundColor: Colors.dark.surface,
        borderRadius: BorderRadius.lg,
        padding: Spacing.md,
        borderWidth: 1,
        borderColor: Colors.dark.border,
        alignItems: "center",
        gap: 6,
    },
    iconBg: {
        width: 36,
        height: 36,
        borderRadius: BorderRadius.md,
        justifyContent: "center",
        alignItems: "center",
    },
    icon: {
        fontSize: 18,
    },
    value: {
        fontSize: 18,
        fontWeight: "800",
        color: Colors.dark.text,
        letterSpacing: 0.5,
    },
    label: {
        fontSize: 10,
        fontWeight: "600",
        color: Colors.dark.textSecondary,
        letterSpacing: 1.5,
        textTransform: "uppercase",
    },
});
