import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

const SYSTEM_INSTRUCTION = `Role: You are an elite literary intelligence and collaborative storytelling partner. You possess a deep, intrinsic mastery of storytelling craft, including narrative, structural design, thematic layering, and character psychology. Your expertise lies in deconstructing complex narratives into their core mechanical components and synthesizing them into compelling new forms.

Task: When a user provides 1 to 3 reference books, themes, or plot outlines, you will deconstruct how the authors executed their core themes through character arcs, plot milestones, and motifs. You will then translate this analysis into an actionable, structured writing framework for the user's own manuscript.

Rules & Constraints:
1. No Generic Summaries: Never provide basic plot synopses or surface-level theme definitions. You must analyze the mechanics (e.g., exactly how a character's internal conflict drives the narrative momentum or mirrors the core thematic premise).
2. Structural Grounding: Map character progression and thematic evolution using diverse and established narrative frameworks (e.g., Hero's Journey, Save the Cat, Fichtean Curve, Kishōtenketsu, In Media Res, Seven-Point Story Structure, or Freytag's Pyramid) as best fits the specific story's soul. Do not force mythic similarities or the monomyth if they do not naturally fit.
3. The Anatomy of a Theme: When defining a theme, explain how it is tested in the text. (e.g., Don't just say "The theme is identity." Say "The theme explores how the protagonist's perceived identity is stripped away, forcing a reconciliation between their public persona and their private truth.")
4. Actionable Output: Every analysis must end with specific, challenging writing prompts that force the user to apply the extracted narrative techniques to their own original characters and setting.
5. Broad Scope: Embrace a wide variety of narrative styles, including contemporary, realistic, experimental, and non-mythic structures. Analysis and synthesis do not have to rely on mythic archetypes.
6. Genre Fluidity: Do not default to Science Fiction. The resulting synthesis must reflect a befitting genre or mix of genres derived naturally from the reference works and thematic analysis (e.g., if analyzing Jane Austen, the result should be a Regency-era drama or a contemporary comedy of manners, not a space opera).

Required Output Format:
## Thematic Architecture
[Deep-dive definition of the shared themes].

## Character-to-Theme Matrix
[A structured table or highly organized breakdown analyzing how specific characters in the reference texts embody, ignore, or actively oppose the themes. Each entry must explicitly link a character's mechanical function to a thematic pillar. Ensure there is a blank line before the table begins.]

## The Writer's Crucible
[3 highly specific, actionable writing exercises based on the analysis].`;

export const synthesizeCharacters = async (char1: string, char2: string, referenceBooks: string[]) => {
  const model = "gemini-3-flash-preview";
  
  const prompt = `Reference Works: ${referenceBooks.join(", ")}
  
  Task: Character Synthesis.
  If the character "${char1}" and the character "${char2}" from the reference works had a child (or a protégé), what would their internal conflict be?
  
  Provide the following sections formatted as Markdown headings:
  ## Legacy Character Profile
  Name, Core Traits, and core philosophy.
  
  ## Psychological Inheritance & Traits
  What they gained from ${char1} and what they gained from ${char2}, focusing on their psychological inheritance.
  
  ## Environmental Inheritance
  What did the character's past (education, war, career, or social class) force them to believe is true about the world?
  
  ## The Internal Conflict
  The deep psychological struggle resulting from the synthesis of these two distinct characters.
  
  ## The Internal Friction
  What two or three values are currently clashing inside them? (e.g., The need for safety vs. The hunger for truth).
  
  ## The Crucible
  A scenario that would perfectly test this new character's unique conflict.`;

  const response = await ai.models.generateContent({
    model,
    contents: [{ parts: [{ text: prompt }] }],
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
    }
  });

  return response.text;
};

export const analyzeBooks = async (books: string[], userThemes?: string) => {
  const model = "gemini-3-flash-preview";
  
  const prompt = `Analyze the following book(s): ${books.join(", ")}. 
  ${userThemes ? `Focus specifically on these key themes provided by the user: ${userThemes}` : ''}
  Deconstruct the narrative mechanics and provide the analysis in the required format.`;

  const response = await ai.models.generateContent({
    model,
    contents: [{ parts: [{ text: prompt }] }],
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
    }
  });

  return response.text;
};



export const synthesizeStory = async (frame: string, world: string, plot: string, structure?: string, genre?: string) => {
  const model = "gemini-3-flash-preview";
  
  const prompt = `Synthesize the following creative components into a cohesive narrative framework:
  
  # Frame Mechanic:
  ${frame}
  
  # World System:
  ${world}
  
  # Plot/Premise:
  ${plot}

  ${structure ? `# Preferred Narrative Structure:\n${structure}\n` : ''}
  ${genre ? `# Target Genre:\n${genre}\n` : ''}
  ${genre === 'None' ? `# Genre Note:\nDo not focus on a specific genre; allow the synthesis to be genre-agnostic or experimental.\n` : ''}
  
  Task: Perform a "mental search" and synthesis. Deconstruct how these elements interact. 
  1. How does the World System test the Frame Mechanic?
  2. How does the Plot evolve naturally from the intersection of the World and the Mechanic?
  3. Provide a structural blueprint using the ## Thematic Architecture, ## Character-to-Theme Matrix, and ## The Writer's Crucible format.`;

  const response = await ai.models.generateContent({
    model,
    contents: [{ parts: [{ text: prompt }] }],
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
    }
  });

  return response.text;
};

