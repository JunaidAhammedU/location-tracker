import Speedometer from "@/components/tools/km-tracker/Speedometer";
import StatCard from "@/components/tools/km-tracker/StatCard";
import { BorderRadius, Colors, Spacing } from "@/constants/theme";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
    Alert,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from "react-native";
import Animated, {
    Easing,
    useAnimatedStyle,
    useSharedValue,
    withRepeat,
    withSequence,
    withSpring,
    withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
    checkLocationServices,
    clearActiveSession,
    formatDistance,
    formatDuration,
    formatSpeed,
    haversineDistance,
    isValidPoint,
    loadActiveSession,
    locationToPoint,
    requestLocationPermissions,
    saveActiveSession,
    savePastSession,
    setBackgroundLocationCallback,
    showAndroidBackgroundWarning,
    startBackgroundTracking,
    startForegroundWatch,
    stopBackgroundTracking,
    type TrackingSession
} from "@/services/km-tracker";

// ─── Main Screen ────────────────────────────────────────────────
export default function KMTrackerScreen() {
    const router = useRouter();
    const insets = useSafeAreaInsets();

    // Tracking state
    const [isTracking, setIsTracking] = useState(false);
    const [isPaused, setIsPaused] = useState(false);
    const [session, setSession] = useState<TrackingSession | null>(null);
    const [currentSpeed, setCurrentSpeed] = useState(0);
    const [maxSpeed, setMaxSpeed] = useState(0);
    const [elapsed, setElapsed] = useState("00:00");

    // Refs for mutable state in callbacks
    const sessionRef = useRef<TrackingSession | null>(null);
    const watchRef = useRef<Location.LocationSubscription | null>(null);
    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const saveIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const pausedRef = useRef(false);

    // Animation values
    const pulseScale = useSharedValue(1);
    const buttonScale = useSharedValue(1);
    const ringRotation = useSharedValue(0);

    // ── Restore active session on mount ────────────────────────────
    useEffect(() => {
        (async () => {
            const saved = await loadActiveSession();
            if (saved && !saved.endTime) {
                // There was an active session - offer to resume
                Alert.alert(
                    "Resume Tracking?",
                    `You have an unfinished session (${formatDistance(saved.totalDistanceKm)}). Would you like to resume?`,
                    [
                        {
                            text: "Discard",
                            style: "destructive",
                            onPress: () => clearActiveSession(),
                        },
                        {
                            text: "Resume",
                            onPress: async () => {
                                setSession(saved);
                                sessionRef.current = saved;
                                setMaxSpeed(saved.maxSpeedKmh);
                                // Resume with foreground-only; background not re-requested
                                await startTrackingInternal(false);
                            },
                        },
                    ],
                );
            }
        })();

        return () => {
            // Cleanup on unmount
            cleanup();
        };
    }, []);

    // ── Pulse animation for tracking indicator ─────────────────────
    useEffect(() => {
        if (isTracking && !isPaused) {
            pulseScale.value = withRepeat(
                withSequence(
                    withTiming(1.15, { duration: 1000, easing: Easing.inOut(Easing.ease) }),
                    withTiming(1, { duration: 1000, easing: Easing.inOut(Easing.ease) }),
                ),
                -1,
                true,
            );
            ringRotation.value = withRepeat(
                withTiming(360, { duration: 8000, easing: Easing.linear }),
                -1,
                false,
            );
        } else {
            pulseScale.value = withTiming(1, { duration: 300 });
            ringRotation.value = withTiming(ringRotation.value, { duration: 0 });
        }
    }, [isTracking, isPaused]);

    // ── Timer for elapsed display ──────────────────────────────────
    useEffect(() => {
        if (isTracking && !isPaused && session) {
            timerRef.current = setInterval(() => {
                setElapsed(formatDuration(session.startTime));
            }, 1000);
        }
        return () => {
            if (timerRef.current) clearInterval(timerRef.current);
        };
    }, [isTracking, isPaused, session]);

    // ── Cleanup helper ─────────────────────────────────────────────
    const cleanup = useCallback(() => {
        if (watchRef.current) {
            watchRef.current.remove();
            watchRef.current = null;
        }
        if (timerRef.current) {
            clearInterval(timerRef.current);
            timerRef.current = null;
        }
        if (saveIntervalRef.current) {
            clearInterval(saveIntervalRef.current);
            saveIntervalRef.current = null;
        }
        setBackgroundLocationCallback(null);
        stopBackgroundTracking();
    }, []);

    // ── Process new location ───────────────────────────────────────
    const processLocation = useCallback(
        (location: Location.LocationObject) => {
            if (pausedRef.current) return;

            const currentSession = sessionRef.current;
            if (!currentSession) return;

            const lastPoint =
                currentSession.points.length > 0
                    ? currentSession.points[currentSession.points.length - 1]
                    : null;

            // Filter invalid points
            if (!isValidPoint(location, lastPoint)) {
                // Still update speed display even for filtered points
                const speed = formatSpeed(location.coords.speed);
                setCurrentSpeed(speed);
                return;
            }

            const newPoint = locationToPoint(location);
            const speed = formatSpeed(location.coords.speed);
            setCurrentSpeed(speed);

            // Calculate distance from last point
            let addedDistance = 0;
            if (lastPoint) {
                addedDistance =
                    haversineDistance(
                        lastPoint.latitude,
                        lastPoint.longitude,
                        newPoint.latitude,
                        newPoint.longitude,
                    ) / 1000; // Convert to km
            }

            // Update session
            const updatedSession: TrackingSession = {
                ...currentSession,
                points: [...currentSession.points, newPoint],
                totalDistanceKm: currentSession.totalDistanceKm + addedDistance,
                maxSpeedKmh: Math.max(currentSession.maxSpeedKmh, speed),
                avgSpeedKmh:
                    currentSession.totalDistanceKm + addedDistance > 0
                        ? ((currentSession.totalDistanceKm + addedDistance) /
                            ((Date.now() - currentSession.startTime) / 3600000))
                        : 0,
            };

            sessionRef.current = updatedSession;
            setSession({ ...updatedSession });
            setMaxSpeed(Math.max(maxSpeed, speed));
        },
        [maxSpeed],
    );

    // ── Start tracking (internal) ──────────────────────────────────
    const startTrackingInternal = useCallback(async (hasBackgroundPermission = false) => {
        try {
            // Start foreground watch
            const subscription = await startForegroundWatch((location) => {
                processLocation(location);
            });
            watchRef.current = subscription;

            // Start background tracking only if permission was granted
            if (hasBackgroundPermission) {
                const bgStarted = await startBackgroundTracking();
                if (bgStarted) {
                    setBackgroundLocationCallback((locations) => {
                        for (const loc of locations) {
                            processLocation(loc);
                        }
                    });
                }
            }

            // Auto-save every 10 seconds
            saveIntervalRef.current = setInterval(() => {
                if (sessionRef.current) {
                    saveActiveSession(sessionRef.current);
                }
            }, 10000);

            setIsTracking(true);
            setIsPaused(false);
            pausedRef.current = false;
        } catch (e) {
            console.error("Failed to start tracking:", e);
            Alert.alert("Error", "Failed to start location tracking. Please try again.");
        }
    }, [processLocation]);

    // ── Start tracking (public) ────────────────────────────────────
    const handleStart = useCallback(async () => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
        buttonScale.value = withSequence(
            withTiming(0.92, { duration: 80 }),
            withSpring(1, { damping: 8, stiffness: 300 }),
        );

        // Check location services
        const servicesEnabled = await checkLocationServices();
        if (!servicesEnabled) return;

        // Request permissions
        const permissions = await requestLocationPermissions();
        if (!permissions.foreground) return;

        // Show Android OEM warning on first start
        if (Platform.OS === "android" && !permissions.background) {
            showAndroidBackgroundWarning();
        }

        // Create new session
        const newSession: TrackingSession = {
            id: Date.now().toString(),
            startTime: Date.now(),
            endTime: null,
            totalDistanceKm: 0,
            points: [],
            maxSpeedKmh: 0,
            avgSpeedKmh: 0,
        };

        setSession(newSession);
        sessionRef.current = newSession;
        setCurrentSpeed(0);
        setMaxSpeed(0);
        await saveActiveSession(newSession);

        await startTrackingInternal(permissions.background);
    }, [startTrackingInternal, buttonScale]);

    // ── Stop tracking ──────────────────────────────────────────────
    const handleStop = useCallback(async () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        buttonScale.value = withSequence(
            withTiming(0.92, { duration: 80 }),
            withSpring(1, { damping: 8, stiffness: 300 }),
        );

        Alert.alert(
            "Stop Tracking?",
            "Are you sure you want to stop tracking?",
            [
                { text: "Cancel", style: "cancel" },
                {
                    text: "Stop",
                    style: "destructive",
                    onPress: async () => {
                        cleanup();
                        setIsTracking(false);
                        setCurrentSpeed(0);

                        if (sessionRef.current) {
                            const finalSession: TrackingSession = {
                                ...sessionRef.current,
                                endTime: Date.now(),
                            };
                            await savePastSession(finalSession);
                            await clearActiveSession();
                            setSession(finalSession);
                            sessionRef.current = null;

                            Haptics.notificationAsync(
                                Haptics.NotificationFeedbackType.Success,
                            );
                        }
                    },
                },
            ],
        );
    }, [cleanup, buttonScale]);

    // ── Pause / Resume ─────────────────────────────────────────────
    const handlePauseResume = useCallback(() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        if (isPaused) {
            pausedRef.current = false;
            setIsPaused(false);
        } else {
            pausedRef.current = true;
            setIsPaused(true);
            setCurrentSpeed(0);
        }
    }, [isPaused]);

    // ── Reset ──────────────────────────────────────────────────────
    const handleReset = useCallback(() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        setSession(null);
        sessionRef.current = null;
        setCurrentSpeed(0);
        setMaxSpeed(0);
        setElapsed("00:00");
        clearActiveSession();
    }, []);

    // ── Animated styles ────────────────────────────────────────────
    const pulseStyle = useAnimatedStyle(() => ({
        transform: [{ scale: pulseScale.value }],
    }));

    const btnStyle = useAnimatedStyle(() => ({
        transform: [{ scale: buttonScale.value }],
    }));

    const ringStyle = useAnimatedStyle(() => ({
        transform: [{ rotate: `${ringRotation.value}deg` }],
    }));

    // ── Derived display values ─────────────────────────────────────
    const distanceDisplay = session
        ? formatDistance(session.totalDistanceKm)
        : "0.00";
    const isSessionComplete = session?.endTime !== null && session?.endTime !== undefined;

    return (
        <View style={[styles.container, { paddingTop: insets.top }]}>
            {/* Header */}
            <View style={styles.header}>
                <Pressable
                    style={styles.backBtn}
                    onPress={() => router.back()}
                    hitSlop={20}
                >
                    <Text style={styles.backIcon}>←</Text>
                </Pressable>
                <Text style={styles.title}>Track KM</Text>
                <View style={styles.headerRight}>
                    {isTracking && (
                        <Animated.View style={[styles.liveIndicator, pulseStyle]}>
                            <View style={styles.liveDot} />
                            <Text style={styles.liveText}>LIVE</Text>
                        </Animated.View>
                    )}
                </View>
            </View>

            <ScrollView
                contentContainerStyle={[
                    styles.scroll,
                    { paddingBottom: insets.bottom + 100 },
                ]}
                showsVerticalScrollIndicator={false}
            >
                {/* Speedometer */}
                <View style={styles.speedometerSection}>
                    {isTracking && !isPaused && (
                        <Animated.View style={[styles.outerRing, ringStyle]}>
                            <View style={styles.outerRingInner} />
                        </Animated.View>
                    )}
                    <Speedometer
                        speed={currentSpeed}
                        maxSpeed={150}
                        isTracking={isTracking && !isPaused}
                    />
                </View>

                {/* Distance Display */}
                <View style={styles.distanceSection}>
                    <Text style={styles.distanceLabel}>TOTAL DISTANCE</Text>
                    <Text style={styles.distanceValue}>{distanceDisplay}</Text>
                    {session && (
                        <Text style={styles.elapsedText}>⏱ {elapsed}</Text>
                    )}
                </View>

                {/* Stats Grid */}
                <View style={styles.statsGrid}>
                    <StatCard
                        label="Speed"
                        value={`${Math.round(currentSpeed)}`}
                        icon="⚡"
                        color="#F59E0B"
                    />
                    <StatCard
                        label="Max Speed"
                        value={`${Math.round(maxSpeed)}`}
                        icon="🔥"
                        color="#EF4444"
                    />
                    <StatCard
                        label="Points"
                        value={`${session?.points.length || 0}`}
                        icon="📍"
                        color="#06B6D4"
                    />
                </View>

                {/* Avg Speed */}
                {session && session.totalDistanceKm > 0 && (
                    <View style={styles.avgContainer}>
                        <View style={styles.avgCard}>
                            <Text style={styles.avgLabel}>AVERAGE SPEED</Text>
                            <Text style={styles.avgValue}>
                                {session.avgSpeedKmh.toFixed(1)} km/h
                            </Text>
                        </View>
                    </View>
                )}

                {/* Session Complete Banner */}
                {isSessionComplete && session && (
                    <View style={styles.completeBanner}>
                        <Text style={styles.completeEmoji}>🏁</Text>
                        <Text style={styles.completeTitle}>Session Complete!</Text>
                        <Text style={styles.completeSubtitle}>
                            You traveled {formatDistance(session.totalDistanceKm)} in{" "}
                            {formatDuration(session.startTime, session.endTime!)}
                        </Text>
                        <Pressable style={styles.resetBtn} onPress={handleReset}>
                            <Text style={styles.resetBtnText}>New Session</Text>
                        </Pressable>
                    </View>
                )}
            </ScrollView>

            {/* Bottom Action Buttons */}
            {!isSessionComplete && (
                <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 16 }]}>
                    {!isTracking ? (
                        <Pressable onPress={handleStart}>
                            <Animated.View style={[styles.startBtn, btnStyle]}>
                                <Text style={styles.startBtnIcon}>▶</Text>
                                <Text style={styles.startBtnText}>START TRACKING</Text>
                            </Animated.View>
                        </Pressable>
                    ) : (
                        <View style={styles.controlRow}>
                            <Pressable
                                style={styles.pauseBtn}
                                onPress={handlePauseResume}
                            >
                                <Text style={styles.pauseBtnIcon}>
                                    {isPaused ? "▶" : "⏸"}
                                </Text>
                                <Text style={styles.pauseBtnText}>
                                    {isPaused ? "RESUME" : "PAUSE"}
                                </Text>
                            </Pressable>
                            <Pressable onPress={handleStop}>
                                <Animated.View style={[styles.stopBtn, btnStyle]}>
                                    <Text style={styles.stopBtnIcon}>⏹</Text>
                                    <Text style={styles.stopBtnText}>STOP</Text>
                                </Animated.View>
                            </Pressable>
                        </View>
                    )}
                </View>
            )}
        </View>
    );
}

