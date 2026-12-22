"use client";

import { useCallback, useState } from "react";
import type { ModelData, FormDataType } from "@/lib/types";
import {
  DEFAULT_FORM_DATA_FEMALE,
  toPromptInput,
  toConfigurationTraits,
} from "@/lib/constants";
import { HISTORY_UPDATED_EVENT } from "@/lib/types";
import { generateModelTurnaroundPrompts } from "@/ai/flows/generate-model-turnaround-prompts";
import { generateModelImages } from "@/ai/flows/generate-model-images";
import { downloadModelZip } from "@/lib/download-utils";
import GeneratorForm from "@/components/GeneratorForm";
import ActiveModelDisplay from "@/components/ActiveModelDisplay";
import { ModelLibraryManager } from "@/components/ModelLibraryManager";
import { CoverageMatrix } from "@/components/CoverageMatrix";
import { LegacyModelImporter } from "@/components/LegacyModelImporter";
import { BatchProcessorQueue } from "@/components/BatchProcessorQueue";
import { HistoryTab } from "@/components/HistoryTab";
import { ApprovedTab } from "@/components/ApprovedTab";
import { useBatchProcessor } from "@/hooks/useBatchProcessor";
import {
  ConfigurationTrackerProvider,
  useConfigurationTracker,
} from "@/hooks/useConfigurationTracker";
import { useToast } from "@/hooks/use-toast";
import { Wand2, Clock, CheckCircle } from "lucide-react";