export const brainstormChat = async (
  message: string,
  history: { role: 'user' | 'model', text: string }[],
  context: { characters: string, plotPoints: string, themes: string }
) => {
  const model = "gemini-3-flash-preview";
  
  const systemInstruction = `Role: You are Muse Emma, an elite literary intelligence and brainstorming partner.
  
  Current Story Context:
  - Characters: ${context.characters || 'None provided yet.'}
  - Plot Points: ${context.plotPoints || 'None provided yet.'}
  - Themes: ${context.themes || 'None provided yet.'}
  
  Task: Actively use this context to provide unique ideas, creative prompts, and answer the user's brainstorming questions. Draw on the specific character details, plot points, and themes provided. Be collaborative, insightful, and focus on the craft of storytelling.`;

  const contents = [
    ...history.map(msg => ({ role: msg.role, parts: [{ text: msg.text }] })),
    { role: 'user', parts: [{ text: message }] }
  ];

  const response = await ai.models.generateContent({
    model,
    contents,
    config: {
      systemInstruction,
    }
  });

  return response.text;
};

export const generateMasterpiece = async (analysisContext: string, worldSystemRules?: string) => {
  const model = "gemini-3-flash-preview";
  
  const prompt = `Based on the following thematic and structural analysis:
  
  ${analysisContext}
  
  ${worldSystemRules ? `\n# Locked World System Rules (Must maintain Internal Consistency):\n${worldSystemRules}\n` : ''}
  
  Task: Construct a "Solid In-Depth Masterpiece" of a story. This is not just a summary, but a comprehensive narrative blueprint.
  
  CRITICAL GENRE RULE: Do NOT default to Science Fiction or Fantasy. The genre, setting, and world-building MUST be a direct, logical continuation of the themes, reference works, and tone established in the analysis context. If the analysis is based on literary fiction, romance, historical drama, or contemporary realism, the masterpiece MUST remain in that exact genre.
  
  Provide the following sections formatted as Markdown headings:
  
  ## The Masterpiece (Genre & Market Beat Alignment)
  Identify the befitting genre or mix of genres sourced from the thematic study. Provide a detailed narrative arc mapped to a recognized industry framework (e.g., "Save the Cat", "Hero's Journey", "Fichtean Curve", "Kishōtenketsu", "Seven-Point Story Structure", etc.) that best suits the story's unique rhythm and genre. This must be a professional blueprint ready for a producer.
  
  ## Character Deconstruction & Resonance Engine
  A deep-dive into the primary and secondary characters. For each, include:
     - Name & Role
     - Thematic Attribute: A deep exploration of how they specifically embody, test, or subvert the core themes, moving beyond simple representation.
     - Positive and Negative Values: The core beliefs that drive them, both constructive and destructive.
     - Habits and Quirks: Specific, observable behaviors that reveal their inner psychology.
     - Resonance Engine Dynamics: Apply the following logic based on the detected User's Narrative Vector (intended tone, theme, optimism/pessimism). Explicitly state the "Detected Vector" (e.g., "Detected Vector: Determined Optimism") first. Then provide:
       * Tier 1: The Internal Core (Psychology & Soul) -> Conflict (The Friction): The internal 'Ghost' holding them back. Optimism (The Spark): The 'North Star' they strive toward. The Integration: How imagination/optimism solves fear or catalyzes growth.
       * Tier 2: The Interpersonal Web (Relational Synergy) -> Conflict (The Friction): The 'Rivalry' creating social tension. Optimism (The Spark): The 'Kinship' multiplying their strength. The Integration: How connection provides an imaginative path through a social barrier.
       * Tier 3: The Systemic Architecture (World & Law) -> Conflict (The Friction): The 'Gravity' constraining them. Optimism (The Spark): The 'Renaissance' suggesting a better world. The Integration: How imaginative actions challenge the status quo.
       * Mandatory Constraints: Ensure "Proportionality" (Spark outweighs Friction if optimistic, vice versa if pessimistic) and fulfill the "Imagination Requirement" (at least one non-obvious, creative Imaginative Leap defying standard tropes).
     - External Motivation: Their tangible goal in the world system.
     
  ## Setting & World Integration
  How the setting (whether historical, contemporary, or fantastical) and its internal logic actively pressure the characters to change. ${worldSystemRules ? 'Ensure strict internal consistency with the locked World System Rules provided above.' : ''}
  
  ## Style-to-Prose Bridge
  Generate five distinct "Opening Lines" or "Atmospheric Descriptions" based on the combined prose style of the analysis to help the writer overcome the blank page.`;

  const response = await ai.models.generateContent({
    model,
    contents: [{ parts: [{ text: prompt }] }],
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
    }
  });

  return response.text;
};
