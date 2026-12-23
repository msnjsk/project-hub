import { redirect } from "next/navigation";

/** The LLM shortcut was folded into Subscriptions; old links land on the LLM / AI filter there. */
export default function LegacyLlmSubscriptionsPage() {
  redirect("/subscriptions?category=LLM_AI");
}
