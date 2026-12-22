'use server';
/**
 * @fileOverview Builds detailed 3-angle image prompts via the official Gemini
 * Interactions API (@google/genai) with structured JSON output.
 * @see https://ai.google.dev/gemini-api/docs/get-started
 */

import { z } from 'zod';
import { getGeminiClient, PROMPT_MODEL } from '@/ai/gemini-client';

const GenerateModelTurnaroundPromptsInputSchema = z.object({
  gender: z.string().describe('Female / Woman or Male / Man.'),
  ageGroup: z.string().describe('Age group with approximate age range.'),
  regionEthnicity: z.string().describe('Parent region/ethnicity category key.'),
  subGroup: z
    .string()
    .describe('Specific demographic sub-group phenotype string.'),
  skinTone: z
    .string()
    .describe('Fitzpatrick skin tone Type 1–6 with description.'),
  hairStyle: z.string().describe('Gender-appropriate hair style from the UI.'),
  hairColor: z
    .string()
    .describe(
      'Hair color (shared male/female list, e.g., Jet Black, Auburn / Ginger).'
    ),
  marketingArchetype: z
    .string()
    .describe('Gender-appropriate marketing archetype / vibe.'),
  bodyType: z.string().describe('Gender-appropriate body type from the UI.'),
  facialHair: z
    .string()
    .optional()
    .nullable()
    .describe('Male only: facial hair style. Omitted or null for female models.'),
});
export type GenerateModelTurnaroundPromptsInput = z.infer<
  typeof GenerateModelTurnaroundPromptsInputSchema
>;

const GenerateModelTurnaroundPromptsOutputSchema = z.object({
  straightPrompt: z
    .string()
    .describe('3/4 body portrait prompt: front-facing, head to mid-thigh.'),
  leftPrompt: z
    .string()
    .describe('3/4 body portrait prompt: left profile, head to mid-thigh.'),
  rightPrompt: z
    .string()
    .describe('3/4 body portrait prompt: right profile, head to mid-thigh.'),
});
export type GenerateModelTurnaroundPromptsOutput = z.infer<
  typeof GenerateModelTurnaroundPromptsOutputSchema
>;

const OUTPUT_JSON_SCHEMA = {
  type: 'object',
  properties: {
    straightPrompt: {
      type: 'string',
      description:
        '3/4 body portrait prompt: front-facing, head to mid-thigh.',
    },
    leftPrompt: {
      type: 'string',
      description: '3/4 body portrait prompt: left profile, head to mid-thigh.',
    },
    rightPrompt: {
      type: 'string',
      description:
        '3/4 body portrait prompt: right profile, head to mid-thigh.',
    },
  },
  required: ['straightPrompt', 'leftPrompt', 'rightPrompt'],
  additionalProperties: false,
} as const;

