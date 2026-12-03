"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
    CheckCircle2,
    XCircle,
    Search,
    Copy,
    Check,
    RefreshCw,
    Phone,
    Terminal,
    Trash2,
    AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/components/dashboard/session-provider";
import { SessionGuard } from "@/components/dashboard/session-guard";

interface CheckResultItem {
    number: string;
    cleanNumber: string | null;
    exists: boolean;
    jid: string | null;
    error?: string;
}

export default function NumberCheckerPage() {
    const { sessionId } = useSession();
    const [singleNumber, setSingleNumber] = useState("");
    const [bulkInput, setBulkInput] = useState("");
    const [loading, setLoading] = useState(false);
    const [results, setResults] = useState<CheckResultItem[]>([]);
    const [copiedKey, setCopiedKey] = useState<string | null>(null);

    const parsedBulkNumbers = bulkInput
        .split(/[\n,]+/)
        .map((n) => n.trim())
        .filter(Boolean);

    const runCheck = async (numbersToCheck: string[]) => {
        if (!sessionId) {
            toast.error("Please select an active WhatsApp session first.");
            return;
        }
        if (numbersToCheck.length === 0) {
            toast.error("Enter at least one phone number with country code.");
            return;
        }
        if (numbersToCheck.length > 50) {
            toast.error("Maximum 50 numbers can be checked per request.");
            return;
        }

        setLoading(true);
        try {
            const res = await fetch(`/api/chat/${encodeURIComponent(sessionId)}/check`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ numbers: numbersToCheck }),
            });
            const json = await res.json();

            if (!res.ok || !json.status) {
                toast.error(json.message || "Failed to check numbers.");
                return;
            }

            const items: CheckResultItem[] = json.data?.results || [];
            setResults(items);

            const foundCount = items.filter((r) => r.exists).length;
            toast.success(`Checked ${items.length} number(s): ${foundCount} registered on WhatsApp.`);
        } catch (err) {
            console.error("Number check error:", err);
            toast.error("Network error while checking numbers.");
        } finally {
            setLoading(false);
        }
    };

    const handleSingleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!singleNumber.trim()) {
            toast.error("Please enter a phone number.");
            return;
        }
        runCheck([singleNumber.trim()]);
    };

    const handleBulkSubmit = () => {
        runCheck(parsedBulkNumbers);
    };

    const copyText = (value: string, key: string, label: string) => {
        navigator.clipboard.writeText(value);
        setCopiedKey(key);
        toast.success(`Copied ${label}`);
        setTimeout(() => setCopiedKey(null), 1500);
    };

    const validNumbers = results.filter((r) => r.exists && r.cleanNumber);
    const invalidCount = results.filter((r) => !r.exists).length;

    const apiSnippet = `node -e "fetch('${typeof window !== "undefined" ? window.location.origin : "https://your-domain.com"}/api/chat/${sessionId || "YOUR_SESSION_ID"}/check', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': 'YOUR_API_KEY' }, body: JSON.stringify({ number: '918098502859' }) }).then(r => r.json()).then(console.log).catch(console.error)"`;

    return (
        <SessionGuard>
            <div className="space-y-6">
                <div>
                    <h2 className="text-xl sm:text-3xl font-bold tracking-tight">WhatsApp Number Checker</h2>
                    <p className="text-muted-foreground text-sm mt-1">
                        Verify whether phone numbers are registered and active on WhatsApp before sending messages.
                    </p>
                </div>

                {/* Quick Single Number Check */}
                <Card>
                    <CardHeader className="pb-3">
                        <CardTitle className="text-base flex items-center gap-2">
                            <Phone className="h-4 w-4 text-emerald-600" />
                            Quick Single Check
                        </CardTitle>
                        <CardDescription>
                            Include country code without + (e.g. 918098502859 or 14155551234).
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <form onSubmit={handleSingleSubmit} className="flex flex-col sm:flex-row gap-3">
                            <Input
                                placeholder="e.g. 918098502859"
                                value={singleNumber}
                                onChange={(e) => setSingleNumber(e.target.value)}
                                className="flex-1 font-mono"
                            />
                            <Button type="submit" disabled={loading || !singleNumber.trim()}>
                                {loading ? (
                                    <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                                ) : (
                                    <Search className="h-4 w-4 mr-2" />
                                )}
                                Check Number
                            </Button>
                        </form>
                    </CardContent>
                </Card>

                {/* Bulk Check + Results Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    <Card className="lg:col-span-5">
                        <CardHeader>
                            <CardTitle className="text-base">Bulk Number Lookup</CardTitle>
                            <CardDescription>
                                Paste up to 50 numbers (one per line or comma-separated).
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <Label htmlFor="bulk-numbers">Phone Numbers</Label>
                                    <span className={`text-xs font-mono ${parsedBulkNumbers.length > 50 ? "text-destructive font-semibold" : "text-muted-foreground"}`}>
                                        {parsedBulkNumbers.length} / 50
                                    </span>
                                </div>
                                <Textarea
                                    id="bulk-numbers"
                                    rows={8}
                                    placeholder={"918098502859\n919876543210\n14155551234"}
                                    value={bulkInput}
                                    onChange={(e) => setBulkInput(e.target.value)}
                                    className="font-mono text-sm"
                                />
                            </div>
                            <div className="flex items-center gap-2">
                                <Button
                                    onClick={handleBulkSubmit}
                                    disabled={loading || parsedBulkNumbers.length === 0 || parsedBulkNumbers.length > 50}
                                    className="flex-1"
                                >
                                    {loading ? (
                                        <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                                    ) : (
                                        <Search className="h-4 w-4 mr-2" />
                                    )}
                                    Check {parsedBulkNumbers.length > 0 ? `${parsedBulkNumbers.length} Numbers` : "Numbers"}
                                </Button>
                                {bulkInput && (
                                    <Button
                                        variant="outline"
                                        size="icon"
                                        onClick={() => setBulkInput("")}
                                        title="Clear input"
                                    >
                                        <Trash2 className="h-4 w-4" />
                                    </Button>
                                )}
                            </div>
                        </CardContent>
                    </Card>

                    {/* Results Panel */}
                    <Card className="lg:col-span-7">
                        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
                            <div>
                                <CardTitle className="text-base">Verification Results</CardTitle>
                                <CardDescription>
                                    {results.length === 0
                                        ? "Results will appear here after you check a number."
                                        : `${validNumbers.length} on WhatsApp • ${invalidCount} not registered`}
                                </CardDescription>
                            </div>
                            {validNumbers.length > 0 && (
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() =>
                                        copyText(
                                            validNumbers.map((v) => v.cleanNumber).join("\n"),
                                            "valid-all",
                                            `${validNumbers.length} valid numbers`
                                        )
                                    }
                                >
                                    {copiedKey === "valid-all" ? (
                                        <Check className="h-3.5 w-3.5 mr-1.5 text-emerald-600" />
                                    ) : (
                                        <Copy className="h-3.5 w-3.5 mr-1.5" />
                                    )}
                                    Copy Valid ({validNumbers.length})
                                </Button>
                            )}
                        </CardHeader>
                        <CardContent>
                            {results.length === 0 ? (
                                <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground border border-dashed rounded-lg">
                                    <Phone className="h-8 w-8 mb-2 opacity-40" />
                                    <p className="text-sm font-medium">No numbers checked yet</p>
                                    <p className="text-xs mt-1">Use Quick Single Check or Bulk Lookup to verify numbers.</p>
                                </div>
                            ) : (
                                <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
                                    {results.map((item, idx) => (
                                        <div
                                            key={`${item.number}-${idx}`}
                                            className="flex items-center justify-between gap-3 p-3 rounded-lg border bg-card"
                                        >
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-2">
                                                    <span className="font-mono text-sm font-medium truncate">
                                                        {item.number}
                                                    </span>
                                                    {item.exists ? (
                                                        <Badge className="bg-emerald-600/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 hover:bg-emerald-600/15">
                                                            <CheckCircle2 className="h-3 w-3 mr-1" />
                                                            On WhatsApp
                                                        </Badge>
                                                    ) : (
                                                        <Badge variant="destructive" className="bg-rose-600/15 text-rose-700 dark:text-rose-400 border-rose-500/30 hover:bg-rose-600/15">
                                                            {item.error ? (
                                                                <AlertCircle className="h-3 w-3 mr-1" />
                                                            ) : (
                                                                <XCircle className="h-3 w-3 mr-1" />
                                                            )}
                                                            {item.error || "Not on WhatsApp"}
                                                        </Badge>
                                                    )}
                                                </div>
                                                {item.jid && (
                                                    <p className="text-xs font-mono text-muted-foreground mt-1 truncate">
                                                        JID: {item.jid}
                                                    </p>
                                                )}
                                            </div>

                                            {item.jid && (
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => copyText(item.jid!, `jid-${idx}`, "JID")}
                                                >
                                                    {copiedKey === `jid-${idx}` ? (
                                                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                                                    ) : (
                                                        <Copy className="h-3.5 w-3.5" />
                                                    )}
                                                </Button>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </div>

                {/* API Integration Snippet */}
                <Card>
                    <CardHeader className="pb-3 flex flex-row items-center justify-between space-y-0">
                        <div>
                            <CardTitle className="text-base flex items-center gap-2">
                                <Terminal className="h-4 w-4 text-emerald-600" />
                                REST API Integration
                            </CardTitle>
                            <CardDescription>
                                Call <code className="font-mono text-xs">POST /api/chat/{sessionId || "{sessionId}"}/check</code> from any external project.
                            </CardDescription>
                        </div>
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => copyText(apiSnippet, "api-snippet", "API command")}
                        >
                            {copiedKey === "api-snippet" ? (
                                <Check className="h-3.5 w-3.5 mr-1.5 text-emerald-600" />
                            ) : (
                                <Copy className="h-3.5 w-3.5 mr-1.5" />
                            )}
                            Copy Command
                        </Button>
                    </CardHeader>
                    <CardContent>
                        <pre className="p-3 rounded-lg bg-slate-950 text-emerald-400 text-xs font-mono overflow-x-auto">
                            <code>{apiSnippet}</code>
                        </pre>
                    </CardContent>
                </Card>
            </div>
        </SessionGuard>
    );
}
