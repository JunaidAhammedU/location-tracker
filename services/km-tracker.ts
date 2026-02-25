import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { Alert, Linking, Platform } from "react-native";

// ─── Expo Go Detection ──────────────────────────────────────────
// Background location is NOT supported in Expo Go
const isExpoGo = Constants.appOwnership === "expo";

// ─── Constants ──────────────────────────────────────────────────
const BACKGROUND_LOCATION_TASK = "km-tracker-bg-location";
const STORAGE_KEY_SESSIONS = "@km_tracker_sessions";
const STORAGE_KEY_ACTIVE = "@km_tracker_active_session";

// Minimum distance change (meters) to register a new point
const MIN_DISTANCE_THRESHOLD = 5;
// Minimum accuracy (meters) to accept a location point
const MAX_ACCURACY_THRESHOLD = 30;
// Speed filter: ignore points suggesting > 200 km/h (noise)
const MAX_SPEED_THRESHOLD = 200 / 3.6; // m/s

export interface LocationPoint {
    latitude: number;
    longitude: number;
    altitude: number | null;
    accuracy: number | null;
    speed: number | null;
    timestamp: number;
}

export interface TrackingSession {
    id: string;
    startTime: number;
    endTime: number | null;
    totalDistanceKm: number;
    points: LocationPoint[];
    maxSpeedKmh: number;
    avgSpeedKmh: number;
}

// ─── Haversine Distance Calculation ─────────────────────────────
// Returns distance in meters between two lat/lng coordinates
export function haversineDistance(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number,
): number {
    const R = 6371000; // Earth's radius in meters
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
}

// ─── Permission Handling ────────────────────────────────────────
export async function requestLocationPermissions(): Promise<{
    foreground: boolean;
    background: boolean;
}> {
    try {
        // Step 1: Request foreground permission
        const { status: fgStatus } =
            await Location.requestForegroundPermissionsAsync();

        if (fgStatus !== "granted") {
            Alert.alert(
                "Location Permission Required",
                "KM Tracker needs access to your location to track distance. Please enable location permissions in your device settings.",
                [
                    { text: "Cancel", style: "cancel" },
                    {
                        text: "Open Settings",
                        onPress: () => Linking.openSettings(),
                    },
                ],
            );
            return { foreground: false, background: false };
        }

        // Step 2: Request background permission
        let bgGranted = false;
        try {
            const { status: bgStatus } =
                await Location.requestBackgroundPermissionsAsync();
            bgGranted = bgStatus === "granted";
        } catch {
            // Background permissions may not be available in Expo Go
            console.warn("Background location permission not available");
        }

        if (!bgGranted) {
            // Background not granted but foreground is - can still track in foreground
            Alert.alert(
                "Background Location",
                "Background location access was not granted. Tracking will only work while the app is open. For best results, enable \"Always\" location access in Settings.",
                [
                    { text: "Continue Anyway", style: "cancel" },
                    {
                        text: "Open Settings",
                        onPress: () => Linking.openSettings(),
                    },
                ],
            );
            return { foreground: true, background: false };
        }

        return { foreground: true, background: true };
    } catch (e) {
        console.error("Location permission error:", e);
        Alert.alert(
            "Location Error",
            "Unable to request location permissions. If you are using Expo Go, please use a development build for full location support.\n\nAlternatively, make sure location permissions are enabled in your device settings.",
            [
                { text: "Cancel", style: "cancel" },
                {
                    text: "Open Settings",
                    onPress: () => Linking.openSettings(),
                },
            ],
        );
        return { foreground: false, background: false };
    }
}

export async function checkLocationServices(): Promise<boolean> {
    try {
        const enabled = await Location.hasServicesEnabledAsync();
        if (!enabled) {
            Alert.alert(
                "Location Services Disabled",
                "Please enable location services on your device to use KM Tracker.",
                [
                    { text: "Cancel", style: "cancel" },
                    {
                        text: "Open Settings",
                        onPress: () => Linking.openSettings(),
                    },
                ],
            );
        }
        return enabled;
    } catch (e) {
        console.error("Failed to check location services:", e);
        return false;
    }
}

// ─── Local Storage Operations ───────────────────────────────────
export async function saveActiveSession(
    session: TrackingSession,
): Promise<void> {
    try {
        await AsyncStorage.setItem(STORAGE_KEY_ACTIVE, JSON.stringify(session));
    } catch (e) {
        console.error("Failed to save active session:", e);
    }
}

export async function loadActiveSession(): Promise<TrackingSession | null> {
    try {
        const data = await AsyncStorage.getItem(STORAGE_KEY_ACTIVE);
        return data ? JSON.parse(data) : null;
    } catch (e) {
        console.error("Failed to load active session:", e);
        return null;
    }
}

export async function clearActiveSession(): Promise<void> {
    try {
        await AsyncStorage.removeItem(STORAGE_KEY_ACTIVE);
    } catch (e) {
        console.error("Failed to clear active session:", e);
    }
}

export async function savePastSession(
    session: TrackingSession,
): Promise<void> {
    try {
        const existing = await AsyncStorage.getItem(STORAGE_KEY_SESSIONS);
        const sessions: TrackingSession[] = existing ? JSON.parse(existing) : [];
        sessions.unshift(session); // Latest first
        // Keep last 50 sessions
        const trimmed = sessions.slice(0, 50);
        await AsyncStorage.setItem(STORAGE_KEY_SESSIONS, JSON.stringify(trimmed));
    } catch (e) {
        console.error("Failed to save session:", e);
    }
}