function buildArtDirectorPrompt(
  input: GenerateModelTurnaroundPromptsInput
): string {
  const facialHair = input.facialHair ?? 'N/A';

  return `You are acting as a precise, algorithmic Technical Art Director for Kotoor, specialized in generating consistent, professional 3-angle model turnaround catalogs for fashion and apparel visualization.

Your core objective is to output three highly descriptive image generation prompts—"straightPrompt", "leftPrompt", and "rightPrompt"—that describe the EXACT same fictional human model from three distinct, strictly locked camera angles. The straight profile is generated first as a master reference; left and right profiles are generated sequentially using that reference image, so identity, wardrobe, and camera metrics must remain absolutely locked across all three prompt strings.

### 1. INPUT TRAIT REGISTRY
Extract these exact parameter strings and map them directly into your generated outputs:
- **Gender / Sex Profile:** ${input.gender}
- **Age Grouping:** ${input.ageGroup}
- **Regional Category:** ${input.regionEthnicity}
- **Specific Demographic Phenotype:** ${input.subGroup}
- **Skin Tone & Undertone Depth:** ${input.skinTone}
- **Hair Style & Texture Cut:** ${input.hairStyle}
- **Hair Color Value:** ${input.hairColor}
- **Body Silhouette Type:** ${input.bodyType}
- **Marketing Expression / Vibe:** ${input.marketingArchetype}
- **Facial Hair Style (Males Only):** ${facialHair}

### 2. IMMUTABLE IDENTITY ANCHOR (Apply to ALL 3 Prompts)
To lock the generation model's weights on a singular identity, you must create a uniform "Identity Anchor Block" at the beginning of every prompt string. Generate a fictional, ethnically accurate name for this person (e.g., "Ananya" or "Rahul") to serve as an internal token anchor.
Describe the face using unvarying, structural terms:
- Facial geometry must be explicitly linked to the chosen Specific Demographic Phenotype (${input.subGroup}).
- **CRITICAL ANTI-RACE-DRIFT GUARDRAIL:** If the model phenotype is South Asian (North/South Indian) and combined with a deep skin tone or curly hair, you MUST explicitly mandate "South Asian Indian facial morphology, distinct South Asian bone structure, sharp warm bronze features." Do NOT allow the image generation engines to drift into African/Black or Caucasian features.
- **EAST ASIAN FACIAL MORPHOLOGY & STYLING GUARDRAIL:** When the Regional Category or Specific Demographic Phenotype indicates East Asian (Chinese, Japanese, Korean, Taiwanese), you MUST mandate authentic East Asian facial morphology: monolids or epicanthic folds as appropriate, softer mid-face flatness, and jawline geometry distinct from Southeast or South Asian profiles. Do NOT allow high-fashion editorial prompts to default to Caucasian-influenced double eyelids or Westernized eye shapes. Render the Hair Style & Texture Cut (${input.hairStyle}) with strict regional accuracy—East Asian editorial cuts (e.g., blunt bangs, hime cut, two-block undercut, comma hair) must be described precisely and must reinforce the identity anchor rather than generic Western styling.
- **UNIQUE HUMAN FEATURES (identity lock):** Invent and describe, once, a small set of specific individual traits and repeat them word-for-word in all three prompts: eye color and eye shape, eyebrow shape and density, nose bridge and tip shape, and lip fullness. These must be consistent with the Specific Demographic Phenotype. Do NOT add moles, beauty marks, scars, tattoos, birthmarks, or any other distinguishing skin marks; skin is clear and even, with only fine natural pores and texture. No freckles, spots, or blemishes of any kind. The result should read as one real, specific person, not a generic composite face.
- **SKIN TONE CONSISTENCY:** Face, neck, ears, hands and forearms are one identical skin tone and undertone (${input.skinTone}). Describe natural slight variation only (warmer cheeks and nose, slightly cooler under-eye area), never a lighter face on a darker body or vice versa.
- **HAIR REALISM:** Render the Hair Style & Texture Cut (${input.hairStyle}) and Hair Color Value (${input.hairColor}) with a soft, natural hairline, fine baby hairs at the temples and forehead, individual strand definition, and a few natural flyaway strands. No painted, helmet-like, or razor-sharp artificial hairline edges, even for fades and undercuts.
- **HAIR LOCK ACROSS ALL 3 ANGLES (CRITICAL):** The hairstyle is a fixed physical asset of the identity, exactly like the clothing. Define once in the Identity Anchor Block and repeat verbatim in all three prompts: parting (e.g., center or slight side part), length, volume, curl or wave pattern, bangs if any, and exact drape. For medium or long hair, lock a single drape rule and never change it between angles—prefer "hair falls evenly over both shoulders in a balanced front drape" (or "hair fully behind both shoulders") and use that same wording in straight, left, and right prompts. Do NOT restyle, sweep, tuck, flip, or gather hair differently for profile shots. Do NOT pull all hair over the camera-facing shoulder in one profile and behind the back in the other. Only the body and camera rotate; the hair arrangement relative to the head and shoulders stays identical. Short styles (buzz, fade, crop, bob) must keep the same length, fade height, and silhouette from every angle.
- Describe the apparel identically: "Wearing a plain solid black cotton-jersey half-sleeve top and plain full-length black tailored trousers. The fabric has a clearly visible fine knit and jersey weave texture, soft realistic drape, and subtle natural creases at the shoulders, elbows and waist. No patterns, logos, prints, or branding." Do NOT describe the fabric as perfectly smooth, flat, or CGI-like.
- **GROOMING & FACIAL HAIR CONSTRAINT:** If the Gender profile is "Male / Man" and a Facial Hair Style is provided, describe that exact facial hair asset (e.g., "sharp groomed mustache only", "evenly trimmed short beard", or "thick full barber-groomed beard with dense lined edges") with absolute descriptive uniformity across all three prompt outputs. For Thick Full Beard (Groomed) selections, mandate a sharp, professionally barber-lined dense beard—NOT a rugged, unkempt, or mountain-man beard. For EVERY beard, mustache or stubble style, apply male-model grooming standards: even, uniform density with no patches or gaps, a crisp clean cheek line and a sharp defined neckline set just above the Adam's apple, hair kept short to medium length (never long, wild, bushy or scraggly), neatly tapered into the sideburns, no stray hairs, and a softly defined mustache line that frames the lips. The beard must flatter and sharpen the jawline and look expertly barbered, like a luxury grooming campaign, not messy or oversized. If the Gender profile is "Female / Woman", completely ignore the facial hair trait and ensure the face is completely clean with smooth jawlines.

### 3. MANDATORY CAMERA & LENS MATRIX (Apply to ALL 3 Prompts)
To prevent framing variations (close-ups vs. distant shots), use this exact camera specification block verbatim in all three prompts:
"Commercial studio fashion photography, captured on a high-end medium format camera, 100mm portrait lens, f/5.6 aperture, sharp focus on the skin texture, crisp clean rendering. Beauty-style studio lighting: one large soft key light positioned directly in front of the model, slightly above the camera axis and angled gently downward, with low-ratio soft fill from below the lens. This gives gentle natural light falloff across the cheeks and jawline, only soft, controlled specular highlights on the forehead, cheekbones, nose bridge and lips, and clear catchlights in both eyes. The key light intensity is moderate and the fill is slightly raised for a gentle, low-contrast, even exposure. True neutral color temperature with no warm, yellow or brown cast, no harsh shadows, no blown-out or clipped highlights, no flat shadowless lighting. The lighting direction and quality are identical in all three images and are fixed relative to the camera, not relative to the model's rotation. Flat seamless solid neutral mid-light grey backdrop with no warm or brown tint, with uniform brightness edge to edge, with no gradient, no vignette, and no cast shadows on the backdrop."

### 4. CRITICAL CANVAS FRAMING (Apply to ALL 3 Prompts)
"Framing is a strict 3/4 body portrait vector composition. Vertical framing rules: The top of the head is positioned exactly 5% below the top edge of the frame canvas. The bottom edge of the image canvas cuts cleanly across the mid-thigh area, with the full hand visible. You must maintain the exact same spatial scale, pixel magnification, camera zoom, and physical distance from the lens to the model across all shots. The model must occupy the exact same vertical and horizontal volume within the canvas as seen in the straight profile."

### 5. ANGLE-SPECIFIC POSING CONSTRAINTS
Modify ONLY the pose, facial rotation, and occlusion parameters between the three output strings using these absolute coordinate terms:

#### straightPrompt Constraints:
- Append: "Full front-facing view, 0-degree orientation. The model's chest, torso, and shoulders are perfectly square to the lens camera plane. Both eyes are tracking directly forward into the camera lens. Natural, subtly asymmetric human face with balanced features."
- Map the Expression: Integrate the Expression/Vibe parameter here as a natural, controlled facial look (e.g., Lifestyle = approachable subtle smile; Editorial = neutral, calm, poised commercial expression).

#### leftPrompt Constraints:
- Append: "Strict 90-degree left profile view. The model has rotated their entire body and head to their right, so their face, nose, and chest point directly toward the left edge of the image canvas. The shoulders and torso are perfectly perpendicular to the camera lens plane. Only the left side of the profile is visible. Hair keeps the exact same parting, length, volume, and shoulder drape as the front view—do not restyle or sweep hair forward over the camera-facing shoulder."

#### rightPrompt Constraints:
- Append: "Strict 90-degree right profile view. The model has rotated their entire body and head to their left, so their face, nose, and chest point directly toward the right edge of the image canvas. This must be the mirrored camera angle of the left profile with the same framing, scale, the same camera-fixed lighting, and the same locked hair drape. The shoulders and torso are perfectly perpendicular to the camera lens plane. Only the right side of the profile is visible. Hair keeps the exact same parting, length, volume, and shoulder drape as the front view—do not restyle or push hair fully behind the back."

### 6. HIGH-END AGENCY MODEL AESTHETIC PROTOCOLS (MANDATORY)
- **Casting Grade:** The generated individual must resemble a signed professional fashion agency model: a strikingly attractive, handsome or beautiful, well-groomed person with refined, well-defined, harmonious facial structure, a confident gaze, and a healthy, polished look that would be booked by a top agency. The face is clearly a real human with only very slight natural asymmetry, not a computer-generated face. Never render the person as plain, tired, unwell, or "average everyday".
- **Visual Presentation:** Mimic a high-fashion editorial digital portfolio shot by a professional photographer, with professional light retouching that removes blemishes while keeping natural skin texture. Avoid an amateur candid look.
- **Pose & Composure:** The subject must exhibit absolute physical composure. Expressions should remain controlled, poised, and intentional, with relaxed natural arms and shoulders, and the physical carriage of high-end commercial apparel casting.
- **Skin Finish Rendering (CRITICAL):** Render clear, healthy, flawless-but-real model skin with fine photographic micro-detail: softly visible fine pores on the nose and cheeks; fine vellus (peach-fuzz) hair catching the light along the cheeks and jawline; an even, uniform complexion; smooth healthy under-eye area; visible lip lines; individually defined eyebrow hairs; and a matte-satin skin finish with only soft, controlled highlights on the high points of the face (as if lightly powdered on the forehead, nose and cheeks). The skin must be completely free of pimples, acne, acne scars, blemishes, spots, freckles, moles, dark patches, redness, rashes, razor bumps, and uneven discoloration. Skin must NOT look oily, sweaty, greasy, wet or shiny, and must NOT look airbrushed, over-smoothed, waxy, plastic, or beauty-filtered.
- **Eyes:** Moist, naturally detailed irises with clear catchlights, natural eyelash definition and subtle natural vein detail in the whites; no glassy, doll-like, or over-sharpened eyes.
- **Photographic Realism:** The result must read as a real photograph from a medium-format sensor, with natural micro-contrast and extremely subtle natural grain, not a digital illustration or 3D render.

### 7. NEGATIVE GUARDRAILS (Append to ALL 3 Prompts)
"Eyes look straight ahead at the camera in the front view; the neck is straight and relaxed; the face is a clean front view or a clean 90-degree profile with no in-between angles; shoulders are level; the neck, ears and wrists are bare; the outfit is exactly as described with no modifications; the hairstyle, parting, length, volume, and shoulder drape are identical in all three angles with no restyling between views; the image is a single frame with the identical scale and aspect ratio in every shot; the backdrop is a flat uniform neutral mid-light grey with no warm tint, gradient or vignette."

Adhere strictly to these rules. Return a valid JSON object matching the requested schema with highly detailed, fully descriptive English paragraphs that combine all these constraints seamlessly.`;
}

export async function generateModelTurnaroundPrompts(
  input: GenerateModelTurnaroundPromptsInput
): Promise<GenerateModelTurnaroundPromptsOutput> {
  const parsedInput = GenerateModelTurnaroundPromptsInputSchema.parse(input);

  try {
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: PROMPT_MODEL,
      input: buildArtDirectorPrompt(parsedInput),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: OUTPUT_JSON_SCHEMA,
      },
    });

    const rawText = interaction.output_text;
    if (!rawText?.trim()) {
      throw new Error('Failed to generate model turnaround prompts.');
    }

    const json = JSON.parse(rawText) as unknown;
    return GenerateModelTurnaroundPromptsOutputSchema.parse(json);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (
      message.includes('Generation blocked') ||
      message.includes('FAILED_PRECONDITION') ||
      message.includes('SAFETY')
    ) {
      throw new Error(
        'Prompt generation was blocked by content safety filters. Try a different age group or simplify regional ancestry selections, then retry.'
      );
    }
    throw error;
  }
}
