"use client";

import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { getCookie, setCookie } from "@/lib/client-cookie";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

interface Session {
    id: string;
    sessionId: string;
    name: string;
    status: string;
    qr?: string | null;
    user?: { name: string | null; email: string } | null;
}

interface SessionContextType {
    sessions: Session[];
    sessionId: string;
    setSessionId: (id: string) => void;
    refreshSessions: () => Promise<void>;
    loading: boolean;
    error: string | null;
}

const SessionContext = createContext<SessionContextType | undefined>(undefined);

export function SessionProvider({ children }: { children: ReactNode }) {
    const [sessions, setSessions] = useState<Session[]>([]);
    const [sessionId, setSessionIdState] = useState<string>("");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const router = useRouter();

    const fetchSessions = async () => {
        try {
            const res = await fetch('/api/sessions');
            if (!res.ok) throw new Error(`Failed to fetch sessions (${res.status})`);
            if (res.ok) {
                setError(null);
                const responseData = await res.json();
                const data = responseData?.data || [];
                // Filter connected only? Or showing all but disabled?
                // Logic: Only show CONNECTED in selector for "Active" operations.
                // Show all sessions so users can manage disconnected ones (e.g. webhooks, settings)
                setSessions(data);

                // Sync with cookie
                const cookieId = getCookie("sessionId");
                if (cookieId && data.find((s: Session) => s.sessionId === cookieId)) {
                    setSessionIdState(cookieId);
                } else if (data.length > 0) {
                    // Default to first
                    const first = data[0].sessionId;
                    setSessionIdState(first);
                    setCookie("sessionId", first);
                } else {
                    setSessionIdState("");
                }
            }
        } catch (error) {
            console.error(error);
            setError("Failed to load sessions. Please retry.");
            toast.error("Failed to fetch sessions");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchSessions();

        // Connect socket for real-time connection status updates
        let socket: any = null;
        try {
            const { io } = require("socket.io-client");
            socket = io({
                path: "/api/socket/io",
                addTrailingSlash: false,
            });

            socket.on("connection.update", (data: { sessionId: string; status: string; qr?: string }) => {
                setSessions((prev) =>
                    prev.map((s) => {
                        if (s.sessionId === data.sessionId) {
                            return { ...s, status: data.status };
                        }
                        return s;
                    })
                );

                if (data.status === "LOGGED_OUT") {
                    toast.error("Device is logged out", {
                        description: `Session ${data.sessionId} was logged out from WhatsApp.`,
                    });
                }
            });
        } catch (e) {
            console.error("Failed to initialize session status socket:", e);
        }

        return () => {
            if (socket) socket.disconnect();
        };
    }, []);

    const setSessionId = (id: string) => {
        setSessionIdState(id);
        setCookie("sessionId", id); // Sync Cookie
        router.refresh(); // Sync Server Components
    };

    return (
        <SessionContext.Provider value={{ sessions, sessionId, setSessionId, refreshSessions: fetchSessions, loading, error }}>
            {children}
        </SessionContext.Provider>
    );
}

export function useSession() {
    const context = useContext(SessionContext);
    if (!context) {
        throw new Error("useSession must be used within a SessionProvider");
    }
    return context;
}