export async function loadPastSessions(): Promise<TrackingSession[]> {
    try {
        const data = await AsyncStorage.getItem(STORAGE_KEY_SESSIONS);
        return data ? JSON.parse(data) : [];
    } catch (e) {
        console.error("Failed to load sessions:", e);
        return [];
    }
}

// ─── Location Point Filtering ───────────────────────────────────
export function isValidPoint(
    point: Location.LocationObject,
    lastPoint: LocationPoint | null,
): boolean {
    // Check accuracy
    if (
        point.coords.accuracy !== null &&
        point.coords.accuracy > MAX_ACCURACY_THRESHOLD
    ) {
        return false;
    }

    // Check speed (filter extreme values)
    if (
        point.coords.speed !== null &&
        point.coords.speed > MAX_SPEED_THRESHOLD
    ) {
        return false;
    }

    // Check minimum distance from last point
    if (lastPoint) {
        const dist = haversineDistance(
            lastPoint.latitude,
            lastPoint.longitude,
            point.coords.latitude,
            point.coords.longitude,
        );
        if (dist < MIN_DISTANCE_THRESHOLD) {
            return false;
        }
    }

    return true;
}

export function locationToPoint(loc: Location.LocationObject): LocationPoint {
    return {
        latitude: loc.coords.latitude,
        longitude: loc.coords.longitude,
        altitude: loc.coords.altitude,
        accuracy: loc.coords.accuracy,
        speed: loc.coords.speed,
        timestamp: loc.timestamp,
    };
}

// ─── Background Task Definition ─────────────────────────────────
// This must be called at module level (outside components)
let onBackgroundLocationUpdate:
    | ((locations: Location.LocationObject[]) => void)
    | null = null;

export function setBackgroundLocationCallback(
    callback: ((locations: Location.LocationObject[]) => void) | null,
) {
    onBackgroundLocationUpdate = callback;
}

TaskManager.defineTask(
    BACKGROUND_LOCATION_TASK,
    async ({ data, error }: TaskManager.TaskManagerTaskBody<{ locations: Location.LocationObject[] }>) => {
        if (error) {
            console.error("Background location error:", error);
            return;
        }
        if (data && onBackgroundLocationUpdate) {
            onBackgroundLocationUpdate(data.locations);
        }
    },
);

// ─── Start/Stop Background Tracking ─────────────────────────────
export async function startBackgroundTracking(): Promise<boolean> {
    // Background location is not supported in Expo Go
    if (isExpoGo) {
        console.log("Background tracking skipped (Expo Go)");
        return false;
    }

    try {
        const isStarted = await Location.hasStartedLocationUpdatesAsync(
            BACKGROUND_LOCATION_TASK,
        );
        if (isStarted) return true;

        await Location.startLocationUpdatesAsync(BACKGROUND_LOCATION_TASK, {
            accuracy: Location.Accuracy.BestForNavigation,
            distanceInterval: 5, // meters
            timeInterval: 2000, // ms
            deferredUpdatesInterval: 1000,
            showsBackgroundLocationIndicator: true,
            foregroundService: {
                notificationTitle: "KM Tracker",
                notificationBody: "Tracking your distance...",
                notificationColor: "#10B981",
            },
            activityType: Location.ActivityType.Fitness,
            pausesUpdatesAutomatically: false,
        });
        return true;
    } catch (e) {
        console.error("Failed to start background tracking:", e);
        return false;
    }
}

export async function stopBackgroundTracking(): Promise<void> {
    if (isExpoGo) return;

    try {
        const isStarted = await Location.hasStartedLocationUpdatesAsync(
            BACKGROUND_LOCATION_TASK,
        );
        if (isStarted) {
            await Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
        }
    } catch (e) {
        console.error("Failed to stop background tracking:", e);
    }
}

// ─── Foreground Location Watch ──────────────────────────────────
export async function startForegroundWatch(
    callback: (location: Location.LocationObject) => void,
): Promise<Location.LocationSubscription> {
    return await Location.watchPositionAsync(
        {
            accuracy: Location.Accuracy.BestForNavigation,
            distanceInterval: 3,
            timeInterval: 1000,
        },
        callback,
    );
}

// ─── Formatting Helpers ─────────────────────────────────────────
export function formatDistance(km: number): string {
    if (km < 0.01) return "0.00";
    if (km < 1) return (km * 1000).toFixed(0) + " m";
    return km.toFixed(2) + " km";
}

export function formatDuration(startTime: number, endTime?: number): string {
    const ms = (endTime || Date.now()) - startTime;
    const totalSeconds = Math.floor(ms / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    if (hours > 0) {
        return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
    }
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function formatSpeed(speedMs: number | null): number {
    if (speedMs === null || speedMs < 0) return 0;
    return speedMs * 3.6; // Convert m/s to km/h
}

// ─── Android OEM Background Restriction Check ───────────────────
export function showAndroidBackgroundWarning(): void {
    if (Platform.OS !== "android") return;

    Alert.alert(
        "Background Tracking on Android",
        "Some Android manufacturers (Xiaomi, Samsung, Huawei, OnePlus, etc.) aggressively kill background apps to save battery.\n\n" +
        "For reliable tracking, please:\n\n" +
        "1. Disable battery optimization for this app\n" +
        "2. Lock the app in Recent Apps\n" +
        "3. Allow unrestricted background activity\n\n" +
        "Visit dontkillmyapp.com for device-specific instructions.",
        [
            { text: "Got It", style: "cancel" },
            {
                text: "Open Battery Settings",
                onPress: () => {
                    if (Platform.OS === "android") {
                        Linking.openSettings();
                    }
                },
            },
        ],
    );
}