// ─── Styles ─────────────────────────────────────────────────────
const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: Colors.dark.background,
    },
    header: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingHorizontal: Spacing.lg,
        paddingVertical: Spacing.md,
    },
    backBtn: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: Colors.dark.surface,
        justifyContent: "center",
        alignItems: "center",
        borderWidth: 1,
        borderColor: Colors.dark.border,
    },
    backIcon: {
        fontSize: 20,
        color: Colors.dark.text,
        fontWeight: "700",
    },
    title: {
        fontSize: 20,
        fontWeight: "800",
        color: Colors.dark.text,
        letterSpacing: 1,
    },
    headerRight: {
        width: 80,
        alignItems: "flex-end",
    },
    liveIndicator: {
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: "rgba(16, 185, 129, 0.15)",
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: BorderRadius.full,
        gap: 6,
    },
    liveDot: {
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: "#10B981",
    },
    liveText: {
        fontSize: 11,
        fontWeight: "800",
        color: "#10B981",
        letterSpacing: 1.5,
    },
    scroll: {
        paddingHorizontal: Spacing.lg,
    },
    speedometerSection: {
        alignItems: "center",
        justifyContent: "center",
        marginTop: Spacing.md,
        position: "relative",
    },
    outerRing: {
        position: "absolute",
        width: 340,
        height: 340,
        borderRadius: 170,
        borderWidth: 1.5,
        borderColor: "transparent",
        borderTopColor: "rgba(16, 185, 129, 0.4)",
        borderRightColor: "rgba(16, 185, 129, 0.15)",
    },
    outerRingInner: {
        flex: 1,
    },
    distanceSection: {
        alignItems: "center",
        marginTop: Spacing.lg,
        marginBottom: Spacing.lg,
    },
    distanceLabel: {
        fontSize: 11,
        fontWeight: "700",
        color: Colors.dark.textSecondary,
        letterSpacing: 2.5,
        marginBottom: 4,
    },
    distanceValue: {
        fontSize: 36,
        fontWeight: "900",
        color: Colors.dark.text,
        letterSpacing: 1,
    },
    elapsedText: {
        fontSize: 14,
        fontWeight: "600",
        color: Colors.dark.textSecondary,
        marginTop: 4,
    },
    statsGrid: {
        flexDirection: "row",
        gap: Spacing.sm,
        marginBottom: Spacing.lg,
    },
    avgContainer: {
        marginBottom: Spacing.lg,
    },
    avgCard: {
        backgroundColor: Colors.dark.surface,
        borderRadius: BorderRadius.lg,
        padding: Spacing.md,
        borderWidth: 1,
        borderColor: Colors.dark.border,
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
    },
    avgLabel: {
        fontSize: 11,
        fontWeight: "700",
        color: Colors.dark.textSecondary,
        letterSpacing: 2,
    },
    avgValue: {
        fontSize: 18,
        fontWeight: "800",
        color: "#10B981",
        letterSpacing: 0.5,
    },
    completeBanner: {
        backgroundColor: Colors.dark.surface,
        borderRadius: BorderRadius.xl,
        padding: Spacing.xl,
        borderWidth: 1,
        borderColor: "rgba(16, 185, 129, 0.3)",
        alignItems: "center",
        marginBottom: Spacing.lg,
    },
    completeEmoji: {
        fontSize: 48,
        marginBottom: Spacing.sm,
    },
    completeTitle: {
        fontSize: 22,
        fontWeight: "800",
        color: Colors.dark.text,
        marginBottom: 4,
    },
    completeSubtitle: {
        fontSize: 14,
        color: Colors.dark.textSecondary,
        textAlign: "center",
        lineHeight: 20,
        marginBottom: Spacing.md,
    },
    resetBtn: {
        backgroundColor: "rgba(16, 185, 129, 0.15)",
        paddingHorizontal: Spacing.lg,
        paddingVertical: Spacing.sm + 2,
        borderRadius: BorderRadius.full,
        borderWidth: 1,
        borderColor: "rgba(16, 185, 129, 0.3)",
    },
    resetBtnText: {
        fontSize: 14,
        fontWeight: "700",
        color: "#10B981",
        letterSpacing: 0.5,
    },
    bottomBar: {
        position: "absolute",
        bottom: 0,
        left: 0,
        right: 0,
        paddingHorizontal: Spacing.lg,
        paddingTop: Spacing.md,
        backgroundColor: "rgba(10, 10, 15, 0.95)",
        borderTopWidth: 1,
        borderTopColor: Colors.dark.border,
    },
    startBtn: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#10B981",
        paddingVertical: 16,
        borderRadius: BorderRadius.xl,
        gap: 10,
        shadowColor: "#10B981",
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 12,
        elevation: 8,
    },
    startBtnIcon: {
        fontSize: 16,
        color: "#FFFFFF",
    },
    startBtnText: {
        fontSize: 16,
        fontWeight: "800",
        color: "#FFFFFF",
        letterSpacing: 2,
    },
    controlRow: {
        flexDirection: "row",
        gap: Spacing.md,
    },
    pauseBtn: {
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: Colors.dark.surface,
        paddingVertical: 16,
        borderRadius: BorderRadius.xl,
        gap: 8,
        borderWidth: 1,
        borderColor: Colors.dark.border,
    },
    pauseBtnIcon: {
        fontSize: 14,
        color: Colors.dark.text,
    },
    pauseBtnText: {
        fontSize: 14,
        fontWeight: "700",
        color: Colors.dark.text,
        letterSpacing: 1.5,
    },
    stopBtn: {
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#EF4444",
        paddingVertical: 16,
        borderRadius: BorderRadius.xl,
        gap: 8,
        shadowColor: "#EF4444",
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 12,
        elevation: 8,
    },
    stopBtnIcon: {
        fontSize: 14,
        color: "#FFFFFF",
    },
    stopBtnText: {
        fontSize: 14,
        fontWeight: "700",
        color: "#FFFFFF",
        letterSpacing: 1.5,
    },
});
