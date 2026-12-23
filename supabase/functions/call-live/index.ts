// The sound bridge (bridge/) uses this while the live voice talks on a website call.
// It has no Relay login. It has a key that works for one call, which call-turn gave it.
import { UserError } from "../_shared/rules.ts";
import { serveBridge } from "../_shared/server.ts";
import { liveToken, mayUseLive, saveLines } from "../_shared/talking.ts";

serveBridge(async ({ call, db, body }) => {
  if (call.status !== "calling" || call.mode !== "real" || !call.phone_call_id || !call.transcript) throw new UserError("This call isn't going on anymore.", 409);
  if (body.action === "start") {
    if (!await mayUseLive(db, call.user_id)) throw new UserError("This account can't use the live voice yet.", 402);
    return { token: await liveToken(db, call), seconds: (Date.now() - Date.parse(call.started_at)) / 1000 };
  }
  if (body.action === "lines") return await saveLines(db, call, body.lines);
  throw new UserError("Choose start or lines.");
});
