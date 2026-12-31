import { prisma } from "@/lib/prisma";
import { AuthenticationCreds, AuthenticationState, BufferJSON, initAuthCreds, SignalDataTypeMap } from "@whiskeysockets/baileys";
import { logger } from "@/lib/logger";

export const usePrismaAuthState = async (sessionId: string): Promise<{ state: AuthenticationState, saveCreds: () => Promise<void> }> => {
    
    // Helper to read JSON with Buffer handling
    const readData = async (type: string, id: string) => {
        try {
            const key = `${type}-${id}`;
            const data = await prisma.authState.findUnique({
                where: { sessionId_key: { sessionId, key } }
            });
            if (data && data.value) {
                return JSON.parse(JSON.stringify(data.value), BufferJSON.reviver);
            }
            return null;
        } catch (error) {
            logger.error("Auth", 'Error reading auth state:', error);
            return null;
        }
    };

    // Helper to write data
    const writeData = async (type: string, id: string, data: any) => {
        const key = `${type}-${id}`;
        try {
            const value = JSON.parse(JSON.stringify(data, BufferJSON.replacer));
            
            await prisma.authState.upsert({
                where: { sessionId_key: { sessionId, key } },
                create: { sessionId, key, value },
                update: { value }
            });
        } catch (error: any) {
            // If concurrent upsert caused unique constraint collision (P2002), fallback to update
            if (error?.code === 'P2002' || error?.message?.includes('Unique constraint failed')) {
                try {
                    const value = JSON.parse(JSON.stringify(data, BufferJSON.replacer));
                    await prisma.authState.update({
                        where: { sessionId_key: { sessionId, key } },
                        data: { value }
                    });
                    return;
                } catch (retryErr) {
                    logger.error("Auth", 'Retry updating auth state failed:', retryErr);
                }
            } else {
                logger.error("Auth", 'Error writing auth state:', error);
            }
        }
    };

    const removeData = async (type: string, id: string) => {
        try {
            const key = `${type}-${id}`;
             await prisma.authState.deleteMany({
                where: { sessionId, key }
            });
        } catch (error) {
            // ignore
        }
    }


    const creds: AuthenticationCreds = (await readData('creds', 'me')) || initAuthCreds();

    return {
        state: {
            creds,
            keys: {
                get: async (type, ids) => {
                    const data: { [key: string]: SignalDataTypeMap[typeof type] } = {};
                    if (ids.length === 0) return data;
                    // One batched query instead of one findUnique per key
                    try {
                        const rows = await prisma.authState.findMany({
                            where: { sessionId, key: { in: ids.map(id => `${type}-${id}`) } },
                            select: { key: true, value: true }
                        });
                        for (const row of rows) {
                            const id = row.key.slice(type.length + 1);
                            let value = JSON.parse(JSON.stringify(row.value), BufferJSON.reviver);
                            if (type === 'app-state-sync-key' && value) {
                                value = BufferJSON.reviver(null, value);
                            }
                            if (value) {
                                data[id] = value;
                            }
                        }
                    } catch (error) {
                        logger.error("Auth", 'Error reading auth state:', error);
                    }
                    return data;
                },
                set: async (data) => {
                     const tasks: (() => Promise<void>)[] = [];
                    for (const category in data) {
                        const categoryData = data[category as keyof typeof data];
                        if (!categoryData) continue;

                        for (const id in categoryData) {
                            const value = categoryData[id];
                             if (value) {
                                tasks.push(() => writeData(category, id, value));
                            } else {
                                tasks.push(() => removeData(category, id));
                            }
                        }
                    }
                    // Bounded concurrency so Signal key churn can't saturate
                    // the Prisma connection pool
                    for (let i = 0; i < tasks.length; i += 10) {
                        await Promise.all(tasks.slice(i, i + 10).map(task => task()));
                    }
                }
            }
        },
        saveCreds: async () => {
            await writeData('creds', 'me', creds);
        }
    }
}
