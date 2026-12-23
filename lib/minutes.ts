// How many minutes the user has. The server decides it again before every call.
import type { Profile } from "@/lib/types";

/** The plan, while its paid month lasts. */
export const planOf = (profile: Profile | null) => {
  const plan = profile?.plans;
  return plan && !plan.ended && !(plan.cancels && Date.parse(plan.period_end) < Date.now()) ? plan : null;
};
export function minutesLeft(profile: Profile) {
  const plan = planOf(profile);
  return profile.minutes + (plan ? plan.minutes + plan.carried : 0);
}
export const inMinutes = (count: number) => `${count} ${count === 1 ? "minute" : "minutes"}`;
