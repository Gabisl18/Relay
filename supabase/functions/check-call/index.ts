// Asks Twilio whether a real call has ended. The call's page asks every 5 seconds.
import { checkCall } from "../_shared/check.ts";
import { ownCall, serveUser } from "../_shared/server.ts";

serveUser(async ({ user, db, body }) => await checkCall(db, await ownCall(db, user, body.callId)));
