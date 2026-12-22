import JSZip from "jszip";
import {
  ENGINE_LABELS,
  getActiveEngineKeys,
  type ModelImageResults,
} from "@/lib/types";

export type ModelPrompts = {
  straightPrompt: string;
  leftPrompt: string;
  rightPrompt: string;
};

export type ThreeAngleImages = {
  straight: string;
  left: string;
  right: string;
};

export function dataURItoBlob(dataURI: string): Blob {
  const byteString = atob(dataURI.split(",")[1]);
  const mimeString = dataURI.split(",")[0].split(":")[1].split(";")[0];
  const ab = new ArrayBuffer(byteString.length);
  const ia = new Uint8Array(ab);
  for (let i = 0; i < byteString.length; i++) {
    ia[i] = byteString.charCodeAt(i);
  }
  return new Blob([ab], { type: mimeString });
}

export async function assetUrlToBlob(urlOrDataUri: string): Promise<Blob> {
  if (urlOrDataUri.startsWith("data:")) {
    return dataURItoBlob(urlOrDataUri);
  }
  const response = await fetch(urlOrDataUri);
  if (!response.ok) {
    throw new Error(`Failed to fetch asset (${response.status})`);
  }
  return response.blob();
}

export async function downloadDataUri(
  urlOrDataUri: string,
  filename: string
): Promise<void> {
  const triggerDownload = (href: string, revoke: boolean) => {
    const link = document.createElement("a");
    link.href = href;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    if (revoke) {
      URL.revokeObjectURL(href);
    }
  };

  if (urlOrDataUri.startsWith("data:")) {
    triggerDownload(urlOrDataUri, false);
    return;
  }

  try {
    const blob = await assetUrlToBlob(urlOrDataUri);
    const objectUrl = URL.createObjectURL(blob);
    triggerDownload(objectUrl, true);
  } catch {
    triggerDownload(urlOrDataUri, false);
  }
}

export async function downloadModelZip(options: {
  seed: string;
  images: ThreeAngleImages | ModelImageResults;
  prompts?: ModelPrompts;
  zipFilename?: string;
}): Promise<void> {
  const { seed, images, prompts, zipFilename } = options;
  const zip = new JSZip();

  if (prompts) {
    const promptData = `Straight Prompt:\n${prompts.straightPrompt}\n\nLeft Prompt:\n${prompts.leftPrompt}\n\nRight Prompt:\n${prompts.rightPrompt}`;
    zip.file("prompts.txt", promptData);
  }

  if ("straight" in images && typeof images.straight === "string") {
    const [straightBlob, leftBlob, rightBlob] = await Promise.all([
      assetUrlToBlob(images.straight),
      assetUrlToBlob(images.left),
      assetUrlToBlob(images.right),
    ]);
    zip.file(`straight_${seed}.png`, straightBlob);
    zip.file(`left_${seed}.png`, leftBlob);
    zip.file(`right_${seed}.png`, rightBlob);
  } else {
    const results = images as ModelImageResults;
    const engineKeys = getActiveEngineKeys(results);
    for (const engineKey of engineKeys) {
      const set = results[engineKey];
      if (!set) continue;
      const folder =
        engineKeys.length > 1
          ? `${ENGINE_LABELS[engineKey].replace(/\s+/g, "_")}/`
          : "";
      const [straightBlob, leftBlob, rightBlob] = await Promise.all([
        assetUrlToBlob(set.straight),
        assetUrlToBlob(set.left),
        assetUrlToBlob(set.right),
      ]);
      zip.file(`${folder}straight_${seed}.png`, straightBlob);
      zip.file(`${folder}left_${seed}.png`, leftBlob);
      zip.file(`${folder}right_${seed}.png`, rightBlob);
    }
  }

  const content = await zip.generateAsync({ type: "blob" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(content);
  link.download = zipFilename ?? `model_${seed}.zip`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(link.href);
}