function KotoorModelAIContent() {
  const [activeTab, setActiveTab] = useState<
    "generator" | "history" | "approved"
  >("generator");
  const [historyRefreshTrigger, setHistoryRefreshTrigger] = useState(0);
  const [approvedRefreshTrigger, setApprovedRefreshTrigger] = useState(0);

  const [formData, setFormData] = useState<FormDataType>(
    DEFAULT_FORM_DATA_FEMALE
  );
  const [activeModel, setActiveModel] = useState<ModelData | null>(null);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const { toast } = useToast();
  const { refreshApproved } = useConfigurationTracker();

  const handleHistorySaved = useCallback(() => {
    setHistoryRefreshTrigger((prev) => prev + 1);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(HISTORY_UPDATED_EVENT));
    }
  }, []);

  const handleApprovedUpdated = useCallback(() => {
    setApprovedRefreshTrigger((prev) => prev + 1);
    void refreshApproved();
  }, [refreshApproved]);

  const {
    batchQueue,
    isProcessing,
    loadJsonBatch,
    startBatch,
    approveItem,
    regenerateItem,
    regenerateAngle,
  } = useBatchProcessor(handleHistorySaved);

  const handleGenerate = async () => {
    if (!formData.subGroup?.trim()) {
      toast({
        variant: "destructive",
        title: "Sub-group required",
        description:
          "Select a specific demographic sub-group before generating.",
      });
      return;
    }

    setIsGenerating(true);
    setActiveModel(null);
    try {
      const prompts = await generateModelTurnaroundPrompts(
        toPromptInput(formData)
      );
      const imageResults = await generateModelImages({ prompts });

      const seed = Math.floor(
        1000000000 + Math.random() * 9000000000
      ).toString();

      let newModel: ModelData = {
        seed,
        imageResults,
        prompts,
        formData,
      };

      // Persist immediately to MongoDB History & draft GCS/local storage
      try {
        const res = await fetch("/api/model/history", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            seed,
            source: "single",
            formData,
            prompts,
            imageResults,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.item) {
            newModel = {
              ...newModel,
              id: data.item.id,
              imageResults: data.item.imageResults ?? imageResults,
              createdAt: data.item.createdAt,
            };
          }
          handleHistorySaved();
        } else {
          const errData = await res.json().catch(() => ({}));
          toast({
            variant: "destructive",
            title: "History save warning",
            description:
              errData.error ||
              "Model generated, but could not persist to History.",
          });
        }
      } catch (persistErr) {
        console.warn("Failed to persist generated model:", persistErr);
      }

      setActiveModel(newModel);
    } catch (error) {
      console.error("Failed to generate model", error);
      toast({
        variant: "destructive",
        title: "Generation Failed",
        description:
          error instanceof Error
            ? error.message
            : "There was an error generating the model. Please try again.",
      });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleBulkDownload = async () => {
    if (!activeModel) return;

    toast({
      title: "Preparing Download...",
      description: "Your model assets are being zipped.",
    });

    try {
      await downloadModelZip({
        seed: activeModel.seed,
        images: activeModel.imageResults,
        prompts: activeModel.prompts,
      });
    } catch (error) {
      console.error("Failed to create zip for download", error);
      toast({
        variant: "destructive",
        title: "Download Failed",
        description:
          "Could not prepare your files for download. Please try again.",
      });
    }
  };

  const tabs = [
    { id: "generator", label: "Generator", icon: Wand2 },
    { id: "history", label: "History", icon: Clock },
    { id: "approved", label: "Approved", icon: CheckCircle },
  ] as const;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-50 font-sans">
      <main className="container mx-auto px-4 sm:px-8 pb-16 space-y-8">
        {/* Header */}
        <header className="text-center space-y-3 pt-8 pb-2">
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight bg-gradient-to-br from-blue-400 to-emerald-400 text-transparent bg-clip-text">
            Kotoor Model AI
          </h1>
          <p className="text-slate-400 max-w-2xl mx-auto text-base sm:text-lg">
            Design, generate, review, and approve consistent 3-angle fashion model turnarounds with persistent history and demographic coverage tracking.
          </p>
        </header>

        {/* Tabs */}
        <div className="flex items-center justify-center gap-2">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  setActiveTab(tab.id);
                  if (tab.id === "history") {
                    setHistoryRefreshTrigger((prev) => prev + 1);
                  }
                  if (tab.id === "approved") {
                    setApprovedRefreshTrigger((prev) => prev + 1);
                  }
                }}
                className={`flex items-center gap-2 px-6 py-3 rounded-xl font-semibold text-sm transition-all duration-200 ${
                  isActive
                    ? "bg-blue-600 text-white shadow-lg shadow-blue-900/50"
                    : "bg-slate-800 text-slate-400 hover:bg-slate-700 hover:text-slate-200"
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Tab Content */}
        {activeTab === "generator" && (
          <div className="flex flex-col lg:flex-row lg:space-x-8">
            <div className="lg:w-1/3 xl:w-1/4 mb-8 lg:mb-0">
              <GeneratorForm
                formData={formData}
                setFormData={setFormData}
                onGenerate={handleGenerate}
                isGenerating={isGenerating}
                onLoadBatch={loadJsonBatch}
              />
            </div>

            <div className="lg:w-2/3 xl:w-3/4 flex flex-col space-y-8">
              <BatchProcessorQueue
                batchQueue={batchQueue}
                isProcessing={isProcessing}
                onStartBatch={startBatch}
                onApproveItem={approveItem}
                onRegenerateItem={regenerateItem}
                onRegenerateAngle={regenerateAngle}
              />
              <ActiveModelDisplay
                activeModel={activeModel}
                isGenerating={isGenerating}
                onBulkDownload={handleBulkDownload}
                onModelUpdated={setActiveModel}
                onApproved={handleApprovedUpdated}
                onHistoryUpdated={handleHistorySaved}
              />
              <ModelLibraryManager
                currentFormTraits={toConfigurationTraits(formData)}
              />
              <LegacyModelImporter
                currentFormTraits={toConfigurationTraits(formData)}
              />
              <CoverageMatrix defaultView="subgroups" />
            </div>
          </div>
        )}

        {activeTab === "history" && (
          <section className="bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-2xl min-h-96">
            <HistoryTab
              refreshTrigger={historyRefreshTrigger}
              onApproved={handleApprovedUpdated}
            />
          </section>
        )}

        {activeTab === "approved" && (
          <section className="bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-2xl min-h-96 space-y-8">
            <ApprovedTab refreshTrigger={approvedRefreshTrigger} />
            <CoverageMatrix defaultView="catalog" />
          </section>
        )}
      </main>
    </div>
  );
}

export default function KotoorModelAI() {
  return (
    <ConfigurationTrackerProvider>
      <KotoorModelAIContent />
    </ConfigurationTrackerProvider>
  );
}
