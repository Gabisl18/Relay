import { SignedIn } from "@/components/SignedIn";
import { VoiceChoice } from "@/components/VoiceChoice";

export const metadata = { title: "Relay's voice" };

export default function VoicePage() {
  return <SignedIn beforeAgreeing><VoiceChoice /></SignedIn>;
}
