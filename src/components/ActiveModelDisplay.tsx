"use client";

import { useState } from "react";
import Image from "next/image";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type {
  ModelData,
  ThreeAngleImages,
  EngineKey,
} from "@/lib/types";
import {
  ENGINE_LABELS,
  getActiveEngineKeys,
  hasDraftImageResults,
  hasMultipleEngines,
} from "@/lib/types";
import { downloadDataUri } from "@/lib/download-utils";
import { toConfigurationTraits } from "@/lib/constants";
import { useConfigurationTracker } from "@/hooks/useConfigurationTracker";
import { useToast } from "@/hooks/use-toast";
import { Check, Download, Loader2, Pencil, RefreshCcw, Upload } from "lucide-react";

type AngleKey = "straight" | "left" | "right";

type ActiveModelDisplayProps = {
  activeModel: ModelData | null;
  isGenerating: boolean;
  onBulkDownload: () => void;
  onModelUpdated?: (updated: ModelData) => void;
  onApproved?: () => void;
  onHistoryUpdated?: () => void;
};

type AngleGridProps = {
  images: ThreeAngleImages;
  prompts: ModelData["prompts"];
  seed: string;
  engineKey: EngineKey;
  enginePrefix?: string;
  canRegenerate: boolean;
  regeneratingKey: string | null;
  onRegenerateAngle: (
    engineKey: EngineKey,
    angle: AngleKey,
    customPrompt?: string
  ) => Promise<void>;
};

