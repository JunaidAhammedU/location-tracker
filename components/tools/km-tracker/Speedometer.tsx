import React, { useEffect, useMemo } from "react";
import { Dimensions, StyleSheet, Text, View } from "react-native";
import Animated, {
    useAnimatedStyle,
    useSharedValue,
    withSpring,
} from "react-native-reanimated";
import Svg, { Circle, Line, Path } from "react-native-svg";

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const SIZE = Math.min(SCREEN_WIDTH - 48, 320);
const CENTER = SIZE / 2;
const RADIUS = SIZE / 2 - 24;
const STROKE_WIDTH = 10;

// Arc from 135° to 405° (270° sweep)
const START_ANGLE = 135;
const END_ANGLE = 405;
const SWEEP = END_ANGLE - START_ANGLE;

const AnimatedLine = Animated.createAnimatedComponent(Line);

function polarToCartesian(angle: number, r: number) {
    const rad = (angle * Math.PI) / 180;
    return {
        x: CENTER + r * Math.cos(rad),
        y: CENTER + r * Math.sin(rad),
    };
}

function describeArc(startAngle: number, endAngle: number, r: number) {
    const start = polarToCartesian(startAngle, r);
    const end = polarToCartesian(endAngle, r);
    const largeArc = endAngle - startAngle > 180 ? 1 : 0;
    return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y}`;
}

// Speed zones with colors
const ZONES = [
    { from: 0, to: 30, color: "#10B981" }, // Green - slow
    { from: 30, to: 60, color: "#F59E0B" }, // Yellow - medium
    { from: 60, to: 100, color: "#EF4444" }, // Red - fast
    { from: 100, to: 150, color: "#DC2626" }, // Deep red - very fast
];

interface SpeedometerProps {
    speed: number; // km/h
    maxSpeed?: number;
    isTracking: boolean;
}

export default function Speedometer({
    speed,
    maxSpeed = 150,
    isTracking,
}: SpeedometerProps) {
    const clampedSpeed = Math.min(Math.max(speed, 0), maxSpeed);
    const needleAngle = START_ANGLE + (clampedSpeed / maxSpeed) * SWEEP;

    // Drive needle rotation via shared value for Android compatibility
    const needleRotation = useSharedValue(needleAngle);

    useEffect(() => {
        needleRotation.value = withSpring(needleAngle, {
            damping: 15,
            stiffness: 80,
            mass: 0.8,
        });
    }, [needleAngle]);

    // Generate tick marks
    const ticks = useMemo(() => {
        const marks: React.JSX.Element[] = [];
        const numMajorTicks = 6; // 0, 30, 60, 90, 120, 150
        const numMinorTicks = 30;

        // Minor ticks
        for (let i = 0; i <= numMinorTicks; i++) {
            const angle = START_ANGLE + (i / numMinorTicks) * SWEEP;
            const outer = polarToCartesian(angle, RADIUS - 2);
            const inner = polarToCartesian(angle, RADIUS - 10);
            marks.push(
                <Line
                    key={`minor-${i}`}
                    x1={outer.x}
                    y1={outer.y}
                    x2={inner.x}
                    y2={inner.y}
                    stroke="rgba(255,255,255,0.15)"
                    strokeWidth={1}
                />,
            );
        }

        // Major ticks with labels
        for (let i = 0; i <= numMajorTicks; i++) {
            const angle = START_ANGLE + (i / numMajorTicks) * SWEEP;
            const outer = polarToCartesian(angle, RADIUS - 2);
            const inner = polarToCartesian(angle, RADIUS - 18);
            const labelPos = polarToCartesian(angle, RADIUS - 32);
            const value = Math.round((i / numMajorTicks) * maxSpeed);

            marks.push(
                <Line
                    key={`major-${i}`}
                    x1={outer.x}
                    y1={outer.y}
                    x2={inner.x}
                    y2={inner.y}
                    stroke="rgba(255,255,255,0.5)"
                    strokeWidth={2.5}
                    strokeLinecap="round"
                />,
            );

            marks.push(
                <Text
                    key={`label-${i}`}
                    style={[
                        styles.tickLabel,
                        {
                            position: "absolute",
                            left: labelPos.x - 14,
                            top: labelPos.y - 7,
                            width: 28,
                        },
                    ]}
                >
                    {value}
                </Text>,
            );
        }

        return marks;
    }, [maxSpeed]);

    // Zone arcs
    const zoneArcs = useMemo(() => {
        return ZONES.filter((z) => z.from < maxSpeed).map((zone, i) => {
            const fromClamped = Math.max(zone.from, 0);
            const toClamped = Math.min(zone.to, maxSpeed);
            const fromAngle = START_ANGLE + (fromClamped / maxSpeed) * SWEEP;
            const toAngle = START_ANGLE + (toClamped / maxSpeed) * SWEEP;
            return (
                <Path
                    key={`zone-${i}`}
                    d={describeArc(fromAngle, toAngle, RADIUS)}
                    fill="none"
                    stroke={zone.color}
                    strokeWidth={STROKE_WIDTH}
                    strokeLinecap="round"
                    opacity={0.3}
                />
            );
        });
    }, [maxSpeed]);

    // Active arc (filled based on current speed)
    const activeArc = useMemo(() => {
        if (clampedSpeed <= 0) return null;
        const currentColor =
            ZONES.find((z) => clampedSpeed >= z.from && clampedSpeed <= z.to)
                ?.color || ZONES[0].color;
        const endAng = START_ANGLE + (clampedSpeed / maxSpeed) * SWEEP;
        return (
            <Path
                d={describeArc(START_ANGLE, endAng, RADIUS)}
                fill="none"
                stroke={currentColor}
                strokeWidth={STROKE_WIDTH}
                strokeLinecap="round"
                opacity={0.9}
            />
        );
    }, [clampedSpeed, maxSpeed]);

    // Needle animated style — read shared value (number) on UI thread
    const needleStyle = useAnimatedStyle(() => {
        return {
            transform: [
                { translateX: CENTER },
                { translateY: CENTER },
                { rotate: `${needleRotation.value}deg` },
                { translateX: -CENTER },
                { translateY: -CENTER },
            ],
        };
    });

    const currentColor =
        ZONES.find(
            (z) => clampedSpeed >= z.from && clampedSpeed <= z.to,
        )?.color || ZONES[0].color;

    return (
        <View style={styles.container}>
            <View style={[styles.gaugeContainer, { width: SIZE, height: SIZE }]}>
                {/* Background glow */}
                {isTracking && (
                    <View
                        style={[
                            styles.glow,
                            {
                                backgroundColor: currentColor,
                                width: SIZE * 0.6,
                                height: SIZE * 0.6,
                                borderRadius: SIZE * 0.3,
                                top: SIZE * 0.2,
                                left: SIZE * 0.2,
                            },
                        ]}
                    />
                )}

                <Svg width={SIZE} height={SIZE}>
                    {/* Background track */}
                    <Path
                        d={describeArc(START_ANGLE, END_ANGLE, RADIUS)}
                        fill="none"
                        stroke="rgba(255,255,255,0.08)"
                        strokeWidth={STROKE_WIDTH + 4}
                        strokeLinecap="round"
                    />

                    {/* Zone arcs */}
                    {zoneArcs}

                    {/* Active arc */}
                    {activeArc}

                    {/* Center circle */}
                    <Circle
                        cx={CENTER}
                        cy={CENTER}
                        r={12}
                        fill={isTracking ? currentColor : "rgba(255,255,255,0.2)"}
                    />
                    <Circle
                        cx={CENTER}
                        cy={CENTER}
                        r={6}
                        fill="#0A0A0F"
                    />

                    {/* Tick marks (SVG lines) */}
                    {ticks.filter(
                        (t) => t.type === Line || (t as any).type === AnimatedLine,
                    )}
                </Svg>

                {/* Tick labels (React Native Text) */}
                {ticks.filter((t) => t.type === Text)}

                {/* Animated needle */}
                <Animated.View
                    style={[StyleSheet.absoluteFill, needleStyle]}
                    pointerEvents="none"
                >
                    <Svg width={SIZE} height={SIZE}>
                        <Line
                            x1={CENTER}
                            y1={CENTER}
                            x2={CENTER + RADIUS - 24}
                            y2={CENTER}
                            stroke={isTracking ? currentColor : "rgba(255,255,255,0.4)"}
                            strokeWidth={3}
                            strokeLinecap="round"
                        />
                    </Svg>
                </Animated.View>

                {/* Center speed display */}
                <View style={styles.centerDisplay}>
                    <Text style={[styles.speedValue, isTracking && { color: currentColor }]}>
                        {Math.round(clampedSpeed)}
                    </Text>
                    <Text style={styles.speedUnit}>km/h</Text>
                </View>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        alignItems: "center",
        justifyContent: "center",
    },
    gaugeContainer: {
        position: "relative",
        alignItems: "center",
        justifyContent: "center",
    },
    glow: {
        position: "absolute",
        opacity: 0.1,
    },
    tickLabel: {
        fontSize: 10,
        fontWeight: "700",
        color: "rgba(255,255,255,0.4)",
        textAlign: "center",
    },
    centerDisplay: {
        position: "absolute",
        alignItems: "center",
        justifyContent: "center",
        top: "55%",
    },
    speedValue: {
        fontSize: 42,
        fontWeight: "900",
        color: "rgba(255,255,255,0.9)",
        letterSpacing: 1,
    },
    speedUnit: {
        fontSize: 13,
        fontWeight: "600",
        color: "rgba(255,255,255,0.4)",
        letterSpacing: 2,
        marginTop: -4,
    },
});
