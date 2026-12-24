/**
 * Chinese-first skill descriptions (fork addition).
 *
 * The library's `skill-descriptions.zh.json` cache reaches the UI as
 * `description_zh`. When present it is shown first and the original (usually
 * English) description is kept as the secondary line, so nothing is lost.
 */
export interface SkillDescriptionParts {
  /** Text to show as the description. */
  primary: string | null;
  /** The original description when `primary` is a translation; otherwise null. */
  secondary: string | null;
}

interface DescribedSkill {
  description?: string | null;
  description_zh?: string | null;
}

export function skillDescriptionParts(skill: DescribedSkill): SkillDescriptionParts {
  const zh = skill.description_zh?.trim() || null;
  const original = skill.description?.trim() || null;
  if (zh) {
    return { primary: zh, secondary: original && original !== zh ? original : null };
  }
  return { primary: original, secondary: null };
}
