"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import type { LoadBatchResult } from "@/hooks/useBatchProcessor";
import { useToast } from "@/hooks/use-toast";

type BatchProcessorInputProps = {
  onLoadBatch: (jsonString: string) => Promise<LoadBatchResult>;
};

export function BatchProcessorInput({ onLoadBatch }: BatchProcessorInputProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [jsonInput, setJsonInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const { toast } = useToast();

  const handleLoad = async () => {
    setIsChecking(true);
    setError(null);
    try {
      const result = await onLoadBatch(jsonInput);

      const skippedSummary = result.skipped
        .map(
          (s) =>
            `${s.name} (${s.reasons.join(" & ")} in ${s.matchedIn.join(" & ")})`
        )
        .join("; ");

      if (result.queued === 0 && result.skipped.length > 0) {
        const msg = `All ${result.skipped.length} model(s) already exist and were skipped: ${skippedSummary}`;
        setError(msg);
        toast({
          variant: "destructive",
          title: "No new models queued",
          description: `Skipped ${result.skipped.length} duplicate(s) found in Approved/History.`,
        });
        return;
      }

      setJsonInput("");
      setIsOpen(false);

      if (result.skipped.length > 0) {
        toast({
          title: `Queued ${result.queued} · Skipped ${result.skipped.length} duplicate(s)`,
          description: skippedSummary,
        });
      } else {
        toast({
          title: "Batch loaded",
          description: `${result.queued} new model${result.queued === 1 ? "" : "s"} added to queue.`,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load batch.");
    } finally {
      setIsChecking(false);
    }
  };

  return (
    <div className="mb-2">
      <Button
        type="button"
        variant="default"
        className="w-full py-6 text-base font-bold shadow-md"
        onClick={() => setIsOpen(!isOpen)}
      >
        {isOpen ? "Close Batch Processor" : "Batch Process JSON"}
      </Button>

      {isOpen && (
        <div className="mt-4 space-y-4 rounded-lg border border-primary/20 bg-primary/5 p-4">
          <Label className="text-xs font-semibold uppercase text-primary">
            Paste JSON Array Here
          </Label>
          <Textarea
            value={jsonInput}
            onChange={(e) => setJsonInput(e.target.value)}
            disabled={isChecking}
            className="min-h-32 font-mono text-xs"
            placeholder={`[\n  {\n    "Model Name": "Simran Kaur",\n    "Gender": "Female / Woman",\n    "Age Group": "Young Adult (20–29 years)",\n    "regionEthnicity": "south_asian",\n    "subGroup": "south asian, north indian phenotype",\n    "skinTone": "type 4 medium brown",\n    "hairStyle": "long wavy",\n    "hairColor": "dark brown espresso",\n    "bodyType": "Average / Straight",\n    "marketingArchetype": "Commercial / Lifestyle"\n  }\n]`}
          />
          {error && (
            <p className="whitespace-pre-wrap rounded bg-destructive/10 p-2 text-xs font-semibold text-destructive">
              {error}
            </p>
          )}
          <Button
            type="button"
            variant="secondary"
            className="w-full"
            onClick={() => void handleLoad()}
            disabled={!jsonInput.trim() || isChecking}
          >
            {isChecking ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Checking Approved &amp; History…
              </>
            ) : (
              "Load to Queue"
            )}
          </Button>
        </div>
      )}
    </div>
  );
}
