import Link from "next/link";
import { Article, Contact } from "@/components/Article";

export const metadata = { title: "Privacy at Relay" };

export default function PrivacyPage() {
  return (
    <Article title="Privacy" updated="December 23, 2026">
      <p>Relay plans and makes phone calls for you with AI. It is made by two students and is still being tested. This page says what Relay knows about you and who else sees it.</p>

      <h2>What Relay keeps</h2>
      <ul>
        <li><strong>Your account:</strong> your name and email address from Google, your minutes and plan, and the voice you chose.</li>
        <li><strong>Your chats and calls:</strong> what you write, the call plans, phone numbers, summaries, PDF reports and the written transcript of a call.</li>
        <li><strong>Purchases:</strong> what you bought and when. Stripe handles the card, and Relay never sees its number.</li>
        <li><strong>A call log:</strong> which number was called and when, to keep to the call limits.</li>
        <li><strong>A copy of your own voice, only if you make one:</strong> Relay sends your recording to ElevenLabs and doesn&apos;t keep it. It keeps only the copy&apos;s ID.</li>
        <li><strong>Problems you report.</strong></li>
      </ul>
      <p><strong>Your contacts, only in the apps:</strong> when you ask Relay to call someone by name, your phone looks up that name if you allow it. The contact list stays on your phone. Relay keeps only the name and number of the person you chose, as part of your message.</p>
      <p>Relay doesn&apos;t record the sound of calls, sell your data, show ads or follow you on other websites.</p>

      <h2>People that Relay calls</h2>
      <p>Every call starts by saying that Relay is an AI. Where the law may need it, or when Relay isn&apos;t sure, it asks before it keeps notes, and keeps none of the other person&apos;s words without a yes. If someone asks Relay not to call again, it puts their number on a list and no Relay account can call it.</p>

      <h2>Who else gets data</h2>
      <ul>
        <li><strong>Google:</strong> signs you in. Its AI, Gemini, reads your chats and what is said on calls, to plan, talk and write summaries, and makes some of Relay&apos;s voices. Google can use this to improve its products, and people there may read it, while Relay uses the free version. Google also finds business phone numbers, if that is turned on.</li>
        <li><strong>Twilio:</strong> makes real calls. It gets the phone number and the sound, and turns speech into text.</li>
        <li><strong>Supabase and Vercel:</strong> store Relay&apos;s data and run the website.</li>
        <li><strong>Stripe:</strong> handles payments.</li>
        <li><strong>ElevenLabs:</strong> only if you make a copy of your own voice. It gets the recording, checks the words in it, keeps the copy, and gets the words that Relay says with it. It deletes the copy when you press <strong>Delete my voice</strong>, or delete your account. What it keeps besides that follows its own rules.</li>
        <li><strong>Hugging Face:</strong> sends your device a voice, if you choose one of the voices on the voice page.</li>
        <li><strong>The maker of your browser or phone:</strong> may turn your speech into text when you talk to Relay instead of typing. It happens only after you press the microphone or start a practice call.</li>
      </ul>
      <p>The data is stored in the United States or where these companies work.</p>

      <h2>How long</h2>
      <p>Relay keeps your chats and calls until you delete them. You can delete a single chat or call, or <Link href="/delete-account">your whole account</Link>. That page also lists the little that stays. A test version can lose data, so keep your own copy of anything important.</p>

      <h2>Children</h2>
      <p>Relay is for people who are 18 or older.</p>

      <h2>Questions</h2>
      <Contact />
      <p>If this page changes in a way that matters, Relay will tell you before you use it again.</p>
    </Article>
  );
}
