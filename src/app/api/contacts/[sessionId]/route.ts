
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { batchResolveToPhoneJid } from "@/lib/jid-utils";
import { getAuthenticatedUser, canAccessSession } from "@/lib/api-auth";

export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> }
) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Unauthorized", error: "Unauthorized" }, { status: 401 });
        }

        const { sessionId } = await params;
        const { searchParams } = new URL(req.url);
        const page = parseInt(searchParams.get("page") || "1");
        const limitParam = searchParams.get("limit") || "10";
        const isAll = limitParam === "all";
        const limit = isAll ? 0 : parseInt(limitParam) || 10;
        const search = searchParams.get("search") || "";

        // Check if user can access this session
        const canAccess = await canAccessSession(user.id, user.role, sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Forbidden - Cannot access this session", error: "Forbidden - Cannot access this session" }, { status: 403 });
        }

        // Resolve sessionId string to database ID (CUID)
        const sessionData = await prisma.session.findUnique({
            where: { sessionId: sessionId },
            select: { id: true }
        });

        if (!sessionData) {
            return NextResponse.json({ status: false, message: "Session not found", error: "Session not found" }, { status: 404 });
        }

        const where: any = {
            sessionId: sessionData.id,
        };

        if (search) {
            where.OR = [
                { name: { contains: search } },
                { notify: { contains: search } },
                { verifiedName: { contains: search } },
                { jid: { contains: search } },
                { remoteJidAlt: { contains: search } }
            ];
        }

        const [contacts, total] = await Promise.all([
            prisma.contact.findMany({
                where,
                ...(isAll ? {} : { skip: (page - 1) * limit, take: limit }),
                orderBy: { name: 'asc' },
                // Slim select: skip the heavy `data` Json blob; message counts
                // only for paginated lists (limit=all pickers don't use them,
                // and counting messages per contact is a correlated scan)
                select: {
                    id: true, sessionId: true, jid: true, lid: true, name: true,
                    notify: true, verifiedName: true, remoteJidAlt: true,
                    profilePic: true, createdAt: true, updatedAt: true,
                    ...(isAll ? {} : { _count: { select: { messages: true } } })
                }
            }),
            prisma.contact.count({ where })
        ]);

        return NextResponse.json({
            status: true,
            message: "Contacts retrieved successfully",
            data: contacts,
            meta: {
                total,
                page: isAll ? 1 : page,
                limit: isAll ? total : limit,
                totalPages: isAll ? 1 : Math.ceil(total / limit)
            }
        });
    } catch (error) {
        console.error("Error fetching contacts:", error);
        return NextResponse.json({ status: false, message: "Internal Server Error", error: "Internal Server Error" }, { status: 500 });
    }
}

export async function POST(
    req: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> }
) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Unauthorized", error: "Unauthorized" }, { status: 401 });
        }

        const { sessionId } = await params;
        const canAccess = await canAccessSession(user.id, user.role, sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Forbidden - Cannot access this session", error: "Forbidden - Cannot access this session" }, { status: 403 });
        }

        const sessionData = await prisma.session.findUnique({
            where: { sessionId: sessionId },
            select: { id: true }
        });

        if (!sessionData) {
            return NextResponse.json({ status: false, message: "Session not found", error: "Session not found" }, { status: 404 });
        }

        const body = await req.json();
        const { name, phone } = body;

        if (!phone) {
            return NextResponse.json({ status: false, message: "Phone number is required", error: "Phone number is required" }, { status: 400 });
        }

        const cleanPhone = String(phone).replace(/[^0-9]/g, "");
        if (cleanPhone.length < 6) {
            return NextResponse.json({ status: false, message: "Invalid phone number format", error: "Invalid phone number format" }, { status: 400 });
        }

        const jid = `${cleanPhone}@s.whatsapp.net`;

        const contact = await prisma.contact.upsert({
            where: {
                sessionId_jid: {
                    sessionId: sessionData.id,
                    jid: jid
                }
            },
            update: {
                name: name || undefined,
            },
            create: {
                sessionId: sessionData.id,
                jid: jid,
                name: name || cleanPhone,
                notify: name || cleanPhone
            }
        });

        return NextResponse.json({
            status: true,
            message: "Contact saved successfully",
            data: contact
        });
    } catch (error: any) {
        console.error("Error creating contact:", error);
        return NextResponse.json({ status: false, message: error.message || "Failed to save contact", error: error.message }, { status: 500 });
    }
}
