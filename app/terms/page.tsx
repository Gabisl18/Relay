import Link from "next/link";
import { Article, Contact } from "@/components/Article";

export const metadata = { title: "Relay's terms" };

export default function TermsPage() {
  return (
    <Article title="Terms" updated="December 23, 2026">
      <p>By using Relay you agree to these terms and to the <Link href="/privacy">privacy page</Link>. Relay is made by two students and is still being tested.</p>

      <h2>You decide about each call</h2>
      <ul>
        <li>You must be 18 or older.</li>
        <li>Read the plan before you start a call. A call you start is made for you, so you are responsible for calling that person and for what you ask Relay to say.</li>
        <li>Before Relay calls a person you know, they must have told you that a call from an AI is OK.</li>
      </ul>

      <h2>What Relay is not for</h2>
      <ul>
        <li>Emergencies. Call 911 yourself.</li>
        <li>Sales calls, surveys, fundraising, debt collection or calls about elections.</li>
        <li>Threats, harassment, fraud, or pretending to be someone else.</li>
        <li>Anything that breaks the law where you are or where the call goes.</li>
      </ul>
      <p>Relay always says that it&apos;s an AI. We may stop a call or close an account that breaks these rules.</p>

      <h2>AI makes mistakes</h2>
      <p>Relay can misunderstand people, say something wrong or fail to finish a call. Check bookings, prices and dates yourself before you rely on them. What Relay says isn&apos;t legal, medical or financial advice.</p>

      <h2>Credits</h2>
      <p>One call uses one credit. If a call doesn&apos;t go through, you get the credit back. Credits can&apos;t be exchanged for money. While Relay is being tested, payments use test cards and charge no real money.</p>

      <h2>No promises</h2>
      <p>Relay comes as it is. It may stop working, change or lose data. As far as the law allows, its makers aren&apos;t responsible for losses from using it.</p>

      <h2>Questions</h2>
      <Contact />
    </Article>
  );
}
