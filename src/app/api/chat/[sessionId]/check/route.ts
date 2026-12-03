import { NextResponse, NextRequest } from "next/server";
import { waManager } from "@/modules/whatsapp/manager";
import { getAuthenticatedUser, canAccessSession } from "@/lib/api-auth";

/**
 * Normalize a phone number or JID into digits-only for Baileys onWhatsApp lookup.
 */
function normalizePhoneInput(raw: string): string {
    const trimmed = String(raw || "").trim();
    const withoutDomain = trimmed.includes("@") ? trimmed.split("@")[0] : trimmed;
    return withoutDomain.replace(/\D/g, "");
}

/**
 * Shared handler for checking whether one or more phone numbers are registered on WhatsApp.
 */
async function handleCheckRequest(
    request: NextRequest,
    sessionId: string,
    rawInput: unknown
) {
    const user = await getAuthenticatedUser(request);
    if (!user) {
        return NextResponse.json({ status: false, message: "Unauthorized", error: "Unauthorized" }, { status: 401 });
    }

    let inputList: string[] = [];
    if (Array.isArray(rawInput)) {
        inputList = rawInput.map((n) => String(n)).filter((n) => n.trim().length > 0);
    } else if (typeof rawInput === "string" && rawInput.trim().length > 0) {
        inputList = rawInput.split(/[\n,]+/).map((n) => n.trim()).filter(Boolean);
    }

    if (inputList.length === 0) {
        return NextResponse.json(
            { status: false, message: "number or numbers (array) is required", error: "number or numbers (array) is required" },
            { status: 400 }
        );
    }

    if (inputList.length > 50) {
        return NextResponse.json(
            { status: false, message: "Maximum 50 numbers per request", error: "Maximum 50 numbers per request" },
            { status: 400 }
        );
    }

    const canAccess = await canAccessSession(user.id, user.role, sessionId);
    if (!canAccess) {
        return NextResponse.json(
            { status: false, message: "Forbidden - Cannot access this session", error: "Forbidden - Cannot access this session" },
            { status: 403 }
        );
    }

    const instance = waManager.getInstance(sessionId);
    if (!instance?.socket || instance.status !== "CONNECTED" || !instance.socket.user?.id) {
        return NextResponse.json(
            { status: false, message: "WhatsApp session is not connected or still initializing", error: "Session not ready" },
            { status: 503 }
        );
    }

    const results = await Promise.all(
        inputList.map(async (rawNumber: string) => {
            const cleanNumber = normalizePhoneInput(rawNumber);
            if (!cleanNumber || cleanNumber.length < 7 || cleanNumber.length > 16) {
                return {
                    number: rawNumber,
                    cleanNumber: cleanNumber || null,
                    exists: false,
                    jid: null,
                    error: "Invalid phone number format",
                };
            }

            try {
                const checkResult = await instance.socket!.onWhatsApp(cleanNumber);
                const result = Array.isArray(checkResult) && checkResult.length > 0 ? checkResult[0] : null;
                return {
                    number: rawNumber,
                    cleanNumber,
                    exists: Boolean(result?.exists),
                    jid: result?.jid || null,
                };
            } catch {
                return {
                    number: rawNumber,
                    cleanNumber,
                    exists: false,
                    jid: null,
                    error: "Lookup failed",
                };
            }
        })
    );

    const singleSummary = results.length === 1
        ? { exists: results[0].exists, jid: results[0].jid }
        : {};

    return NextResponse.json({
        status: true,
        message: "Operation successful",
        data: {
            ...singleSummary,
            results,
        },
    });
}

// GET: Quick check via query param (?number=918098502859 or ?numbers=918098502859,919876543210)
export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> }
) {
    try {
        const { sessionId } = await params;
        const { searchParams } = new URL(request.url);
        const rawInput = searchParams.get("numbers") ?? searchParams.get("phones") ?? searchParams.get("number") ?? searchParams.get("phone");
        return await handleCheckRequest(request, sessionId, rawInput);
    } catch (error) {
        console.error("Check WhatsApp GET error:", error);
        return NextResponse.json({ status: false, message: "Failed to check numbers", error: "Failed to check numbers" }, { status: 500 });
    }
}

// POST: Check if one or more numbers are on WhatsApp
export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> }
) {
    try {
        const { sessionId } = await params;
        const body = await request.json();
        const rawInput = body.numbers ?? body.phones ?? body.number ?? body.phone;
        return await handleCheckRequest(request, sessionId, rawInput);
    } catch (error) {
        console.error("Check WhatsApp POST error:", error);
        return NextResponse.json({ status: false, message: "Failed to check numbers", error: "Failed to check numbers" }, { status: 500 });
    }
}
