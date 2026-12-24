// Lets promptfoo (https://github.com/promptfoo/promptfoo) test Relay's real prompts and rules.
import { BEFORE_PLAN, chat, planCall, takeTurn } from "../../supabase/functions/_shared/ai.ts";
import { chooseOption } from "../../supabase/functions/_shared/menu.ts";
import { openingLine, safetyRules } from "../../supabase/functions/_shared/rules.ts";

type Vars = { part: "first" | "chat" | "plan" | "call" | "menu"; words: string; task?: string };

export default class Relay {
  id() { return "relay"; }

  async callApi(_prompt: string, { vars }: { vars: Vars }) {
    const keys = { gemini: process.env.GEMINI_API_KEY, geminiModel: process.env.GEMINI_MODEL };
    try {
      if (vars.part === "chat") return { output: await chat(keys, "Dana", [
        { sender: "user", body: vars.words }, { sender: "relay", body: BEFORE_PLAN }, { sender: "user", body: "Skip" },
      ]) };
      if (vars.part === "first") return { output: await chat(keys, "Dana", [{ sender: "user", body: vars.words }]) };
      if (vars.part === "menu") return { output: await chooseOption(keys, vars.task ?? "Book a teeth cleaning for Dana next week.", vars.words, true) };
      if (vars.part === "plan") return { output: await planCall(keys, "Dana", { businessName: "Sam's Place", task: vars.words }) };
      const task = vars.task ?? "Book a table for 4 on Friday at 7pm. 7:30pm also works. Done means a confirmed time.";
      const opening = openingLine("Dana", "I'm calling to book a table.");
      const transcript = `Relay: ${opening} Is it OK if I take written notes on this call?\nBusiness: Yes, that's fine.\nRelay: Thank you. Do you have a table for four on Friday at seven?`;
      return { output: await takeTurn(keys, {
        opening_line: opening, instructions: `${task}\n\n${safetyRules("Dana")}`, transcript, phone_number: "+13105550123", purpose: "appointment",
      }, vars.words, false) };
    } catch (problem) {
      return { error: String(problem) };
    }
  }
}
