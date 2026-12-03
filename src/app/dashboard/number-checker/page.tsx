"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from "@/components/ui/dialog";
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
    Users,
    Upload,
    ChevronLeft,
    ChevronRight,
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

interface ContactItem {
    id: string;
    jid: string;
    name: string | null;
    notify: string | null;
    verifiedName: string | null;
    remoteJidAlt?: string | null;
}

const BATCH_SIZE = 50;

function extractContactPhone(c: ContactItem): string {
    if (c.remoteJidAlt && c.remoteJidAlt.includes("@s.whatsapp.net")) {
        return c.remoteJidAlt.replace("@s.whatsapp.net", "").replace(/\D/g, "");
    }
    if (c.jid && c.jid.includes("@s.whatsapp.net")) {
        return c.jid.replace("@s.whatsapp.net", "").replace(/\D/g, "");
    }
    if (c.remoteJidAlt) {
        return c.remoteJidAlt.replace(/\D/g, "");
    }
    return c.jid.split("@")[0].replace(/\D/g, "");
}

function getContactDisplayName(c: ContactItem): string {
    return c.name || c.notify || c.verifiedName || c.jid.split("@")[0];
}

function parseNumbersFromFileText(content: string): string[] {
    const lines = content.split(/\r?\n/);
    const extracted: string[] = [];
    const seen = new Set<string>();

    for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;

        // Handle vCard TEL lines or CSV/TXT cells
        const cells = line.startsWith("TEL")
            ? [line.split(":").slice(1).join(":")]
            : line.split(/[,;\t]+/);

        for (const cell of cells) {
            const digits = cell.replace(/\D/g, "");
            if (digits.length >= 7 && digits.length <= 16 && !seen.has(digits)) {
                seen.add(digits);
                extracted.push(digits);
            }
        }
    }

    return extracted;
}