function AngleGrid({
  images,
  prompts,
  seed,
  engineKey,
  enginePrefix,
  canRegenerate,
  regeneratingKey,
  onRegenerateAngle,
}: AngleGridProps) {
  const prefix = enginePrefix ? `${enginePrefix}_` : "";
  const [editingAngle, setEditingAngle] = useState<AngleKey | null>(null);
  const [promptDrafts, setPromptDrafts] = useState<
    Partial<Record<AngleKey, string>>
  >({});

  const angles = [
    {
      key: "straight" as const,
      title: "Straight (3/4 Body)",
      url: images.straight,
      prompt: prompts.straightPrompt,
      alt: "Straight 3/4 body portrait of the model",
      hint: "person portrait",
      file: `straight_${prefix}${seed}.png`,
    },
    {
      key: "left" as const,
      title: "Left Profile (3/4 Body)",
      url: images.left,
      prompt: prompts.leftPrompt,
      alt: "Left profile 3/4 body portrait of the model",
      hint: "person profile",
      file: `left_${prefix}${seed}.png`,
    },
    {
      key: "right" as const,
      title: "Right Profile (3/4 Body)",
      url: images.right,
      prompt: prompts.rightPrompt,
      alt: "Right profile 3/4 body portrait of the model",
      hint: "person profile",
      file: `right_${prefix}${seed}.png`,
    },
  ] as const;

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
      {angles.map((angle) => {
        const currentKey = `${engineKey}:${angle.key}`;
        const isThisRegenerating = regeneratingKey === currentKey;
        const isEditing = editingAngle === angle.key;
        const activePrompt = promptDrafts[angle.key] ?? angle.prompt;

        return (
          <Card key={angle.title} className="flex flex-col">
            <CardHeader>
              <CardTitle className="text-base">{angle.title}</CardTitle>
            </CardHeader>
            <CardContent className="flex-grow">
              <div className="relative w-full aspect-[3/4] max-h-[75vh] mx-auto overflow-hidden rounded-md">
                <Image
                  src={angle.url}
                  alt={angle.alt}
                  fill
                  unoptimized
                  className="object-cover"
                  sizes="(max-width: 768px) 100vw, 33vw"
                  data-ai-hint={angle.hint}
                />
                {isThisRegenerating && (
                  <div className="absolute inset-0 bg-black/70 flex flex-col items-center justify-center gap-2 z-10">
                    <Loader2 className="h-7 w-7 animate-spin text-primary" />
                    <span className="text-xs font-medium text-white">
                      Regenerating {angle.key}…
                    </span>
                  </div>
                )}
              </div>
            </CardContent>
            <CardFooter className="flex-col items-start gap-2 pt-4">
              <div className="flex flex-wrap justify-between items-center gap-2 w-full">
                <div className="flex items-center gap-1.5">
                  <p className="text-sm font-medium">Prompt</p>
                  {canRegenerate && (
                    <button
                      type="button"
                      onClick={() => {
                        if (isEditing) {
                          setEditingAngle(null);
                        } else {
                          setPromptDrafts((prev) => ({
                            ...prev,
                            [angle.key]: prev[angle.key] ?? angle.prompt,
                          }));
                          setEditingAngle(angle.key);
                        }
                      }}
                      className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-muted"
                      title="Edit prompt for this angle"
                    >
                      <Pencil className="h-3 w-3" />
                      {isEditing ? "Done" : "Edit"}
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  {canRegenerate && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={Boolean(regeneratingKey)}
                      onClick={() =>
                        void onRegenerateAngle(
                          engineKey,
                          angle.key,
                          promptDrafts[angle.key]
                        )
                      }
                      title={`Regenerate only ${angle.title}`}
                    >
                      {isThisRegenerating ? (
                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RefreshCcw className="mr-1.5 h-3.5 w-3.5" />
                      )}
                      Regenerate
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void downloadDataUri(angle.url, angle.file)}
                  >
                    <Download className="mr-1.5 h-3.5 w-3.5" />
                    Download
                  </Button>
                </div>
              </div>
              {isEditing ? (
                <Textarea
                  value={activePrompt}
                  onChange={(e) =>
                    setPromptDrafts((prev) => ({
                      ...prev,
                      [angle.key]: e.target.value,
                    }))
                  }
                  className="min-h-28 text-xs font-mono"
                />
              ) : (
                <p className="text-xs text-muted-foreground">{activePrompt}</p>
              )}
            </CardFooter>
          </Card>
        );
      })}
    </div>
  );
}

function EngineResults({
  engineKey,
  activeModel,
  canRegenerate,
  regeneratingKey,
  onRegenerateAngle,
}: {
  engineKey: EngineKey;
  activeModel: ModelData;
  canRegenerate: boolean;
  regeneratingKey: string | null;
  onRegenerateAngle: (
    engineKey: EngineKey,
    angle: AngleKey,
    customPrompt?: string
  ) => Promise<void>;
}) {
  const images = activeModel.imageResults[engineKey];
  if (!images) return null;

  return (
    <AngleGrid
      images={images}
      prompts={activeModel.prompts}
      seed={activeModel.seed}
      engineKey={engineKey}
      enginePrefix={engineKey}
      canRegenerate={canRegenerate}
      regeneratingKey={regeneratingKey}
      onRegenerateAngle={onRegenerateAngle}
    />
  );
}

export default function ActiveModelDisplay({
  activeModel,
  isGenerating,
  onBulkDownload,
  onModelUpdated,
  onApproved,
  onHistoryUpdated,
}: ActiveModelDisplayProps) {
  const { approveModelWithAssets } = useConfigurationTracker();
  const { toast } = useToast();
  const [modelName, setModelName] = useState("");
  const [approving, setApproving] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [regeneratingKey, setRegeneratingKey] = useState<string | null>(null);

  const engineKeys = activeModel
    ? getActiveEngineKeys(activeModel.imageResults)
    : [];
  const dualEngine = activeModel
    ? hasMultipleEngines(activeModel.imageResults)
    : false;
  const isDraft = activeModel
    ? hasDraftImageResults(activeModel.imageResults)
    : false;
  const isApproved = Boolean(activeModel?.approvedId);

  const handleRegenerateAngle = async (
    engineKey: EngineKey,
    angle: AngleKey,
    customPrompt?: string
  ) => {
    if (!activeModel) return;
    const engineImages = activeModel.imageResults[engineKey];
    if (!engineImages) return;

    const promptKey = `${angle}Prompt` as
      | "straightPrompt"
      | "leftPrompt"
      | "rightPrompt";
    const promptToUse =
      customPrompt?.trim() || activeModel.prompts[promptKey];

    setRegeneratingKey(`${engineKey}:${angle}`);
    try {
      const res = await fetch("/api/model/regenerate-angle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          historyId: activeModel.id,
          angle,
          engine: engineKey,
          prompt: promptToUse,
          straightReferenceUrl: engineImages.straight,
          seed: activeModel.seed,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Failed to regenerate ${angle} image.`);
      }

      onModelUpdated?.({
        ...activeModel,
        imageResults: {
          ...activeModel.imageResults,
          [engineKey]: {
            ...engineImages,
            [angle]: data.imageUrl,
          },
        },
        prompts: {
          ...activeModel.prompts,
          [promptKey]: data.prompt ?? promptToUse,
        },
      });
      onHistoryUpdated?.();
      toast({
        title: "Angle regenerated",
        description: `Updated ${angle} view and saved to History.`,
      });
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "Regeneration failed",
        description: err.message || "Could not regenerate angle.",
      });
    } finally {
      setRegeneratingKey(null);
    }
  };

  const handlePushToGCP = async () => {
    if (!activeModel?.id) return;
    setPushing(true);
    try {
      const res = await fetch("/api/model/push-gcp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: activeModel.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Push to GCP failed");
      }
      onModelUpdated?.({
        ...activeModel,
        imageResults: data.imageResults ?? activeModel.imageResults,
      });
      toast({
        title: "Pushed to GCP",
        description: "Turnaround images promoted to permanent GCS storage.",
      });
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "Push failed",
        description: err.message || "Could not push images to GCP.",
      });
    } finally {
      setPushing(false);
    }
  };

  const handleApproveActive = async () => {
    if (!activeModel) return;
    const defaultName =
      modelName.trim() ||
      activeModel.name?.trim() ||
      `${activeModel.formData.subGroup} - ${activeModel.seed.slice(-4)}`;

    setApproving(true);

    const submit = async (allowDuplicateTraits: boolean) => {
      const approved = await approveModelWithAssets({
        historyId: activeModel.id,
        name: defaultName,
        seed: activeModel.seed,
        traits: toConfigurationTraits(activeModel.formData),
        marketingArchetype: activeModel.formData.marketingArchetype,
        prompts: activeModel.prompts,
        imageResults: activeModel.imageResults,
        allowDuplicateTraits,
      });

      onModelUpdated?.({
        ...activeModel,
        name: defaultName,
        approvedId: approved.id,
        imageResults: approved.imageResults ?? activeModel.imageResults,
      });
      setModelName("");
      toast({
        title: "Model Approved",
        description: `"${defaultName}" saved to Approved Models & Coverage Matrix.`,
      });
      onApproved?.();
    };

    try {
      await submit(false);
    } catch (err: any) {
      if (err?.code === "DUPLICATE_TRAITS" || err?.status === 409) {
        const forceApprove = window.confirm(
          `${err.message}\n\nApprove this generated model as an additional visual variant anyway?`
        );
        if (forceApprove) {
          try {
            await submit(true);
            return;
          } catch (retryErr: any) {
            toast({
              variant: "destructive",
              title: "Approval failed",
              description: retryErr.message || "Unknown error",
            });
            return;
          }
        }
      } else {
        toast({
          variant: "destructive",
          title: "Approval failed",
          description: err.message || "Could not approve model.",
        });
      }
    } finally {
      setApproving(false);
    }
  };

  return (
    <section>
      <div className="flex flex-col md:flex-row md:justify-between md:items-center gap-4 mb-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Active Model</h2>
          {activeModel && (
            <p className="text-muted-foreground">
              Generation Seed: {activeModel.seed}
              {engineKeys.length > 0 && (
                <span className="ml-2">
                  · Engines:{" "}
                  {engineKeys.map((k) => ENGINE_LABELS[k]).join(", ")}
                </span>
              )}
            </p>
          )}
        </div>
        {activeModel && !isGenerating && (
          <div className="flex flex-wrap items-center gap-2">
            {!isApproved && (
              <Input
                value={modelName}
                onChange={(e) => setModelName(e.target.value)}
                placeholder="Model name (optional)..."
                className="w-52 h-9 text-xs"
              />
            )}

            {activeModel.id && isDraft && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handlePushToGCP()}
                disabled={pushing}
              >
                {pushing ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="mr-2 h-4 w-4" />
                )}
                Push to GCP
              </Button>
            )}

            {isApproved ? (
              <Button
                variant="secondary"
                size="sm"
                disabled
                className="bg-emerald-600/20 text-emerald-400 border border-emerald-500/40"
              >
                <Check className="mr-2 h-4 w-4" />
                Approved
              </Button>
            ) : (
              <Button
                size="sm"
                className="bg-blue-600 hover:bg-blue-500 text-white"
                onClick={() => void handleApproveActive()}
                disabled={approving || Boolean(regeneratingKey)}
              >
                {approving ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Check className="mr-2 h-4 w-4" />
                )}
                {approving ? "Approving..." : "Approve"}
              </Button>
            )}

            <Button size="sm" onClick={onBulkDownload}>
              <Download className="mr-2 h-4 w-4" />
              Bulk Download
            </Button>
          </div>
        )}
      </div>

      {isGenerating && (
        <div className="text-center p-10 flex flex-col items-center justify-center border-2 border-dashed rounded-lg">
          <Loader2 className="w-16 h-16 animate-spin text-primary mb-4" />
          <p className="text-xl font-semibold text-primary">
            Synthesizing Realistic Angles...
          </p>
          <p className="text-muted-foreground">Please wait a moment.</p>
        </div>
      )}

      {!isGenerating && !activeModel && (
        <div className="text-center p-10 border-2 border-dashed rounded-lg">
          <p className="text-lg text-muted-foreground">
            Generate a model to see the results here.
          </p>
        </div>
      )}

      {activeModel && !isGenerating && (
        <div className="animate-in fade-in duration-500">
          {dualEngine ? (
            <Tabs defaultValue={engineKeys[0]} className="w-full">
              <TabsList className="mb-6">
                {engineKeys.map((key) => (
                  <TabsTrigger key={key} value={key}>
                    Engine: {ENGINE_LABELS[key]}
                  </TabsTrigger>
                ))}
              </TabsList>
              {engineKeys.map((key) => (
                <TabsContent key={key} value={key}>
                  <EngineResults
                    engineKey={key}
                    activeModel={activeModel}
                    canRegenerate={!isApproved}
                    regeneratingKey={regeneratingKey}
                    onRegenerateAngle={handleRegenerateAngle}
                  />
                </TabsContent>
              ))}
            </Tabs>
          ) : (
            engineKeys[0] && (
              <EngineResults
                engineKey={engineKeys[0]}
                activeModel={activeModel}
                canRegenerate={!isApproved}
                regeneratingKey={regeneratingKey}
                onRegenerateAngle={handleRegenerateAngle}
              />
            )
          )}
        </div>
      )}
    </section>
  );
}