export default function NumberCheckerPage() {
    const { sessionId } = useSession();
    const [singleNumber, setSingleNumber] = useState("");
    const [bulkInput, setBulkInput] = useState("");
    const [loading, setLoading] = useState(false);
    const [progressText, setProgressText] = useState<string | null>(null);
    const [results, setResults] = useState<CheckResultItem[]>([]);
    const [copiedKey, setCopiedKey] = useState<string | null>(null);

    // Contact Picker Modal State
    const [isPickerOpen, setIsPickerOpen] = useState(false);
    const [pickerContacts, setPickerContacts] = useState<ContactItem[]>([]);
    const [pickerLoading, setPickerLoading] = useState(false);
    const [pickerSearch, setPickerSearch] = useState("");
    const [pickerPage, setPickerPage] = useState(1);
    const [pickerTotal, setPickerTotal] = useState(0);
    const [pickerTotalPages, setPickerTotalPages] = useState(1);
    const [selectedMap, setSelectedMap] = useState<Record<string, string>>({});

    const fileInputRef = useRef<HTMLInputElement>(null);

    const parsedBulkNumbers = bulkInput
        .split(/[\n,]+/)
        .map((n) => n.trim())
        .filter(Boolean);

    const appendNumbersToBulk = useCallback((incoming: string[]) => {
        const existing = new Set(
            bulkInput
                .split(/[\n,]+/)
                .map((s) => s.trim().replace(/\D/g, ""))
                .filter(Boolean)
        );
        const toAdd: string[] = [];
        for (const raw of incoming) {
            const clean = raw.replace(/\D/g, "");
            if (clean && !existing.has(clean)) {
                existing.add(clean);
                toAdd.push(clean);
            }
        }

        if (toAdd.length === 0) {
            toast.info("All selected numbers are already in the list.");
            return 0;
        }

        setBulkInput((prev) => (prev.trim() ? `${prev.trim()}\n${toAdd.join("\n")}` : toAdd.join("\n")));
        toast.success(`Imported ${toAdd.length} contact number(s).`);
        return toAdd.length;
    }, [bulkInput]);

    const fetchPickerContacts = useCallback(async (page = 1, search = "") => {
        if (!sessionId) return;
        setPickerLoading(true);
        try {
            const query = new URLSearchParams({
                page: String(page),
                limit: "20",
                search: search.trim(),
            });
            const res = await fetch(`/api/contacts/${encodeURIComponent(sessionId)}?${query.toString()}`);
            if (!res.ok) {
                toast.error("Failed to load contacts.");
                return;
            }
            const json = await res.json();
            setPickerContacts(json.data || []);
            setPickerTotal(json.meta?.total || 0);
            setPickerTotalPages(json.meta?.totalPages || 1);
            setPickerPage(json.meta?.page || 1);
        } catch (err) {
            console.error("Error loading contacts:", err);
            toast.error("Error loading contacts.");
        } finally {
            setPickerLoading(false);
        }
    }, [sessionId]);

    useEffect(() => {
        if (isPickerOpen && sessionId) {
            fetchPickerContacts(pickerPage, pickerSearch);
        }
    }, [isPickerOpen, pickerPage, sessionId, fetchPickerContacts]);

    const handleSearchContacts = (e: React.FormEvent) => {
        e.preventDefault();
        setPickerPage(1);
        fetchPickerContacts(1, pickerSearch);
    };

    const toggleContactSelection = (c: ContactItem) => {
        const phone = extractContactPhone(c);
        if (!phone) return;
        setSelectedMap((prev) => {
            const next = { ...prev };
            if (next[c.id]) {
                delete next[c.id];
            } else {
                next[c.id] = phone;
            }
            return next;
        });
    };

    const handleTogglePageSelection = () => {
        const pageIds = pickerContacts.map((c) => c.id);
        const allSelected = pageIds.length > 0 && pageIds.every((id) => Boolean(selectedMap[id]));
        setSelectedMap((prev) => {
            const next = { ...prev };
            if (allSelected) {
                pageIds.forEach((id) => delete next[id]);
            } else {
                pickerContacts.forEach((c) => {
                    const phone = extractContactPhone(c);
                    if (phone) next[c.id] = phone;
                });
            }
            return next;
        });
    };

    const handleImportSelectedContacts = () => {
        const phones = Object.values(selectedMap);
        if (phones.length === 0) {
            toast.error("Select at least one contact to import.");
            return;
        }
        appendNumbersToBulk(phones);
        setSelectedMap({});
        setIsPickerOpen(false);
    };

    const handleImportAllContacts = async () => {
        if (!sessionId) return;
        setPickerLoading(true);
        try {
            const res = await fetch(`/api/contacts/${encodeURIComponent(sessionId)}?limit=all`);
            if (!res.ok) {
                toast.error("Failed to fetch all contacts.");
                return;
            }
            const json = await res.json();
            const allContacts = (json.data || []) as ContactItem[];
            const phones = allContacts.map(extractContactPhone).filter((p) => p.length >= 7);
            appendNumbersToBulk(phones);
            setSelectedMap({});
            setIsPickerOpen(false);
        } catch (err) {
            console.error("Import all contacts error:", err);
            toast.error("Failed to import contacts.");
        } finally {
            setPickerLoading(false);
        }
    };

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            const text = await file.text();
            const extracted = parseNumbersFromFileText(text);
            if (extracted.length === 0) {
                toast.error("No valid phone numbers found in file.");
            } else {
                appendNumbersToBulk(extracted);
            }
        } catch (err) {
            console.error("File read error:", err);
            toast.error("Could not read the selected file.");
        } finally {
            e.target.value = "";
        }
    };

    const runCheck = async (numbersToCheck: string[]) => {
        if (!sessionId) {
            toast.error("Please select an active WhatsApp session first.");
            return;
        }
        if (numbersToCheck.length === 0) {
            toast.error("Enter at least one phone number with country code.");
            return;
        }

        setLoading(true);
        setProgressText(null);
        const aggregated: CheckResultItem[] = [];

        try {
            for (let i = 0; i < numbersToCheck.length; i += BATCH_SIZE) {
                const batch = numbersToCheck.slice(i, i + BATCH_SIZE);
                if (numbersToCheck.length > BATCH_SIZE) {
                    setProgressText(`Checking ${Math.min(i + BATCH_SIZE, numbersToCheck.length)} / ${numbersToCheck.length}...`);
                }

                const res = await fetch(`/api/chat/${encodeURIComponent(sessionId)}/check`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ numbers: batch }),
                });
                const json = await res.json();

                if (!res.ok || !json.status) {
                    toast.error(json.message || "Failed to check numbers.");
                    break;
                }

                const items: CheckResultItem[] = json.data?.results || [];
                aggregated.push(...items);
                setResults([...aggregated]);
            }

            if (aggregated.length > 0) {
                const foundCount = aggregated.filter((r) => r.exists).length;
                toast.success(`Checked ${aggregated.length} number(s): ${foundCount} registered on WhatsApp.`);
            }
        } catch (err) {
            console.error("Number check error:", err);
            toast.error("Network error while checking numbers.");
        } finally {
            setLoading(false);
            setProgressText(null);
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
    const selectedCount = Object.keys(selectedMap).length;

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
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base">Bulk Number Lookup</CardTitle>
                            <CardDescription>
                                Paste numbers, import from your synced contacts, or upload a CSV/TXT/VCF file.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            {/* Import Buttons */}
                            <div className="flex flex-wrap gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setIsPickerOpen(true)}
                                    className="flex-1"
                                >
                                    <Users className="h-3.5 w-3.5 mr-1.5 text-emerald-600" />
                                    Import Contacts
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => fileInputRef.current?.click()}
                                    className="flex-1"
                                >
                                    <Upload className="h-3.5 w-3.5 mr-1.5" />
                                    Import CSV / TXT
                                </Button>
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept=".csv,.txt,.vcf"
                                    onChange={handleFileUpload}
                                    className="hidden"
                                />
                            </div>

                            <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <Label htmlFor="bulk-numbers">Phone Numbers</Label>
                                    <span className="text-xs font-mono text-muted-foreground">
                                        {parsedBulkNumbers.length} number(s)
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
                                    disabled={loading || parsedBulkNumbers.length === 0}
                                    className="flex-1"
                                >
                                    {loading ? (
                                        <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                                    ) : (
                                        <Search className="h-4 w-4 mr-2" />
                                    )}
                                    {progressText ||
                                        `Check ${parsedBulkNumbers.length > 0 ? `${parsedBulkNumbers.length} Numbers` : "Numbers"}`}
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
                                    <p className="text-xs mt-1">
                                        Use Quick Single Check, Import Contacts, or Bulk Lookup to verify numbers.
                                    </p>
                                </div>
                            ) : (
                                <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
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

                {/* Import Contacts Modal */}
                <Dialog open={isPickerOpen} onOpenChange={setIsPickerOpen}>
                    <DialogContent className="sm:max-w-xl">
                        <DialogHeader>
                            <DialogTitle className="flex items-center gap-2">
                                <Users className="h-4 w-4 text-emerald-600" />
                                Import from Synced Contacts
                            </DialogTitle>
                            <DialogDescription>
                                Select contacts from your connected WhatsApp session ({pickerTotal.toLocaleString()} total).
                            </DialogDescription>
                        </DialogHeader>

                        <form onSubmit={handleSearchContacts} className="flex gap-2">
                            <Input
                                placeholder="Search by name or phone..."
                                value={pickerSearch}
                                onChange={(e) => setPickerSearch(e.target.value)}
                                className="flex-1"
                            />
                            <Button type="submit" variant="secondary" disabled={pickerLoading}>
                                <Search className="h-4 w-4" />
                            </Button>
                        </form>

                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                            <button
                                type="button"
                                onClick={handleTogglePageSelection}
                                className="hover:text-foreground underline"
                            >
                                Toggle current page
                            </button>
                            <span>{selectedCount} selected</span>
                        </div>

                        <div className="max-h-[300px] overflow-y-auto space-y-1.5 border rounded-lg p-2">
                            {pickerLoading ? (
                                <div className="flex items-center justify-center py-10 text-muted-foreground text-sm">
                                    <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                                    Loading contacts...
                                </div>
                            ) : pickerContacts.length === 0 ? (
                                <div className="py-10 text-center text-sm text-muted-foreground">
                                    No contacts found.
                                </div>
                            ) : (
                                pickerContacts.map((c) => {
                                    const phone = extractContactPhone(c);
                                    const checked = Boolean(selectedMap[c.id]);
                                    return (
                                        <div
                                            key={c.id}
                                            onClick={() => toggleContactSelection(c)}
                                            className="flex items-center gap-3 p-2 rounded-md hover:bg-muted/60 cursor-pointer"
                                        >
                                            <Checkbox
                                                checked={checked}
                                                onCheckedChange={() => toggleContactSelection(c)}
                                            />
                                            <div className="min-w-0 flex-1">
                                                <p className="text-sm font-medium truncate">
                                                    {getContactDisplayName(c)}
                                                </p>
                                                <p className="text-xs font-mono text-muted-foreground truncate">
                                                    {phone || c.jid}
                                                </p>
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>

                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                            <span>
                                Page {pickerPage} of {pickerTotalPages}
                            </span>
                            <div className="flex items-center gap-1">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={pickerPage <= 1 || pickerLoading}
                                    onClick={() => setPickerPage((p) => Math.max(1, p - 1))}
                                >
                                    <ChevronLeft className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={pickerPage >= pickerTotalPages || pickerLoading}
                                    onClick={() => setPickerPage((p) => Math.min(pickerTotalPages, p + 1))}
                                >
                                    <ChevronRight className="h-3.5 w-3.5" />
                                </Button>
                            </div>
                        </div>

                        <DialogFooter className="flex-col sm:flex-row gap-2">
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={handleImportAllContacts}
                                disabled={pickerLoading || pickerTotal === 0}
                            >
                                Import All ({pickerTotal})
                            </Button>
                            <Button
                                type="button"
                                onClick={handleImportSelectedContacts}
                                disabled={selectedCount === 0 || pickerLoading}
                            >
                                Import Selected ({selectedCount})
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            </div>
        </SessionGuard>
    );
}
